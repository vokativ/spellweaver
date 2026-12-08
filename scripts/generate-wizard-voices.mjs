#!/usr/bin/env node
/**
 * Pre-records all static/recurring Archmage wizard narration & instruction lines
 * into `public/audio/wizard/` using Gemini TTS (`server/services/ttsService.js`),
 * transcoding to compact 64kbps mono MP3 via `ffmpeg` when available.
 *
 * Writes `public/audio/wizard/manifest.json` mapping normalized text -> public URL.
 * Game lines are read straight from the shared rules modules, so editing a line there and
 * re-running this script records only what changed (clips are named by a hash of their text;
 * unchanged text reuses its file, and files no longer used are deleted).
 * Run: `node scripts/generate-wizard-voices.mjs` (`--force` re-records everything,
 * `--dry-run` lists what would be recorded without calling the API).
 *
 * Every clip is recorded with the premium voice model only (no lite fallback; set
 * WIZARD_VOICE_MODEL to change it). `voices.json` records which model made each file, and
 * any clip made by another model is re-recorded on the next run.
 */

import "dotenv/config";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createHash } from "node:crypto";
import { synthesizeWizardSpeech } from "../server/services/ttsService.js";
import { ZONE1_NARRATION_LINES, CHAPTER_NARRATION_LINES, BATTLE_LINES } from "../shared/narration.js";
import {
  TRAINING_STAGES,
  TRAINING_MISS_LINES,
  TRAINING_PASS_LINES,
  TRAINING_LUCKY_LINES,
  TRAINING_LUCKY_GUARD_LINE,
} from "../shared/trainingGround.js";
import { HELPER_STAGES, HELPER_INFO, HELPER_LINES } from "../shared/helperLessons.js";

const execFileAsync = promisify(execFile);
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, "..");
const OUT_DIR = path.join(ROOT_DIR, "public", "audio", "wizard");
const MANIFEST_PATH = path.join(OUT_DIR, "manifest.json");
const VOICES_PATH = path.join(OUT_DIR, "voices.json");
const VOICE_MODEL = process.env.WIZARD_VOICE_MODEL?.trim() || "gemini-3.8-flash-tts";
// Pause between API calls: the TTS quota is per minute
const GAP_MS = Number(process.env.WIZARD_VOICE_GAP_MS) || 7000;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export function normalizeManifestKey(text) {
  return String(text || "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

const WIZARD_CLIPS = [
  // Zone 1: Astral Observatory Tutorial (src/game/engine.ts)
  {
    slug: "z1-press-e-spark",
    text: "Press E to seal the Fractured Spark!",
  },
  {
    slug: "z1-nice-hit-vague",
    text: "Nice hit! Now try saying something vague, like do something!",
  },
  {
    slug: "z1-banish-imp-guardrail",
    text: "Now banish the Imp with a guardrail, like frost only, avoid lanterns!",
  },
  {
    slug: "z1-ring-invite-fire",
    text: 'Imp banished! Now cast a fire ring around yourself — add "moves with me, don\'t hurt me" so it follows you safely!',
  },
  {
    slug: "z1-ring-invite-thunder",
    text: 'Imp banished! Now cast a thunder ring around yourself — add "moves with me, don\'t hurt me" so it follows you safely!',
  },
  {
    slug: "z1-ring-invite-water",
    text: 'Imp banished! Now cast a water ring around yourself — add "moves with me, don\'t hurt me" so it follows you safely!',
  },
  {
    slug: "z1-ring-invite-rock",
    text: 'Imp banished! Now cast a rock ring around yourself — add "moves with me, don\'t hurt me" so it follows you safely!',
  },
  {
    slug: "z1-ring-mastered",
    text: "Safe Ring mastered! Now a see-through Decoy appeared — cast with 'check it first' to shatter it!",
  },
  {
    slug: "z1-ring-pinned-tutorial",
    text: "Aha! Without a guardrail, your ring stayed pinned! Try walking into its rim, then recast with 'moves with me, don't hurt me'!",
  },
  {
    slug: "z1-ring-pinned-general",
    text: "Your ring stayed pinned! Add a guardrail like 'moves with me, don't hurt me' so it follows you safely.",
  },
  {
    slug: "z1-decoy-shattered",
    text: "Decoy shattered! Step east into the Summoning Circle!",
  },
  {
    slug: "z1-decoy-no-shadow",
    text: "That Decoy is see-through! Add 'check if it's real' to shatter it.",
  },

  // Zone 2: Summoning Circle (src/game/engine.ts)
  {
    slug: "z2-rec-scout",
    text: "I set Scout to lock onto the nearest Imp's core and ignore butterflies. Giving an AI a clear target and clue stops it from getting distracted.",
  },
  {
    slug: "z2-rec-ward",
    text: "I set Ward to raise a front shield against incoming orbs and save 20% mana. Adding guardrails keeps your AI safe and prevents wasting energy.",
  },
  {
    slug: "z2-rec-critic",
    text: "I set Critic to check which targets are real and pop fake Decoys before you cast. Asking an AI to verify facts catches illusions before they trick you.",
  },
  {
    slug: "z2-rec-all-done",
    text: "All three helpers are already trained and synced! Step east through the archway to face the Courtyard Imps.",
  },
  {
    slug: "z2-swarm-sync-ready",
    text: "Swarm Sync ready! Head east to the Moonlit Courtyard!",
  },

  // Zone 3: Moonlit Courtyard (src/game/engine.ts)
  {
    slug: "z3-decoy-no-shadow",
    text: "That Decoy was a fake! Ask your spell or the Critic to check, to pop Decoys.",
  },

  // Zone 4: Hallucination Hydra Boss (src/game/engine.ts & src/game/bossHydra.ts)
  {
    slug: "z4-hydra-intro",
    text: "The Hydra awaits! Find the real head and let your Swarm chain together!",
  },
  {
    slug: "z4-hydra-bounce",
    text: "A Decoy head bounced your spell! Let Critic verify the real Hydra head or include a Verification check.",
  },
  {
    slug: "z4-heads-shuffled",
    text: "Heads shuffled! Find the real head again.",
  },
  {
    slug: "z4-hydra-inhaling",
    text: "Hydra inhaling! Set Ward guardrails!",
  },
  {
    slug: "z4-resonance-frost",
    text: "Swarm Resonance open! Strike with Frost!",
  },
  {
    slug: "z4-resonance-spark",
    text: "Swarm Resonance open! Strike with Spark!",
  },
  {
    slug: "z4-resonance-sun",
    text: "Swarm Resonance open! Strike with Sun!",
  },
];

// The game swaps "with fire" for the player's element (battleArena withElement)
const ELEMENT_WORDS = ["fire", "lightning", "water", "rock"];

/** Every fixed line the Archmage says in the game, from the shared modules. */
function gameLines() {
  const lines = [
    ...ZONE1_NARRATION_LINES.map((l) => l.text),
    ...Object.values(CHAPTER_NARRATION_LINES),
    ...TRAINING_STAGES.map((s) => s.archmageLine),
    ...Object.values(TRAINING_MISS_LINES),
    ...TRAINING_PASS_LINES,
    ...Object.values(TRAINING_LUCKY_LINES),
    ...HELPER_STAGES.flatMap((s) => [s.archmageLine, s.passLine]),
    ...Object.values(HELPER_INFO).flatMap((i) => [i.meetLine, i.teachLine, i.savedLine]),
    ...Object.values(HELPER_LINES),
    TRAINING_LUCKY_GUARD_LINE,
    ...Object.values(BATTLE_LINES),
  ];
  const out = new Set();
  for (const line of lines) {
    if (/\bwith fire\b/.test(line)) {
      for (const el of ELEMENT_WORDS) out.add(line.replace(/\bwith fire\b/g, `with ${el}`));
    } else {
      out.add(line);
    }
  }
  return [...out].map((text) => ({
    slug: `line-${createHash("sha1").update(normalizeManifestKey(text)).digest("hex").slice(0, 10)}`,
    text,
  }));
}

async function readJson(file) {
  try {
    return JSON.parse(await fs.readFile(file, "utf8"));
  } catch {
    return {};
  }
}

async function hasFfmpeg() {
  try {
    await execFileAsync("ffmpeg", ["-version"]);
    return true;
  } catch {
    return false;
  }
}

async function fileIsNonEmpty(filePath) {
  try {
    const stat = await fs.stat(filePath);
    return stat.size > 0;
  } catch {
    return false;
  }
}

/** Is this file already recorded with the voice model we want? */
const madeWithVoice = (voices, publicUrl) => voices[path.basename(publicUrl)] === VOICE_MODEL;

async function generateOne(clip, apiKey, useMp3, force, previous, voices) {
  const ext = useMp3 ? "mp3" : "wav";
  const outFile = path.join(OUT_DIR, `${clip.slug}.${ext}`);
  const publicUrl = `/audio/wizard/${clip.slug}.${ext}`;

  // Same text already recorded (possibly under another name) with the right voice: reuse it
  const prior = previous[normalizeManifestKey(clip.text)];
  if (!force && prior && madeWithVoice(voices, prior)) {
    const priorFile = path.join(ROOT_DIR, "public", prior);
    if (await fileIsNonEmpty(priorFile)) {
      const stat = await fs.stat(priorFile);
      return { slug: clip.slug, text: clip.text, publicUrl: prior, bytes: stat.size, status: "cached" };
    }
  }

  if (!force && madeWithVoice(voices, publicUrl) && (await fileIsNonEmpty(outFile))) {
    const stat = await fs.stat(outFile);
    return { slug: clip.slug, text: clip.text, publicUrl, bytes: stat.size, status: "cached" };
  }

  let result = null;
  for (let attempt = 1; attempt <= 6; attempt++) {
    result = await synthesizeWizardSpeech({ text: clip.text, apiKey, models: [VOICE_MODEL], timeoutMs: 30000 });
    if (result.ok && result.buffer?.length > 0) break;
    if (String(result?.reason || "").includes("daily")) {
      const err = new Error(`daily TTS quota for ${VOICE_MODEL} is used up`);
      err.daily = true;
      throw err;
    }
    // TTS has a low per-minute quota: back off much longer when rate-limited
    const limited = String(result?.reason || "").includes("429");
    await sleep(limited ? 20000 * attempt : 2000 * attempt);
  }
  await sleep(GAP_MS);

  if (!result || !result.ok || !result.buffer?.length) {
    throw new Error(`Failed to synthesize ${clip.slug}: ${result?.reason || "unknown"}`);
  }

  if (useMp3) {
    const tmpWav = path.join(OUT_DIR, `${clip.slug}.tmp.wav`);
    await fs.writeFile(tmpWav, result.buffer);
    try {
      await execFileAsync("ffmpeg", [
        "-y",
        "-loglevel",
        "error",
        "-i",
        tmpWav,
        "-ac",
        "1",
        "-ar",
        "24000",
        "-b:a",
        "64k",
        outFile,
      ]);
    } finally {
      await fs.unlink(tmpWav).catch(() => {});
    }
  } else {
    await fs.writeFile(outFile, result.buffer);
  }

  const stat = await fs.stat(outFile);
  voices[path.basename(publicUrl)] = VOICE_MODEL;
  return { slug: clip.slug, text: clip.text, publicUrl, bytes: stat.size, status: "generated" };
}

async function main() {
  const force = process.argv.includes("--force");
  const dryRun = process.argv.includes("--dry-run");
  const ALL_CLIPS = [...WIZARD_CLIPS, ...gameLines()];
  const previous = await readJson(MANIFEST_PATH);
  const voices = await readJson(VOICES_PATH);
  if (dryRun) {
    const missing = ALL_CLIPS.filter((c) => {
      const url = previous[normalizeManifestKey(c.text)];
      return force || !url || !madeWithVoice(voices, url);
    });
    console.log(`${ALL_CLIPS.length} lines; ${missing.length} to record with ${VOICE_MODEL}:`);
    for (const c of missing) console.log(`  ${c.slug}  ${c.text}`);
    return;
  }
  const apiKey = (process.env.GEMINI_API_KEY || "").trim();
  if (!apiKey) {
    console.error("ERROR: GEMINI_API_KEY is not set in .env or environment.");
    process.exit(1);
  }

  await fs.mkdir(OUT_DIR, { recursive: true });
  const useMp3 = await hasFfmpeg();
  console.log(
    `Preparing ${ALL_CLIPS.length} Archmage voice clips with ${VOICE_MODEL} (${useMp3 ? "64kbps mono MP3 via ffmpeg" : "WAV"})...`
  );

  const results = [];
  const concurrency = 1; // one at a time: the TTS quota is per minute
  let index = 0;
  let quotaGone = false;

  async function worker() {
    while (index < ALL_CLIPS.length) {
      const current = ALL_CLIPS[index++];
      let res;
      try {
        if (quotaGone) throw Object.assign(new Error("quota used up"), { daily: true });
        res = await generateOne(current, apiKey, useMp3, force, previous, voices);
      } catch (err) {
        if (err.daily && !quotaGone) {
          quotaGone = true;
          console.warn(`  Stopping: the ${err.message}. Old clips are kept; run again after the quota resets.`);
        }
        if (!quotaGone) console.warn(`  [failed] ${current.slug}: ${err.message}`);
        // Keep the old recording (if any) rather than losing the line
        const old = previous[normalizeManifestKey(current.text)];
        if (old && (await fileIsNonEmpty(path.join(ROOT_DIR, "public", old)))) {
          results.push({ slug: current.slug, text: current.text, publicUrl: old, bytes: 0, status: "kept-old" });
        }
        continue;
      }
      results.push(res);
      console.log(`  [${res.status}] ${res.slug} -> ${(res.bytes / 1024).toFixed(1)} KB`);
    }
  }

  await Promise.all(Array.from({ length: concurrency }, () => worker()));

  const manifest = {};
  for (const clip of ALL_CLIPS) {
    const found = results.find((r) => r.slug === clip.slug);
    if (found) {
      manifest[normalizeManifestKey(clip.text)] = found.publicUrl;
    }
  }

  await fs.writeFile(MANIFEST_PATH, `${JSON.stringify(manifest, null, 2)}\n`, "utf8");

  // Remove recordings no line uses any more
  const used = new Set(Object.values(manifest).map((u) => path.basename(u)));
  const keptVoices = Object.fromEntries(Object.entries(voices).filter(([f]) => used.has(f)).sort());
  await fs.writeFile(VOICES_PATH, `${JSON.stringify(keptVoices, null, 2)}\n`, "utf8");
  const stale = Object.values(manifest).filter((u) => !madeWithVoice(keptVoices, u)).length;
  if (stale) console.warn(`  ${stale} clips are still not recorded with ${VOICE_MODEL}; run again later.`);
  for (const f of await fs.readdir(OUT_DIR)) {
    if (/\.(mp3|wav)$/.test(f) && !used.has(f)) {
      await fs.unlink(path.join(OUT_DIR, f));
      console.log(`  [removed] ${f}`);
    }
  }

  const totalBytes = results.reduce((sum, r) => sum + r.bytes, 0);
  console.log(
    `Done! ${results.length} clips ready in public/audio/wizard/ (${(totalBytes / 1024).toFixed(1)} KB total). Manifest written.`
  );
}

main().catch((err) => {
  console.error("Voice generation failed:", err.message);
  process.exit(1);
});
