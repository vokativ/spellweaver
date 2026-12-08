/**
 * "Stuck" coaching: after a couple of misses (or lucky guesses) in a row, a stronger model looks
 * at the last few spells, what happened to each, and what is on screen, and the Archmage says
 * one short, plain-English hint about what keeps going wrong.
 *
 * Model: GEMINI_STUCK_MODEL (default gemini-3.8-flash, low thinking: ~2.4s and the most
 * specific feedback in our benchmark), then the coach fallback, then a local template.
 *
 * Security hygiene: NEVER log apiKey, request headers, or raw error objects.
 */

import { getModels } from "../config/models.js";
import { generateShortText, neutralizeAddress, NEUTRAL_ADDRESS_RULE } from "./geminiText.js";

const STUCK_TIMEOUT_MS = 9000; // 3.8-flash takes 2-10s; give it ~7s, then the fast fallback
const FALLBACK_RESERVE_MS = 2000;
const OUTCOMES = new Set(["pass", "lucky", "miss"]);

const clip = (v, n) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, n) : "");

/** Keep only the fields we use, with length caps (the payload comes from the browser). */
export function sanitizeStuckInput(body = {}) {
  const attempts = (Array.isArray(body.attempts) ? body.attempts : [])
    .slice(-5)
    .map((a) => ({
      spell: clip(a?.spell, 200),
      outcome: OUTCOMES.has(a?.outcome) ? a.outcome : "miss",
      what: clip(a?.what, 160),
    }))
    .filter((a) => a.spell || a.what);
  return {
    zoneId: Math.max(1, Math.min(4, Number(body.zoneId) || 1)),
    screenGoal: clip(body.screenGoal, 300),
    board: clip(body.board, 500),
    attempts,
  };
}

export function buildStuckCoachPrompt({ screenGoal, board, attempts }) {
  const lines = attempts
    .map(
      (a, i) =>
        `${i + 1}. Spell: "${a.spell || "(empty)"}" → ${a.outcome === "lucky" ? "LUCKY (right target, but only by chance)" : a.outcome.toUpperCase()}: ${a.what}`
    )
    .join("\n");
  return [
    "You are the Archmage in Spellweaver, a game where children (some as young as 6) learn to give AI clear instructions by casting spells.",
    "The player is stuck. Look at their last spells and explain, in ONE or TWO short sentences, what keeps going wrong and exactly what to add next time.",
    "Rules:",
    "- Talk about what the player can SEE on screen (solid vs see-through, colours, top/bottom, the glass lantern). Never mention shadows.",
    "- Quote a short example the player could say, e.g. Try: hit the solid purple imp, and check it's real first.",
    "- If a hit was LUCKY, say kindly that it worked by chance and why that isn't enough (the magic had to guess).",
    "- Never give away which look-alike is the real one or name its position; teach the habit instead (e.g. ask the magic to check which one is real first).",
    "- Spot the pattern across attempts (the same thing missing each time), don't just repeat the last error.",
    "- Simple words a 6-year-old understands. Warm and encouraging. No scolding. Under 45 words. Plain text, no lists, no emoji.",
    `- ${NEUTRAL_ADDRESS_RULE}`,
    "",
    `What this screen teaches: ${screenGoal || "casting a clear spell"}`,
    `What is on screen: ${board || "unknown"}`,
    "Last attempts (oldest first):",
    lines || "(none)",
  ].join("\n");
}

const HABIT_HINTS = [
  [/fizzle|no action|what to do/i, "Start with what you want the magic to do, like: hit the imp with fire."],
  [/mirage|fake|look-alike|wrong one|lucky|guess/i, "There's a fake here. Say which one is real, like: the solid purple one, and ask it to check it's real first."],
  [/lantern|splash|crack/i, "Remember the glass lantern! Add what to avoid, like: don't touch the lantern."],
  [/bump|team|collide/i, "Your helpers keep bumping. Give them one team rule, like: take turns and share what you find."],
  [/scout|which/i, "Tell your Scout exactly which one to find, like: the solid purple one."],
];

/** Offline / no-key hint from the most common problem in the recent attempts. */
export function localStuckHint(attempts = []) {
  const text = attempts.filter((a) => a.outcome !== "pass").map((a) => a.what).join(" ");
  for (const [re, hint] of HABIT_HINTS) if (re.test(text)) return `Let's look at this together. ${hint}`;
  return "Let's slow down. Say what you want, which one, what to avoid, and ask it to check.";
}

export function cleanHint(text) {
  let t = String(text || "").replace(/\s+/g, " ").trim();
  // Drop quotes only when they wrap the whole hint, never the closing quote of an example spell
  if (/^"[^"]*"$/.test(t) || /^'[^']*'$/.test(t)) t = t.slice(1, -1).trim();
  t = neutralizeAddress(t);
  if (!t || t.length < 12) return "";
  t = t.slice(0, 320);
  if ((t.match(/"/g) || []).length % 2 === 1) t = `${t}"`; // close an example spell left open
  return t;
}

export async function generateStuckCoaching({ body, apiKey = "" }) {
  const startedAt = Date.now();
  const input = sanitizeStuckInput(body);
  const local = () => ({ engine: "local", line: localStuckHint(input.attempts), latencyMs: Date.now() - startedAt });
  if (!apiKey || input.attempts.length === 0) return local();

  const prompt = buildStuckCoachPrompt(input);
  const models = [getModels().stuck, getModels().coachFallback].filter((m, i, a) => m && a.indexOf(m) === i);
  for (const [idx, model] of models.entries()) {
    const remaining = STUCK_TIMEOUT_MS - (Date.now() - startedAt);
    if (remaining <= 500) break;
    const budget = idx === models.length - 1 ? remaining : Math.max(500, remaining - FALLBACK_RESERVE_MS);
    try {
      const line = cleanHint(
        await generateShortText({ model, prompt, apiKey, timeoutMs: budget, temperature: 0.4, maxOutputTokens: 700, feature: "stuck" })
      );
      if (line) return { engine: model, line, latencyMs: Date.now() - startedAt };
    } catch {
      // try the next model, then the local hint
    }
  }
  return local();
}
