/**
 * How players describe which target they mean, in the words a child would use for what is
 * actually on screen: the real one looks solid (a straw dummy, or a purple imp); the mirage is
 * see-through, pale blue and glitchy. Shared by the Zone 1 training ground and Zone 2 lessons.
 */

const word = (w) => w.replace(/[-\s]/g, "[-\\s]?");
const anyOf = (words) => new RegExp(`\\b(${words.map(word).join("|")})\\b`, "i");

const REAL_ANY = ["solid", "real", "true", "actual", "right", "correct", "proper", "genuine", "shadow", "shadowed", "normal"];
const REAL_DUMMY = ["straw", "brown", "yellow", "orange", "red"];
const REAL_IMP = ["purple", "pink", "red", "magenta", "rose", "dark", "violet"];
const FAKE_ANY = ["see-through", "see through", "transparent", "ghost", "ghostly", "faded", "pale", "glitchy",
  "glitching", "flickering", "mirage", "fake", "blurry", "invisible", "shiny", "blue", "light blue", "cyan", "icy"];
const SHADOWLESS = /\b(no shadow|without (a )?shadow|shadowless)\b/i;
// "not the blue one", "isn't see-through", "that's not a mirage"
const NEGATION = /\b(not|isn'?t|aren'?t|no|never|without)\s+(a |an |the |that |one |so )?([\w-]+(?:[-\s]through)?)/gi;

/**
 * @param {string} text
 * @param {{ imps?: boolean, lookAlike?: boolean }} board
 * @returns {'real' | 'fake' | null}
 */
export function describeTarget(text, board = {}) {
  const realWords = [...REAL_ANY, ...(board.imps ? REAL_IMP : REAL_DUMMY)];
  const realRe = anyOf(realWords);
  const fakeRe = anyOf(FAKE_ANY);
  let t = String(text || "");

  const shadowless = SHADOWLESS.test(t);
  t = t.replace(new RegExp(SHADOWLESS.source, "gi"), " ");
  let negatedFake = false;
  let negatedReal = false;
  t = t.replace(NEGATION, (m, _neg, _art, w) => {
    if (fakeRe.test(w)) negatedFake = true;
    else if (realRe.test(w)) negatedReal = true;
    return " ";
  });
  const saysReal = realRe.test(t) || negatedFake;
  const saysFake = fakeRe.test(t) || shadowless || negatedReal;

  if (board.lookAlike) {
    // the twins look identical: looks can't pick one (only a check, or a lucky guess, can)
    return null;
  }
  if (saysReal && !saysFake) return "real";
  if (saysFake && !saysReal) return "fake";
  if (saysReal && saysFake) return "real"; // "the purple one, not the blue one": be generous
  return null;
}

/** Plain-English description of the real target, for tips. */
export function realLooksPhrase(board = {}) {
  return board.imps ? "the solid purple one" : "the solid one";
}
