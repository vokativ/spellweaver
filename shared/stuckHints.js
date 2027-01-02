/**
 * Shared local hints when a player misses the same lesson several times.
 * Reused by both server/services/stuckCoachService.js and client src/game/stuckCoach.ts
 * so static offline hosting (no /api server) still gives helpful coaching.
 */

const HABIT_HINTS = [
  [/scroll|source|against what|look-alike|identical/i, "Point straight to the Field Scroll in your spell, like: check the Field Scroll first."],
  [/fizzle|no action|what to do/i, "Start with what you want the magic to do, like: hit the imp with fire."],
  [/see-through|mirage|wrong one|fake/i, "One target is see-through and fake. Say which one is real, like: the solid one, or where it stands."],
  [/lucky|guess/i, "That worked by chance. Add the exact target — or check the Field Scroll if one is on screen."],
  [/lantern|splash|crack/i, "Remember the glass lantern! Add what to avoid, like: don't touch the lantern."],
  [/ring|burn|stay/i, "Say both rules together: it moves with me and doesn't hurt me."],
  [/bump|team|collide/i, "Your helpers keep bumping. Give them one team rule, like: take turns and share what you find."],
  [/scout|which/i, "Tell your Scout exactly which one to find, like: the solid purple one."],
];

/**
 * Offline / no-key hint from the most common problem in the recent attempts.
 * @param {Array<{ spell?: string, outcome?: string, what?: string }>} [attempts]
 * @returns {string}
 */
export function localStuckHint(attempts = []) {
  const list = Array.isArray(attempts) ? attempts : [];
  const text = list.filter((a) => a?.outcome !== "pass").map((a) => String(a?.what || "")).join(" ");
  for (const [re, hint] of HABIT_HINTS) {
    if (re.test(text)) return `Let's look at this together. ${hint}`;
  }
  return "Let's slow down. Say what you want, which one, and what to keep safe.";
}
