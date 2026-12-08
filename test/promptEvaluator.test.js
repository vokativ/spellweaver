// Unit tests for the deterministic 4-habit scorer that powers Simulator Mode.
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  evaluatePromptLocally,
  evaluateFamiliarSwarmLocally,
  buildDeterministicCoachTip,
} from "../shared/promptEvaluator.js";

const HABITS = ["clear_goal", "context_pointing", "constraints_guardrails", "verification"];

const STRONG =
  "Cast a fire bolt at the real straw dummy with the dark shadow, avoid the crystal lantern, and check its shadow first to confirm it is real";

test("a prompt using all four habits is a critical hit", () => {
  const r = evaluatePromptLocally(STRONG);
  assert.equal(r.outcome, "critical");
  for (const h of HABITS) assert.equal(r.habits[h].passed, true, `${h} should pass`);
  assert.equal(r.miscastCause, "none");
});

test("empty, one-word and gibberish prompts miscast with a 'missing goal' cause", () => {
  for (const t of ["", "fire", "asdf asdf asdf asdf"]) {
    const r = evaluatePromptLocally(t);
    assert.equal(r.outcome, "miscast", JSON.stringify(t));
    assert.equal(r.miscastCause, "missing_goal");
  }
});

test("a bare goal is a solid (not critical) cast that asks for context", () => {
  const r = evaluatePromptLocally("Hit the dummy");
  assert.equal(r.outcome, "solid");
  assert.equal(r.habits.clear_goal.passed, true);
  assert.equal(r.miscastCause, "missing_context");
});

test("scoring is deterministic and stays within [0, 1]", () => {
  const a = evaluatePromptLocally(STRONG);
  const b = evaluatePromptLocally(STRONG);
  assert.equal(a.spellPower, b.spellPower);
  assert.ok(a.spellPower >= 0 && a.spellPower <= 1);
  for (const h of HABITS) {
    const p = a.habits[h].probability;
    assert.ok(p >= 0 && p <= 1, `${h} probability ${p}`);
  }
});

test("simulator results never claim token usage and echo the fallback reason", () => {
  const r = evaluatePromptLocally("Hit the dummy", {}, "invalid_api_key");
  assert.equal(r.engine, "simulator");
  assert.equal(r.fallbackReason, "invalid_api_key");
  assert.deepEqual(r.usage, { inputTokens: 0, outputTokens: 0 });
});

test("evaluation is fast enough for live typing feedback (< 20 ms)", () => {
  const t0 = performance.now();
  for (let i = 0; i < 50; i++) evaluatePromptLocally(STRONG);
  assert.ok((performance.now() - t0) / 50 < 20);
});

test("familiar swarm evaluation works offline", () => {
  const r = evaluateFamiliarSwarmLocally({ mode: "guided" });
  assert.equal(r.engine, "simulator");
  assert.ok("swarmScore" in r);
  assert.ok("familiars" in r);
});

test("a critical tip only claims the habits the spell actually had", () => {
  const goalOnly = evaluatePromptLocally("hit the dummy with fire", { requiredHabits: ["clear_goal"] });
  assert.equal(goalOnly.outcome, "critical");
  assert.doesNotMatch(goalOnly.coachTip, /guardrails|checks/i);
  assert.equal(
    buildDeterministicCoachTip("critical", "none", {}),
    "Critical Clarity! Goal, context, guardrails, and checks locked in."
  );
});

test("play-test: the game's elements and common strike words are a clear goal", async () => {
  const { analyzePromptLocally } = await import("../shared/promptEvaluator.js");
  for (const spell of ["Kill it with thunder", "Put water on the dummy", "Throw rocks at the dummy", "Zap the imp"]) {
    assert.equal(analyzePromptLocally(spell, {}).habits.clear_goal.passed, true, spell);
  }
  assert.equal(analyzePromptLocally("do something cool", {}).habits.clear_goal.passed, false);
});
