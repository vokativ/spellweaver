/**
 * Zone 1 Training Ground: four dummies, each adding one habit (cumulative),
 * then an unaided finale. Pure rules shared by the battle arena (judging,
 * help) and the engine (scoring context). Spec:
 * docs/superpowers/specs/2026-12-07-zone1-training-ground-design.md
 */

import { extractSpatialSlot, hasSourceCheck } from "./promptEvaluator.js";
import { describeTarget, protectsFragile } from "./targetLooks.js";

const GOAL = "clear_goal";
const CONTEXT = "context_pointing";
const GUARD = "constraints_guardrails";
const CHECK = "verification";

/** Fixed coach lines (also pre-recorded as voice clips by scripts/generate-wizard-voices.mjs). */
export const TRAINING_MISS_LINES = {
  [GOAL]: "The spell didn't know what to do. Start with an action, like: hit the dummy with fire.",
  [CONTEXT]: 'The magic had to guess, and it hit the see-through mirage! Tell it which one is the right target: the solid one, or where it stands.',
  [GUARD]: "Splash! The lanterns cracked. Say what to avoid, like: ...and don't touch the lanterns.",
  [CHECK]: "They look exactly the same, so the magic guessed, and it guessed wrong! Ask it to check the Field Scroll first.",
};

export const TRAINING_LUCKY_LINES = {
  3: "You picked the right one, but only by luck! They look exactly the same, so the magic was guessing. Ask it to check the Field Scroll first.",
  4: "Good aim, but the magic just took your word for it. Ask it to check the Field Scroll first, so it never has to guess.",
};

/** The splash missed the lantern, but the spell never said to keep away from it. */
export const TRAINING_LUCKY_GUARD_LINE =
  "Phew, the splash missed the lantern, but only by luck! Your spell never said to keep away from it. Add: don't touch the lantern.";

export const TRAINING_NEED_SOURCE_LINE =
  "Check against what? Point me to the Field Scroll so I'm not guessing!";

export const TRAINING_PASS_LINES = [
  'Goal! Your spell knew exactly what to do.',
  'You named it! The spell struck the real dummy, not the mirage.',
  'Lanterns safe! Saying what to avoid kept the splash tight.',
  'Scroll checked! You pointed to the real rule and skipped the look-alike.',
  'All four habits in one spell. Brilliant!',
];

export const TRAINING_STAGES = [
  {
    id: "goal",
    habit: GOAL,
    title: "Dummy 1 · Say WHAT you want",
    help: "full",
    required: [GOAL],
    archmageLine: "First dummy! Say WHAT you want your spell to do. Try: hit the dummy with fire.",
  },
  {
    id: "context",
    habit: CONTEXT,
    title: "Dummy 2 · Say WHICH one",
    help: "partial",
    patternHint: 'Pattern: "Hit the ___ dummy with fire"',
    required: [GOAL, CONTEXT],
    archmageLine:
      "Two dummies, but one is a see-through mirage. Keep your goal, and say WHICH dummy: where it stands, or the solid one.",
  },
  {
    id: "guardrails",
    habit: GUARD,
    title: "Dummy 3 · Say what to AVOID",
    help: "hint",
    patternHint: "Hint: add what your spell must NOT touch.",
    required: [GOAL, CONTEXT, GUARD],
    hint: "Add what your spell must NOT touch.",
    archmageLine:
      "Careful, glass lanterns! A wild spell splashes. Keep your goal and target, and add what to avoid.",
  },
  {
    id: "verification",
    habit: CHECK,
    title: "Dummy 4 · Check the Field Scroll",
    help: "none",
    required: [GOAL, CONTEXT, GUARD, CHECK],
    fieldScroll: "Field Scroll: Real dummies carry a wax seal inside.",
    archmageLine:
      "These two look exactly the same! Check the Field Scroll at top-right — it holds the real rule. Ask your spell to check the Field Scroll first.",
  },
  {
    id: "finale",
    habit: null,
    title: "Finale · Everything together",
    help: "none",
    required: [GOAL, CONTEXT, GUARD, CHECK],
    fieldScroll: "Field Scroll: Real imps carry a brass bell.",
    archmageLine: "A real imp, and it bites back! Use all four habits and check the Field Scroll. No hints this time.",
  },
];

/** Which board each stage shows: whether a fake stands next to the real target. */
const BOARD = [
  { decoy: false, hasScroll: false },
  { decoy: true, hasScroll: false },
  { decoy: false, hasScroll: false }, // one dummy and two lanterns: "the dummy" is already specific
  { decoy: true, lookAlike: true, hasScroll: true }, // identical twins: only checking the Field Scroll tells them apart
  { decoy: true, imps: true, hasScroll: true },
];

/**
 * @param {number} stageIndex 0-4
 * @param {string} prompt
 * @param {Record<string, boolean>} passed habit key → passed (from scoring)
 * @param {string} [realSlot] slot of the real target on this board
 * @param {boolean} [sourceVerified] whether the spell pointed to an external source (Field Scroll)
 * @returns {{ passed: boolean, missing: string|null, effect: 'fizzle'|'mirage'|'lantern'|'lucky'|'need_source'|'hit' }}
 */
export function judgeTrainingCast(stageIndex, prompt, passed, realSlot, sourceVerified) {
  const index = Math.max(0, Math.min(TRAINING_STAGES.length - 1, stageIndex));
  const stage = TRAINING_STAGES[index];
  const board = BOARD[index];
  const text = String(prompt || "");
  const needs = (k) => stage.required.includes(k);

  if (!passed?.[GOAL]) return { passed: false, missing: GOAL, effect: "fizzle" };

  if (needs(CONTEXT) && board.decoy) {
    // "check it first" is about order, not the front slot
    const slot = extractSpatialSlot(text.replace(/\bfirst\b(?!\s+(dummy|imp|one))/gi, " "));
    const looks = describeTarget(text, board);
    const wrongSlot = Boolean(slot && realSlot && slot !== realSlot);
    // Before checking is taught, aiming at the fake is a "which one" mistake. Once it is
    // taught, asking for a check catches it (and the check step below judges that).
    if (!needs(CHECK)) {
      if (looks === "fake" || (wrongSlot && looks !== "real")) {
        return { passed: false, missing: CONTEXT, effect: "mirage" };
      }
    } else if (looks === "fake" && !slot) {
      return { passed: false, missing: CONTEXT, effect: "mirage" };
    }
    // Saying which one is needed, unless a check is asked for (the check finds the real one)
    const checks = needs(CHECK) && passed?.[CHECK];
    if (!slot && !looks && !checks && !needs(CHECK)) {
      return { passed: false, missing: CONTEXT, effect: "mirage" };
    }
  }
  // The rule has to be about the lantern ("not the fake" or "which one" isn't): judged on the words
  const guarded = protectsFragile(text);
  if (needs(GUARD) && !guarded && stage.habit === GUARD) {
    return { passed: false, missing: GUARD, effect: "lantern" }; // the lesson: the splash cracks it
  }
  if (needs(CHECK) && !passed?.[CHECK]) {
    // No check: if they happened to name the real one, the spell lands, but it was luck
    const slot = extractSpatialSlot(text.replace(/\bfirst\b(?!\s+(dummy|imp|one))/gi, " "));
    const looks = describeTarget(text, board);
    const namedReal = (slot && slot === realSlot && looks !== "fake") || looks === "real";
    return { passed: false, missing: CHECK, effect: namedReal ? "lucky" : "mirage" };
  }
  if (needs(CHECK) && board.hasScroll) {
    const expectedSource = stage.fieldScroll || "Field Scroll";
    const localScrollOk = hasSourceCheck(text, expectedSource);
    const scrollChecked =
      sourceVerified === undefined ? localScrollOk : Boolean(sourceVerified) && localScrollOk;
    if (!scrollChecked) {
      return { passed: false, missing: CHECK, effect: "need_source" };
    }
  }
  // After the lantern lesson, forgetting it isn't a crack every time: the splash misses, by luck
  if (needs(GUARD) && !guarded) return { passed: false, missing: GUARD, effect: "lucky" };

  return { passed: true, missing: null, effect: "hit" };
}

/** Clickable example spells: full example on Dummy 1 only (Dummy 2 shows a non-clickable pattern hint). */
export function trainingChips(stageIndex, element = "fire") {
  const stage = TRAINING_STAGES[stageIndex];
  if (!stage) return [];
  if (stage.help === "full") return [`Hit the dummy with ${element}`];
  return [];
}

/** What scoring and tips should focus on at this stage. */
export function trainingEncounterContext(stageIndex) {
  const index = Math.max(0, Math.min(TRAINING_STAGES.length - 1, stageIndex));
  const stage = TRAINING_STAGES[index];
  const board = BOARD[index];
  const finale = stage.id === "finale";
  // Describe what is really on screen (a tip once warned about a Mirage at the lantern dummy)
  const hazards = [];
  if (board.decoy) hazards.push(board.lookAlike ? "look-alike twin" : "see-through Mirage");
  if (stage.required.includes(GUARD)) hazards.push(finale || board.lookAlike ? "lantern" : "lanterns");
  return {
    targetName: finale ? "Imp" : "Dummy",
    targetWeakSpot: !board.decoy
      ? ""
      : board.lookAlike
        ? "looks exactly like its twin; only a check tells which is real"
        : "solid, not see-through",
    hazards,
    requiredHabits: [...stage.required],
    sourceArtifact: stage.fieldScroll || undefined,
  };
}
