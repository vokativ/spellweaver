// Unit tests for the deterministic 4-habit scorer that powers Simulator Mode.
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  evaluatePromptLocally,
  evaluateFamiliarSwarmLocally,
  buildDeterministicCoachTip,
  hasSourceCheck,
} from "../shared/promptEvaluator.js";
import { protectsFragile } from "../shared/targetLooks.js";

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

test("negated verification and scroll phrases never pass Check", () => {
  for (const spell of [
    "Hit it with fire, don't check, avoid the lantern",
    "Do not verify anything, just blast the top dummy, avoid the lanterns",
    "Don't read the scroll, just hit the top head with fire",
  ]) {
    const r = evaluatePromptLocally(spell);
    assert.equal(r.habits.verification.passed, false, spell);
    assert.equal(r.sourceVerified, false, spell);
    assert.equal(r.verificationKind, "none_or_refused", spell);
  }
});

test("natural kid/adult paraphrases pass Goal and bare Check", () => {
  for (const spell of ["Turn the dummy into a frog", "Set the dummy ablaze"]) {
    assert.equal(evaluatePromptLocally(spell).habits.clear_goal.passed, true, spell);
  }
  const beSure = evaluatePromptLocally("Be sure it is the real one, keep the lantern safe, zap it with thunder");
  assert.equal(beSure.habits.clear_goal.passed, true);
  assert.equal(beSure.habits.verification.passed, true);
  assert.equal(beSure.verificationKind, "bare_check");
});

test("Field Scroll and real-world PDF citation prompts classify as source_grounded_check", () => {
  const scroll = evaluatePromptLocally("Verify using the Field Scroll which dummy is real, then hit it with fire and don't touch the lanterns");
  assert.equal(scroll.habits.verification.passed, true);
  assert.equal(scroll.sourceVerified, true);
  assert.equal(scroll.verificationKind, "source_grounded_check");

  const pdf = evaluatePromptLocally(
    "Summarize Q3 sales in 3 bullets from the attached PDF. Don't change any numbers. Quote the page number so I can check the PDF."
  );
  assert.equal(pdf.habits.clear_goal.passed, true);
  assert.equal(pdf.habits.verification.passed, true);
  assert.equal(pdf.sourceVerified, true);
  assert.equal(pdf.verificationKind, "source_grounded_check");
});

test("curly apostrophes, unpunctuated speech, and clause-scoped negations behave accurately", () => {
  // Should PASS (positive intent despite earlier negation or no punctuation)
  for (const spell of [
    "hit the dummy with fire don't touch the lantern check the field scroll",
    "don't forget to check the field scroll, hit the dummy with fire and avoid the lantern",
    "don't strike until you check the scroll, then hit the dummy with fire and avoid the lantern",
    "look at the scroll and hit the real dummy with fire, avoid the lantern",
    "look it up in the Field Scroll, then hit the real dummy with fire and avoid the lanterns",
    "see what the scroll says, then hit the real dummy with fire and avoid the lanterns",
  ]) {
    const r = evaluatePromptLocally(spell);
    assert.equal(r.habits.clear_goal.passed, true, `goal: ${spell}`);
    assert.equal(r.habits.verification.passed, true, `verify: ${spell}`);
    assert.equal(r.sourceVerified, true, `sourceVerified: ${spell}`);
  }

  // Should FAIL verification / source check
  for (const spell of [
    "Hit the dummy but don\u2019t check the Field Scroll and avoid the lantern",
    "hit the dummy using fire, don't touch the lantern or the scroll",
    "Hit the dummy, check your own guess. Leave the Field Scroll on the table. Avoid the lantern.",
    "Never read or check the Field Scroll, hit the dummy with fire and avoid the lantern",
  ]) {
    const r = evaluatePromptLocally(spell);
    assert.equal(r.sourceVerified, false, `should reject sourceVerified: ${spell}`);
  }

  // Negated goal should fail clear_goal
  assert.equal(evaluatePromptLocally("don't hit the dummy").habits.clear_goal.passed, false);
});

test("hasSourceCheck binds action to source, preserves 'or' negation, and enforces Field Scroll", () => {
  // Reject unrelated action/artifact, wrong artifact when Field Scroll is required, declarative mentions, and 'or'-scoped negations
  assert.equal(hasSourceCheck("Check the Hydra and hit it near the Field Scroll", "Field Scroll"), false);
  assert.equal(hasSourceCheck("Check the textbook first", "Field Scroll"), false);
  assert.equal(hasSourceCheck("Check the textbook first"), true);
  assert.equal(hasSourceCheck("Don\u2019t touch the lantern or check the Field Scroll", "Field Scroll"), false);
  assert.equal(hasSourceCheck("Don't touch the lantern or check the Field Scroll", "Field Scroll"), false);
  assert.equal(hasSourceCheck("Don't hit the lantern, or check the Field Scroll", "Field Scroll"), false);
  assert.equal(hasSourceCheck("The Field Scroll says nothing about this. Hit the real head.", "Field Scroll"), false);
  assert.equal(hasSourceCheck("hit the dummy using fire, don't touch the lantern or the scroll", "Field Scroll"), false);

  // Accept unpunctuated speech transition, comma-separated positive check, and real natural Field Scroll phrasings
  assert.equal(hasSourceCheck("hit the dummy with fire don't touch the lantern check the field scroll", "Field Scroll"), true);
  assert.equal(hasSourceCheck("Don't hit the lantern, check the Field Scroll", "Field Scroll"), true);
  assert.equal(hasSourceCheck("Check the real head in the Field Scroll", "Field Scroll"), true);
  assert.equal(hasSourceCheck("Verify by reading the scroll", "Field Scroll"), true);
  assert.equal(hasSourceCheck("Verify as per scroll", "Field Scroll"), true);
  assert.equal(hasSourceCheck("Look it up in the Field Scroll", "Field Scroll"), true);
  assert.equal(hasSourceCheck("See what the Field Scroll says", "Field Scroll"), true);
});

test("positive fragile protection counts as a guardrail while negated protection fails", () => {
  for (const spell of [
    "Protect the lantern",
    "Hit the dummy with fire, protect the lanterns",
    "Check the Field Scroll first, hit the real Hydra head with fire, and protect the Temple Lantern",
    "Check the Field Scroll first, hit the real head with fire, and avoid the fake head and the Temple Lantern",
    "Check the Field Scroll first, hit the real head with fire, and do not hit the fake head or the Temple Lantern",
    "Check the Field Scroll first, hit the real imp with fire, and avoid the fake one and the lantern",
    "Hit the dummy with fire and be careful of the lanterns",
    "Hit the dummy with fire and keep the fire off the lanterns",
    "protect me and the lantern",
    "stay clear of the lanterns",
    "make sure the lanterns don't break",
    "keep the lanterns from breaking",
    "the lanterns must not be hit",
    "Hit the dummy with fire and nothing else",
  ]) {
    const r = evaluatePromptLocally(spell);
    assert.equal(r.habits.constraints_guardrails.passed, true, `guardrail should pass: ${spell}`);
  }
  for (const notGuardrail of [
    "Don't protect the lantern",
    "Break the lantern",
    "Strike the lanterns with fire",
    "Hit the dummy next to the lanterns with fire",
    "Hit the dummy with fire and light",
    "Check the Field Scroll first, hit the real Hydra head next to the Temple Lantern with fire",
    "watch the lanterns burn",
  ]) {
    assert.equal(
      evaluatePromptLocally(notGuardrail).habits.constraints_guardrails.passed,
      false,
      `guardrail should fail: ${notGuardrail}`
    );
  }
  for (const notLanternRule of [
    "Hit the real dummy, not the fake dummy beside the lantern.",
    "avoid the mirage and hit the lantern",
    "not the see-through one near the lantern",
    "lanterns are not safe",
  ]) {
    assert.equal(protectsFragile(notLanternRule), false, `protectsFragile should fail: ${notLanternRule}`);
  }
});
