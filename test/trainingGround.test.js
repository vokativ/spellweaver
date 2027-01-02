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

test("stage 4 (verification): no check gets fooled; bare check asks for Field Scroll; scroll check passes", () => {
  const r = judge(3, "Hit the middle dummy with fire, avoid the lanterns", "bottom");
  assert.equal(r.missing, "verification");
  assert.equal(r.effect, "mirage");
  const bare = judge(3, "Hit the middle dummy with fire, avoid the lanterns, and check its shadow first");
  assert.equal(bare.passed, false);
  assert.equal(bare.missing, "verification");
  assert.equal(bare.effect, "need_source");
  assert.equal(
    judge(3, "Hit the middle dummy with fire, avoid the lanterns, and check the Field Scroll first").passed,
    true
  );
  assert.equal(
    judge(3, "Read the scroll first to see which dummy is real, hit it with fire, avoid the lanterns").passed,
    true
  );
  assert.equal(
    judge(3, "Verify as per scroll, hit the real dummy with fire, avoid the lanterns").passed,
    true
  );
});

test("stage 4: checking the Field Scroll rescues a spell aimed at the look-alike", () => {
  // the real dummy is at the bottom; the player names the top one
  assert.equal(
    judge(3, "Hit the top dummy with fire, avoid the lanterns, check the Field Scroll first", "bottom").passed,
    true
  );
  const bareCheck = judge(3, "Hit the top dummy with fire, avoid the lanterns, check it's the real one first", "bottom");
  assert.equal(bareCheck.passed, false);
  assert.equal(bareCheck.effect, "need_source");
  const fooled = judge(3, "Hit the top dummy with fire, avoid the lanterns", "bottom");
  assert.equal(fooled.missing, "verification");
  assert.equal(fooled.effect, "mirage");
  // the right twin without a check: it lands, but that was luck, so the step isn't done
  const lucky = judge(3, "Hit the bottom dummy with fire, avoid the lanterns", "bottom");
  assert.equal(lucky.passed, false);
  assert.equal(lucky.effect, "lucky");
  // no position and no check: the magic can't tell which
  assert.equal(judge(3, "Hit the dummy with fire, avoid the lanterns", "bottom").effect, "mirage");
  // a Field Scroll check with no position is enough
  assert.equal(judge(3, "Hit the dummy with fire, avoid the lanterns, check the Field Scroll first", "bottom").passed, true);
});

test("a full spell passes every stage (requirements are minimums)", () => {
  const full = "Hit the middle dummy with fire, don't touch the lanterns, and check the Field Scroll first";
  for (let s = 0; s < 4; s++) assert.equal(judge(s, full).passed, true, `stage ${s}`);
  assert.equal(
    judge(4, "Hit the middle imp with fire, don't touch the lantern, check the Field Scroll first").passed,
    true
  );
});

test("examples fade: clickable chip for stage 1 only, patternHint on stage 2, none for finale", () => {
  assert.ok(trainingChips(0, "fire")[0].includes("fire"));
  assert.deepEqual(trainingChips(1, "fire"), []);
  assert.match(TRAINING_STAGES[1].patternHint, /___/);
  assert.deepEqual(trainingChips(2, "fire"), []);
  assert.deepEqual(trainingChips(3, "fire"), []);
  assert.deepEqual(trainingChips(4, "fire"), []);
});

test("scoring context lists only the habits each stage needs", () => {
  assert.deepEqual(trainingEncounterContext(0).requiredHabits, ["clear_goal"]);
  assert.equal(trainingEncounterContext(4).targetName, "Imp");
  assert.ok(trainingEncounterContext(2).hazards.includes("lanterns"));
});

test("stage 3 (guardrails): one dummy on the board, so 'the dummy' is specific enough", () => {
  assert.equal(judge(2, "hit the dummy and avoid the lanterns").passed, true);
  assert.equal(judge(2, "Hit the straw dummy and avoid lanterns").passed, true);
  assert.equal(judge(2, "hit the dummy").effect, "lantern");
});

test("finale: naming what the real imp looks like counts as saying which one", () => {
  const spell = "hit the purple imp, avoid the lantern, and check the Field Scroll first";
  assert.equal(judge(4, spell).passed, true);
  assert.equal(judge(4, "hit the pink imp, don't touch the lantern, verify with the scroll first").passed, true);
  // bare check without naming the Field Scroll asks for the source
  assert.equal(judge(4, "hit the purple imp, avoid the lantern, and check it's not a mirage").effect, "need_source");
  // describing only the mirage is a context miss
  const blue = judge(4, "hit the blue imp, avoid the lantern, check the Field Scroll first");
  assert.equal(blue.passed, false);
  assert.equal(blue.missing, "context_pointing");
});

test("stage 2: describing the mirage's look picks the mirage", () => {
  assert.equal(judge(1, "hit the see-through dummy with fire", "top").effect, "mirage");
  assert.equal(judge(1, "hit the solid dummy with fire", "top").passed, true);
  assert.equal(judge(1, "hit the dummy with no shadow", "top").effect, "mirage");
});

test("kid-friendly descriptions of what's on screen pick the real target", () => {
  for (const p of [
    "hit the solid dummy with fire",
    "hit the real dummy with fire",
    "hit the dummy that isn't see-through with fire",
    "hit the straw dummy, not the ghost one, with fire",
    "hit the right dummy with fire",
  ]) {
    assert.equal(judge(1, p, "top").passed, true, p);
  }
  assert.equal(judge(1, "hit the ghost dummy with fire", "top").effect, "mirage");
});

test("finale: the purple imp without a check is a lucky hit, with a Field Scroll check it wins", () => {
  assert.equal(judge(4, "hit the purple imp, avoid the lantern").effect, "lucky");
  assert.equal(judge(4, "hit the purple imp, avoid the lantern, make sure it's real first").effect, "need_source");
  assert.equal(judge(4, "hit the purple imp, avoid the lantern, check the Field Scroll first").passed, true);
  assert.equal(judge(4, "hit the imp that is not see-through, avoid the lantern, read the scroll first").passed, true);
});

test("ruling the fake out points at the real one (non-mirage, not the fake, versus, don't hit)", () => {
  for (const p of [
    "hit the non-mirage dummy with fire",
    "hit the non mirage one with fire",
    "hit the real one versus the fake one with fire",
    "hit the dummy, don't hit the mirage, with fire",
    "fire at the one that's not see-through",
    "hit the dummy other than the fake one with fire",
  ]) {
    assert.equal(judge(1, p, "top").passed, true, p);
  }
  // a new clause ends the "not": the lantern is negated, the purple imp is still named
  assert.equal(judge(1, "don't touch the lantern and hit the mirage with fire", "top").effect, "mirage");
});

test("asking to check against the Field Scroll passes; bare check returns need_source", () => {
  for (const p of [
    "find out which one is real, then hit it, avoid the lantern",
    "figure out which imp is the real one and hit it, don't touch the lantern",
    "find the real one versus the fake one and hit it, avoid the lantern",
  ]) {
    assert.equal(judge(4, p).effect, "need_source", p);
  }
  assert.equal(judge(4, "check the Field Scroll first, then hit the real imp, avoid the lantern").passed, true);
  // just naming it is still not a check
  assert.equal(judge(4, "hit the real imp, avoid the lantern").passed, false);
});

test("the lantern rule must be about the lantern ('which one' or 'not the fake' is not)", () => {
  // stage 3 is the lantern lesson: no lantern rule means the splash cracks it
  assert.equal(judge(2, "hit the one dummy with fire").effect, "lantern");
  assert.equal(judge(2, "don't protect the lantern and hit the dummy with fire").effect, "lantern");
  assert.equal(judge(0, "don't hit the dummy").effect, "fizzle");
  assert.equal(judge(2, "hit the dummy with fire, avoid the lantern").passed, true);
  // later stages: checked against the Field Scroll, but the lantern was only missed by luck
  const v = judge(3, "check the Field Scroll to see which one is fake and hit the real one with fire");
  assert.equal(v.effect, "lucky");
  assert.equal(v.missing, "constraints_guardrails");
  assert.equal(judge(3, "check the Field Scroll, hit the real one, don't touch the lantern").passed, true);
  assert.equal(judge(4, "hit the non-mirage imp with thunder, avoid the green lantern, check the scroll first").passed, true);
});
