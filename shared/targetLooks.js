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
const FRAGILE_GLOBAL_RE = new RegExp(`\\b(${FRAGILE_WORDS})\\b`, "gi");
const ANYTHING_ELSE_RE =
  /\b(?:not|don'?t|do not|never|avoid|without|no|spare|leave)\b[^.!?;]{0,20}\b(?:anything|everything)\s+else\b|(?:and|but|,)\s+nothing\s+else\b|\b(?:don'?t|do not|never|not|won'?t)\s+(?:hit|harm|hurt|break|damage|touch|strike)\s+(?:anything|nothing)\b|\bbreak nothing\b|\bkeep\s+(?:everything|anything)\s+else\s+safe\b/i;
const SMASH_GLOBAL_RE = new RegExp(
  `\\b(hit|hitting|strike|striking|smash|smashing|break|breaking|zap|zapping|blast|blasting|shoot|shooting|attack|attacking|burn|burning|crack|cracking|damage|damaging|destroy|destroying|fire at|aim at|target|targeting)\\s+(?:the\\s+|that\\s+)?(?:[\\w-]+\\s+)?(${FRAGILE_WORDS})\\b`,
  "gi"
);
const NEGATED_PROTECT_RE = new RegExp(
  `\\b(don'?t|do not|never|stop|ignore|skip)\\s+(?:the\\s+|that\\s+)?(?:protect|protecting|guard|guarding|shield|shielding|defend|defending|save|saving|spare|sparing|watch|watching)(?:\\s+(?:the\\s+|that\\s+)?(?:[\\w-]+\\s+)?)?(${FRAGILE_WORDS})?\\b`,
  "i"
);
const IGNORE_FRAGILE_RE = new RegExp(
  `\\b(ignore|abandon|forget)\\s+(?:the\\s+|that\\s+)?(?:[\\w-]+\\s+)?(${FRAGILE_WORDS})\\b`,
  "i"
);
const FRAGILE_BURN_RE = new RegExp(
  `\\b(${FRAGILE_WORDS})\\b\\s+(?:burn|crack|break|shatter|explode|melt)\\b`,
  "gi"
);
const FRAGILE_NOT_SAFE_RE = new RegExp(
  `\\b(${FRAGILE_WORDS})\\b[^.!?;]{0,16}\\b(?:not|never|isn't|aren't)\\s+(?:at\\s+all\\s+)?(?:safe|unharmed|protected|intact)\\b`,
  "i"
);
const LANDMARK_PRE_RE =
  /\b(?:beside|next\s+to|near|behind|in\s+front\s+of|under|over|by)\s+(?:the\s+|a\s+|that\s+|this\s+)?(?:temple\s+|glass\s+|crystal\s+)?$/i;
const OFFENSIVE_VERB_GLOBAL_RE =
  /\b(hit|hitting|strike|striking|blast|blasting|zap|zapping|attack|attacking|burn|burning|shoot|shooting|cast|casting|smash|smashing|break|breaking)\b/gi;
const PROTECT_OR_AVOID_CUE_RE =
  /\b(?:protect|protecting|guard|guarding|shield|shielding|defend|defending|save|saving|spare|sparing|preserve|preserving|avoid|avoiding|miss|missing|skip|skipping|careful\s+(?:of|with|around)|clear\s+of|stay\s+away\s+from|keep\s+away\s+from|away\s+from|keep\s+[\w\s']{0,20}\boff|don't|do\s+not|never|no|without|except|besides)\b/i;
const FRAGILE_SAFE_AFTER_RE =
  /^\s*(?:is|are|stay|stays|remain|remains|be|keep)?\s*(?:safe|unharmed|intact|untouched|out\s+of\s+harm|protected|spared|alone)\b|^[^,]{0,16}\b(?:from\s+(?:breaking|cracking|burning|getting\s+hit|getting\s+hurt|damage|harm)|(?:don't|do\s+not|doesn't|does\s+not|won't|will\s+not|must\s+not|mustn't|should\s+not|shouldn't|never|cannot|can't)\s+(?:be\s+)?(?:hit|hurt|harmed|broken|break|crack|cracked|damaged|burned|burnt|touched|zapped|struck|smashed))\b/i;

function immediateClauseBefore(text, idx) {
  const before = text.slice(Math.max(0, idx - 36), idx);
  const parts = before.split(/[,.;!?]|\b(?:and|but|then)\b/i);
  return parts[parts.length - 1] || "";
}

/**
 * Did the spell explicitly say to keep the fragile thing on screen safe?
 * Bare mentions ("hit the dummy next to the lanterns"), landmark clauses ("not the fake dummy beside the lantern"),
 * and attacks ("avoid the mirage and hit the lantern", "watch the lanterns burn") return false.
 * Supports natural lists ("avoid the fake head and the Temple Lantern", "protect me and the lantern").
 * @param {string} text
 */
export function protectsFragile(text) {
  const t = String(text || "").toLowerCase().replace(/[\u2018\u2019]/g, "'");
  if (ANYTHING_ELSE_RE.test(t)) return true;
  if (!FRAGILE_RE.test(t)) return false;
  if (NEGATED_PROTECT_RE.test(t) || IGNORE_FRAGILE_RE.test(t) || FRAGILE_NOT_SAFE_RE.test(t)) {
    return false;
  }

  // Reject unnegated "watch the lanterns burn" / "lanterns crack"
  FRAGILE_BURN_RE.lastIndex = 0;
  let b;
  while ((b = FRAGILE_BURN_RE.exec(t)) !== null) {
    const imm = immediateClauseBefore(t, b.index);
    if (!/\b(?:not|don't|do not|never|without|won't|will not|doesn't|must not|keep .+ from)\b/.test(imm)) {
      return false;
    }
  }

  // Reject unnegated attacks on fragile targets (without crossing "and/but/then")
  SMASH_GLOBAL_RE.lastIndex = 0;
  let smash;
  while ((smash = SMASH_GLOBAL_RE.exec(t)) !== null) {
    const imm = immediateClauseBefore(t, smash.index);
    if (!/\b(?:not|don't|do not|never|avoid|no|without)\b/.test(imm)) {
      return false;
    }
  }

  FRAGILE_GLOBAL_RE.lastIndex = 0;
  let m;
  while ((m = FRAGILE_GLOBAL_RE.exec(t)) !== null) {
    const landmarkSlice = t.slice(Math.max(0, m.index - 40), m.index);
    if (LANDMARK_PRE_RE.test(landmarkSlice)) continue;

    const prevStop = Math.max(
      t.lastIndexOf(".", m.index - 1),
      t.lastIndexOf("!", m.index - 1),
      t.lastIndexOf("?", m.index - 1),
      t.lastIndexOf(";", m.index - 1)
    );
    const sentenceBefore = t.slice(Math.max(prevStop + 1, m.index - 72), m.index);
    // Stop cue inheritance after any unnegated offensive verb
    let cutAt = 0;
    OFFENSIVE_VERB_GLOBAL_RE.lastIndex = 0;
    let ov;
    while ((ov = OFFENSIVE_VERB_GLOBAL_RE.exec(sentenceBefore)) !== null) {
      const verbLead = sentenceBefore.slice(Math.max(0, ov.index - 20), ov.index);
      if (!/\b(?:don't|do not|never|without|not)\b/.test(verbLead)) {
        cutAt = ov.index + ov[0].length;
      }
    }
    const cueBefore = sentenceBefore.slice(cutAt);
    if (PROTECT_OR_AVOID_CUE_RE.test(cueBefore)) return true;

    const afterRaw = t.slice(m.index + m[0].length, Math.min(t.length, m.index + m[0].length + 40));
    const stopIdx = afterRaw.search(/[.!?;]/);
    const sameSentenceAfter = stopIdx >= 0 ? afterRaw.slice(0, stopIdx) : afterRaw;
    if (FRAGILE_SAFE_AFTER_RE.test(sameSentenceAfter)) return true;
  }
  return false;
}

const RING_ANTI_MOVES_RE =
  /\b(?:moves?|moving|runs?|running|drifts?|drifting|goes?|going|flies?|flying)\s+away\b|\bstays?\s+(?:still|put|behind|in\s+place)\b|\b(?:doesn't|doesnt|does\s+not|don't|dont|do\s+not|won't|wont|will\s+not|can't|cant|cannot|never(?:\s+ever)?)\s+(?:ever\s+)?(?:moves?|moving|follows?|following|stays?\s+with|comes?\s+with|goes?\s+with|travels?\s+with)\b/i;
const RING_MOVES_RE =
  /\b(moves?|moving|follows?|following|stays?\s+(?:with|on|around)\s+me|goes?\s+(?:with\s+me|where\s+i\s+go)|with\s+me|around\s+me|wherever\s+i\s+go|travels?\s+with|comes?\s+with\s+me|tracks?\s+me)\b/gi;
const RING_MOVES_NEGATOR_RE =
  /(?:\b(?:don't|dont|do\s+not|doesn't|doesnt|does\s+not|won't|wont|will\s+not|can't|cant|cannot|never(?:\s+ever)?|not|without)\s+(?:ever\s+|really\s+)?|\b(?:don't|dont|do\s+not|doesn't|doesnt|does\s+not|won't|wont|will\s+not|never(?:\s+ever)?|not)\s+(?:ever\s+)?(?:moves?|moving|follows?|following|stays?|goes?|comes?|travels?|tracks?)\s+)$/i;
const RING_HARMLESS_VERB_RE =
  /\b(?:doesn't|doesnt|does\s+not|don't|dont|do\s+not|won't|wont|will\s+not|can't|cant|cannot|must\s+not|mustn't|not|never(?:\s+ever)?|without)\s+(?:ever\s+)?(?:hurts?|hurting|burns?|burning|harms?|harming|zaps?|zapping|stings?|stinging|singes?|singeing)(?:\s+me)?\b/i;
const RING_NEG_DANGER_RE =
  /\b(?:isn't|isnt|is\s+not|aren't|arent|not|never)\s+(?:at\s+all\s+|ever\s+)?(?:dangerous|harmful|painful|deadly|hot)\b/i;
const RING_HARMLESS_ADJ_RE = /\b(?:safe|harmless|gentle)\b/gi;
const RING_ADJ_NEGATOR_RE =
  /\b(?:not|isn't|isnt|is\s+not|aren't|arent|never|hardly)\s+(?:at\s+all\s+|ever\s+|very\s+|really\s+)?$/i;

/**
 * Shared Protection Ring rule evaluator for both BattleArena and Mistake Review.
 * Normalizes curly apostrophes and rejects negated/opposite claims
 * ("does not move with me", "moves away from me", "is not at all safe").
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
  if (!RING_ANTI_MOVES_RE.test(t)) {
    RING_MOVES_RE.lastIndex = 0;
    let m;
    while ((m = RING_MOVES_RE.exec(t)) !== null) {
      if (!RING_MOVES_NEGATOR_RE.test(clausePrefix(m.index))) {
        moves = true;
        break;
      }
    }
  }

  let harmless = RING_HARMLESS_VERB_RE.test(t) || RING_NEG_DANGER_RE.test(t);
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
