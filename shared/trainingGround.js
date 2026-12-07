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

// Words that pick out the real target by how it looks. Each board's real target has a shadow
// and looks solid; mirages are pale, see-through and shadowless. Finale imps differ in colour too.
const REAL_LOOK = ["shadow", "shadowed", "solid", "real", "true", "actual", "straw"];
const FAKE_LOOK = ["see-through", "transparent", "ghost", "ghostly", "faded", "pale", "glitchy",
  "flickering", "mirage", "fake"];
const SHADOWLESS_RE = /\b(no shadow|without (a )?shadow|shadowless)\b/gi;
const IMP_REAL_LOOK = ["purple", "pink", "red", "magenta", "rose", "dark"];
const IMP_FAKE_LOOK = ["blue", "light blue", "cyan", "icy"];

/** Which board each stage shows: whether a fake stands next to the real target. */
const BOARD = [
  { decoy: false },
  { decoy: true },
  { decoy: false }, // one dummy and two lanterns: "the dummy" is already specific
  { decoy: true, lookAlike: true }, // identical twins: only position or a check tells them apart
  { decoy: true, imps: true },
];

const mentions = (text, words) =>
  words.some((w) => new RegExp(`\\b${w.replace(/[-\s]/g, "[-\\s]?")}\\b`, "i").test(text));

/** Does the spell describe the real target, the fake, or neither? */
function describedTarget(text, board) {
  // "check it's not a mirage" / "not the blue one" rule things out; they don't aim
  let t = text.replace(/\bnot (a |an |the )?[\w-]+( (one|imp|dummy))?/gi, " ");
  const shadowless = new RegExp(SHADOWLESS_RE.source, "i").test(t);
  t = t.replace(SHADOWLESS_RE, " ");
  const realWords = [...REAL_LOOK, ...(board.imps ? IMP_REAL_LOOK : [])];
  if (mentions(t, realWords)) return "real";
  if (board.lookAlike) return null; // the twins look the same
  const fakeWords = [...FAKE_LOOK, ...(board.imps ? IMP_FAKE_LOOK : [])];
  return shadowless || mentions(t, fakeWords) ? "fake" : null;
}

/**
 * @param {number} stageIndex 0-4
 * @param {string} prompt
 * @param {Record<string, boolean>} passed habit key → passed (from scoring)
 * @param {string} [realSlot] slot of the real target on this board
 * @returns {{ passed: boolean, missing: string|null, effect: 'fizzle'|'mirage'|'lantern'|'hit' }}
 */
export function judgeTrainingCast(stageIndex, prompt, passed, realSlot) {
  const index = Math.max(0, Math.min(TRAINING_STAGES.length - 1, stageIndex));
  const stage = TRAINING_STAGES[index];
  const board = BOARD[index];
  const text = String(prompt || "");
  const needs = (k) => stage.required.includes(k);

  if (!passed?.[GOAL]) return { passed: false, missing: GOAL, effect: "fizzle" };

  if (needs(CONTEXT) && board.decoy) {
    // "check it first" is about order, not the front slot
    const slot = extractSpatialSlot(text.replace(/\bfirst\b(?!\s+(dummy|imp|one))/gi, " "));
    const looks = describedTarget(text, board);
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
    if (!slot && !looks) return { passed: false, missing: CONTEXT, effect: "mirage" };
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
