/**
 * Zone 2 Summoning Circle: three cumulative helper lessons (Scout, Ward, Critic + team sync).
 * Each helper is met, taught once (its instruction is saved, like custom instructions for an AI
 * agent), then fights on its own. A spell can still address a helper by name to change its job.
 * Pure, deterministic rules shared by the battle arena and the engine, so Live and Simulator Mode
 * judge the same way. Spec: docs/superpowers/specs/2026-12-07-zone2-helper-lessons-design.md
 */

import {
  analyzePromptLocally,
  extractSpatialSlot,
  hasSourceCheck,
  hasUnnegatedMatch,
} from "./promptEvaluator.js";
import { describeTarget, protectsFragile } from "./targetLooks.js";

const GOAL = "clear_goal";
const CONTEXT = "context_pointing";
const GUARD = "constraints_guardrails";
const CHECK = "verification";

/**
 * Fight boards, one per lesson (index 2 is the Critic's teach board; the Critic lesson's fight is
 * the team-sync finale, index 3). Helpers in a fight follow the instructions saved while teaching.
 */
export const HELPER_STAGES = [
  {
    id: "scout",
    kind: "z2_dojo_scout",
    helpers: ["scout"],
    help: "full",
    scoutNeedsWhich: true,
    needsTeam: false,
    realSlot: "top",
    title: "Lesson 1 · Fight with your Scout",
    archmageLine:
      "Your Scout remembers its job. You don't have to repeat it. Just cast your own spell, like: hit it with fire.",
    passLine: "The Scout found the real imp all by itself, and your spell followed. That's a saved instruction at work!",
  },
  {
    id: "ward",
    kind: "z2_dojo_ward",
    helpers: ["scout", "ward"],
    help: "partial",
    scoutNeedsWhich: true,
    needsTeam: false,
    realSlot: "top",
    title: "Lesson 2 · Fight with Scout and Ward",
    archmageLine: "Both helpers remember their jobs. This imp bites! Just cast your spell.",
    passLine: "The Scout found it and the Ward kept the lantern safe, and you only said one thing!",
  },
  {
    id: "critic",
    kind: "z2_dojo_critic",
    helpers: ["scout", "ward", "critic"],
    help: "hint",
    scoutNeedsWhich: false,
    needsTeam: false,
    realSlot: "bottom",
    title: "Lesson 3 · The Critic",
    archmageLine: "Twin imps that look exactly the same. Nobody can tell by looking. Only a check can.",
    passLine: "The Critic checked and caught the fake.",
  },
  {
    id: "sync",
    kind: "z2_dojo_critic",
    helpers: ["scout", "ward", "critic"],
    help: "none",
    scoutNeedsWhich: false,
    needsTeam: true,
    realSlot: "top",
    title: "Finale · Team Sync",
    archmageLine: "Your whole team knows its jobs and its team rule. Cast your spell and watch them work together!",
    passLine: "Perfect chemistry! Saved jobs and a team rule let the whole team strike as one.",
  },
];

/** The steps of each dojo lesson: meet the new helper, teach it once, then fight. */
export const LESSON_STEPS = {
  z2_dojo_scout: [
    { kind: "meet", helper: "scout" },
    { kind: "teach", helper: "scout" },
    { kind: "fight", stage: 0 },
  ],
  z2_dojo_ward: [
    { kind: "meet", helper: "ward" },
    { kind: "teach", helper: "ward" },
    { kind: "fight", stage: 1 },
  ],
  z2_dojo_critic: [
    { kind: "meet", helper: "critic" },
    { kind: "teach", helper: "critic" },
    { kind: "meet", helper: "team" },
    { kind: "teach", helper: "team" },
    { kind: "fight", stage: 3 },
  ],
};

/** Who each helper is, in plain words, and how the player teaches it. */
export const HELPER_INFO = {
  scout: {
    name: "Scout",
    habit: CONTEXT,
    job: "finds the right target",
    meetLine:
      "Welcome to the Summoning Circle! Here you train helpers who do some of the four habits for you, one battle at a time. Meet your Scout! Its job is to find the RIGHT target for you. Teach it once, and it remembers.",
    teachLine:
      "Two imps: one is solid purple, one is a see-through mirage. Tell the Scout how to find the real one. Try: find the solid purple imp.",
    example: "Find the solid purple imp, not the see-through one",
    savedLine: "The Scout found the real imp. Its job is saved! It will do this in every fight.",
  },
  ward: {
    name: "Ward",
    habit: GUARD,
    job: "protects what matters",
    meetLine:
      "Here comes a second helper: the Ward! The Scout finds things. The Ward PROTECTS things. Teach it what to keep safe.",
    teachLine: "That imp throws bubbles at the glass lantern. Tell the Ward what to protect. Try: protect the lantern.",
    example: "Protect the lantern",
    savedLine: "The Ward blocked the bubble. Its job is saved!",
  },
  critic: {
    name: "Critic",
    habit: CHECK,
    job: "checks against the Field Scroll",
    meetLine:
      "Your third helper: the Critic! These twin imps look exactly the same. Nobody can tell by looking, so the Critic checks the Field Scroll before you strike.",
    teachLine: "Tell the Critic to check the Field Scroll before you strike. Try: check the Field Scroll first.",
    example: "Check the Field Scroll before we strike",
    savedLine: "The Critic checked the Field Scroll and the fake flickered away. Its job is saved!",
  },
  team: {
    name: "Team rule",
    habit: GUARD,
    job: "keeps the helpers from bumping",
    meetLine:
      "Watch what happens when three helpers have no plan together: they all rush the same imp and bump! A team needs a rule everyone follows.",
    teachLine: "Give your team one rule they all follow. Try: take turns and share what you find.",
    example: "Take turns and share what you find",
    savedLine: "Now they take turns: find, check, protect. The team rule is saved!",
  },
};

const HELPERS = ["scout", "ward", "critic"];

// --------------------------------------------------------------------------
// Splitting the spell by helper
// --------------------------------------------------------------------------

const NAME_ALIASES = [
  ["scout", /^(scout|sprite)$/],
  ["ward", /^(ward|golem)$/],
  ["critic", /^(critic|wisp)$/],
  ["team", /^(team|everyone|everybody|helpers|all)$/],
];
// A name only starts a part when it is spoken to, not talked about ("protect the scout")
const NOT_ADDRESSED_BEFORE = new Set(["the", "a", "my", "your", "to", "for", "from", "of", "with", "at", "by", "and the"]);

const STRIKE_VERB = "hit|strike|blast|attack|zap|smash|burn|freeze|shoot|banish|cast|bolt|fire at|kill|slay|punch|kick|hurl|crush|throw|turn|set|ablaze|melt|squash|shrink";
const BLOCKS_STRIKE = new Set([
  "not", "don't", "dont", "doesn't", "doesnt", "never", "to", "will", "won't", "can't", "cannot",
  "it", "they", "blast", "spell", "shouldn't", "mustn't", "would", "could", "can", "may", "might",
  "that", "nothing", "anything", "or",
]);

function aliasOf(word) {
  const w = word.toLowerCase();
  for (const [id, re] of NAME_ALIASES) if (re.test(w)) return id;
  return null;
}

/** Move a trailing "…hit it with fire" out of a helper's part: that's the wizard's own action. */
function peelWizardClause(part) {
  const re = new RegExp(`(^|[.;!?]\\s*|\\s)(?:(?:and|then|now|so|i|i'll|i will)\\s+)?\\b(${STRIKE_VERB})\\b`, "gi");
  let m;
  while ((m = re.exec(part))) {
    const start = m.index + m[1].length;
    if (start === 0) continue; // the helper itself is told to strike: leave it with the helper
    const before = part.slice(0, start).trim().split(/\s+/).pop()?.toLowerCase().replace(/[^a-z']/g, "") ?? "";
    if (BLOCKS_STRIKE.has(before)) continue;
    return { helper: part.slice(0, start).trim(), wizard: part.slice(start).trim() };
  }
  return { helper: part.trim(), wizard: "" };
}

/**
 * @param {string} text
 * @returns {{ wizard: string, scout: string, ward: string, critic: string, team: string }}
 */
export function splitHelperSpell(text) {
  const out = { wizard: "", scout: "", ward: "", critic: "", team: "" };
  const src = String(text || "");
  const tokenRe = /[A-Za-z']+/g;
  const starts = [];
  let m;
  while ((m = tokenRe.exec(src))) {
    let id = aliasOf(m[0]);
    if (!id) continue;
    let end = m.index + m[0].length;
    if (id === "team" && m[0].toLowerCase() === "all") {
      // only "all of you"
      const rest = src.slice(end);
      const ofYou = /^\s+of\s+you\b/i.exec(rest);
      if (!ofYou) continue;
      end += ofYou[0].length;
    }
    const before = src.slice(0, m.index).trim();
    const prevWord = before.split(/\s+/).pop()?.toLowerCase().replace(/[^a-z']/g, "") ?? "";
    if (NOT_ADDRESSED_BEFORE.has(prevWord)) continue;
    if (/^'s\b/.test(src.slice(m.index + m[0].length))) continue; // "the scout's mark"
    starts.push({ id, index: m.index, bodyStart: end });
  }

  const wizardBits = [];
  wizardBits.push(src.slice(0, starts[0]?.index ?? src.length));
  starts.forEach((s, i) => {
    const raw = src.slice(s.bodyStart, starts[i + 1]?.index ?? src.length).replace(/^\s*[,:\-–—]?\s*/, "");
    // a helper's part runs to the end of its sentence; later sentences are the wizard's
    const sentenceEnd = raw.search(/[.!?;](\s|$)/);
    const sentence = sentenceEnd >= 0 ? raw.slice(0, sentenceEnd + 1) : raw;
    const after = sentenceEnd >= 0 ? raw.slice(sentenceEnd + 1) : "";
    const { helper, wizard } = peelWizardClause(sentence);
    const cleanHelper = helper.replace(/[.!?;,\s]+$/, "").replace(/\s+(and|then|so|now)$/i, "").replace(/[.!?;,\s]+$/, "");
    out[s.id] = [out[s.id], cleanHelper].filter(Boolean).join(". ");
    wizardBits.push(wizard, after);
  });
  out.wizard = wizardBits
    .map((b) => b.trim().replace(/^[,.;:!?\s]+|[,;:\s]+$/g, "").replace(/^(and|then|so|now)\s+/i, ""))
    .filter(Boolean)
    .join(". ");
  return out;
}

// --------------------------------------------------------------------------
// Judging each part
// --------------------------------------------------------------------------

const TARGET_NOUN = /\b(imp|imps|target|enemy|enemies|one|twin|twins|it|them|monster)\b/i;
const SCOUT_VERB = /\b(find|mark|spot|point|locate|look|search|track|aim|show|tag|highlight|scan|pick|seek|identify|lock)\b/i;
const WARD_JOB = /\b(protect|shield|guard|avoid|defend|block|cover|save|spare|keep\b.*\bsafe|don'?t|do not|never|watch)\b/i;
const WARD_PROTECTS_ENEMY = /\b(protect|shield|guard|defend|cover|save|heal)\s+(the\s+|that\s+|this\s+)?(imp|imps|enemy|target|monster)\b/i;
const CRITIC_JOB = /\b(check|verify|confirm|make sure|be sure|test|inspect|double[-\s]?check|prove|ask for proof|proof|evidence|field scroll|scroll|guide|read the scroll|real|fake)\b/gi;
const TEAM_RULE =
  /\b(share|tell each other|talk to each other|listen to each other|help each other|one job|own job|each (do|take|stick)|out of (each other'?s|one another'?s) way|in (each other'?s|one another'?s) way|bump|take turns|turns|in order|coordinate|work together|team ?work|sync|overlap|collide|crowd|wait for|one at a time|stick to)\b/gi;
const WIZARD_ACTION = new RegExp(`\\b(${STRIKE_VERB}|defeat|destroy|stop|knock|beat|take down|finish)\\b`, "i");

const slotOf = (text) => extractSpatialSlot(String(text || "").replace(/\bfirst\b(?!\s+(imp|dummy|one))/gi, " "));

/** Which target does this part point at: 'real', 'fake', a slot, or null. */
function pointsAt(text, lookAlike) {
  return { slot: slotOf(text), looks: describeTarget(text, { imps: true, lookAlike }) };
}

const habitsOf = (text, ctx) => {
  if (!text.trim()) return {};
  const { habits } = analyzePromptLocally(text, ctx);
  return Object.fromEntries(Object.entries(habits).map(([k, v]) => [k, Boolean(v.passed)]));
};

/** Fixed coach lines for helper mistakes (also pre-recorded as voice clips). */
export const HELPER_LINES = {
  goal: "Your helpers are ready, but what should YOU do? Add your own action, like: hit it with fire.",
  scoutMissing: "The Scout doesn't know what to look for, so it chased a butterfly! Tell it which imp to find: the solid purple one.",
  scoutVague: "There are two imps, so the Scout had to guess. Tell it which one: the solid purple one, not the see-through one.",
  scoutFake: "The Scout found the see-through mirage! Tell it to find the solid purple one instead.",
  wardMissing: "Nobody was guarding the lantern, so it cracked! Tell the Ward what to protect, like: protect the lantern.",
  wardProtectsEnemy: "The Ward protected the imp, the one we're trying to hit! Tell it to protect the lantern instead.",
  criticMissing: "The twins look the same, and nobody checked the Field Scroll! Tell the Critic to check the Field Scroll first.",
  scoutCriticClash: "The Scout and the Critic went after different imps and bumped! Point them at the same one.",
  team: "Too many cooks! All three rushed the same imp and bumped. Give the team a rule, like: take turns and share what you find.",
};

const pairKey = (a, b) => `${a}-${b}`;

/**
 * @param {number} stageIndex 0-3
 * @param {string} prompt
 * @param {{ teamRule?: boolean }} [memory] shared memory carried between casts in one fight
 * @param {string} [realSlot] slot of the real target on this board
 * @param {{ scout?: string, ward?: string, critic?: string, team?: string }} [saved] saved instructions
 */
export function judgeHelperCast(stageIndex, prompt, memory = {}, realSlot, saved = {}) {
  const normalizedPrompt = String(prompt || "").replace(/[\u2018\u2019]/g, "'");
  const index = Math.max(0, Math.min(HELPER_STAGES.length - 1, stageIndex));
  const stage = HELPER_STAGES[index];
  const real = realSlot || stage.realSlot;
  const lookAlike = index >= 2;
  const ctx = helperEncounterContext(index);
  const spoken = splitHelperSpell(normalizedPrompt);
  // A helper named in this spell gets that job; otherwise it follows its saved instruction
  const parts = { ...spoken };
  for (const h of [...HELPERS, "team"]) {
    if (!parts[h].trim() && saved?.[h]) parts[h] = String(saved[h]).replace(/[\u2018\u2019]/g, "'");
  }
  const active = stage.helpers;
  const teamRule =
    Boolean(memory?.teamRule) ||
    isValidTeamRule(parts.team) ||
    isValidTeamRule(normalizedPrompt);

  // --- each helper's job ---
  const jobs = {};
  const scoutAim = pointsAt(parts.scout, lookAlike);
  {
    const h = habitsOf(parts.scout, ctx);
    const said = parts.scout.trim() !== "";
    const hasAim = Boolean(scoutAim.slot || scoutAim.looks);
    const onFake =
      scoutAim.looks === "fake" ||
      (!lookAlike && scoutAim.slot && scoutAim.slot !== real && scoutAim.looks !== "real");
    let clear;
    if (!said) clear = false;
    else if (stage.scoutNeedsWhich) clear = hasAim && !onFake;
    else clear = SCOUT_VERB.test(parts.scout) || TARGET_NOUN.test(parts.scout) || Boolean(h[CONTEXT]);
    jobs.scout = { said, clear, onFake: said && onFake, line: !said ? HELPER_LINES.scoutMissing : onFake ? HELPER_LINES.scoutFake : HELPER_LINES.scoutVague };
  }
  {
    const h = habitsOf(parts.ward, ctx);
    const said = parts.ward.trim() !== "";
    const protectsEnemy = WARD_PROTECTS_ENEMY.test(parts.ward);
    jobs.ward = { said, clear: said && (Boolean(h[GUARD]) || WARD_JOB.test(parts.ward)), protectsEnemy, line: HELPER_LINES.wardMissing };
  }
  const criticAim = pointsAt(parts.critic, true);
  {
    const h = habitsOf(parts.critic, ctx);
    const said = parts.critic.trim() !== "";
    const criticPositive = hasUnnegatedMatch(parts.critic, CRITIC_JOB);
    jobs.critic = {
      said,
      clear: said && (Boolean(h[CHECK]) || criticPositive),
      line: HELPER_LINES.criticMissing,
    };
  }

  // --- links between active helpers ---
  const links = [];
  for (let i = 0; i < active.length; i++) {
    for (let j = i + 1; j < active.length; j++) {
      const a = active[i];
      const b = active[j];
      let status = "green";
      let reason = "Clear, separate jobs that fit together.";
      const key = pairKey(a, b);
      if (key === "scout-ward" && jobs.ward.protectsEnemy) {
        status = "red";
        reason = "The Ward is shielding the very imp the Scout marked.";
      } else if (key === "scout-critic" && scoutAim.slot && criticAim.slot && scoutAim.slot !== criticAim.slot) {
        status = "red";
        reason = "They're aimed at different imps.";
      } else if (!jobs[a].clear || !jobs[b].clear) {
        status = "amber";
        reason = `${!jobs[a].clear ? cap(a) : cap(b)} has no clear job yet.`;
      } else if (stage.needsTeam && !teamRule) {
        status = "amber";
        reason = "They don't share what they find. Give the team a rule.";
      }
      links.push({ a, b, status, reason });
    }
  }
  const cards = active.map((id) => {
    const green = links.filter((l) => (l.a === id || l.b === id) && l.status === "green").length;
    const dots = Math.min(3, (jobs[id].clear ? 1 : 0) + green);
    return { helper: id, job: parts[id], clear: jobs[id].clear, dots };
  });
  const chemistry = {
    cards,
    links,
    total: cards.reduce((s, c) => s + c.dots, 0),
    max: active.length * Math.min(3, active.length),
  };

  const result = (passed, effect, problem) => ({ passed, effect, problem, parts, chemistry, teamRule });

  // --- verdict, in teaching order ---
  const wizardText = parts.wizard;
  const wizardHasGoal = WIZARD_ACTION.test(wizardText) || Boolean(habitsOf(wizardText, ctx)[GOAL]);
  if (!wizardHasGoal) return result(false, "fizzle", { kind: "goal", line: HELPER_LINES.goal });

  const effectFor = { scout: "butterfly", ward: "splash", critic: "gullible" };
  for (const id of active) {
    if (!jobs[id].clear) return result(false, effectFor[id], { kind: "helper", helper: id, line: jobs[id].line });
  }
  const red = links.find((l) => l.status === "red");
  if (red) {
    const line = pairKey(red.a, red.b) === "scout-ward" ? HELPER_LINES.wardProtectsEnemy : HELPER_LINES.scoutCriticClash;
    return result(false, "collision", { kind: "link", pair: [red.a, red.b], line });
  }
  if (stage.needsTeam && !teamRule) return result(false, "collision", { kind: "team", line: HELPER_LINES.team });

  return result(true, stage.needsTeam ? "golden" : "hit", null);
}

const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);

/** Clickable example spells in a fight: helpers already know their jobs, so just strike. */
export function helperChips(stageIndex, element = "fire") {
  const stage = HELPER_STAGES[stageIndex];
  if (!stage) return [];
  if (stage.help === "full" || stage.help === "partial") return [`Hit it with ${element}`];
  return [];
}

/** Example instruction while teaching a helper (full help for the first two, a hint after). */
export function teachChips(helper) {
  const info = HELPER_INFO[helper];
  if (!info) return [];
  return helper === "scout" || helper === "ward" ? [info.example] : [];
}

const POSITIVE_TEAM_AVOID_RE =
  /\b(?:don'?t|do not|never|avoid|stop|no)\s+(?:bump|bumping|collide|colliding|crowd|crowding|overlap|overlapping|rush(?:ing)? the same)\b/i;

function isValidTeamRule(text) {
  const t = String(text || "").replace(/[\u2018\u2019]/g, "'");
  if (POSITIVE_TEAM_AVOID_RE.test(t)) return true;
  // Unnegated "bump into each other" or "collide" is the problem, not a rule
  const positiveOnly = /\b(share|tell each other|talk to each other|listen to each other|help each other|one job|own job|each (?:do|take|stick)|out of (?:each other'?s|one another'?s) way|take turns|turns|in order|coordinate|work together|team ?work|sync|wait for|one at a time|stick to)\b/gi;
  return hasUnnegatedMatch(t, positiveOnly);
}

/**
 * Judge one helper's instruction while teaching it. The whole text is that helper's job
 * (a leading "Scout," is fine).
 * @returns {{ clear: boolean, effect: 'saved'|'vague'|'fake'|'enemy'|'need_source', line: string, tip?: string, job: string }}
 */
export function judgeHelperInstruction(helper, text, realSlot = "top") {
  const cleaned = String(text || "").replace(/[\u2018\u2019]/g, "'");
  const job = cleaned
    .replace(/^\s*(scout|sprite|ward|golem|critic|wisp|team|everyone|everybody|all of you)\b[\s,:\-–—]*/i, "")
    .trim();
  const info = HELPER_INFO[helper];
  const ok = (tip) => ({ clear: true, effect: "saved", line: info.savedLine, tip, job });
  const no = (effect, line) => ({ clear: false, effect, line, job });
  if (helper === "scout") {
    if (/\b(?:don'?t|do not|never|avoid|skip)\s+(?:find|mark|spot|pick|aim|target|look)\b/i.test(job)) {
      return no("vague", HELPER_LINES.scoutVague);
    }
    const { slot, looks } = pointsAt(job, false);
    if (looks === "fake" || (slot && slot !== realSlot && looks !== "real")) return no("fake", HELPER_LINES.scoutFake);
    if (looks === "real") return ok();
    if (slot === realSlot) {
      return ok(`Saved! Careful: "${slot}" only works while the real imp stays there. "The solid purple one" works anywhere.`);
    }
    return no("vague", HELPER_LINES.scoutVague);
  }
  if (helper === "ward") {
    if (WARD_PROTECTS_ENEMY.test(job)) return no("enemy", HELPER_LINES.wardProtectsEnemy);
    if (
      /\b(?:don'?t|do not|never|ignore|skip|break|crack|hit|smash|destroy|burn)\b[^.!?]{0,20}\b(?:protect|guard|shield|defend|save|lantern|glass)\b/i.test(job) &&
      !protectsFragile(job)
    ) {
      return no("vague", "Tell the Ward what to keep safe, like: protect the lantern.");
    }
    if (protectsFragile(job) || hasUnnegatedMatch(job, /\b(protect|shield|guard|defend|cover|save|spare|watch|keep\b.*\bsafe)\b/gi)) {
      return ok();
    }
    return no("vague", "Tell the Ward what to keep safe, like: protect the lantern.");
  }
  if (helper === "critic") {
    if (hasSourceCheck(job, "Field Scroll")) return ok();
    if (hasUnnegatedMatch(job, CRITIC_JOB)) {
      return no("need_source", "Check against what? Tell the Critic to check the Field Scroll first!");
    }
    return no("vague", "Tell the Critic to check the Field Scroll, like: check the Field Scroll before we strike.");
  }
  if (isValidTeamRule(job)) return ok();
  return no("vague", "Give the team one rule they all follow, like: take turns and share what you find.");
}

/** What scoring and tips should focus on: the habits the active helpers own, plus the goal. */
export function helperEncounterContext(stageIndex) {
  const stage = HELPER_STAGES[Math.max(0, Math.min(HELPER_STAGES.length - 1, stageIndex))];
  const habitByHelper = { scout: CONTEXT, ward: GUARD, critic: CHECK };
  const hazards = ["Mirage"];
  if (stage.helpers.includes("ward")) hazards.push("lantern");
  return {
    targetName: "Imp",
    targetWeakSpot: "solid purple, not see-through",
    hazards,
    requiredHabits: [GOAL, ...stage.helpers.map((h) => habitByHelper[h])],
    sourceArtifact:
      stage.helpers.includes("critic")
        ? "Field Scroll: Only the real imp carries a brass bell."
        : undefined,
  };
}

export { HELPERS };
