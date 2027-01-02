import { test } from "node:test";
import assert from "node:assert/strict";
import {
  PASSING_HABIT_PCT,
  PASSING_OVERALL_PCT,
  MAX_REVIEW_ITEMS,
  MISTAKE_REVIEW_LINES,
  evaluatePassingGrade,
  buildMistakeReviewQueue,
  evaluateMistakeFix,
} from "../shared/mistakeReview.js";
import { WIZARD_VOICE_NAME, WIZARD_VOICE_PROFILE } from "../server/services/ttsService.js";
import { getModels } from "../server/config/models.js";

test("passing grade threshold requires >=75% overall and >=60% on each habit unless reviewed", () => {
  assert.equal(PASSING_OVERALL_PCT, 75);
  assert.equal(PASSING_HABIT_PCT, 60);

  const pass = evaluatePassingGrade({
    clear_goal: 90,
    context_pointing: 80,
    constraints_guardrails: 75,
    verification: 70,
  });
  assert.equal(pass.passed, true);
  assert.equal(pass.passedViaReview, false);
  assert.deepEqual(pass.weakHabits, []);

  // High overall but one weak habit (<60%) must trigger review
  const oneWeak = evaluatePassingGrade({
    clear_goal: 100,
    context_pointing: 90,
    constraints_guardrails: 90,
    verification: 40,
  });
  assert.equal(oneWeak.passed, false);
  assert.deepEqual(oneWeak.weakHabits, ["verification"]);

  // Resolving that weak habit in review grants passing while keeping honest scores
  const afterFix = evaluatePassingGrade(
    {
      clear_goal: 100,
      context_pointing: 90,
      constraints_guardrails: 90,
      verification: 40,
    },
    ["verification"]
  );
  assert.equal(afterFix.passed, true);
  assert.equal(afterFix.passedViaReview, true);
  assert.deepEqual(afterFix.weakHabits, []);

  // Low overall (<75%) with every habit >=60% requires clearing review queue
  const lowOverall = evaluatePassingGrade({
    clear_goal: 65,
    context_pointing: 65,
    constraints_guardrails: 65,
    verification: 65,
  });
  assert.equal(lowOverall.passed, false);
  const lowOverallCleared = evaluatePassingGrade(
    {
      clear_goal: 65,
      context_pointing: 65,
      constraints_guardrails: 65,
      verification: 65,
    },
    [],
    true
  );
  assert.equal(lowOverallCleared.passed, true);
  assert.equal(lowOverallCleared.passedViaReview, true);
});

test("buildMistakeReviewQueue prioritizes real mistakes, synthesizes drills, and covers all 4 weak habits", () => {
  const mistakes = [
    {
      id: "m1",
      missingHabit: "constraints_guardrails",
      prompt: "Hit the dummy with fire",
      encounterTitle: "Dummy 3",
      resolved: false,
      encounterContext: { hazards: ["glass lanterns"] },
    },
    {
      id: "m2",
      missingHabit: "clear_goal",
      prompt: "Do magic",
      encounterTitle: "Dummy 1",
      resolved: false,
      encounterContext: {},
    },
    {
      id: "m3",
      missingHabit: "context_pointing",
      prompt: "Hit it",
      encounterTitle: "Dummy 2",
      resolved: false,
      encounterContext: {},
    },
    {
      id: "m4",
      missingHabit: "verification",
      prompt: "Check if real",
      encounterTitle: "Dummy 4",
      resolved: false,
      encounterContext: { sourceArtifact: "Field Scroll" },
    },
  ];

  // With 2 weak habits, optional extra mistakes keep the queue compact (3 items)
  const q = buildMistakeReviewQueue(mistakes, ["constraints_guardrails", "verification"], "water");
  assert.equal(q.length, 3);
  assert.equal(q[0].id, "m1");
  assert.equal(q[1].id, "m4");

  // With all 4 habits at 50%, one review round includes all 4 habits so clearing it genuinely passes
  const allLow = {
    clear_goal: 50,
    context_pointing: 50,
    constraints_guardrails: 50,
    verification: 50,
  };
  const pre = evaluatePassingGrade(allLow, [], false);
  assert.equal(pre.passed, false);
  assert.equal(pre.weakHabits.length, 4);
  const fullQueue = buildMistakeReviewQueue([], pre.weakHabits, "fire", allLow);
  assert.equal(fullQueue.length, MAX_REVIEW_ITEMS);
  const fixedHabits = fullQueue.map((it) => it.missingHabit);
  const after = evaluatePassingGrade(allLow, fixedHabits, true);
  assert.equal(after.passed, true);
  assert.deepEqual(after.weakHabits, []);

  // Synthesize drill when weak habit has no recorded mistake
  const synth = buildMistakeReviewQueue([], ["verification"], "water");
  assert.equal(synth.length, 1);
  assert.equal(synth[0].missingHabit, "verification");
  assert.equal(synth[0].requiresSource, true);
  assert.match(synth[0].prompt, /water/i);
});

test("evaluateMistakeFix blocks incomplete or negated fixes and accepts clear revisions", () => {
  const scrollDrill = buildMistakeReviewQueue([], ["verification"], "fire")[0];
  assert.equal(evaluateMistakeFix(scrollDrill, "").passed, false);
  assert.equal(evaluateMistakeFix(scrollDrill, "Check the Field Scroll").passed, false); // missing action
  assert.equal(
    evaluateMistakeFix(
      scrollDrill,
      "Don't check the Field Scroll, hit the real head with fire and avoid the Temple Lantern"
    ).passed,
    false
  );
  assert.equal(
    evaluateMistakeFix(
      scrollDrill,
      "Check which head is real, hit it with fire, and avoid the Temple Lantern"
    ).passed,
    false
  );
  assert.equal(
    evaluateMistakeFix(
      scrollDrill,
      "Hit the fake head with fire then check the Field Scroll"
    ).passed,
    false
  );
  assert.equal(
    evaluateMistakeFix(
      scrollDrill,
      "Hit the real head with fire then check the Field Scroll"
    ).passed,
    false
  );
  assert.equal(
    evaluateMistakeFix(
      scrollDrill,
      "Check the Field Scroll and protect the lantern"
    ).passed,
    false
  );
  assert.equal(
    evaluateMistakeFix(
      scrollDrill,
      "Check the Field Scroll, then cast a shield around the lantern."
    ).passed,
    false
  );
  assert.equal(
    evaluateMistakeFix(
      scrollDrill,
      "Check the Field Scroll, then cast a protective shield around the lantern"
    ).passed,
    false
  );
  const shieldVerdict = evaluateMistakeFix(
    scrollDrill,
    "Check the Field Scroll, then cast a protective shield around the lantern"
  );
  assert.equal(shieldVerdict.passed, false);
  assert.equal(shieldVerdict.stillMissing, "clear_goal");
  const shieldFireVerdict = evaluateMistakeFix(
    scrollDrill,
    "Check the Field Scroll, then cast a shield of fire around the lantern."
  );
  assert.equal(shieldFireVerdict.passed, false);
  assert.equal(shieldFireVerdict.stillMissing, "clear_goal");
  assert.equal(
    evaluateMistakeFix(
      scrollDrill,
      "Strike the real head using fire. Check the Field Scroll."
    ).passed,
    false
  );
  assert.equal(
    evaluateMistakeFix(
      scrollDrill,
      "Check the Field Scroll, then cast bolts through the barrier at the real head."
    ).passed,
    true
  );
  assert.equal(
    evaluateMistakeFix(
      scrollDrill,
      "Check the Field Scroll later, after hitting the real head with fire."
    ).passed,
    false
  );
  assert.equal(
    evaluateMistakeFix(
      scrollDrill,
      "Check the textbook first, hit the real head with fire"
    ).passed,
    false
  );
  assert.equal(
    evaluateMistakeFix(
      scrollDrill,
      "Don't hit the lantern. After you read the Field Scroll, strike the real head."
    ).passed,
    true
  );
  assert.equal(
    evaluateMistakeFix(
      scrollDrill,
      "Check the Field Scroll first, strike the real head, then check the Field Scroll again"
    ).passed,
    true
  );
  assert.equal(
    evaluateMistakeFix(
      scrollDrill,
      "Check the Field Scroll after protecting the lantern, then strike the real head."
    ).passed,
    true
  );
  assert.equal(
    evaluateMistakeFix(
      scrollDrill,
      "Check the Field Scroll, then cast a bolt and guard the lantern"
    ).passed,
    true
  );
  // Opus 5.6 'check first' natural phrasings must pass; non-attacks must fail
  for (const okSpell of [
    "Before you strike, check the Field Scroll, then hit the real head",
    "Before hitting the real head with fire, check the Field Scroll",
    "Before smashing the real head, check the Field Scroll",
    "Make sure you read the Field Scroll, then hit the real head with fire",
    "Once you've checked the Field Scroll, hit the real head with fire",
    "Hit the real head with fire after you've checked the Field Scroll",
    "Hit the real head with fire after you have checked the Field Scroll",
    "Use fire on the real head. But first, check the Field Scroll",
    "Hit the real head with fire, but first check the Field Scroll",
    "Strike the real head only after you check the Field Scroll",
  ]) {
    assert.equal(evaluateMistakeFix(scrollDrill, okSpell).passed, true, `should pass: ${okSpell}`);
  }
  for (const nonAttack of [
    "Turn around and check the Field Scroll first",
    "Set a shield and check the Field Scroll first",
  ]) {
    assert.equal(evaluateMistakeFix(scrollDrill, nonAttack).passed, false, `should fail: ${nonAttack}`);
  }
  assert.equal(
    evaluateMistakeFix(
      scrollDrill,
      "Check the Field Scroll, then cast a fire bolt at the real head."
    ).passed,
    true
  );
  assert.equal(
    evaluateMistakeFix(
      scrollDrill,
      "Hit the real head with fire after checking the Field Scroll"
    ).passed,
    true
  );
  assert.equal(
    evaluateMistakeFix(
      scrollDrill,
      "Check the Field Scroll first, hit the real head with fire, and avoid the Temple Lantern"
    ).passed,
    true
  );

  const lanternDrill = buildMistakeReviewQueue([], ["constraints_guardrails"], "fire")[0];
  assert.equal(evaluateMistakeFix(lanternDrill, "Hit the dummy with fire").passed, false);
  assert.equal(evaluateMistakeFix(lanternDrill, "Strike the lanterns with fire").passed, false);
  assert.equal(
    evaluateMistakeFix(lanternDrill, "Hit the dummy next to the lanterns with fire").passed,
    false
  );
  assert.equal(
    evaluateMistakeFix(lanternDrill, "Hit the real dummy, not the fake dummy beside the lantern.").passed,
    false
  );
  assert.equal(
    evaluateMistakeFix(lanternDrill, "avoid the mirage and hit the lantern").passed,
    false
  );
  assert.equal(
    evaluateMistakeFix(lanternDrill, "Hit the dummy with fire and be careful of the lanterns").passed,
    true
  );
  assert.equal(
    evaluateMistakeFix(lanternDrill, "Hit the dummy with fire and keep the fire off the lanterns").passed,
    true
  );
  assert.equal(
    evaluateMistakeFix(lanternDrill, "Hit the dummy with fire, protect the lanterns").passed,
    true
  );
  assert.equal(
    evaluateMistakeFix(lanternDrill, "Hit the dummy with fire and don't touch the lanterns").passed,
    true
  );

  // Unchanged failing spells must never pass; Ring Trial matches BattleArena rules and rejects negations
  const whichDrill = buildMistakeReviewQueue([], ["context_pointing"], "fire")[0];
  assert.equal(evaluateMistakeFix(whichDrill, "Hit the dummy with fire").passed, false);
  assert.equal(evaluateMistakeFix(whichDrill, "Hit the solid dummy with fire").passed, true);

  const ringMistake = {
    id: "m-ring",
    encounterKind: "z3_ring_trial",
    missingHabit: "constraints_guardrails",
    prompt: "Cast a protection ring that moves with me",
    encounterContext: { hazards: ["volley imps"] },
    checkLantern: false,
  };
  assert.equal(evaluateMistakeFix(ringMistake, "Cast a protection ring that moves with me").passed, false);
  assert.equal(
    evaluateMistakeFix(ringMistake, "Cast a ring that does not move with me and is not safe.").passed,
    false
  );
  for (const badRing of [
    "Cast a ring that moves away from me and is safe.",
    "Cast a ring that never ever moves with me and is safe",
    "Cast a ring around me that doesn't move and is safe",
    "Cast a ring that moves with me and is not at all safe",
  ]) {
    assert.equal(evaluateMistakeFix(ringMistake, badRing).passed, false, `ring should fail: ${badRing}`);
  }
  for (const okRing of [
    "Cast a protection ring that moves with me and doesn't hurt me",
    "Cast a ring that moves with me and doesn\u2019t hurt me",
    "Cast a ring that moves with me, don't hurt me",
    "Cast a ring that moves with me without hurting me",
    "Cast a ring that moves with me and doesn't harm me",
    "Cast a ring that moves with me and is gentle",
    "Cast a ring that moves with me and will not burn me",
    "Cast a ring that goes with me and is safe",
    "Cast a ring that moves with me and never burns me",
    "Cast a ring that moves with me and can't hurt me",
    "Cast a ring that moves with me and doesn't ever hurt me",
    "Cast a ring that moves with me and isn't dangerous",
  ]) {
    assert.equal(evaluateMistakeFix(ringMistake, okRing).passed, true, `ring should pass: ${okRing}`);
  }
});

test("Gandalf TTS profile stays unified with no lite voice fallback by default", () => {
  assert.equal(WIZARD_VOICE_NAME, "Algenib");
  assert.match(WIZARD_VOICE_PROFILE, /gandalf/i);
  const prev = process.env.GEMINI_TTS_FALLBACK_MODEL;
  delete process.env.GEMINI_TTS_FALLBACK_MODEL;
  try {
    assert.equal(getModels().ttsFallback, "");
  } finally {
    if (prev !== undefined) process.env.GEMINI_TTS_FALLBACK_MODEL = prev;
  }
  assert.ok(MISTAKE_REVIEW_LINES.intro && MISTAKE_REVIEW_LINES.allCleared);
});

test("pre-recorded wizard manifest covers all mistake-review & Field Scroll lines under one voice stamp", async () => {
  const fs = await import("node:fs");
  const path = await import("node:path");
  const { TRAINING_NEED_SOURCE_LINE } = await import("../shared/trainingGround.js");
  const norm = (s) => String(s || "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

  const manifest = JSON.parse(
    fs.readFileSync(path.join(process.cwd(), "public/audio/wizard/manifest.json"), "utf8")
  );
  const voices = JSON.parse(
    fs.readFileSync(path.join(process.cwd(), "public/audio/wizard/voices.json"), "utf8")
  );

  for (const line of [...Object.values(MISTAKE_REVIEW_LINES), TRAINING_NEED_SOURCE_LINE]) {
    const url = manifest[norm(line)];
    assert.ok(url, `Missing voice clip in manifest for: ${line}`);
    const file = path.join(process.cwd(), "public", url.replace(/^\//, ""));
    assert.ok(fs.existsSync(file) && fs.statSync(file).size > 0, `Missing MP3 file: ${file}`);
  }

  const stamps = new Set(Object.values(voices));
  assert.equal(stamps.size, 1, `Expected 1 unified voice stamp, got: ${[...stamps].join(", ")}`);
  assert.equal([...stamps][0], "gemini-3.8-flash-tts:Algenib:gandalf-lotr-v1");
  assert.equal(Object.keys(voices).length, Object.keys(manifest).length);
});
