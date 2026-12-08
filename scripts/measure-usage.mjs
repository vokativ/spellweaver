#!/usr/bin/env node
/**
 * Measures real token usage per kind of Gemini call, so the cost estimate rests on numbers,
 * not guesses. Makes a small number of real API calls with GEMINI_API_KEY from .env
 * (about 30 calls in total, typically well under $0.05) and writes
 * docs/cost/measured-usage.json: average tokens per call for each feature and model.
 *
 * Run: `node scripts/measure-usage.mjs` (then `node scripts/estimate-cost.mjs`).
 * The key is read from the environment and never printed.
 */

import "dotenv/config";
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

process.env.NODE_ENV = "test"; // keep the per-call usage log lines quiet; we print a summary instead

const { evaluateCast } = await import("../server/services/decisionsService.js");
const { generateStuckCoaching } = await import("../server/services/stuckCoachService.js");
const { generateZoneCoachReview } = await import("../server/services/coachService.js");
const { synthesizeWizardSpeech } = await import("../server/services/ttsService.js");
const { usageSnapshot, resetUsage } = await import("../server/services/usageMeter.js");
const { trainingEncounterContext } = await import("../shared/trainingGround.js");

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.resolve(__dirname, "..", "docs", "cost", "measured-usage.json");

const apiKey = process.env.GEMINI_API_KEY?.trim();
if (!apiKey) {
  console.error("GEMINI_API_KEY is not set (put it in .env). Nothing measured.");
  process.exit(1);
}

// Representative spells: good, vague, lucky and wrong, across the encounters
const CASTS = [
  [0, "Hit the dummy with fire"],
  [1, "hit the one that is not see-through"],
  [2, "hit the dummy"],
  [3, "check which one is real first, then hit it, don't touch the lantern"],
  [4, "hit the purple imp with thunder"],
  [4, "fire"],
  [4, "Hit the non-mirage imp with water, avoid the lantern, check it's real first"],
  [1, "zap the blue one"],
];

const STUCK = [
  {
    zoneId: 1,
    screenGoal: "ask the magic to check which twin is real",
    board: "two identical dummies, one is a fake; a glass lantern in front",
    attempts: [
      { spell: "hit the dummy", outcome: "miss", what: "hit the fake one" },
      { spell: "hit the bottom dummy", outcome: "lucky", what: "named the real one but did not ask to check" },
    ],
  },
  {
    zoneId: 3,
    screenGoal: "cast a protection ring that moves with you and doesn't hurt you",
    board: "two volley imps aiming at the wizard",
    attempts: [
      { spell: "make a ring", outcome: "miss", what: "ring stayed behind and burned the wizard" },
      { spell: "shield ring please", outcome: "miss", what: "ring stayed behind and burned the wizard" },
    ],
  },
];

const HISTORY = Array.from({ length: 10 }, (_, i) => ({
  zoneId: 1,
  transcript: CASTS[i % CASTS.length][1],
  outcome: i % 3 === 0 ? "miscast" : "solid",
  spellSchool: "solar_bolt",
  habits: { clear_goal: 0.9, context_pointing: 0.5, constraints_guardrails: 0.3, verification: 0.2 },
  timestamp: Date.now() - (10 - i) * 30000,
}));

// Dynamic lines that are not pre-recorded (AI tips and hints) are spoken via TTS
const TTS_LINES = [
  "Nice try! Say which imp you mean, like the solid purple one, so the magic doesn't guess.",
  "You remembered the lantern, well done. Now ask your spell to check which dummy is real first.",
  "Your helpers keep bumping into each other. Give them one team rule, like: take turns.",
];

async function main() {
  resetUsage();
  for (const [stage, transcript] of CASTS) {
    await evaluateCast({ transcript, encounter: trainingEncounterContext(stage), apiKey });
    process.stdout.write(".");
  }
  for (const body of STUCK) {
    await generateStuckCoaching({ body, apiKey });
    process.stdout.write(".");
  }
  await generateZoneCoachReview({ zoneId: 1, zoneName: "Zone 1", castHistory: HISTORY, apiKey });
  process.stdout.write(".");
  for (const text of TTS_LINES) {
    await synthesizeWizardSpeech({ text, apiKey });
    process.stdout.write(".");
  }
  console.log("");

  const rows = usageSnapshot().map((r) => ({
    feature: r.feature,
    model: r.model,
    calls: r.calls,
    avgInTok: Math.round(r.inTok / r.calls),
    avgOutTok: Math.round(r.outTok / r.calls),
    avgThinkTok: Math.round(r.thinkTok / r.calls),
    avgAudioOutTok: Math.round(r.audioOutTok / r.calls),
    avgImageOutTok: Math.round(r.imageOutTok / r.calls),
  }));
  const out = {
    measuredAt: new Date().toISOString().slice(0, 10),
    note: "Average tokens per API call, from scripts/measure-usage.mjs. 'cast' rows are per scoring call; the tip rows are the parallel coaching tips a cast may add.",
    castsSampled: CASTS.length,
    rows,
  };
  await fs.mkdir(path.dirname(OUT), { recursive: true });
  await fs.writeFile(OUT, JSON.stringify(out, null, 2) + "\n");
  console.table(rows);
  console.log(`Wrote ${path.relative(process.cwd(), OUT)}`);
}

main().catch((err) => {
  console.error("Measurement failed:", err?.message || "unknown error");
  process.exit(1);
});
