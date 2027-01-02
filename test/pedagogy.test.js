// Regression tests for "is the player coached on the RIGHT habit?"
import { test } from "node:test";
import assert from "node:assert/strict";
import { computeSpellOutcome } from "../shared/promptEvaluator.js";
import { computeHabitStats } from "../server/services/coachService.js";

const probs = (g, c, k, v) => ({ clear_goal: g, context_pointing: c, constraints_guardrails: k, verification: v });
const ward = { targetName: "Launcher", targetWeakSpot: "around me", hazards: ["bubbles", "myself"], requiredHabits: ["clear_goal", "constraints_guardrails"] };
const tutorial = { targetName: "Dummy", targetWeakSpot: "floor shadow", hazards: ["Decoy"], requiredHabits: ["clear_goal", "context_pointing", "verification"] };

test("Ward lesson coaches safety rules, never a habit the lesson doesn't require", () => {
  // e.g. "protect me": goal ok, no guardrail, no context (context is not required here)
  const r = computeSpellOutcome(probs(0.9, 0.02, 0.1, 0.01), ward, "protect me");
  assert.equal(r.miscastCause, "missing_constraints");
});

test("missing habits are coached in learning order: goal first", () => {
  // "fire": everything missing, verification scored lowest by a hair
  const r = computeSpellOutcome(probs(0.02, 0.02, 0.02, 0.01), tutorial, "fire");
  assert.equal(r.miscastCause, "missing_goal");
  // goal present → context next, even if verification scored lower
  const r2 = computeSpellOutcome(probs(0.95, 0.3, 0.02, 0.01), tutorial, "Hit the dummy");
  assert.equal(r2.miscastCause, "missing_context");
});

test("zone review never suggests a habit the player showed in their final spells", () => {
  const h = (g, c, k, v) => ({ habits: probs(g, c, k, v) });
  const stats = computeHabitStats([h(0.9, 0.2, 0.02, 0.02), h(0.9, 0.3, 0.02, 0.02), h(0.95, 0.9, 0.9, 0.1)]);
  assert.notEqual(stats.growthHabit, "constraints_guardrails"); // nailed it last spell
  assert.equal(stats.growthHabit, "verification");
});

test("zone review recognises a player who used all four habits by the end", () => {
  const h = (g, c, k, v) => ({ habits: probs(g, c, k, v) });
  const stats = computeHabitStats([h(0.9, 0.2, 0.02, 0.02), h(0.97, 0.97, 0.95, 0.96)]);
  assert.equal(stats.allShown, true);
});

test("shared examples keep School edition free of office/self-check copy and cover all 4 stages", async () => {
  const { STAGE_TRANSFER_BRIDGES, VICTORY_CHEATSHEET, HONEST_AI_REMINDER } = await import("../shared/examples.js");
  for (const mode of ["school", "work"]) {
    for (const stage of [1, 2, 3, 4]) {
      assert.ok(STAGE_TRANSFER_BRIDGES[mode][stage], `${mode} stage ${stage}`);
    }
    assert.equal(VICTORY_CHEATSHEET[mode].length, 4);
  }
  const schoolBlob = JSON.stringify({ b: STAGE_TRANSFER_BRIDGES.school, c: VICTORY_CHEATSHEET.school });
  assert.doesNotMatch(schoolBlob, /Q3 sales|client email|\[UNVERIFIED\]/i);
  assert.match(HONEST_AI_REMINDER, /Real AI predicts likely words/i);

  // Privacy examples must instruct removing sensitive info BEFORE pasting
  const allExamples = JSON.stringify({ b: STAGE_TRANSFER_BRIDGES, c: VICTORY_CHEATSHEET });
  assert.doesNotMatch(allExamples, /leave out (student names|account numbers)/i);
  assert.match(allExamples, /remove student names before pasting/i);
  assert.match(allExamples, /remove account numbers before pasting/i);
});

test("localStuckHint gives Field Scroll guidance when source verification is missing, not for see-through mirages", async () => {
  const { localStuckHint } = await import("../shared/stuckHints.js");
  const hint = localStuckHint([{ outcome: "miss", what: "asked to check without pointing to the Field Scroll" }]);
  assert.match(hint, /Field Scroll/i);

  const mirageHint = localStuckHint([{ outcome: "miss", what: "hit the see-through mirage dummy" }]);
  assert.doesNotMatch(mirageHint, /Field Scroll/i);
});
