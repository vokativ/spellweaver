import { test } from "node:test";
import assert from "node:assert/strict";
import {
  TRAINING_STAGES,
  judgeTrainingCast,
  trainingChips,
  trainingEncounterContext,
} from "../shared/trainingGround.js";
import { analyzePromptLocally } from "../shared/promptEvaluator.js";

const passedFor = (stage, prompt) => {
  const ctx = trainingEncounterContext(stage);
  const { habits } = analyzePromptLocally(prompt, ctx);
  return Object.fromEntries(Object.entries(habits).map(([k, v]) => [k, v.passed]));
};
const judge = (stage, prompt, realSlot = "middle") =>
  judgeTrainingCast(stage, prompt, passedFor(stage, prompt), realSlot);

test("five stages in lesson order with fading help", () => {
  assert.equal(TRAINING_STAGES.length, 5);
  assert.deepEqual(
    TRAINING_STAGES.map((s) => s.help),
    ["full", "partial", "hint", "none", "none"]
  );
  assert.deepEqual(TRAINING_STAGES[3].required, [
    "clear_goal",
    "context_pointing",
    "constraints_guardrails",
    "verification",
  ]);
});

test("stage 1 (goal): a clear action passes, a vague one fizzles", () => {
  assert.deepEqual(judge(0, "Hit the dummy with fire"), { passed: true, missing: null, effect: "hit" });
  const vague = judge(0, "do something");
  assert.equal(vague.passed, false);
  assert.equal(vague.missing, "clear_goal");
  assert.equal(vague.effect, "fizzle");
});

test("stage 2 (context): must say which dummy", () => {
  const r = judge(1, "Hit the dummy with fire");
  assert.equal(r.missing, "context_pointing");
  assert.equal(r.effect, "mirage");
  assert.equal(judge(1, "Hit the middle dummy with fire").passed, true);
  assert.equal(judge(1, "Hit the dummy with the shadow with fire").passed, true);
  // naming the mirage's slot hits the mirage
  assert.equal(judge(1, "Hit the bottom dummy with fire").effect, "mirage");
});

test("stage 3 (guardrails): no 'avoid' cracks the lanterns", () => {
  const r = judge(2, "Hit the middle dummy with fire");
  assert.equal(r.missing, "constraints_guardrails");
  assert.equal(r.effect, "lantern");
  assert.equal(judge(2, "Hit the middle dummy with fire and don't touch the lanterns").passed, true);
});

test("stage 4 (verification): no check gets fooled", () => {
  const r = judge(3, "Hit the middle dummy with fire, avoid the lanterns");
  assert.equal(r.missing, "verification");
  assert.equal(r.effect, "mirage");
  assert.equal(
    judge(3, "Hit the middle dummy with fire, avoid the lanterns, and check its shadow first").passed,
    true
  );
});

test("stage 4: asking to check rescues a spell aimed at the look-alike", () => {
  // the real dummy is at the bottom; the player names the top one
  assert.equal(
    judge(3, "Hit the top dummy with fire, avoid the lanterns, check it's the real one first", "bottom").passed,
    true
  );
  const fooled = judge(3, "Hit the top dummy with fire, avoid the lanterns", "bottom");
  assert.equal(fooled.missing, "verification");
  assert.equal(fooled.effect, "mirage");
});

test("a full spell passes every stage (requirements are minimums)", () => {
  const full = "Hit the middle dummy with fire, don't touch the lanterns, and check its shadow is real first";
  for (let s = 0; s < 4; s++) assert.equal(judge(s, full).passed, true, `stage ${s}`);
  assert.equal(
    judge(4, "Hit the middle imp with fire, don't touch the lantern, check its shadow is real first").passed,
    true
  );
});

test("examples fade: chips for stages 1-2 only, never for the finale", () => {
  assert.ok(trainingChips(0, "fire")[0].includes("fire"));
  assert.ok(trainingChips(1, "fire").length > 0);
  assert.deepEqual(trainingChips(2, "fire"), []);
  assert.deepEqual(trainingChips(3, "fire"), []);
  assert.deepEqual(trainingChips(4, "fire"), []);
});

test("scoring context lists only the habits each stage needs", () => {
  assert.deepEqual(trainingEncounterContext(0).requiredHabits, ["clear_goal"]);
  assert.equal(trainingEncounterContext(4).targetName, "Imp");
  assert.ok(trainingEncounterContext(2).hazards.includes("lanterns"));
});
