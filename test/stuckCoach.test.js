import { test } from "node:test";
import assert from "node:assert/strict";
import {
  sanitizeStuckInput,
  buildStuckCoachPrompt,
  localStuckHint,
  generateStuckCoaching,
} from "../server/services/stuckCoachService.js";

test("input is capped and cleaned", () => {
  const input = sanitizeStuckInput({
    zoneId: 9,
    attempts: Array.from({ length: 9 }, (_, i) => ({ spell: "x".repeat(500), outcome: i ? "weird" : "lucky", what: "hit the fake" })),
  });
  assert.equal(input.zoneId, 4);
  assert.equal(input.attempts.length, 5);
  assert.equal(input.attempts[0].spell.length, 200);
  assert.equal(input.attempts[0].outcome, "miss");
});

test("prompt shows the pattern, the board, and says lucky plainly", () => {
  const p = buildStuckCoachPrompt(
    sanitizeStuckInput({
      screenGoal: "Ask it to CHECK",
      board: "Top Dummy: fake look-alike; Bottom Dummy: real",
      attempts: [{ spell: "hit the bottom dummy", outcome: "lucky", what: "right one by chance" }],
    })
  );
  assert.match(p, /LUCKY/);
  assert.match(p, /Bottom Dummy: real/);
  assert.match(p, /Never mention shadows/);
});

test("no key: a local hint for the most common problem", async () => {
  const r = await generateStuckCoaching({
    body: { attempts: [{ spell: "hit it", outcome: "miss", what: "the glass lantern cracked" }] },
  });
  assert.equal(r.engine, "local");
  assert.match(r.line, /lantern/);
  assert.match(localStuckHint([{ outcome: "lucky", what: "guessed right" }]), /check/);
});
