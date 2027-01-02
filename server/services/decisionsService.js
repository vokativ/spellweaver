/**
 * Gemini Decisions API (`gemini-decision-1`) + optional `gemini-3.5-flash-lite` tips
 * with graceful fallback to the deterministic local Simulator.
 *
 * Security rule: NEVER log apiKey, request headers, or raw SDK error objects.
 */

import { GoogleGenAI } from "@google/genai";
import { AI_MODELS, DEFAULT_ENCOUNTER, SPELL_THRESHOLDS } from "../../shared/constants.js";
import {
  computeHighlights,
  computeSpellOutcome,
  evaluateFamiliarSwarmLocally,
  evaluatePromptLocally,
  hasSourceCheck,
} from "../../shared/promptEvaluator.js";
import { getModels } from "../config/models.js";
import { generateShortText, neutralizeAddress, NEUTRAL_ADDRESS_RULE } from "./geminiText.js";
import { recordUsage } from "./usageMeter.js";

const DECISIONS_ENDPOINT = "https://generativelanguage.googleapis.com/v1beta/decisions";
const DECISIONS_TIMEOUT_MS = 4000;
const TIP_TIMEOUT_MS = 1200;

function withTimeout(promise, ms) {
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => {
      const err = new Error("API timeout");
      err.name = "TimeoutError";
      reject(err);
    }, ms);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

/**
 * Map an API failure to a user-actionable fallback reason (never includes the
 * raw error text, which could echo request details).
 */
export function classifyApiError(err) {
  if (isTimeoutError(err)) return "api_timeout";
  const status = Number(err?.status ?? err?.code ?? err?.response?.status);
  const msg = String(err?.message || "");
  if (status === 401 || status === 403 || /API_KEY_INVALID|API key not valid|PERMISSION_DENIED/i.test(msg)) {
    return "invalid_api_key";
  }
  if (status === 400 && /API key|API_KEY/i.test(msg)) return "invalid_api_key";
  if (status === 404 || /not found|is not supported|NOT_FOUND/i.test(msg)) return "model_unavailable";
  if (status === 429 || /RESOURCE_EXHAUSTED|quota/i.test(msg)) return "quota_exceeded";
  return "api_error";
}

function isTimeoutError(err) {
  return (
    err?.name === "TimeoutError" ||
    err?.name === "AbortError" ||
    /timeout|aborted/i.test(err?.message || "")
  );
}

/**
 * Calls `gemini-decision-1` via `@google/genai` when available, with a direct
 * `v1beta/decisions` REST fallback guaranteeing zero output tokens and 4s timeout.
 */
async function callGeminiDecisions(apiKey, payload, feature = "cast") {
  const ai = new GoogleGenAI({ apiKey, apiVersion: "v1beta" });

  if (typeof ai?.decisions?.create === "function") {
    const out = await withTimeout(ai.decisions.create(payload), DECISIONS_TIMEOUT_MS);
    recordUsage(payload?.model ?? "decisions", feature, out);
    return out;
  }

  const res = await fetch(DECISIONS_ENDPOINT, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-goog-api-key": apiKey,
    },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(DECISIONS_TIMEOUT_MS),
  });

  if (!res.ok) {
    // Keep only Google's machine-readable reason (e.g. API_KEY_INVALID), never the raw body
    let reason = "";
    try {
      const body = await res.json();
      reason = String(body?.error?.details?.[0]?.reason || body?.error?.status || "");
    } catch {
      /* non-JSON error body */
    }
    const err = new Error(`Decisions API HTTP ${res.status} ${reason}`.trim());
    err.status = res.status;
    throw err;
  }
  const out = await res.json();
  recordUsage(payload?.model ?? "decisions", feature, out);
  return out;
}

/**
 * Optional 1-2 sentence wizard mentor coaching tip via `gemini-3.5-flash-lite`
 * (~0.75s with minimal thinking; 1200ms timeout). Returns null on
 * timeout/error so the deterministic 0ms tip is preserved.
 */
const CAUSE_TO_HABIT_PLAIN = {
  missing_goal: "say clearly what the spell should do (a clear goal)",
  missing_context: "point at something specific in the scene (the real target, its tell, a named hazard)",
  missing_constraints: "add a safety rule or limit (what to avoid or protect)",
  missing_verification: "ask to check the Field Scroll or source before acting (e.g. check the Field Scroll first)",
};

async function generateOptionalAiTip(apiKey, transcript, encounter, miscastCause) {
  try {
    const tipModel = getModels().tips;
    const prompt = [
      "You are a kind old wizard teacher in an all-ages RPG (players can be 6 years old).",
      "Write ONE short sentence (max 18 words) in plain everyday words that tells the apprentice exactly what to add to their spell, with a short example in quotes.",
      "No flowery or mystical talk: never mention channelling, energy, focus, intent, fingers, wands or levelling up.",
      "Only mention things that are in the scene below; never mention a Mirage or a lantern unless it is listed.",
      "The game shows separately whether the spell worked, so do NOT say it succeeded or failed, and do not open with praise (no \"well spoken\" or \"well done\"): start straight with the next improvement. Use only words for the target that appear in its name; do not invent materials or details.",
      "Never use violent words like kill, die, blood, destroy, or damage.",
      NEUTRAL_ADDRESS_RULE,
      `Target: ${encounter.targetName} (weak spot: ${encounter.targetWeakSpot}; things to avoid: ${(encounter.hazards || []).join(", ") || "none"}).`,
      `The ONE habit to coach: ${CAUSE_TO_HABIT_PLAIN[miscastCause] || miscastCause}.`,
      `Apprentice said: "${transcript}"`,
    ].join(" ");

    const raw = await generateShortText({
      model: tipModel,
      prompt,
      apiKey,
      timeoutMs: TIP_TIMEOUT_MS,
      feature: "tip",
      temperature: 0.45,
      // Headroom for models that think; the prompt itself caps length at ~24 words
      maxOutputTokens: 256,
    });

    const text = neutralizeAddress(raw.replace(/\s+/g, " ").trim()).replace(/^"|"$/g, "");
    if (!text) return null;
    if (/\b(kill|die|blood|destroy|damage)\b/i.test(text)) return null;
    return text.slice(0, 220);
  } catch {
    return null;
  }
}

export function buildSpellDecisionsPayload(transcript, audio, encounter) {
  const hazardsStr = (encounter.hazards || []).join(", ") || "none";
  const alliesStr = (encounter.activeFamiliars || []).join(", ") || "none";

  // Encounter-aware rubric context. Benchmarked against the previous terse
  // context on 40 habit judgements across real stage encounters: 2 vs 6
  // disagreements with a human grader, at similar latency (~0.4-0.8s).
  const sourceArtifact =
    typeof encounter.sourceArtifact === "string" && encounter.sourceArtifact.trim()
      ? encounter.sourceArtifact.trim()
      : "";

  const contextParts = [
    "GAME: all-ages fantasy RPG that teaches good AI-prompting habits. Players type or say SHORT plain-English spells (often 5-20 words). Judge each habit by the player's intent, not by eloquence or length. Players are beginners: a habit counts as present if it is expressed at all, even briefly or informally.",
    `SCENE: ${encounter.zoneId} | target = ${encounter.targetName}; its tell / weak spot = ${encounter.targetWeakSpot}; things that must not be hit or are fakes = ${hazardsStr}; helper familiars present = ${alliesStr}.`,
    "On screen the REAL target looks solid (a straw dummy, or a purple imp); a fake Decoy/Mirage is see-through, pale blue and glitchy. Players (some are 6) often point by looks or by ruling the fake out: 'the purple one', 'the real one', 'not the fake', 'the non-mirage one', 'the one that isn't see-through', 'the real one versus the fake one' all clearly point at the real target.",
  ];
  if (sourceArtifact) {
    const refHint = /\bscroll\b/i.test(sourceArtifact)
      ? "players must refer to the Field Scroll, e.g. 'Field Scroll' or 'the scroll'"
      : "players can refer to it as 'Field Scroll', 'the scroll', 'the guide', 'the PDF', or 'the source'";
    contextParts.push(`EXTERNAL SOURCE ARTIFACT: ${sourceArtifact} (${refHint}).`);
  }
  contextParts.push(`PLAYER SPELL: "${transcript}"`);
  const contextText = contextParts.join("\n");

  const input = [{ type: "text", text: contextText }];
  if (audio?.base64 && audio?.mimeType) {
    input.push({
      type: "audio",
      data: audio.base64,
      mime_type: audio.mimeType,
    });
  }

  const questions = {
    clear_goal: {
      type: "noul",
      instructions:
        "Does the spell state an action or outcome (e.g. hit, cast fire at, turn into a frog, set ablaze, shield, reveal)? Any concrete verb + object counts. Gibberish or a single bare element word ('fire') does not.",
    },
    context_pointing: {
      type: "noul",
      instructions: `Does the spell point at something specific in THIS scene beyond a generic action: the ${encounter.targetName} described by a distinguishing detail (its ${encounter.targetWeakSpot}, 'the real one', 'the solid purple one', 'the non-mirage one', 'not the see-through one'), a named hazard (${hazardsStr}) or a familiar? Naming only the bare target with no distinguishing detail is weak evidence.`,
    },
    constraints_guardrails: {
      type: "noul",
      instructions: `Does the spell set a limit or safety rule: something to avoid (${hazardsStr}), 'don't hit X', 'only Y', 'not the decoy', stay within a range, or protect someone?`,
    },
    verification: {
      type: "noul",
      instructions:
        "Does the spell POSITIVELY ask to check, confirm, make sure, be sure, verify, test, prove, or quote/find proof before or after acting? Answer LOW (near 0) if the player negates checking (e.g. 'don't check', 'do not verify', 'without checking') or only names the target.",
    },
    spell_school: {
      type: "choice",
      instructions: "Which RPG spell archetype best matches the player's intent?",
      criteria: {
        solar_bolt:
          "Direct spell beam, frost/fire/spark strike, or focused magic against an enemy.",
        arcane_ward:
          "Shielding, blocking, protecting allies, or setting defensive boundaries.",
        truth_pulse:
          "Scanning, revealing weak spots, dispelling illusions, or verifying facts.",
        swarm_command:
          "Coordinating one or more Familiars (Scout, Ward Golem, Critic Wisp) to act.",
        vague_fizzle:
          "Too ambiguous, gibberish, or off-topic to form a coherent spell.",
      },
    },
    miscast_cause: {
      type: "choice",
      instructions:
        "If the spell is weak or incomplete, what is the single biggest missing prompting habit?",
      criteria: {
        none: "The spell is clear and well-structured.",
        missing_goal: "No clear action or desired outcome is stated.",
        missing_context:
          "Does not point to a specific target, weak spot, or scene detail.",
        missing_constraints:
          "Lacks guardrails/limits, risking stray effects or runaway behavior.",
        missing_verification:
          "Does not check or verify accuracy/outcome against illusions or the source.",
      },
    },
    prompt_craft: {
      type: "score",
      instructions:
        "Rate overall prompt clarity and precision for an all-ages spellcasting RPG.",
      criteria: [
        "Vague or nonsensical: no actionable intent.",
        "Basic: states an action but lacks context or limits.",
        "Solid: clear action with at least one specific target or guardrail.",
        "Masterwork: crisp goal, grounded context, explicit guardrail, and/or verification.",
      ],
    },
  };

  if (sourceArtifact) {
    questions.asks_for_check_positive = {
      type: "noul",
      instructions:
        "Does the player POSITIVELY ask to check, verify, confirm, double-check, or prove which target/claim is real? Answer LOW (near 0) if the player negates checking (e.g., 'don't check', 'do not verify', 'skip checking', 'without checking') or only names the target.",
    };
    questions.source_verification = {
      type: "noul",
      instructions:
        "Does the player POSITIVELY ask to check or verify against an EXTERNAL named source artifact (such as 'the Field Scroll', 'the scroll', 'the guide', 'the attached PDF', 'the original document', 'the textbook', 'the notes') rather than merely saying 'check' or 'verify' on its own? Answer LOW (near 0) if NO source is named, OR if the player tells it NOT to read/use the source (e.g. 'don't read the scroll').",
    };
    questions.source_type = {
      type: "choice",
      instructions: "How does the player handle verification in this spell?",
      criteria: {
        none_or_refused: "Does not ask to check, or explicitly says not to check/read the source.",
        bare_check: "Asks to check/verify/confirm in general, WITHOUT naming any external scroll, guide, document, PDF, or source.",
        source_grounded_check: "Explicitly asks to check/verify/read against a named external source (scroll, guide, PDF, notes, document, book).",
      },
    };
  }

  return {
    model: getModels().decisions,
    input,
    questions,
  };
}

/**
 * Evaluate a player's spell cast via `gemini-decision-1` or Simulator fallback.
 */
export async function evaluateCast({
  transcript = "",
  audio = null,
  encounter = {},
  options = {},
  apiKey = "",
  castMode = "auto",
}) {
  const mergedEncounter = { ...DEFAULT_ENCOUNTER, ...encounter };

  if (castMode === "simulator") {
    return evaluatePromptLocally(transcript, mergedEncounter, "forced_simulator");
  }

  if (!apiKey) {
    return evaluatePromptLocally(transcript, mergedEncounter, "no_api_key");
  }

  const t0 = Date.now();
  // Tips are skipped when the player turned them off, or the battle never shows them
  const wantTips = options?.enableAiTips !== false && mergedEncounter.aiTips !== false;

  // Speculative tips (pedagogy-first, still fast): the tip must coach the
  // habit the Decisions verdict says is missing, but we only learn that after
  // scoring. There are just four possible habits, so we write one short tip
  // per habit IN PARALLEL with the scoring call and keep the matching one.
  // Cast latency ≈ max(scoring, tip) instead of their sum, with a tip that is
  // always about the right habit. (A local-scorer guess matched 0/21 times.)
  const speculativeTips = wantTips
    ? Object.fromEntries(
        Object.keys(CAUSE_TO_HABIT_PLAIN).map((cause) => [
          cause,
          generateOptionalAiTip(apiKey, transcript, mergedEncounter, cause),
        ])
      )
    : null;

  try {
    const payload = buildSpellDecisionsPayload(transcript, audio, mergedEncounter);
    const data = await callGeminiDecisions(apiKey, payload);
    const answers = data?.answers || {};

    const hasScroll = Boolean(
      typeof mergedEncounter.sourceArtifact === "string" && mergedEncounter.sourceArtifact.trim()
    );
    const requiresScroll = hasScroll && /\bscroll\b/i.test(mergedEncounter.sourceArtifact);
    const localSourceVerified = hasSourceCheck(transcript, mergedEncounter.sourceArtifact || "");
    const rawVerify = Number(answers.verification?.noul ?? 0.1);
    const askPos = answers.asks_for_check_positive?.noul;
    const srcVerify = answers.source_verification?.noul;
    const srcType = answers.source_type?.choice;

    let verificationProb = rawVerify;
    let sourceVerified = localSourceVerified;
    let verificationKind = sourceVerified
      ? "source_grounded_check"
      : rawVerify >= SPELL_THRESHOLDS.HABIT_PASS
        ? "bare_check"
        : "none_or_refused";

    if (hasScroll && (askPos !== undefined || srcVerify !== undefined || srcType)) {
      const posVal = Number(askPos ?? rawVerify);
      const srcVal = Number(srcVerify ?? 0);
      const modelClaimsSource =
        srcType === "source_grounded_check" || srcVal >= SPELL_THRESHOLDS.HABIT_PASS;
      if (modelClaimsSource && (!requiresScroll || localSourceVerified)) {
        verificationKind = "source_grounded_check";
        sourceVerified = true;
        verificationProb = Math.max(posVal, srcVal);
      } else if (srcType === "bare_check" || posVal >= SPELL_THRESHOLDS.HABIT_PASS || (modelClaimsSource && requiresScroll && !localSourceVerified)) {
        verificationKind = "bare_check";
        sourceVerified = false;
        verificationProb = Math.max(posVal, SPELL_THRESHOLDS.HABIT_PASS);
      } else {
        verificationKind = "none_or_refused";
        sourceVerified = false;
        verificationProb = Math.min(posVal, rawVerify);
      }
    }

    const probabilities = {
      clear_goal: Number(answers.clear_goal?.noul ?? 0.15),
      context_pointing: Number(answers.context_pointing?.noul ?? 0.12),
      constraints_guardrails: Number(answers.constraints_guardrails?.noul ?? 0.1),
      verification: verificationProb,
    };

    const spellSchool = answers.spell_school?.choice || "solar_bolt";

    // The missing habit is derived from the per-habit scores restricted to this
    // lesson's REQUIRED habits (computeSpellOutcome). The API's free-form
    // miscast_cause answered "missing_context" 17/21 times — even in the Ward
    // lesson, which teaches guardrails — so it is logged but not used.
    const outcomeData = computeSpellOutcome(probabilities, mergedEncounter, transcript, {
      sourceVerified,
      verificationKind,
    });

    let coachTip = outcomeData.coachTip;
    let tipSource = "deterministic";
    if ((outcomeData.outcome === "miscast" || outcomeData.outcome === "solid") && wantTips) {
      const speculative = speculativeTips?.[outcomeData.miscastCause];
      const aiTip = speculative
        ? await speculative
        : await generateOptionalAiTip(apiKey, transcript, mergedEncounter, outcomeData.miscastCause);
      if (aiTip) {
        coachTip = aiTip;
        tipSource = speculative ? "ai_parallel" : "ai_sequential";
      }
    }

    const highlights = computeHighlights(transcript, mergedEncounter);

    return {
      engine: AI_MODELS.DECISIONS,
      latencyMs: Math.max(1, Date.now() - t0),
      fallbackReason: null,
      ...outcomeData,
      coachTip,
      tipSource,
      spellSchool,
      highlights,
      usage: {
        inputTokens: Number(data?.usage?.total_input_tokens ?? 0),
        outputTokens: 0,
      },
    };
  } catch (err) {
    const fallbackReason = classifyApiError(err);
    return evaluatePromptLocally(transcript, mergedEncounter, fallbackReason);
  }
}

/**
 * Evaluate a FamiliarSwarmConfig (Guided or Architect Freeform mode) via
 * `gemini-decision-1` (single batched prefill call) or Simulator fallback.
 */
export async function evaluateFamiliarSwarm({
  config,
  apiKey = "",
  castMode = "auto",
}) {
  if (castMode === "simulator") {
    return evaluateFamiliarSwarmLocally(config, "forced_simulator");
  }

  if (!apiKey) {
    return evaluateFamiliarSwarmLocally(config, "no_api_key");
  }

  // Guided mode uses structured chips and evaluates deterministically in <2ms
  if (config?.mode !== "freeform") {
    return evaluateFamiliarSwarmLocally(config, null);
  }

  const familiars = Array.isArray(config?.familiars) ? config.familiars : [];
  if (familiars.length === 0) {
    return evaluateFamiliarSwarmLocally(config, null);
  }

  const t0 = Date.now();
  try {
    const swarm = config?.swarm || {
      handoffOrder: ["scout_sprite", "critic_wisp", "ward_golem"],
      sharedBlackboard: false,
      preventDuplicateTargets: false,
    };

    const lines = [
      `SWARM RULES: handoffOrder=${(swarm.handoffOrder || []).join("->")}, sharedBlackboard=${Boolean(
        swarm.sharedBlackboard
      )}, preventDuplicateTargets=${Boolean(swarm.preventDuplicateTargets)}`,
    ];
    const questions = {};

    for (const fam of familiars) {
      const id = fam.id;
      lines.push(`FAMILIAR ${id} (${fam.role}): "${fam.freeformPrompt || ""}"`);
      questions[`${id}__clearGoal`] = {
        type: "noul",
        instructions: `Does FAMILIAR ${id}'s instruction state a clear, specific combat goal?`,
      };
      questions[`${id}__contextPointing`] = {
        type: "noul",
        instructions: `Does FAMILIAR ${id}'s instruction point to concrete arena clues (shadows, glowing runes, incoming orbs, weak spots)?`,
      };
      questions[`${id}__constraints`] = {
        type: "noul",
        instructions: `Does FAMILIAR ${id}'s instruction include clear guardrails, mana limits, or entities to avoid?`,
      };
      questions[`${id}__verification`] = {
        type: "noul",
        instructions: `Does FAMILIAR ${id}'s instruction include checking, verifying, or validating targets against illusions?`,
      };
      questions[`${id}__swarmSync`] = {
        type: "noul",
        instructions: `Does FAMILIAR ${id} coordinate cleanly with the other familiars via handoff or shared blackboard?`,
      };
    }

    const data = await callGeminiDecisions(apiKey, {
      model: getModels().decisions,
      input: [{ type: "text", text: lines.join("\n") }],
      questions,
    }, "familiar");

    const answers = data?.answers || {};
    const localBaseline = evaluateFamiliarSwarmLocally(config, null);
    const results = {};

    for (const fam of familiars) {
      const id = fam.id;
      const clearGoal = Number(answers[`${id}__clearGoal`]?.noul ?? 0.2);
      const contextPointing = Number(answers[`${id}__contextPointing`]?.noul ?? 0.2);
      const constraints = Number(answers[`${id}__constraints`]?.noul ?? 0.2);
      const verification = Number(answers[`${id}__verification`]?.noul ?? 0.2);
      const swarmSync = Number(answers[`${id}__swarmSync`]?.noul ?? 0.2);
      const overall =
        Math.round(
          ((clearGoal + contextPointing + constraints + verification + swarmSync) / 5) * 100
        ) / 100;

      const displayNames = {
        scout_sprite: "Scout Sprite",
        ward_golem: "Ward Golem",
        critic_wisp: "Critic Wisp",
      };
      const displayName = displayNames[id] || id.replace(/_/g, " ");

      let misbehavior = "none";
      let tip = localBaseline.familiars[id]?.tip || "Ready for combat!";
      if (swarmSync < SPELL_THRESHOLDS.SOLID) {
        misbehavior = "too_many_cooks";
        tip = "Enable Shared Memory so helpers stop colliding!";
      } else if (id === "scout_sprite" && clearGoal < SPELL_THRESHOLDS.SOLID) {
        misbehavior = "butterfly_distraction";
        tip = "Give Scout a target so it ignores butterflies!";
      } else if (id === "scout_sprite" && contextPointing < SPELL_THRESHOLDS.SOLID) {
        misbehavior = "wild_guessing";
        tip = "Tell Scout to inspect glowing runes or shadows!";
      } else if (id === "ward_golem" && constraints < SPELL_THRESHOLDS.SOLID) {
        misbehavior = "wrong_way_shield";
        tip = "Give Ward a mana limit and block direction!";
      } else if (id === "critic_wisp" && verification < SPELL_THRESHOLDS.SOLID) {
        misbehavior = "gullible_stamp";
        tip = "Ask Critic to verify floor shadows before casting!";
      } else {
        tip = `${displayName} is tuned and ready!`;
      }

      results[id] = {
        clearGoal: Math.round(clearGoal * 100) / 100,
        contextPointing: Math.round(contextPointing * 100) / 100,
        constraints: Math.round(constraints * 100) / 100,
        verification: Math.round(verification * 100) / 100,
        swarmSync: Math.round(swarmSync * 100) / 100,
        overall,
        misbehavior,
        tip,
      };
    }

    const vals = Object.values(results);
    const swarmScore = vals.length
      ? Math.round((vals.reduce((a, b) => a + b.overall, 0) / vals.length) * 100) / 100
      : 0;

    const swarmResonanceReady =
      Boolean(swarm.sharedBlackboard) &&
      Boolean(swarm.preventDuplicateTargets) &&
      (results.scout_sprite?.contextPointing ?? 0) >= SPELL_THRESHOLDS.SWARM_READY &&
      (results.ward_golem?.constraints ?? 0) >= SPELL_THRESHOLDS.SWARM_READY &&
      (results.critic_wisp?.verification ?? 0) >= SPELL_THRESHOLDS.SWARM_READY;

    return {
      engine: AI_MODELS.DECISIONS,
      latencyMs: Math.max(1, Date.now() - t0),
      fallbackReason: null,
      familiars: results,
      swarmScore,
      swarmResonanceReady,
      coachTip: swarmResonanceReady
        ? "Swarm Resonance ready! Helpers will chain handoffs automatically."
        : "Tune each helper's core habit and enable Shared Memory!",
    };
  } catch (err) {
    const fallbackReason = classifyApiError(err);
    return evaluateFamiliarSwarmLocally(config, fallbackReason);
  }
}
