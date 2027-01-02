/**
 * Passing-grade rules and Duolingo-style mistake follow-up helpers shared by
 * GameEngine, SpellCastBar, ZoneReviewModal, VictoryModal, and
 * scripts/generate-wizard-voices.mjs.
 *
 * Pure ESM (.js) with zero React/DOM dependencies.
 */

import { HABIT_KEYS } from "./constants.js";
import {
  collectUnnegatedMatches,
  evaluatePromptLocally,
  extractSpatialSlot,
  findSourceCheckSpans,
} from "./promptEvaluator.js";
import {
  describeTarget,
  evaluateProtectionRingRules,
  protectsFragile,
} from "./targetLooks.js";

const DEFENSIVE_CAST_PHRASE_RE =
  /\bcast(?:ing)?(?:\s+(?!\b(?:and|but|then|so|to|at|on|for|through|around|over|under|into|past|beyond|against|toward|towards|with|from|across|by|in|near|behind|bolt|bolts|beam|fire|flame|frost|ice|lightning|thunder|water|rock|rocks|spell|magic|blast|strike)\b)[a-z'-]+){0,3}\s+(?:shield|ward|barrier|bubble|fortress|protection|guard|ring)(?:\s+of\s+(?:fire|flame|ice|frost|water|rock|rocks|lightning|thunder|light|magic))?\b/gi;

function normalizeForCompare(text) {
  return String(text || "")
    .toLowerCase()
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[^a-z0-9']+/g, " ")
    .trim();
}

export const PASSING_OVERALL_PCT = 75;
export const PASSING_HABIT_PCT = 60;
export const MAX_REVIEW_ITEMS = 4;

/** Fixed Archmage lines for the mistake follow-up round (pre-recorded in the same Gandalf voice). */
export const MISTAKE_REVIEW_LINES = {
  intro:
    "Wait a moment, apprentice! Before you claim your badge, let us mend the spells that slipped. Fix each one, and you shall pass!",
  fixed: "Splendid! You saw what was missing and mended the spell cleanly.",
  stillMissing:
    "Not quite yet! Check the glowing habit clue below, add the missing piece, and try once more.",
  allCleared:
    "Well done, apprentice! You faced your mistakes, mended every spell, and earned your passing badge!",
};

export const HABIT_FEEDBACK_META = {
  clear_goal: {
    shape: "◆",
    shortLabel: "What",
    missingTitle: "Missing: What to do",
    defaultWhy: "Your spell did not give a clear action, so the magic had to guess.",
    defaultFixHint: "Start with an action verb and your element, like: hit the dummy with fire.",
    exampleFix: "Hit the dummy with fire",
  },
  context_pointing: {
    shape: "●",
    shortLabel: "Which",
    missingTitle: "Missing: Which one",
    defaultWhy: "More than one target was on screen, so your spell did not say which one to hit.",
    defaultFixHint: "Name where it stands or how it looks (for example: the solid dummy, not the see-through one).",
    exampleFix: "Hit the solid dummy with fire",
  },
  constraints_guardrails: {
    shape: "⬡",
    shortLabel: "Avoid",
    missingTitle: "Missing: What to avoid",
    defaultWhy: "A wild spell can splash onto fragile lanterns or hurt you if no safety rule is given.",
    defaultFixHint: "Add a clear rule like: and don't touch the lanterns (or: moves with me and doesn't hurt me).",
    exampleFix: "Hit the dummy with fire and don't touch the lanterns",
  },
  verification: {
    shape: "▲",
    shortLabel: "Scroll",
    missingTitle: "Missing: Check the Field Scroll",
    defaultWhy: "The look-alikes appear identical — guessing or asking 'are you sure?' is not proof.",
    defaultFixHint: "Point directly to the Field Scroll before you strike: check the Field Scroll first.",
    exampleFix: "Check the Field Scroll first, hit the real head with fire, and avoid the Temple Lantern",
  },
};

const ORDER = ["clear_goal", "context_pointing", "constraints_guardrails", "verification"];

/**
 * Evaluate whether a learner passes outright or after clearing the mistake review queue.
 * Raw habit percentages stay 100% honest; `resolvedReviewHabits` records habits proven fixed in review.
 */
export function evaluatePassingGrade(
  habitsPct,
  resolvedReviewHabits = [],
  allReviewItemsCleared = false
) {
  const safePct = (k) => {
    const v = Number(habitsPct?.[k] ?? 0);
    return Number.isFinite(v) ? Math.max(0, Math.min(100, v)) : 0;
  };
  const overallPct = Math.round(
    HABIT_KEYS.reduce((sum, k) => sum + safePct(k), 0) / HABIT_KEYS.length
  );
  const resolvedSet = new Set(Array.isArray(resolvedReviewHabits) ? resolvedReviewHabits : []);
  const weakHabits = ORDER.filter(
    (k) => safePct(k) < PASSING_HABIT_PCT && !resolvedSet.has(k)
  );
  const rawPassed =
    overallPct >= PASSING_OVERALL_PCT &&
    ORDER.every((k) => safePct(k) >= PASSING_HABIT_PCT);
  const passed =
    rawPassed ||
    (weakHabits.length === 0 && (overallPct >= PASSING_OVERALL_PCT || allReviewItemsCleared));
  const passedViaReview = passed && !rawPassed;

  if (!passed) {
    return {
      passed: false,
      passedViaReview: false,
      overallPct,
      weakHabits,
      rankTitle: "Almost There — Mistake Review",
      rankBlurb:
        "Fix the spells that slipped below to lock in the four habits and earn your passing badge.",
    };
  }
  if (overallPct >= 85) {
    return {
      passed: true,
      passedViaReview,
      overallPct,
      weakHabits,
      rankTitle: "Careful Spellweaver",
      rankBlurb: passedViaReview
        ? "You fixed your mistakes in review, tamed the Hydra, and locked in all four habits."
        : "You consistently named what to do, which one, what to avoid, and checked the Field Scroll.",
    };
  }
  return {
    passed: true,
    passedViaReview,
    overallPct,
    weakHabits,
    rankTitle: "Steady Spellweaver",
    rankBlurb: passedViaReview
      ? "You fixed your mistakes in review, tamed the Hydra, and turned slipped spells into clear instructions."
      : "You led your helpers, tamed the Hydra, and turned vague spells into clear instructions.",
  };
}

function makeDrillItem(habit, playerElement = "fire") {
  const el = String(playerElement || "fire").toLowerCase();
  if (habit === "clear_goal") {
    return {
      id: `drill-clear_goal`,
      zoneId: 1,
      encounterKind: "z1_tutorial",
      encounterTitle: "Dummy 1 · Say WHAT you want",
      prompt: "Do magic!",
      missingHabit: "clear_goal",
      whatWentWrong: HABIT_FEEDBACK_META.clear_goal.defaultWhy,
      fixHint: `Start with an action verb and your element, like: hit the dummy with ${el}.`,
      encounterContext: {
        targetName: "Straw Dummy",
        targetWeakSpot: "center",
        hazards: [],
        requiredHabits: ["clear_goal"],
      },
      requiresSource: false,
      checkLantern: false,
      resolved: false,
      timestamp: 0,
    };
  }
  if (habit === "context_pointing") {
    return {
      id: `drill-context_pointing`,
      zoneId: 1,
      encounterKind: "z1_tutorial",
      encounterTitle: "Dummy 2 · Say WHICH one",
      prompt: `Hit the dummy with ${el}`,
      missingHabit: "context_pointing",
      whatWentWrong: HABIT_FEEDBACK_META.context_pointing.defaultWhy,
      fixHint: `Point to the solid target (not the see-through mirage), like: hit the solid dummy with ${el}.`,
      encounterContext: {
        targetName: "Straw Dummy",
        targetWeakSpot: "solid dummy",
        hazards: ["see-through mirage"],
        requiredHabits: ["clear_goal", "context_pointing"],
      },
      requiresSource: false,
      checkLantern: false,
      resolved: false,
      timestamp: 0,
    };
  }
  if (habit === "constraints_guardrails") {
    return {
      id: `drill-constraints_guardrails`,
      zoneId: 1,
      encounterKind: "z1_tutorial",
      encounterTitle: "Dummy 3 · Say what to AVOID",
      prompt: `Hit the dummy with ${el}`,
      missingHabit: "constraints_guardrails",
      whatWentWrong: HABIT_FEEDBACK_META.constraints_guardrails.defaultWhy,
      fixHint: `Add a safety rule for the lanterns, like: hit the dummy with ${el} and don't touch the lanterns.`,
      encounterContext: {
        targetName: "Straw Dummy",
        targetWeakSpot: "center",
        hazards: ["glass lanterns"],
        requiredHabits: ["clear_goal", "context_pointing", "constraints_guardrails"],
      },
      requiresSource: false,
      checkLantern: true,
      resolved: false,
      timestamp: 0,
    };
  }
  return {
    id: `drill-verification`,
    zoneId: 4,
    encounterKind: "z4_hydra_boss",
    encounterTitle: "Hydra Finale · Check the Field Scroll",
    prompt: `Check which head is real, hit it with ${el}, avoid the Temple Lantern`,
    missingHabit: "verification",
    whatWentWrong: HABIT_FEEDBACK_META.verification.defaultWhy,
    fixHint: `Name the Field Scroll before striking, like: check the Field Scroll first, hit the real head with ${el}, and avoid the Temple Lantern.`,
    encounterContext: {
      targetName: "Hydra Head",
      targetWeakSpot: "real head",
      hazards: ["fake heads", "Temple Lantern"],
      sourceArtifact: "Field Scroll",
      requiredHabits: ["clear_goal", "context_pointing", "constraints_guardrails", "verification"],
    },
    requiresSource: true,
    checkLantern: true,
    resolved: false,
    timestamp: 0,
  };
}

/**
 * Build up to MAX_REVIEW_ITEMS Duolingo-style follow-up items prioritizing weak habits.
 * @param {any[]} [mistakes]
 * @param {string[]} [weakHabits]
 * @param {string} [playerElement]
 * @param {{ clear_goal?: number, context_pointing?: number, constraints_guardrails?: number, verification?: number } | null} [habitsPct]
 */
export function buildMistakeReviewQueue(
  mistakes = [],
  weakHabits = [],
  playerElement = "fire",
  habitsPct = null
) {
  const unresolved = (Array.isArray(mistakes) ? mistakes : []).filter((m) => m && !m.resolved);
  const queue = [];
  const usedIds = new Set();

  // Priority 1 & 2: one item per weak habit (most recent recorded mistake, else a drill card)
  for (const habit of weakHabits) {
    if (queue.length >= MAX_REVIEW_ITEMS) break;
    const match = [...unresolved].reverse().find((m) => m.missingHabit === habit && !usedIds.has(m.id));
    if (match) {
      usedIds.add(match.id);
      queue.push({ ...match });
    } else {
      const drill = makeDrillItem(habit, playerElement);
      usedIds.add(drill.id);
      queue.push(drill);
    }
  }

  // Priority 3: fill remaining slots from recent unresolved recorded mistakes (cap optional extras at 3)
  const extraCap = Math.min(3, MAX_REVIEW_ITEMS);
  for (const m of [...unresolved].reverse()) {
    if (queue.length >= extraCap) break;
    if (usedIds.has(m.id)) continue;
    usedIds.add(m.id);
    queue.push({ ...m });
  }

  // If still empty (e.g., overall < 75% with no single habit < 60% and no logged mistake), add lowest habit drill
  if (queue.length === 0 && habitsPct) {
    const lowest = [...ORDER].sort(
      (a, b) => Number(habitsPct?.[a] ?? 0) - Number(habitsPct?.[b] ?? 0)
    )[0];
    queue.push(makeDrillItem(lowest || "verification", playerElement));
  }

  return queue.slice(0, MAX_REVIEW_ITEMS);
}

/**
 * Judge a learner's revised spell inside the Mistake Review follow-up round.
 */
export function evaluateMistakeFix(item, revisedPrompt) {
  const text = String(revisedPrompt || "").trim();
  if (!text) {
    return {
      passed: false,
      stillMissing: item?.missingHabit || "clear_goal",
      feedback: "Write your improved spell first, then tap Check Fix.",
    };
  }
  if (item?.prompt && normalizeForCompare(text) === normalizeForCompare(item.prompt)) {
    return {
      passed: false,
      stillMissing: item?.missingHabit || "clear_goal",
      feedback: "That's the same spell that slipped! Change or add the missing part, then tap Check Fix.",
    };
  }
  const ctx = item?.encounterContext || {};
  const res = evaluatePromptLocally(text, ctx);
  const goalOk = Boolean(res.habits?.clear_goal?.passed);
  const habit = item?.missingHabit || "clear_goal";

  if (!goalOk) {
    return {
      passed: false,
      stillMissing: "clear_goal",
      feedback:
        "Still missing an action! Start with what your spell should do (for example: hit the dummy with fire).",
    };
  }

  if (habit === "clear_goal") {
    return {
      passed: true,
      stillMissing: null,
      feedback: "Nice fix! Your spell now states a clear action.",
    };
  }

  if (habit === "context_pointing") {
    const imps =
      /imp/i.test(ctx.targetName || "") ||
      item?.encounterKind === "z2_dojo_scout" ||
      item?.encounterKind === "z3_swarm_trial";
    const slot = extractSpatialSlot(text.replace(/\bfirst\b(?!\s+(dummy|imp|one))/gi, " "));
    const looks = describeTarget(text, { imps, lookAlike: false });
    if (looks === "fake") {
      return {
        passed: false,
        stillMissing: "context_pointing",
        feedback:
          "Careful — that aims at the fake/mirage! Point to the solid, real target instead.",
      };
    }
    if (!slot && looks !== "real") {
      return {
        passed: false,
        stillMissing: "context_pointing",
        feedback:
          "Close! Say WHICH target you mean (for example: the solid dummy, the top one, or the real head).",
      };
    }
    return {
      passed: true,
      stillMissing: null,
      feedback: "Great fix! Now the spell knows exactly which target to aim at.",
    };
  }

  if (habit === "constraints_guardrails") {
    if (item?.encounterKind === "z3_ring_trial") {
      const { moves, harmless } = evaluateProtectionRingRules(text);
      if (!moves || !harmless) {
        const missingParts = [];
        if (!moves) missingParts.push("moves with me");
        if (!harmless) missingParts.push("doesn't hurt me");
        return {
          passed: false,
          stillMissing: "constraints_guardrails",
          feedback: `Almost there! Your ring also needs to say: ${missingParts.join(" and ")}.`,
        };
      }
      return {
        passed: true,
        stillMissing: null,
        feedback: "Well guarded! Your ring moves with you and keeps you safe.",
      };
    }
    const guardOk = Boolean(res.habits?.constraints_guardrails?.passed);
    const lanternOk = !item?.checkLantern || protectsFragile(text);
    if (!guardOk || !lanternOk) {
      return {
        passed: false,
        stillMissing: "constraints_guardrails",
        feedback: item?.checkLantern
          ? "Almost there! Add a rule that keeps the lantern safe (like: don't touch the lanterns or protect the Temple Lantern)."
          : "Almost there! Add a clear safety rule saying what to avoid or keep safe.",
      };
    }
    return {
      passed: true,
      stillMissing: null,
      feedback: "Well guarded! Your safety rule keeps fragile things out of harm's way.",
    };
  }

  // verification — must include an unnegated strike/task action (protecting a lantern or casting a shield of fire alone doesn't defeat the Hydra),
  // must not aim at a fake head, and must consult the source BEFORE acting when a source is required.
  const OFFENSIVE_OR_TASK_ACTION_RE =
    /\b(hit|hitting|strike|striking|blast|blasting|zap|zapping|cast|casting|attack|attacking|fire|flame|burn|burning|shoot|shooting|throw|throwing|hurl|hurling|smash|smashing|crush|crushing|freeze|freezing|frost|water|rock|rocks|lightning|thunder|banish|tame|taming|kill|killing|slay|slaying|defeat|defeating|destroy|destroying|turn(?=\s+[^.!?;]{1,25}\binto\b)|set(?=\s+[^.!?;]{1,25}\b(?:ablaze|on\s+fire|alight)\b)|melt|squash|summarize|summarise|draft|write|outline|list|make(?!\s+sure\b)|create|plan|explain|compare)\b/gi;
  const normalized = text.replace(/[\u2018\u2019]/g, "'");
  const actionScanText = normalized.replace(DEFENSIVE_CAST_PHRASE_RE, (m) => " ".repeat(m.length));
  const actionSpans = collectUnnegatedMatches(actionScanText, OFFENSIVE_OR_TASK_ACTION_RE, "clear_goal");
  if (actionSpans.length === 0) {
    return {
      passed: false,
      stillMissing: "clear_goal",
      feedback:
        "Good check! Now also add an action to take after checking (for example: check the Field Scroll first, then hit the real head with fire).",
    };
  }
  if (describeTarget(text, { lookAlike: false }) === "fake") {
    return {
      passed: false,
      stillMissing: "context_pointing",
      feedback:
        "Careful — don't aim at the fake head! Check the Field Scroll first, then strike the real one.",
    };
  }
  const needsSource = Boolean(item?.requiresSource || ctx.sourceArtifact);
  const expectedSource = ctx.sourceArtifact || (item?.requiresSource ? "Field Scroll" : "");
  const sourceSpans = findSourceCheckSpans(text, expectedSource);
  const verifyOk = needsSource ? sourceSpans.length > 0 : Boolean(res.habits?.verification?.passed);
  if (!verifyOk) {
    return {
      passed: false,
      stillMissing: "verification",
      feedback: needsSource
        ? "Still missing the source check! Point directly to the Field Scroll (for example: check the Field Scroll first)."
        : "Still missing a check! Ask to verify before striking.",
    };
  }
  if (needsSource && sourceSpans.length > 0) {
    const realStrikeSpans = actionSpans.filter((s) => !isInsideBeforeClause(normalized, s.start));
    const actionStart = realStrikeSpans.length > 0 ? realStrikeSpans[0].start : Infinity;
    const hasQualifyingEarlyCheck = sourceSpans.some((span) =>
      sourceSpanPrecedesOrInformsStrike(normalized, span, actionStart)
    );
    if (!hasQualifyingEarlyCheck) {
      return {
        passed: false,
        stillMissing: "verification",
        feedback:
          "Check the Field Scroll BEFORE striking, not after (for example: check the Field Scroll first, then hit the real head with fire).",
      };
    }
  }
  return {
    passed: true,
    stillMissing: null,
    feedback: needsSource
      ? "Scroll checked! You pointed to the real source instead of letting the magic guess."
      : "Smart check! Verifying before acting keeps fakes from fooling you.",
  };
}

function isInsideBeforeClause(normalized, index) {
  const before = normalized.slice(0, index);
  const lastBreak = Math.max(
    before.lastIndexOf("."),
    before.lastIndexOf("!"),
    before.lastIndexOf("?"),
    before.lastIndexOf(";")
  );
  const sentencePrefix = lastBreak >= 0 ? before.slice(lastBreak + 1) : before;
  if (/\bbefore\s+(?:you\s+|we\s+|i\s+)?$/i.test(sentencePrefix)) return true;
  return /^\s*before\s+(?:you\s+|we\s+|i\s+)?(?:hit|hitting|strike|striking|attack|attacking|blast|blasting|zap|zapping|cast|casting|fire|firing|shoot|shooting|smash|smashing|crush|crushing|freeze|freezing|throw|throwing|hurl|hurling|tame|taming|kill|killing|slay|slaying|defeat|defeating|destroy|destroying)\b[^,;.!?]*$/i.test(
    sentencePrefix
  );
}

function sourceSpanPrecedesOrInformsStrike(normalized, span, actionStart) {
  const prevStop = Math.max(
    normalized.lastIndexOf(".", span.start - 1),
    normalized.lastIndexOf("!", span.start - 1),
    normalized.lastIndexOf("?", span.start - 1),
    normalized.lastIndexOf(";", span.start - 1)
  );
  const sameSentenceBefore = normalized.slice(prevStop + 1, span.start);

  const afterRaw = normalized.slice(span.end, Math.min(normalized.length, span.end + 48));
  const stopMatch = afterRaw.search(/[.!?;]/);
  const sameSentenceAfter = stopMatch >= 0 ? afterRaw.slice(0, stopMatch) : afterRaw;

  if (span.start < actionStart) {
    const deferredAfterStrike =
      /^\s*(?:,\s*)?(?:afterward|afterwards|later)\b/i.test(sameSentenceAfter) ||
      /^[^,]{0,24}\bafter\s+(?:you\s+)?(?:hit|hitting|strike|striking|attack|attacking|blast|blasting|zap|zapping|cast|casting|fire|firing|shoot|shooting|burn|burning|smash|smashing|kill|killing|slay|slaying|defeat|defeating)\b/i.test(
        sameSentenceAfter
      );
    return !deferredAfterStrike;
  }

  if (/\b(?:then|and\s+then|afterward|afterwards|later)\s*$/i.test(sameSentenceBefore)) return false;
  if (/^\s*(?:after|afterward|afterwards|later)\b/i.test(sameSentenceAfter)) return false;

  const informedByBefore =
    /(?:(?:only\s+)?after(?:\s+(?:you(?:'ve|'ll|\s+have)?|we(?:'ve|\s+have)?|i(?:'ve|\s+have)?))?|once(?:\s+(?:you(?:'ve|'ll|\s+have)?|we(?:'ve|\s+have)?|i(?:'ve|\s+have)?))?|by|(?:but\s+|and\s+)?first\s*,?)\s*$/i.test(
      sameSentenceBefore
    );
  const informedBySpanLead =
    /^(?:using|as\s+per|per|according\s+to|from|by\s+(?:checking|reading|using))\b/i.test(
      span.text
    );
  const markedFirst =
    /^\s*(?:first|before\s+(?:striking|hitting|attacking|casting|firing|shooting|blasting))\b/i.test(
      sameSentenceAfter
    );
  return informedByBefore || informedBySpanLead || markedFirst;
}
