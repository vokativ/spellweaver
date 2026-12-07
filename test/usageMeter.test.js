import { test } from "node:test";
import assert from "node:assert/strict";
import { parseUsage, recordUsage, resetUsage, usageSnapshot } from "../server/services/usageMeter.js";

test("parses Gemini usageMetadata, splitting audio and image output from text", () => {
  assert.deepEqual(
    parseUsage({
      usageMetadata: {
        promptTokenCount: 22,
        candidatesTokenCount: 214,
        thoughtsTokenCount: 0,
        candidatesTokensDetails: [{ modality: "AUDIO", tokenCount: 214 }],
      },
    }),
    { inTok: 22, outTok: 0, thinkTok: 0, audioOutTok: 214, imageOutTok: 0 }
  );
  assert.equal(parseUsage({ usageMetadata: { promptTokenCount: 10, candidatesTokenCount: 5, thoughtsTokenCount: 40 } }).thinkTok, 40);
});

test("parses the Decisions API usage block and ignores responses without usage", () => {
  assert.equal(parseUsage({ usage: { total_input_tokens: 1109 } }).inTok, 1109);
  assert.equal(parseUsage({}), null);
});

test("totals per model and feature", () => {
  resetUsage();
  recordUsage("m", "cast", { usage: { total_input_tokens: 100 } });
  recordUsage("m", "cast", { usage: { total_input_tokens: 50 } });
  recordUsage("m", "tip", {});
  const rows = usageSnapshot();
  assert.equal(rows.length, 1);
  assert.equal(rows[0].calls, 2);
  assert.equal(rows[0].inTok, 150);
  resetUsage();
});

test("stuck hints keep the closing quote of an example spell", async () => {
  const { cleanHint } = await import("../server/services/stuckCoachService.js");
  assert.equal(cleanHint('Try: "Fire at the solid straw dummy.'), 'Try: "Fire at the solid straw dummy."');
  assert.equal(cleanHint('"Say which one you mean, like the purple one."'), "Say which one you mean, like the purple one.");
});
