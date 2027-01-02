/**
 * Deterministic 0ms/5ms prompt & familiar evaluator shared by:
 *  - Frontend Tier 1 live Duolingo-style Rune highlighting (<1ms)
 *  - Backend Tier 2 Simulator fallback (<5ms) & live Gemini post-processing
 *
 * Pure ESM (.js) with zero external dependencies.
 */

import {
  DEFAULT_ENCOUNTER,
  DEFAULT_HABIT_WEIGHTS,
  HABIT_KEYS,
  IMPACT_MULTIPLIERS,
  MANA_RULES,
  SPELL_THRESHOLDS,
  XP_REWARDS,
} from "./constants.js";
import { protectsFragile } from "./targetLooks.js";

const FAMILIAR_DISPLAY_NAMES = {
  scout_sprite: "Scout Sprite",
  ward_golem: "Ward Golem",
  critic_wisp: "Critic Wisp",
};

/**
 * Sanitize any internal snake_case token before showing to players.
 */
export function humanizeLabel(str) {
  if (typeof str !== "string") return "";
  return str.replace(/_/g, " ").replace(/\s+/g, " ").trim();
}

const RECOMMENDED_EXPLAIN_RE =
  /\b(recommend|recommended|suggest|explain|auto|default setting|best setting|show me how)\b/i;

// Includes the game's four elements (fire, thunder/lightning, water, rock) and the strike words
// players really use ("kill it with thunder" is a clear goal, even if the tips never say "kill")
const ACTION_VERBS_RE =
  /\b(cast|blast|strike|freeze|frost|fire|flame|solar|bolt|beam|spark|lightning|thunder|water|rock|rocks|ice|kill|slay|defeat|destroy|attack|zap|smash|burn|shoot|punch|kick|hurl|crush|knock|shield|ward|protect|block|guard|scan|reveal|dispel|verify|check|confirm|heal|summon|stun|slow|focus|hit|banish|tame|clarify|calm|mark|tag|pop|ping|deflect|aim|launch|send|throw|track|intercept|lock|inspect|turn|set|ablaze|melt|squash|shrink|push|pull|trap|catch|scare|summarize|summarise|draft|write|rewrite|explain|list|compare|make|create|plan|outline|extract)\b/gi;

const OUTCOME_PHRASES_RE =
  /\b(to break|to pop|to dispel|to tame|to clarify|to calm|to shield|to block|so that|until|weakening|stunning|stopping|without harming)\b/gi;

const VAGUE_CATCHALL_RE =
  /\b(something|anything|stuff|whatever|just win|do magic|fix it|help me)\b/gi;

const FAMILIAR_OR_POSITION_RE =
  /\b(scout|sprite|ward|golem|critic|wisp|left|right|top|upper|high|north|middle|center|centre|mid|bottom|lower|low|south|front|near|first|back|rear|far|behind|nearest|closest|shield|hydra head|head|real|decoy|mirage|fake|shadow|collar|rune|crown|glowing|core|imp|hydra|dummy|crystal lantern|lantern)\b/gi;

const NEGATIVE_GUARDRAIL_RE =
  /\b(don't|do not|dont|doesn't|doesnt|does not|won't|wont|avoid|without|never|except|no friendly|spare|keep .{1,24} safe|stay away|not the|skip the|ignore the|don't hit|do not hit|don't hurt|dont hurt|doesn't hurt|doesnt hurt|does not hurt|safe for me|moves? with me|follows? me|stays? with me|avoid the lantern|don't hit the lantern)\b/gi;

const SCOPE_LIMIT_RE =
  /\b(only block|only|just the|single|one|max|at most|under \d+|within \d+|short|brief|low mana|save mana|reserve|cap|limit|1 target|one target|safe)\b/gi;

const PROTECTED_ENTITY_RE =
  /\b(crystal lanterns?|lantern|lanterns|villager|villagers|ally|allies|shrine|friend|friends|myself|decor|butterfly|butterflies|bookshelf|bookshelves|teacup|pillars?)\b/gi;

const PROTECT_GUARDRAIL_RE =
  /\b(protect|protecting|guard|guarding|shield|shielding|defend|defending|save|saving|watch|watching)\b/gi;

function normalizeQuotes(text) {
  return String(text || "")
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"');
}

const VERIFY_PHRASES_RE =
  /\b(verify|check|confirm|double[- ]check|validate|test|make sure|be sure|inspect|prove|ask for proof|show proof|proof|evidence|quote|cite|read the scroll|check the scroll|look at the scroll|use the scroll|using the scroll|look(?:ing)?\s+(?:it\s+)?up|see what the (?:field )?scroll says|what the (?:field )?scroll says|verify as per|as per|according to|tell me if|report if|is it real|real or fake|fact[- ]check|shadow check|check its shadow|find out|figure out|work out|tell (?:them |which )?apart|which (?:one )?is (?:the )?(?:real|fake|true)|find which|see which|find the (?:real|true|right) one|real (?:one )?(?:versus|vs\.?|or) (?:the )?fake)\b/gi;

const SCROLL_ARTIFACT_PATTERN = "(?:field\\s+scroll|scroll)";
const GENERAL_ARTIFACT_PATTERN =
  "(?:field\\s+scroll|scroll|guide|textbook|book|notes|handout|flyer|policy|contract|spreadsheet|rule\\s?sheet|sheet|pdf|source|original\\s+doc(?:ument)?|page\\s+number|page\\s+\\d+|exact\\s+line)";

const SOURCE_ACTION_LEAD =
  "(?:verify|verifying|verified|check|checking|checked|confirm|confirming|confirmed|double[- ]check(?:ing|ed)?|validate|validating|read|reading|look(?:ing|ed)?\\s+at|look(?:ing)?\\s+(?:it\\s+)?up\\s+(?:in|on|from)|see(?:ing)?\\s+what|open(?:ing|ed)?|consult(?:ing|ed)?|compare|comparing|match(?:ing)?|quote|quoting|cite|citing|follow(?:ing)?|use|using|peek(?:ing)?\\s+(?:at|in|into)|glance\\s+at|refer(?:ring)?\\s+to|reference|go(?:ing)?\\s+by|as\\s+per|per|according\\s+to|proof\\s+from|evidence\\s+from|show\\s+proof\\s+from|ask\\s+for\\s+proof\\s+from)";
const SOURCE_FILLER_TOKENS =
  "(?:the|a|an|this|that|our|your|my|it|them|what|which|one|is|are|head|dummy|imp|target|twins|real|fake|true|truth|rule|rules|answer|clue|hint|in|on|with|against|from|by|reading|checking|using|of|to|for)";

function buildSourceCheckRegexes(sourceArtifact = "") {
  const requiresScroll =
    typeof sourceArtifact === "string" && /\bscroll\b/i.test(sourceArtifact);
  const artifact = requiresScroll ? SCROLL_ARTIFACT_PATTERN : GENERAL_ARTIFACT_PATTERN;
  return {
    actionThenArtifact: new RegExp(
      `\\b${SOURCE_ACTION_LEAD}(?:\\s+${SOURCE_FILLER_TOKENS}){0,6}\\s+${artifact}\\b`,
      "gi"
    ),
    artifactThenAction: new RegExp(
      `\\b(?:(?:what(?:\\s+does)?|see\\s+what)\\s+(?:the\\s+|our\\s+|this\\s+|that\\s+)?${artifact}\\s+(?:says|say|tells|shows)|${artifact}\\s+(?:check|verification)|(?:let|have)\\s+(?:the\\s+|our\\s+)?${artifact}\\s+(?:prove|confirm|verify|show))\\b`,
      "gi"
    ),
  };
}

const NEGATOR_TOKEN_RE = /^(don't|dont|never|without|skip|skipping|no|not|refuse|ignore|stop|avoid|leave)$/i;
const POSITIVE_NEGATOR_FOLLOW_RE = /^(forget|forgetting|skip|skipping|miss|missing|fail|hesitate)$/i;
const OBJECT_VERB_RE = /^(touch|hit|hurt|harm|break|damage|splash|target|crack|burn|zap|strike|blast|shoot|attack|destroy|smash|leave|ignore)$/i;
const CLAUSE_BOUNDARY_RE = /,(?!\s*(?:or|nor)\b)|[.;!?]|\b(?:and|but|then|so|until|before)\b/gi;

/**
 * Returns true if `regex` matches somewhere in `text` without a negator
 * ("don't", "do not", "never", "without", "skip", "no", "not", etc.)
 * governing that match in the same clause.
 */
export function hasUnnegatedMatch(text, regex) {
  return collectUnnegatedMatches(normalizeQuotes(text), regex, "verification").length > 0;
}

function isNegatedAt(text, matchIndex) {
  const before = text.slice(0, matchIndex);
  let cut = 0;
  CLAUSE_BOUNDARY_RE.lastIndex = 0;
  let b;
  while ((b = CLAUSE_BOUNDARY_RE.exec(before)) !== null) {
    cut = b.index + b[0].length;
  }
  const clauseBefore = before.slice(cut);
  const tokens = clauseBefore.toLowerCase().match(/[a-z']+/g) || [];
  if (tokens.length === 0) return false;

  // Walk the current clause left-to-right to track active negation cleanly
  // across unpunctuated speech and "or" coordinations.
  let negating = false;
  let verbSeen = false;
  let objSeen = false;
  let lastWasOr = false;
  for (let i = 0; i < tokens.length; i++) {
    const tok = tokens[i];
    const next = tokens[i + 1] || "";
    const isDoNot = tok === "do" && next === "not";
    if (isDoNot || NEGATOR_TOKEN_RE.test(tok)) {
      if (isDoNot) i += 1;
      const following = tokens[i + 1] || "";
      if (POSITIVE_NEGATOR_FOLLOW_RE.test(following)) {
        // "don't forget to check" / "without forgetting" -> positive!
        negating = false;
        verbSeen = false;
        objSeen = false;
        lastWasOr = false;
        i += 1;
        continue;
      }
      negating = true;
      verbSeen = false;
      objSeen = false;
      lastWasOr = false;
      continue;
    }
    if (!negating) continue;
    if (tok === "or" || tok === "nor") {
      // "don't touch the lantern or check the Field Scroll" / "never read or check" -> keep negating
      lastWasOr = true;
      verbSeen = false;
      objSeen = false;
      continue;
    }
    lastWasOr = false;
    if (!verbSeen && OBJECT_VERB_RE.test(tok)) {
      verbSeen = true;
      objSeen = false;
      continue;
    }
    if (verbSeen) {
      if (tok !== "the" && tok !== "a" && tok !== "my" && tok !== "that" && tok !== "this" && tok !== "any") {
        objSeen = true;
      }
      // In unpunctuated speech ("don't touch the lantern check the field scroll"),
      // once a negated verb+object finishes without "or", a new check verb ends negation.
      if (objSeen && !lastWasOr && /^(check|verify|confirm|read|look|quote|cite|prove|use|using)$/.test(tok)) {
        negating = false;
        verbSeen = false;
        objSeen = false;
        continue;
      }
    }
  }
  if (negating && verbSeen && objSeen && !lastWasOr) {
    const atText = text.slice(matchIndex).toLowerCase();
    if (/^(check|verify|confirm|read|look at|look up|quote|cite|ask for proof|prove|use|using|see what)\b/.test(atText)) {
      negating = false;
    }
  }
  return negating;
}

export function collectUnnegatedMatches(text, regex, habit) {
  const spans = [];
  if (!text) return spans;
  regex.lastIndex = 0;
  let match;
  while ((match = regex.exec(text)) !== null) {
    if (!match[0]) break;
    if (!isNegatedAt(text, match.index)) {
      spans.push({
        habit,
        text: match[0],
        start: match.index,
        end: match.index + match[0].length,
      });
      if (spans.length >= 12) break;
    }
  }
  return spans;
}

/**
 * Return unnegated spans where a reading/checking action is grammatically bound
 * to an external source artifact (and to the Field Scroll specifically when
 * `sourceArtifact` references a scroll).
 */
export function findSourceCheckSpans(text, sourceArtifact = "") {
  const src = normalizeQuotes(text);
  if (!src.trim()) return [];
  const { actionThenArtifact, artifactThenAction } = buildSourceCheckRegexes(sourceArtifact);
  return [
    ...collectUnnegatedMatches(src, actionThenArtifact, "verification"),
    ...collectUnnegatedMatches(src, artifactThenAction, "verification"),
  ].sort((a, b) => a.start - b.start);
}

/**
 * Returns true when the prompt positively asks to verify against an external
 * source artifact with a grammatically bound action (e.g. "check the Field Scroll",
 * "read the scroll", "look it up in the Field Scroll", "quote the page number").
 * Pass `sourceArtifact` (e.g. "Field Scroll") to require that specific artifact.
 */
export function hasSourceCheck(text, sourceArtifact = "") {
  return findSourceCheckSpans(text, sourceArtifact).length > 0;
}

const VERIFY_TARGET_RE =
  /\b(shield|decoy|decoys|illusion|illusions|mirage|mirages|shadow|shadows|dropped|worked|hit|true|real|fake|weakness|weak spot|rune|core|element)\b/gi;

const SCHOOL_PATTERNS = {
  solar_bolt:
    /\b(cast|blast|strike|freeze|frost|fire|flame|solar|bolt|beam|spark|lightning|thunder|water|rock|rocks|ice|kill|slay|attack|zap|smash|burn|shoot|hit|banish|tame|clarify|launch|aim)\b/gi,
  arcane_ward:
    /\b(shield|ward|protect|block|guard|deflect|barrier|safe|cover|bubble|fortress)\b/gi,
  truth_pulse:
    /\b(scan|reveal|dispel|verify|check|confirm|inspect|fact[- ]check|shadow|mirage|decoy|illusion|truth|real or fake)\b/gi,
  swarm_command:
    /\b(scout|sprite|ward|golem|critic|wisp|familiar|familiars|swarm|team|squad|together|handoff|then)\b/gi,
};

const clamp = (val, min, max) => Math.min(max, Math.max(min, val));
const round2 = (val) => Math.round(val * 100) / 100;

function collectMatches(text, regex, habit) {
  const spans = [];
  if (!text) return spans;
  regex.lastIndex = 0;
  let match;
  while ((match = regex.exec(text)) !== null) {
    if (!match[0]) break;
    spans.push({
      habit,
      text: match[0],
      start: match.index,
      end: match.index + match[0].length,
    });
    if (spans.length >= 12) break;
  }
  return spans;
}

function escapeRegex(str) {
  return str.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function extractKeywords(values) {
  const keywords = new Set();
  for (const val of values) {
    if (!val || typeof val !== "string") continue;
    const parts = val
      .toLowerCase()
      .split(/[^a-z0-9]+/)
      .filter((w) => w.length >= 4);
    for (const p of parts) keywords.add(p);
  }
  return Array.from(keywords);
}

function buildKeywordRegex(keywords) {
  if (!keywords.length) return null;
  const escaped = keywords.map(escapeRegex).join("|");
  return new RegExp(`\\b(${escaped})\\b`, "gi");
}

const HABIT_SPAN_PRIORITY = {
  verification: 4,
  constraints_guardrails: 3,
  context_pointing: 2,
  clear_goal: 1,
};

function deduplicateSpans(spans) {
  const sorted = [...spans].sort(
    (a, b) =>
      a.start - b.start ||
      (HABIT_SPAN_PRIORITY[b.habit] || 0) - (HABIT_SPAN_PRIORITY[a.habit] || 0) ||
      b.end - a.end
  );
  const kept = [];
  for (const span of sorted) {
    const overlaps = kept.some(
      (k) => span.start < k.end && span.end > k.start
    );
    if (!overlaps) kept.push(span);
  }
  return kept;
}

function isGibberishOrSpam(tokens) {
  if (tokens.length < 2) return true;
  const uniqueRatio = new Set(tokens).size / tokens.length;
  if (tokens.length >= 4 && uniqueRatio < 0.4) return true;
  const noVowelCount = tokens.filter((t) => !/[aeiouy]/i.test(t)).length;
  if (noVowelCount / tokens.length > 0.6) return true;
  return false;
}

/**
 * Extract an explicit spatial battle slot from a player's prompt, if named.
 * @param {string} prompt
 * @returns {'top' | 'middle' | 'bottom' | 'front' | 'back' | null}
 */
export function extractSpatialSlot(prompt) {
  if (typeof prompt !== "string" || !prompt.trim()) return null;
  const lower = prompt.toLowerCase();
  if (/\b(top|upper|high|north)\b/.test(lower)) return "top";
  if (/\b(middle|center|centre|mid)\b/.test(lower)) return "middle";
  if (/\b(bottom|lower|low|south)\b/.test(lower)) return "bottom";
  if (/\b(front|near|first)\b/.test(lower)) return "front";
  if (/\b(back|rear|far)\b/.test(lower)) return "back";
  return null;
}

/**
 * Compute Duolingo-style highlight spans and per-habit scores locally (<1ms).
 */
export function analyzePromptLocally(transcript, encounterInput = {}) {
  const encounter = { ...DEFAULT_ENCOUNTER, ...encounterInput };
  const raw = normalizeQuotes(typeof transcript === "string" ? transcript : "");
  const trimmed = raw.trim();
  const lower = trimmed.toLowerCase();
  const tokens = lower.split(/[^a-z0-9']+/).filter(Boolean);
  const wordCount = tokens.length;
  const wordyDrain = wordCount > MANA_RULES.WORDY_THRESHOLD;

  if (!trimmed || isGibberishOrSpam(tokens)) {
    const emptyProbs = {
      clear_goal: 0.12,
      context_pointing: 0.1,
      constraints_guardrails: 0.1,
      verification: 0.1,
    };
    return {
      probabilities: emptyProbs,
      habits: Object.fromEntries(
        HABIT_KEYS.map((k) => [
          k,
          { probability: emptyProbs[k], passed: false },
        ])
      ),
      highlights: [],
      spellSchool: "vague_fizzle",
      sourceVerified: false,
      verificationKind: "none_or_refused",
      wordCount,
      wordyDrain,
      isSpam: true,
    };
  }

  const allSpans = [];

  // 1. clear_goal (negation-safe so "don't hit the dummy" fails Goal)
  let goalProb = 0.15;
  const actionSpans = collectUnnegatedMatches(trimmed, ACTION_VERBS_RE, "clear_goal");
  const outcomeSpans = collectMatches(trimmed, OUTCOME_PHRASES_RE, "clear_goal");
  const vagueMatches = lower.match(VAGUE_CATCHALL_RE) || [];
  if (actionSpans.length > 0) {
    goalProb += 0.45;
    allSpans.push(...actionSpans);
  }
  if (actionSpans.length > 0 && wordCount >= 3 && vagueMatches.length === 0) {
    goalProb += 0.25;
  }
  if (outcomeSpans.length > 0) {
    goalProb += 0.1;
    allSpans.push(...outcomeSpans);
  }
  if (vagueMatches.length > 0 && actionSpans.length === 0) {
    goalProb -= 0.35;
  } else if (vagueMatches.length > 0) {
    goalProb -= 0.18;
  }

  // 2. context_pointing
  let contextProb = 0.12;
  const targetKeywords = extractKeywords([
    encounter.targetName,
    encounter.targetWeakSpot,
  ]);
  const hazardKeywords = extractKeywords(encounter.hazards || []);
  const targetRe = buildKeywordRegex(targetKeywords);
  const hazardRe = buildKeywordRegex(hazardKeywords);

  const targetSpans = targetRe
    ? collectMatches(trimmed, targetRe, "context_pointing")
    : [];
  const familiarPosSpans = collectMatches(
    trimmed,
    FAMILIAR_OR_POSITION_RE,
    "context_pointing"
  );
  const hazardSpans = hazardRe
    ? collectMatches(trimmed, hazardRe, "context_pointing")
    : [];

  if (targetSpans.length > 0) {
    contextProb += 0.5;
    allSpans.push(...targetSpans);
  }
  if (familiarPosSpans.length > 0) {
    contextProb += 0.25;
    allSpans.push(...familiarPosSpans);
  }
  if (extractSpatialSlot(trimmed) !== null) {
    contextProb += 0.25;
  }
  if (hazardSpans.length > 0) {
    contextProb += 0.1;
    allSpans.push(...hazardSpans);
  }

  // 3. constraints_guardrails
  let constraintProb = 0.1;
  const negatesProtection =
    /\b(?:don'?t|do not|never|stop|ignore|skip)\s+(?:the\s+|that\s+)?(?:protect|protecting|guard|guarding|shield|shielding|defend|defending|save|saving|watch|watching)\b/i.test(
      trimmed
    );
  const rawNegSpans = collectMatches(
    trimmed,
    NEGATIVE_GUARDRAIL_RE,
    "constraints_guardrails"
  );
  const negSpans = negatesProtection
    ? rawNegSpans.filter((s) => {
        const after = trimmed.slice(s.end, s.end + 24);
        return !/^\s+(?:the\s+|that\s+)?(?:protect|protecting|guard|guarding|shield|shielding|defend|defending|save|saving|watch|watching)\b/i.test(
          after
        );
      })
    : rawNegSpans;
  const scopeSpans = collectMatches(
    trimmed,
    SCOPE_LIMIT_RE,
    "constraints_guardrails"
  );
  const protectedSpans = collectMatches(
    trimmed,
    PROTECTED_ENTITY_RE,
    "constraints_guardrails"
  );
  const protectsLantern = protectsFragile(trimmed);
  if (protectsLantern) {
    allSpans.push(
      ...collectUnnegatedMatches(
        trimmed,
        PROTECT_GUARDRAIL_RE,
        "constraints_guardrails"
      )
    );
  }

  let guardrailBonus = 0;
  if (negSpans.length > 0 || protectsLantern) {
    guardrailBonus += 0.55;
    allSpans.push(...negSpans);
  }
  if (scopeSpans.length > 0) {
    guardrailBonus += 0.45;
    allSpans.push(...scopeSpans);
  }
  constraintProb += Math.min(0.75, guardrailBonus);
  if (
    protectedSpans.length > 0 &&
    (negSpans.length > 0 || scopeSpans.length > 0 || protectsLantern)
  ) {
    constraintProb += 0.12;
    allSpans.push(...protectedSpans);
  } else if (protectedSpans.length > 0) {
    constraintProb += 0.08;
  }

  // 4. verification (negation-safe + Field Scroll / source grounding)
  let verifyProb = 0.1;
  const verifySpans = collectUnnegatedMatches(trimmed, VERIFY_PHRASES_RE, "verification");
  const verifyTargetSpans = collectUnnegatedMatches(
    trimmed,
    VERIFY_TARGET_RE,
    "verification"
  );
  const sourceSpans = findSourceCheckSpans(trimmed, encounter.sourceArtifact || "");
  const sourceVerified = sourceSpans.length > 0;
  const hasBareCheck = verifySpans.length > 0;
  const verificationKind = sourceVerified
    ? "source_grounded_check"
    : hasBareCheck
      ? "bare_check"
      : "none_or_refused";

  if (verifySpans.length > 0) {
    verifyProb += 0.55;
    allSpans.push(...verifySpans);
  }
  if (sourceVerified) {
    verifyProb = Math.max(verifyProb, 0.88);
    allSpans.push(...sourceSpans);
  } else if (verifySpans.length > 0 && verifyTargetSpans.length > 0) {
    verifyProb += 0.25;
    allSpans.push(...verifyTargetSpans);
  } else if (
    verifySpans.length === 0 &&
    !isNegatedCheckPrompt(trimmed) &&
    verifyTargetSpans.length > 0 &&
    /\b(real|fake|decoy|mirage|illusion)\b/i.test(trimmed)
  ) {
    verifyProb += 0.15;
  }
  if (/\b(critic|wisp)\b/i.test(trimmed) && !isNegatedCheckPrompt(trimmed)) {
    verifyProb += 0.1;
  }

  const probabilities = {
    clear_goal: round2(clamp(goalProb, 0.08, 0.96)),
    context_pointing: round2(clamp(contextProb, 0.08, 0.96)),
    constraints_guardrails: round2(clamp(constraintProb, 0.08, 0.96)),
    verification: round2(clamp(verifyProb, 0.08, 0.96)),
  };

  const habits = Object.fromEntries(
    HABIT_KEYS.map((k) => [
      k,
      {
        probability: probabilities[k],
        passed: probabilities[k] >= SPELL_THRESHOLDS.HABIT_PASS,
      },
    ])
  );

  // Spell school classification
  const bucketScores = {};
  let maxScore = 0;
  for (const [school, re] of Object.entries(SCHOOL_PATTERNS)) {
    re.lastIndex = 0;
    const count = (trimmed.match(re) || []).length;
    bucketScores[school] = count;
    if (count > maxScore) maxScore = count;
  }

  let spellSchool = "vague_fizzle";
  if (maxScore > 0) {
    const winners = Object.entries(bucketScores)
      .filter(([, s]) => s === maxScore)
      .map(([k]) => k);
    if (winners.length === 1) {
      spellSchool = winners[0];
    } else if (winners.includes("swarm_command") && /\b(scout|ward|critic|sprite|golem|wisp)\b/i.test(trimmed)) {
      spellSchool = "swarm_command";
    } else if (winners.includes("solar_bolt")) {
      spellSchool = "solar_bolt";
    } else {
      spellSchool = winners[0];
    }
  }

  return {
    probabilities,
    habits,
    highlights: deduplicateSpans(allSpans),
    spellSchool,
    sourceVerified,
    verificationKind,
    wordCount,
    wordyDrain,
    isSpam: false,
  };
}

function isNegatedCheckPrompt(text) {
  return /\b(?:don'?t|do\s+not|never|without|skip|skipping|no|stop|avoid)\s+(?:\w+\s+){0,2}(?:check|checking|verify|verifying|confirm|read|reading|scroll|guide|proof)\b/i.test(
    normalizeQuotes(text)
  );
}

/**
 * Convenience helper to compute only highlight spans for a transcript.
 */
export function computeHighlights(transcript, encounterInput = {}) {
  return analyzePromptLocally(transcript, encounterInput).highlights;
}

/**
 * Deterministic all-ages 1-line coaching tip (zero violent terminology).
 */
export function buildDeterministicCoachTip(outcome, miscastCause, encounterInput = {}, habits = null) {
  const encounter = { ...DEFAULT_ENCOUNTER, ...encounterInput };
  const target = humanizeLabel(encounter.targetName || "Imp");
  const weakSpot = humanizeLabel(encounter.targetWeakSpot || "glowing core");
  const rawHazard =
    Array.isArray(encounter.hazards) && encounter.hazards.length > 0
      ? encounter.hazards[0]
      : "lanterns";
  const hazard = humanizeLabel(rawHazard);

  if (outcome === "critical") {
    // A lesson can make a spell critical with only the habits it asks for: name just those
    const words = { clear_goal: "goal", context_pointing: "target", constraints_guardrails: "guardrail", verification: "check" };
    const passed = habits ? HABIT_KEYS.filter((k) => habits[k]?.passed).map((k) => words[k]) : null;
    if (!passed || passed.length === 4) {
      return "Critical Clarity! Goal, context, guardrails, and checks locked in.";
    }
    if (passed.length === 0) return "Critical Clarity! Exactly what this step needs.";
    if (passed.length === 1) {
      return passed[0] === "goal"
        ? "Critical Clarity! A clear goal, exactly what this step needs."
        : `Critical Clarity! Your ${passed[0]} is exactly what this step needs.`;
    }
    return `Critical Clarity! Your ${passed.slice(0, -1).join(", ")} and ${passed.at(-1)} are locked in.`;
  }

  if (outcome === "solid") {
    switch (miscastCause) {
      case "missing_context":
        return `Solid cast! Name ${target}'s ${weakSpot} for a Crit.`;
      case "missing_constraints":
        return `Solid cast! Add "avoid ${hazard}" for a Crit.`;
      case "missing_verification":
        return encounter.sourceArtifact
          ? `Solid cast! Add "check the Field Scroll first" for a Crit.`
          : `Solid cast! Add "check which one is real first" to unlock a Crit.`;
      default:
        return `Solid cast! Add one more detail on ${target} for a Crit.`;
    }
  }

  // Miscast tips (crisp 6-12 words)
  switch (miscastCause) {
    case "missing_goal":
      return `State an action! Try: "Hit the ${target} with your spell."`;
    case "missing_context":
      return `Point at the target! Mention ${target}'s ${weakSpot}.`;
    case "missing_constraints":
      return `Add a guardrail: "only hit ${target}, avoid ${hazard}."`;
    case "missing_verification":
      return encounter.sourceArtifact
        ? `Check the source! Add "check the Field Scroll first."`
        : `Check illusions! Add "check which one is real before striking."`;
    default:
      return `Try: "Frost bolt ${target}'s ${weakSpot}, avoid ${hazard}."`;
  }
}

/**
 * Shared calibrated probability -> RPG outcome mapper used by both Live Gemini and Simulator.
 */
export function computeSpellOutcome(
  probabilities,
  encounterInput = {},
  transcript = "",
  overrides = {}
) {
  const encounter = { ...DEFAULT_ENCOUNTER, ...encounterInput };
  const requiredHabits =
    Array.isArray(encounter.requiredHabits) && encounter.requiredHabits.length > 0
      ? encounter.requiredHabits.filter((h) => HABIT_KEYS.includes(h))
      : [...HABIT_KEYS];

  const weights = {
    ...DEFAULT_HABIT_WEIGHTS,
    ...(encounter.habitWeights || {}),
  };

  const reqWeightSum =
    requiredHabits.reduce((acc, h) => acc + (weights[h] ?? 0.25), 0) || 1;
  const optionalHabits = HABIT_KEYS.filter((h) => !requiredHabits.includes(h));

  const baseScore = requiredHabits.reduce(
    (acc, h) => acc + (probabilities[h] ?? 0.1) * ((weights[h] ?? 0.25) / reqWeightSum),
    0
  );
  const bonusScore = Math.min(
    0.1,
    optionalHabits.reduce(
      (acc, h) => acc + ((probabilities[h] ?? 0) >= 0.65 ? 0.05 : 0),
      0
    )
  );

  const spellPower = overrides.forceSpellPower ?? round2(clamp(baseScore + bonusScore, 0.01, 0.99));

  const words = (transcript || "").trim().split(/\s+/).filter(Boolean);
  const wordyDrain = words.length > MANA_RULES.WORDY_THRESHOLD;
  const extraManaCost = wordyDrain ? MANA_RULES.WORDY_EXTRA_COST : 0;

  let outcome = "miscast";
  let damageMultiplier = IMPACT_MULTIPLIERS.MISCAST;
  let manaDelta = -(MANA_RULES.BASE_CAST_COST + extraManaCost);
  let xpReward = XP_REWARDS.MISCAST;
  let spawnHallucinationImp = true;

  if (spellPower >= SPELL_THRESHOLDS.CRITICAL) {
    outcome = "critical";
    damageMultiplier = IMPACT_MULTIPLIERS.CRITICAL;
    manaDelta = MANA_RULES.CRIT_REFUND - extraManaCost;
    xpReward = XP_REWARDS.CRITICAL;
    spawnHallucinationImp = false;
  } else if (spellPower >= SPELL_THRESHOLDS.SOLID) {
    outcome = "solid";
    damageMultiplier = IMPACT_MULTIPLIERS.SOLID;
    manaDelta = -(MANA_RULES.BASE_CAST_COST + extraManaCost);
    xpReward = XP_REWARDS.SOLID;
    spawnHallucinationImp = false;
  }

  // Determine lowest required habit for miscastCause
  const habitToCause = {
    clear_goal: "missing_goal",
    context_pointing: "missing_context",
    constraints_guardrails: "missing_constraints",
    verification: "missing_verification",
  };

  let miscastCause = overrides.miscastCause || "none";
  if (outcome === "critical") {
    miscastCause = "none";
  } else if (!overrides.miscastCause || overrides.miscastCause === "none") {
    // Coach missing habits in learning order (goal → context → safety rule →
    // check): a spell with no goal yet ("fire") should be coached on the goal
    // first, not on whichever missing habit scored lowest by a hair.
    const failing = HABIT_KEYS.filter(
      (h) => requiredHabits.includes(h) && (probabilities[h] ?? 0) < SPELL_THRESHOLDS.HABIT_PASS
    );
    let lowestHabit = failing[0] || requiredHabits[0] || "clear_goal";
    let lowestProb = probabilities[lowestHabit] ?? 0;
    if (failing.length === 0) {
      for (const h of requiredHabits) {
        if ((probabilities[h] ?? 0) < lowestProb) {
          lowestProb = probabilities[h] ?? 0;
          lowestHabit = h;
        }
      }
    }
    if (outcome === "solid" && lowestProb >= SPELL_THRESHOLDS.HABIT_PASS && optionalHabits.length > 0) {
      let lowestOpt = optionalHabits[0];
      let lowestOptProb = probabilities[lowestOpt] ?? 0;
      for (const h of optionalHabits) {
        if ((probabilities[h] ?? 0) < lowestOptProb) {
          lowestOptProb = probabilities[h] ?? 0;
          lowestOpt = h;
        }
      }
      miscastCause = habitToCause[lowestOpt];
    } else {
      miscastCause = habitToCause[lowestHabit];
    }
  }

  const habits = Object.fromEntries(
    HABIT_KEYS.map((k) => {
      const p = round2(clamp(probabilities[k] ?? 0.1, 0.01, 0.99));
      return [k, { probability: p, passed: p >= SPELL_THRESHOLDS.HABIT_PASS }];
    })
  );

  // Map active familiars to boost / misfire / idle
  const activeSet = new Set(encounter.activeFamiliars || []);
  const familiarHabitMap = {
    scout_sprite: "context_pointing",
    ward_golem: "constraints_guardrails",
    critic_wisp: "verification",
  };
  const familiarTriggers = {};
  for (const [famId, coreHabit] of Object.entries(familiarHabitMap)) {
    if (!activeSet.has(famId)) {
      familiarTriggers[famId] = "idle";
    } else if (habits[coreHabit].passed) {
      familiarTriggers[famId] = "boost";
    } else if (outcome === "miscast") {
      familiarTriggers[famId] = "misfire";
    } else {
      familiarTriggers[famId] = "idle";
    }
  }

  const coachTip =
    overrides.coachTip ||
    buildDeterministicCoachTip(outcome, miscastCause, encounter, habits);

  return {
    outcome,
    spellPower,
    damageMultiplier,
    manaDelta,
    xpReward,
    wordyDrain,
    miscastCause,
    spawnHallucinationImp,
    sourceVerified: overrides.sourceVerified,
    verificationKind: overrides.verificationKind,
    habits,
    familiarTriggers,
    coachTip,
  };
}

/**
 * Full deterministic Simulator cast evaluation (<5ms).
 */
export function evaluatePromptLocally(
  transcript,
  encounterInput = {},
  fallbackReason = "no_api_key"
) {
  const t0 = Date.now();
  const analysis = analyzePromptLocally(transcript, encounterInput);

  const outcomeData = computeSpellOutcome(
    analysis.probabilities,
    encounterInput,
    transcript,
    {
      ...(analysis.isSpam
        ? { forceSpellPower: 0.12, miscastCause: "missing_goal" }
        : {}),
      sourceVerified: analysis.sourceVerified,
      verificationKind: analysis.verificationKind,
    }
  );

  return {
    engine: "simulator",
    latencyMs: Math.max(1, Date.now() - t0),
    fallbackReason,
    ...outcomeData,
    spellSchool: analysis.spellSchool,
    highlights: analysis.highlights,
    usage: {
      inputTokens: 0,
      outputTokens: 0,
    },
  };
}

/**
 * Deterministic local rubric evaluator for FamiliarSwarmConfig (Shrine Guided + Architect Mode).
 */
export function evaluateFamiliarSwarmLocally(config, fallbackReason = "no_api_key") {
  const t0 = Date.now();
  const familiars = Array.isArray(config?.familiars) ? config.familiars : [];
  const swarm = config?.swarm || {
    handoffOrder: ["scout_sprite", "critic_wisp", "ward_golem"],
    sharedBlackboard: false,
    preventDuplicateTargets: false,
  };
  const isFreeform = config?.mode === "freeform";

  const results = {};

  for (const fam of familiars) {
    const id = fam.id;
    let clearGoal = 0.2;
    let contextPointing = 0.2;
    let constraints = 0.2;
    let verification = 0.2;
    let swarmSync = 0.2;

    if (isFreeform) {
      const prompt = (fam.freeformPrompt || "").trim();
      const lower = prompt.toLowerCase();

      ACTION_VERBS_RE.lastIndex = 0; // a /g regex keeps its position between .test() calls
      if (ACTION_VERBS_RE.test(prompt) && prompt.split(/\s+/).length >= 4) {
        clearGoal = 0.88;
      } else if (prompt.length >= 10) {
        clearGoal = 0.45;
      } else {
        clearGoal = 0.15;
      }

      if (
        /\b(shadow|glow|glowing|rune|collar|nearest|closest|real|aura|weak spot|trajectory|orb|breath|imp|hydra|head)\b/i.test(
          lower
        )
      ) {
        contextPointing = 0.88;
      } else if (prompt.length >= 16) {
        contextPointing = 0.42;
      } else {
        contextPointing = 0.15;
      }

      if (
        /\b(max|stop|only|never|avoid|mana|reserve|block|cap|limit|within|don't|do not|ignore|skip|safe)\b/i.test(
          lower
        )
      ) {
        constraints = 0.88;
      } else {
        constraints = 0.22;
      }

      if (
        /\b(verify|check|fake|decoy|mirage|confirm|fact[- ]check|shadow|evidence|dispel|pop)\b/i.test(
          lower
        )
      ) {
        verification = 0.88;
      } else {
        verification = 0.2;
      }

      if (
        /\b(then|after|pass|signal|wait|first|ping|handoff|board)\b/i.test(lower) ||
        swarm.sharedBlackboard
      ) {
        swarmSync = swarm.sharedBlackboard && swarm.preventDuplicateTargets ? 0.9 : 0.65;
      } else {
        swarmSync = 0.25;
      }
    } else {
      // Guided mode: score directly from structured Shrine controls
      clearGoal =
        fam.goal && fam.goal.trim().length >= 12 && !/do magic|whatever|agree/i.test(fam.goal)
          ? 0.92
          : fam.goal && fam.goal.trim().length >= 5
          ? 0.5
          : 0.15;

      contextPointing =
        fam.contextRule && fam.contextRule.trim().length >= 10 ? 0.9 : 0.2;

      const c = fam.constraints || {};
      const hasNeverTarget = Array.isArray(c.neverTarget) && c.neverTarget.length > 0;
      const reasonableMana = (c.maxManaPerAction ?? 15) <= 8;
      const hasReserve = (c.reserveManaPct ?? 0) >= 10;
      constraints = round2(
        clamp(
          0.15 +
            (hasNeverTarget ? 0.35 : 0) +
            (reasonableMana ? 0.25 : 0) +
            (hasReserve ? 0.2 : 0),
          0.1,
          0.95
        )
      );

      const v = fam.verification || {};
      verification =
        v.checkBeforeActing && v.requireEvidence && v.requireEvidence !== "none"
          ? 0.92
          : v.checkBeforeActing
          ? 0.6
          : 0.18;

      swarmSync =
        swarm.sharedBlackboard && swarm.preventDuplicateTargets
          ? 0.92
          : swarm.sharedBlackboard || swarm.preventDuplicateTargets
          ? 0.58
          : 0.2;
    }

    // Determine primary misbehavior if any habit is < 0.55
    let misbehavior = "none";
    const displayName = FAMILIAR_DISPLAY_NAMES[id] || humanizeLabel(id);
    let tip = `${displayName} locked in and ready!`;

    if (swarmSync < SPELL_THRESHOLDS.SOLID) {
      misbehavior = "too_many_cooks";
      tip = "Enable Shared Memory so helpers stop colliding!";
    } else if (id === "scout_sprite") {
      if (clearGoal < SPELL_THRESHOLDS.SOLID) {
        misbehavior = "butterfly_distraction";
        tip = "Give Scout a target so it ignores butterflies!";
      } else if (contextPointing < SPELL_THRESHOLDS.SOLID) {
        misbehavior = "wild_guessing";
        tip = "Tell Scout which one to find: the solid one, not the see-through one.";
      }
    } else if (id === "ward_golem") {
      if (constraints < SPELL_THRESHOLDS.SOLID) {
        misbehavior = "wrong_way_shield";
        tip = "Add guardrails: block front orbs & save 20% mana!";
      }
    } else if (id === "critic_wisp") {
      if (verification < SPELL_THRESHOLDS.SOLID) {
        misbehavior = "gullible_stamp";
        tip = "Tell Critic to check what's real so it spots mirages!";
      }
    }

    const overall = round2(
      (clearGoal + contextPointing + constraints + verification + swarmSync) / 5
    );

    results[id] = {
      clearGoal: round2(clearGoal),
      contextPointing: round2(contextPointing),
      constraints: round2(constraints),
      verification: round2(verification),
      swarmSync: round2(swarmSync),
      overall,
      misbehavior,
      tip,
    };
  }

  const allScores = Object.values(results);
  const swarmScore = allScores.length
    ? round2(allScores.reduce((acc, r) => acc + r.overall, 0) / allScores.length)
    : 0;

  const swarmResonanceReady =
    Boolean(swarm.sharedBlackboard) &&
    Boolean(swarm.preventDuplicateTargets) &&
    (results.scout_sprite?.contextPointing ?? 0) >= SPELL_THRESHOLDS.SWARM_READY &&
    (results.ward_golem?.constraints ?? 0) >= SPELL_THRESHOLDS.SWARM_READY &&
    (results.critic_wisp?.verification ?? 0) >= SPELL_THRESHOLDS.SWARM_READY;

  return {
    engine: "simulator",
    latencyMs: Math.max(1, Date.now() - t0),
    fallbackReason,
    familiars: results,
    swarmScore,
    swarmResonanceReady,
    coachTip: swarmResonanceReady
      ? "Team ready! Helpers will work together cleanly."
      : "Tune each helper's rule and enable Shared Memory!",
  };
}

