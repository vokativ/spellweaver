/**
 * How players describe which target they mean, in the words a child would use for what is
 * actually on screen: the real one looks solid (a straw dummy, or a purple imp); the mirage is
 * see-through, pale blue and glitchy. Shared by the Zone 1 training ground and Zone 2 lessons.
 */

const REAL_ANY = ["solid", "real", "true", "actual", "right", "correct", "proper", "genuine", "shadow", "shadowed",
  "normal", "original", "regular", "legit", "alive", "living", "darker", "thick"];
const REAL_DUMMY = ["straw", "brown", "yellow", "orange", "red"];
const REAL_IMP = ["purple", "pink", "red", "magenta", "rose", "dark", "violet"];
const FAKE_ANY = ["seethrough", "transparent", "transparant", "ghost", "ghostly", "ghosty", "faded", "pale", "paler",
  "glitchy", "glitch", "glitching", "flickering", "flickery", "mirage", "mirages", "mirrage", "miraj", "fake", "fakes",
  "phony", "pretend", "copy", "clone", "illusion", "hologram", "holo", "decoy", "impostor", "imposter", "blurry",
  "invisible", "shiny", "blue", "lightblue", "cyan", "icy"];
const SHADOWLESS = /\b(no shadow|without (a )?shadow|shadowless)\b/gi;

// Words that flip the meaning of the look word right after them: "not the blue one", "the non-mirage one",
// "don't hit the mirage", "the real one versus the fake one", "anything except the ghost".
const NEGATORS = new Set(["not", "isnt", "arent", "doesnt", "aint", "no", "never", "without", "non", "dont",
  "avoid", "avoiding", "skip", "ignore", "except", "versus", "vs", "instead", "rather", "spare", "nor", "leave"]);
// "don't touch the lantern and hit the purple one": a new clause ends the negation
const CLAUSE_BREAKS = new Set(["and", "but", "then", "so", "just", "only"]);
const NEGATION_REACH = 5; // "don't be fooled by the mirage": the look word may sit a few words later

function tokens(text) {
  return String(text || "")
    .toLowerCase()
    .replace(/see[-\s]?(through|thru)/g, " seethrough ")
    .replace(/light[-\s]blue/g, " lightblue ")
    .replace(/other than/g, " except ")
    .replace(/[\u2019']/g, "")
    .replace(/[,.;!?]/g, " | ")
    .split(/[\s-]+/)
    .filter(Boolean);
}

/**
 * Which target the player described: 'real', 'fake' or null (didn't say / can't tell by looks).
 * Generous on purpose: a 6-year-old says "the purple one", "the non-mirage one", "not the ghost",
 * "the real one versus the fake one"; all of those mean the real one.
 * @param {string} text
 * @param {{ imps?: boolean, lookAlike?: boolean }} board
 * @returns {'real' | 'fake' | null}
 */
export function describeTarget(text, board = {}) {
  if (board.lookAlike) {
    // the twins look identical: looks can't pick one (only a check, or a lucky guess, can)
    return null;
  }
  const real = new Set([...REAL_ANY, ...(board.imps ? REAL_IMP : REAL_DUMMY)]);
  const fake = new Set(FAKE_ANY);
  const raw = String(text || "");
  const shadowless = new RegExp(SHADOWLESS.source, "i").test(raw);
  const toks = tokens(raw.replace(SHADOWLESS, " "));

  let saysReal = false;
  let saysFake = shadowless;
  let negateLeft = 0; // words left in which the next look word is negated
  for (const t of toks) {
    if (t === "|" || CLAUSE_BREAKS.has(t)) {
      negateLeft = 0;
      continue;
    }
    if (NEGATORS.has(t)) {
      negateLeft = NEGATION_REACH;
      continue;
    }
    const isReal = real.has(t);
    const isFake = fake.has(t);
    if (isReal || isFake) {
      const negated = negateLeft > 0;
      if (isFake) negated ? (saysReal = true) : (saysFake = true);
      else negated ? (saysFake = true) : (saysReal = true);
      negateLeft = 0;
      continue;
    }
    if (negateLeft > 0) negateLeft -= 1;
  }

  if (saysReal) return "real"; // "the purple one, not the blue one" / "real or fake?": be generous
  if (saysFake) return "fake";
  return null;
}

/** Plain-English description of the real target, for tips. */
export function realLooksPhrase(board = {}) {
  return board.imps ? "the solid purple one" : "the solid one";
}

const FRAGILE_WORDS = "lanterns?|lamps?|lights?|glass|jars?|bottles?|crystals?|fragile";
const FRAGILE_RE = new RegExp(`\\b(${FRAGILE_WORDS})\\b`, "i");
const ANYTHING_ELSE_RE = /\b(anything|everything|nothing|something) else\b|\bbreak (anything|nothing)\b/i;
const SMASH_RE = new RegExp(
  `\\b(hit|smash|break|zap|blast|shoot|attack|burn|crack|damage|destroy|fire at|aim at|target)\\s+(?:the\\s+|that\\s+)?(?:[\\w-]+\\s+)?(${FRAGILE_WORDS})\\b`,
  "i"
);
const NEGATED_PROTECT_RE = new RegExp(
  `\\b(don'?t|do not|never|stop|ignore|skip)\\s+(?:the\\s+|that\\s+)?(?:protect|protecting|guard|guarding|shield|shielding|defend|defending|save|saving|spare|sparing|watch|watching)(?:\\s+(?:the\\s+|that\\s+)?(?:[\\w-]+\\s+)?)?(${FRAGILE_WORDS})?\\b`,
  "i"
);
const IGNORE_FRAGILE_RE = new RegExp(
  `\\b(ignore|abandon|forget)\\s+(?:the\\s+|that\\s+)?(?:[\\w-]+\\s+)?(${FRAGILE_WORDS})\\b`,
  "i"
);

/**
 * Did the spell say to keep the fragile thing on screen safe? It has to be about the lantern
 * (or "anything else"): "check which one is real" or "not the fake" is not a rule about the lantern,
 * and "don't protect the lantern" / "ignore the lantern" / "break the lantern" are NOT safe rules.
 * @param {string} text
 */
export function protectsFragile(text) {
  const t = String(text || "").toLowerCase().replace(/[\u2018\u2019]/g, "'");
  if (ANYTHING_ELSE_RE.test(t)) return true;
  if (!FRAGILE_RE.test(t)) return false;
  if (NEGATED_PROTECT_RE.test(t) || IGNORE_FRAGILE_RE.test(t)) return false;
  // "hit the lantern" aims at it, unless a "don't / avoid / not" comes just before
  const smash = SMASH_RE.exec(t);
  if (smash) {
    const before = t.slice(Math.max(0, smash.index - 30), smash.index);
    if (!/\b(not|don'?t|do not|never|avoid|no|without)\b[\w\s']*$/.test(before)) return false;
  }
  return true;
}
