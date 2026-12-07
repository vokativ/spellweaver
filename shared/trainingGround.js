/**
 * Zone 1 Training Ground: four dummies, each adding one habit (cumulative),
 * then an unaided finale. Pure rules shared by the battle arena (judging,
 * help) and the engine (scoring context). Spec:
 * docs/superpowers/specs/2026-12-07-zone1-training-ground-design.md
 */

import { extractSpatialSlot } from "./promptEvaluator.js";

const GOAL = "clear_goal";
const CONTEXT = "context_pointing";
const GUARD = "constraints_guardrails";
const CHECK = "verification";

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
    required: [GOAL, CONTEXT],
    archmageLine:
      "Two dummies, but one is a mirage with no shadow. Keep your goal, and say WHICH dummy: where it stands, or the one with a shadow.",
  },
  {
    id: "guardrails",
    habit: GUARD,
    title: "Dummy 3 · Say what to AVOID",
    help: "hint",
    required: [GOAL, CONTEXT, GUARD],
    hint: "Add what your spell must NOT touch.",
    archmageLine:
      "Careful, glass lanterns! A wild spell splashes. Keep your goal and target, and add what to avoid.",
  },
  {
    id: "verification",
    habit: CHECK,
    title: "Dummy 4 · Ask it to CHECK",
    help: "none",
    required: [GOAL, CONTEXT, GUARD, CHECK],
    archmageLine:
      "One of these is a look-alike fake. This time, also ask your spell to check it's the real one first.",
  },
  {
    id: "finale",
    habit: null,
    title: "Finale · Everything together",
    help: "none",
    required: [GOAL, CONTEXT, GUARD, CHECK],
    archmageLine: "A real imp, and it bites back! Use everything you've learned in one spell. No hints this time.",
  },
];

const POINTER_RE = /\b(shadow|shadowed|real|true|actual)\b/i;

/**
 * @param {number} stageIndex 0-4
 * @param {string} prompt
 * @param {Record<string, boolean>} passed habit key → passed (from scoring)
 * @param {string} [realSlot] slot of the real target on this board
 * @returns {{ passed: boolean, missing: string|null, effect: 'fizzle'|'mirage'|'lantern'|'hit' }}
 */
export function judgeTrainingCast(stageIndex, prompt, passed, realSlot) {
  const stage = TRAINING_STAGES[Math.max(0, Math.min(TRAINING_STAGES.length - 1, stageIndex))];
  const text = String(prompt || "");
  const needs = (k) => stage.required.includes(k);

  if (!passed?.[GOAL]) return { passed: false, missing: GOAL, effect: "fizzle" };

  if (needs(CONTEXT)) {
    const slot = extractSpatialSlot(text);
    const pointed = slot !== null || POINTER_RE.test(text);
    if (!pointed) return { passed: false, missing: CONTEXT, effect: "mirage" };
    // Aimed at the wrong one: where checking is taught, a check would have caught it
    // (and does, if they asked); before that, it's a "which one" mistake.
    if (slot && realSlot && slot !== realSlot && !needs(CHECK)) {
      return { passed: false, missing: CONTEXT, effect: "mirage" };
    }
  }
  if (needs(GUARD) && !passed?.[GUARD]) return { passed: false, missing: GUARD, effect: "lantern" };
  if (needs(CHECK) && !passed?.[CHECK]) return { passed: false, missing: CHECK, effect: "mirage" };

  return { passed: true, missing: null, effect: "hit" };
}

/** Clickable example spells: full example, then a partial one, then none. */
export function trainingChips(stageIndex, element = "fire") {
  const stage = TRAINING_STAGES[stageIndex];
  if (!stage) return [];
  if (stage.help === "full") return [`Hit the dummy with ${element}`];
  if (stage.help === "partial") return [`Hit the ___ dummy with ${element}`];
  return [];
}

/** What scoring and tips should focus on at this stage. */
export function trainingEncounterContext(stageIndex) {
  const stage = TRAINING_STAGES[Math.max(0, Math.min(TRAINING_STAGES.length - 1, stageIndex))];
  const finale = stage.id === "finale";
  const hazards = [];
  if (stage.required.includes(CONTEXT)) hazards.push("Mirage");
  if (stage.required.includes(GUARD)) hazards.push(finale ? "lantern" : "lanterns");
  return {
    targetName: finale ? "Imp" : "Dummy",
    targetWeakSpot: stage.required.includes(CONTEXT) ? "floor shadow" : "",
    hazards,
    requiredHabits: [...stage.required],
  };
}
