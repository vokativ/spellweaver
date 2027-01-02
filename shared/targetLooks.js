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
const ANYTHING_ELSE_RE =
  /\b(?:not|don'?t|do not|never|avoid|without|no|spare|leave)\b[^.!?;]{0,20}\b(?:anything|everything)\s+else\b|\b(?:don'?t|do not|never|not|won'?t)\s+(?:hit|harm|hurt|break|damage|touch|strike)\s+(?:anything|nothing)\b|\bbreak nothing\b|\bkeep\s+(?:everything|anything)\s+else\s+safe\b/i;
const SMASH_RE = new RegExp(
  `\\b(hit|hitting|strike|striking|smash|smashing|break|breaking|zap|zapping|blast|blasting|shoot|shooting|attack|attacking|burn|burning|crack|cracking|damage|damaging|destroy|destroying|fire at|aim at|target|targeting)\\s+(?:the\\s+|that\\s+)?(?:[\\w-]+\\s+)?(${FRAGILE_WORDS})\\b`,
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
const PROTECT_FRAGILE_BEFORE_RE = new RegExp(
  `\\b(?:protect|protecting|guard|guarding|shield|shielding|defend|defending|save|saving|spare|sparing|watch|watching|preserve|preserving)\\b(?:(?!\\b(?:and|but|then|or)\\b)[^.!?;]){0,28}\\b(${FRAGILE_WORDS})\\b`,
  "i"
);
const AVOID_FRAGILE_BEFORE_RE = new RegExp(
  `\\b(?:avoid|avoiding|miss|missing|skip|skipping|stay\\s+away\\s+from|keep\\s+away\\s+from|away\\s+from|without\\s+(?:hitting|hurting|harming|touching|breaking|cracking|damaging|burning|striking|blasting|zapping|destroying)|don'?t|do\\s+not|never|not|no|except|besides)\\b(?:(?!\\b(?:and|but|then)\\b)[^.!?;]){0,30}\\b(${FRAGILE_WORDS})\\b`,
  "i"
);
const FRAGILE_SAFE_AFTER_RE = new RegExp(
  `\\b(${FRAGILE_WORDS})\\b[^.!?;]{0,18}\\b(?:safe|unharmed|intact|untouched|out\\s+of\\s+harm|protected|spared|alone)\\b`,
  "i"
);

/**
 * Did the spell explicitly say to keep the fragile thing on screen safe?
 * Bare mentions ("hit the dummy next to the lanterns") and attacks ("strike the lanterns") return false.
 * @param {string} text
 */
export function protectsFragile(text) {
  const t = String(text || "").toLowerCase().replace(/[\u2018\u2019]/g, "'");
  if (ANYTHING_ELSE_RE.test(t)) return true;
  if (!FRAGILE_RE.test(t)) return false;
  if (NEGATED_PROTECT_RE.test(t) || IGNORE_FRAGILE_RE.test(t)) return false;
  // "hit / strike the lantern" aims at it, unless a "don't / avoid / not" comes just before
  const smash = SMASH_RE.exec(t);
  if (smash) {
    const before = t.slice(Math.max(0, smash.index - 30), smash.index);
    if (!/\b(not|don'?t|do not|never|avoid|no|without)\b[\w\s']*$/.test(before)) return false;
  }
  return (
    PROTECT_FRAGILE_BEFORE_RE.test(t) ||
    AVOID_FRAGILE_BEFORE_RE.test(t) ||
    FRAGILE_SAFE_AFTER_RE.test(t)
  );
}

const RING_MOVES_RE =
  /\b(moves?|moving|follows?|following|stays?\s+(?:with|on|around)\s+me|goes?\s+(?:with\s+me|where\s+i\s+go)|with\s+me|around\s+me|wherever\s+i\s+go|travels?\s+with|comes?\s+with\s+me|tracks?\s+me)\b/gi;
const RING_MOVES_NEGATOR_RE =
  /(?:\b(?:don't|dont|do\s+not|doesn't|doesnt|does\s+not|won't|wont|will\s+not|never|not|without)\s+(?:really\s+)?|\b(?:don't|dont|do\s+not|doesn't|doesnt|does\s+not|won't|wont|will\s+not|never|not)\s+(?:move|moving|follow|following|stay|go|come|travel|track)\s+)$/i;
const RING_HARMLESS_VERB_RE =
  /\b(?:doesn't|doesnt|does\s+not|don't|dont|do\s+not|won't|wont|will\s+not|not|never|without)\s+(?:hurt(?:ing)?|burn(?:ing)?|harm(?:ing)?|zap(?:ping)?|sting(?:ing)?|singe(?:ing)?)(?:\s+me)?\b/i;
const RING_HARMLESS_ADJ_RE = /\b(?:safe|harmless|gentle)\b/gi;
const RING_ADJ_NEGATOR_RE =
  /\b(?:not|isn't|isnt|is\s+not|aren't|arent|never|hardly)\s+(?:very\s+|really\s+)?$/i;

/**
 * Shared Protection Ring rule evaluator for both BattleArena and Mistake Review.
 * Normalizes curly apostrophes and rejects negated claims ("does not move with me", "is not safe").
 * @param {string} text
 * @returns {{ moves: boolean, harmless: boolean }}
 */
export function evaluateProtectionRingRules(text) {
  const t = String(text || "").replace(/[\u2018\u2019]/g, "'");
  const clausePrefix = (idx) => {
    const before = t.slice(0, idx);
    const cut = Math.max(
      before.lastIndexOf("."),
      before.lastIndexOf("!"),
      before.lastIndexOf("?"),
      before.lastIndexOf(";"),
      before.lastIndexOf(",")
    );
    return cut >= 0 ? before.slice(cut + 1) : before;
  };

  let moves = false;
  RING_MOVES_RE.lastIndex = 0;
  let m;
  while ((m = RING_MOVES_RE.exec(t)) !== null) {
    if (!RING_MOVES_NEGATOR_RE.test(clausePrefix(m.index))) {
      moves = true;
      break;
    }
  }

  let harmless = RING_HARMLESS_VERB_RE.test(t);
  if (!harmless) {
    RING_HARMLESS_ADJ_RE.lastIndex = 0;
    let a;
    while ((a = RING_HARMLESS_ADJ_RE.exec(t)) !== null) {
      if (!RING_ADJ_NEGATOR_RE.test(clausePrefix(a.index))) {
        harmless = true;
        break;
      }
    }
  }

  return { moves, harmless };
}
