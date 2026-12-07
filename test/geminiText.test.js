import { test } from "node:test";
import assert from "node:assert/strict";
import { neutralizeAddress, thinkingLadderFor } from "../server/services/geminiText.js";
import { buildSpellDecisionsPayload } from "../server/services/decisionsService.js";

test("thinking settings match what each model family accepts (benchmarked)", () => {
  assert.deepEqual(thinkingLadderFor("gemini-3.5-flash-lite")[0], { thinkingLevel: "minimal" });
  assert.deepEqual(thinkingLadderFor("gemini-3.8-flash")[0], { thinkingLevel: "low" });
  assert.deepEqual(thinkingLadderFor("gemini-4-carbon")[0], { thinkingBudget: 0 });
  // gemini-4-hydrogen/neon reject "minimal" and need an explicit level or they return empty text
  assert.deepEqual(thinkingLadderFor("gemini-4-hydrogen")[0], { thinkingLevel: "low" });
  // every ladder ends with "no thinking config" as a last resort
  for (const m of ["gemini-3.5-flash-lite", "gemini-3.8-flash", "gemini-4-hydrogen", "some-future-model"]) {
    assert.equal(thinkingLadderFor(m).at(-1), null);
  }
});

test("coaching text never addresses the player with gendered terms", () => {
  assert.equal(neutralizeAddress("Splendid effort, my boy!"), "Splendid effort, my friend!");
  assert.equal(neutralizeAddress("Aim for the shadow, lad."), "Aim for the shadow, apprentice.");
  assert.equal(neutralizeAddress("Well done, my dear girl."), "Well done, my dear friend.");
  assert.equal(neutralizeAddress("Splendid fire-craft, young lass!"), "Splendid fire-craft, young apprentice!");
  // leaves unrelated words alone
  assert.equal(neutralizeAddress("The ballad of the salad"), "The ballad of the salad");
});

test("Decisions scoring payload carries the stage's scene context into the rubric", () => {
  const p = buildSpellDecisionsPayload("Hit the dummy", null, {
    zoneId: "zone1_observatory",
    targetName: "Dummy",
    targetWeakSpot: "floor shadow",
    hazards: ["Decoy", "lanterns"],
    activeFamiliars: [],
  });
  assert.match(p.input[0].text, /target = Dummy/);
  assert.match(p.input[0].text, /PLAYER SPELL: "Hit the dummy"/);
  assert.match(p.questions.context_pointing.instructions, /floor shadow/);
  assert.match(p.questions.constraints_guardrails.instructions, /Decoy, lanterns/);
  for (const k of ["clear_goal", "context_pointing", "constraints_guardrails", "verification"]) {
    assert.equal(p.questions[k].type, "noul");
  }
});
