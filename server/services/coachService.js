/**
 * Plain-English after-zone coaching service (`gemini-3.8-flash` primary ~2.4s,
 * `gemini-3.5-flash-lite` fallback ~1s — both overridable via env, deterministic everyday-English template if offline/no key).
 *
 * Security hygiene: NEVER log apiKey, request headers, or raw error objects.
 */

import { getModels } from "../config/models.js";
import { generateShortText, neutralizeAddress, NEUTRAL_ADDRESS_RULE } from "./geminiText.js";

const COACH_TIMEOUT_MS = 8000; // ~3s typical (gemini-3.8-flash, low thinking); prefetched when the zone ends
const COACH_FALLBACK_RESERVE_MS = 1500;

const PLAIN_HABIT_LABELS = {
  clear_goal: {
    strength: "Clear Action Ideas",
    growth: "Name Your Main Action",
    praise: "You gave clear, direct instructions so your spells knew exactly what to do.",
    tip: "Next zone, keep starting with a simple action word so your magic stays sharp.",
  },
  context_pointing: {
    strength: "Sharp Eye for Clues",
    growth: "Point to Specific Clues",
    praise: "You spotted the right targets and details in the room instead of guessing.",
    tip: "Next zone, try naming the exact target or glowing weak spot you want to hit.",
  },
  constraints_guardrails: {
    strength: "Smart Safety Rules",
    growth: "Add Safety Rules",
    praise: "You set helpful boundaries so your magic stayed safe and focused.",
    tip: "Next zone, add one quick rule like 'avoid the lanterns' or 'keep the ring moving with me'.",
  },
  verification: {
    strength: "Careful Fact-Checker",
    growth: "Check Against a Real Source",
    praise: "You asked for proof from the real source before acting, catching sneaky fakes early.",
    tip: "Next time, point straight to a real source — like 'check the Field Scroll first' — and then check it yourself.",
  },
};

const HABIT_KEYS = ["clear_goal", "context_pointing", "constraints_guardrails", "verification"];
const HABIT_PASS = 0.65;

/**
 * Recency-weighted habit stats. Later spells count more (the review should
 * reflect where the player ENDED the level), and a habit shown in either of
 * the last two spells counts as "shown recently", so it is never picked as the
 * growth area. (The old plain average told a player who nailed guardrails in
 * their final spell to go practise guardrails.)
 */
export function computeHabitStats(castHistory) {
  const sums = { clear_goal: 0, context_pointing: 0, constraints_guardrails: 0, verification: 0 };
  const weights = { clear_goal: 0, context_pointing: 0, constraints_guardrails: 0, verification: 0 };
  const entries = castHistory.filter((e) => e?.habits && typeof e.habits === "object");

  entries.forEach((entry, i) => {
    const w = i + 1; // linear recency weight
    for (const key of HABIT_KEYS) {
      const val = Number(entry.habits[key]);
      if (Number.isFinite(val)) {
        sums[key] += val * w;
        weights[key] += w;
      }
    }
  });

  const avg = Object.fromEntries(
    HABIT_KEYS.map((k) => [k, weights[k] > 0 ? sums[k] / weights[k] : 0.5])
  );
  const shownRecently = HABIT_KEYS.filter((k) =>
    entries.slice(-2).some((e) => Number(e.habits[k]) >= HABIT_PASS)
  );

  const bestHabit = [...HABIT_KEYS].sort((a, b) => avg[b] - avg[a])[0];
  const growthPool = HABIT_KEYS.filter((k) => k !== bestHabit && !shownRecently.includes(k));
  const pool = growthPool.length > 0 ? growthPool : HABIT_KEYS.filter((k) => k !== bestHabit);
  const growthHabit = pool.sort((a, b) => avg[a] - avg[b])[0];

  return { bestHabit, growthHabit, shownRecently, allShown: growthPool.length === 0 && shownRecently.length === HABIT_KEYS.length };
}

function buildDeterministicZoneReview(zoneName, castHistory, latencyMs) {
  const { bestHabit, growthHabit } = computeHabitStats(castHistory);
  const bestMeta = PLAIN_HABIT_LABELS[bestHabit] || PLAIN_HABIT_LABELS.clear_goal;
  const growthMeta = PLAIN_HABIT_LABELS[growthHabit] || PLAIN_HABIT_LABELS.constraints_guardrails;

  const totalCasts = castHistory.length;
  const critCount = castHistory.filter((c) => c?.outcome === "critical").length;

  const praise =
    totalCasts > 0 && critCount > 0
      ? `Splendid work clearing ${zoneName} with ${critCount} standout spell${critCount === 1 ? "" : "s"}! ${bestMeta.praise}`
      : `Well done clearing ${zoneName}! ${bestMeta.praise}`;

  const nextTip = growthMeta.tip;
  const spokenSummary = `Well done in ${zoneName}! ${bestMeta.strength} really shone through. Next, try to ${growthMeta.growth.toLowerCase()} for even stronger magic!`;

  return {
    engine: "simulator",
    praise,
    nextTip,
    strengthTag: bestMeta.strength,
    growthTag: growthMeta.growth,
    spokenSummary,
    latencyMs,
  };
}

function cleanText(val, maxLen) {
  if (typeof val !== "string") return "";
  const trimmed = neutralizeAddress(val.replace(/\s+/g, " ").trim());
  if (!trimmed || /\b(kill|die|blood|destroy|damage)\b/i.test(trimmed)) return "";
  return trimmed.slice(0, maxLen);
}

function parseJsonObject(rawText) {
  if (typeof rawText !== "string") return null;
  const trimmed = rawText.trim();
  try {
    return JSON.parse(trimmed);
  } catch {
    const match = /\{[\s\S]*\}/.exec(trimmed);
    if (!match) return null;
    try {
      return JSON.parse(match[0]);
    } catch {
      return null;
    }
  }
}

async function callGeminiCoachModel(model, prompt, apiKey, timeoutMs) {
  const text = await generateShortText({
    model,
    prompt,
    apiKey,
    timeoutMs,
    json: true,
    temperature: 0.45,
    maxOutputTokens: 1024,
    feature: "zone-coach",
  });
  const parsed = parseJsonObject(text);
  if (!parsed || typeof parsed !== "object") {
    throw new Error("Coach response was not valid JSON");
  }
  return parsed;
}

/** The exact zone-review prompt (exported for evaluation scripts and tests). */
export function buildZoneCoachPrompt(zoneId, safeZoneName, safeHistory) {
  const { bestHabit, growthHabit, shownRecently, allShown } = computeHabitStats(safeHistory);
  const short = { clear_goal: "goal", context_pointing: "context", constraints_guardrails: "safety rule", verification: "check" };
  const castLines = safeHistory
    .map((c, i) => {
      const shown = c?.habits
        ? HABIT_KEYS.filter((k) => Number(c.habits[k]) >= HABIT_PASS).map((k) => short[k])
        : [];
      return `${i + 1}. "${String(c?.transcript || "").slice(0, 120)}" -> ${String(c?.outcome || "solid")}${shown.length ? ` (showed: ${shown.join(", ")})` : ""}`;
    })
    .join("\n");
  const recentPlain = shownRecently.map((k) => PLAIN_HABIT_LABELS[k]?.strength).filter(Boolean);

  return [
    "You are a warm, encouraging elderly British fantasy wizard mentor (Gandalf/Dumbledore warmth) coaching a student or non-technical player who just finished a game zone.",
    "STRICT STYLE RULES:",
    "- Use simple, friendly, everyday English suitable for schools and all ages.",
    "- NEVER use technical AI jargon (no 'prompt engineering', 'LLM', 'tokens', 'hallucination', 'guardrail parameters', 'system prompt').",
    `- ${NEUTRAL_ADDRESS_RULE}`,
    "- Never use violent words (no kill, die, blood, destroy, damage).",
    `- Completed zone: ${safeZoneName} (Zone ${zoneId}).`,
    `- Strongest habit signal: ${PLAIN_HABIT_LABELS[bestHabit]?.strength || "Clear Action Ideas"}.`,
    allShown
      ? `- They used ALL FOUR habits by the end of the level. Next area: make all four a routine in EVERY spell, not just the final one — especially "${PLAIN_HABIT_LABELS[growthHabit]?.growth}", which they skipped most often earlier.`
      : `- Best next area to practice: ${PLAIN_HABIT_LABELS[growthHabit]?.growth || "Add Safety Rules"}.`,
    !allShown && recentPlain.length ? `- Already shown in their latest spells (do NOT suggest these as the next area): ${recentPlain.join(", ")}.` : "",
    "WHAT THE HABITS MEAN: spells are instructions to magic, just like instructions to an AI helper. Goal = say what you want done. Context = point at the specific thing (the real target, its tell, a named hazard). Safety rule = say what to avoid or protect. Check = ask for proof from a REAL source (like the Field Scroll, textbook, notes, or PDF), then open it yourself — asking AI 'are you sure?' without a source isn't checking.",
    "In praise, mention how they improved over the level if they did (compare an early spell with a later one).",
    castLines ? `Player's spells in order (earliest first):\n${castLines}` : "Player completed the zone exercises.",
    "Return ONLY valid JSON with these exact 5 string keys:",
    '- "praise": 1-2 warm sentences praising what the player did well (mentioning their actual spells if shown).',
    '- "nextTip": 1-2 simple everyday-English sentences giving one easy habit to try next, INCLUDING one short example phrase in quotes they could add to their next spell (e.g. \'...check the Field Scroll first\').',
    '- "strengthTag": 2-4 word plain-English badge of what they excelled at.',
    '- "growthTag": 2-4 word plain-English badge of what to try next.',
    '- "spokenSummary": 1-2 short spoken wizard sentences (MAX 28 words total) summarizing praise + next tip.',
  ].join("\n");
}

/**
 * Analyzes a player's completed zone casts in warm, everyday English for schools & non-technical players.
 * @param {{ zoneId?: number, zoneName?: string, castHistory?: Array<any>, apiKey?: string }} params
 */
export async function generateZoneCoachReview({
  zoneId = 1,
  zoneName = "this zone",
  castHistory = [],
  apiKey = "",
}) {
  const startedAt = Date.now();
  const safeZoneName =
    typeof zoneName === "string" && zoneName.trim() ? zoneName.trim().slice(0, 60) : `Zone ${zoneId}`;
  const safeHistory = Array.isArray(castHistory) ? castHistory.slice(-12) : [];

  if (!apiKey) {
    return buildDeterministicZoneReview(safeZoneName, safeHistory, Date.now() - startedAt);
  }

  const prompt = buildZoneCoachPrompt(zoneId, safeZoneName, safeHistory);

  const modelsToTry = [
    getModels().coach,
    getModels().coachFallback,
  ].filter((m, idx, arr) => Boolean(m) && arr.indexOf(m) === idx);

  for (const [idx, model] of modelsToTry.entries()) {
    const remainingMs = COACH_TIMEOUT_MS - (Date.now() - startedAt);
    if (remainingMs <= 500) break;
    // Keep time in reserve so a slow primary can't starve the (fast) fallback model
    const isLast = idx === modelsToTry.length - 1;
    const budgetMs = isLast ? remainingMs : Math.max(500, remainingMs - COACH_FALLBACK_RESERVE_MS);

    try {
      const raw = await callGeminiCoachModel(model, prompt, apiKey, budgetMs);
      const fallback = buildDeterministicZoneReview(safeZoneName, safeHistory, 0);

      const praise = cleanText(raw.praise, 240) || fallback.praise;
      const nextTip = cleanText(raw.nextTip, 240) || fallback.nextTip;
      const strengthTag = cleanText(raw.strengthTag, 40) || fallback.strengthTag;
      const growthTag = cleanText(raw.growthTag, 40) || fallback.growthTag;
      const spokenSummary = cleanText(raw.spokenSummary, 220) || fallback.spokenSummary;

      return {
        engine: model,
        praise,
        nextTip,
        strengthTag,
        growthTag,
        spokenSummary,
        latencyMs: Date.now() - startedAt,
      };
    } catch {
      // Fall through to next model or deterministic fallback
    }
  }

  return buildDeterministicZoneReview(safeZoneName, safeHistory, Date.now() - startedAt);
}
