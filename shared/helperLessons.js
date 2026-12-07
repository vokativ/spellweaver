/**
 * Zone 2 Familiar Dojo: three cumulative helper lessons (Scout, Ward, Critic + team sync).
 * The player directs helpers inside the spell ("Scout, find the imp with a shadow. Hit it with fire").
 * Pure, deterministic rules shared by the battle arena and the engine, so Live and Simulator Mode
 * judge the same way. Spec: docs/superpowers/specs/2026-12-07-zone2-helper-lessons-design.md
 */

import { analyzePromptLocally, extractSpatialSlot } from "./promptEvaluator.js";

const GOAL = "clear_goal";
const CONTEXT = "context_pointing";
const GUARD = "constraints_guardrails";
const CHECK = "verification";

export const HELPER_STAGES = [
  {
    id: "scout",
    kind: "z2_dojo_scout",
    helpers: ["scout"],
    help: "full",
    scoutNeedsWhich: true,
    needsTeam: false,
    realSlot: "top",
    title: "Lesson 1 · Meet the Scout",
    archmageLine:
      "This is your Scout. It finds the right target, if you tell it which one. Then you strike. Try: Scout, find the imp with a shadow. Hit it with fire.",
    passLine: "The Scout marked the real imp and your spell followed. That's context, delegated!",
  },
  {
    id: "ward",
    kind: "z2_dojo_ward",
    helpers: ["scout", "ward"],
    help: "partial",
    scoutNeedsWhich: true,
    needsTeam: false,
    realSlot: "top",
    title: "Lesson 2 · Meet the Ward",
    archmageLine:
      "The Ward protects what matters. This imp bites, and the lantern is fragile. Give the Scout its job, and tell the Ward what to protect.",
    passLine: "Scout found it, Ward kept the lantern safe. Two helpers, two clear jobs!",
  },
  {
    id: "critic",
    kind: "z2_dojo_critic",
    helpers: ["scout", "ward", "critic"],
    help: "hint",
    scoutNeedsWhich: false,
    needsTeam: false,
    realSlot: "bottom",
    hint: "Twins! Give the Critic a job: check which one is real before you strike.",
    title: "Lesson 3 · Meet the Critic",
    archmageLine:
      "Twin imps, and one is a fake that even has a shadow. The Critic checks before you strike. Give all three helpers a job.",
    passLine: "The Critic caught the fake. Three helpers, three jobs. Now, can they work as a team?",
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
    archmageLine:
      "More twins! Helpers who don't share what they know get in each other's way. Give your team a rule, then strike together.",
    passLine: "Perfect chemistry! Shared rules let the whole team strike as one.",
  },
];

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

const STRIKE_VERB = "hit|strike|blast|attack|zap|smash|burn|freeze|shoot|banish|cast|bolt|fire at";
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

const REAL_LOOK = /\b(shadow|shadowed|solid|real|true|actual|purple|pink|red|magenta|rose|dark)\b/i;
const FAKE_LOOK = /\b(no shadow|without (a )?shadow|shadowless|see[-\s]?through|transparent|ghost|ghostly|faded|pale|glitchy|flickering|mirage|fake|blue|light blue|cyan|icy)\b/i;
const NEGATED = /\bnot (a |an |the )?[\w-]+( (one|imp|dummy))?/gi;
const TARGET_NOUN = /\b(imp|imps|target|enemy|enemies|one|twin|twins|it|them|monster)\b/i;
const SCOUT_VERB = /\b(find|mark|spot|point|locate|look|search|track|aim|show|tag|highlight|scan|pick|seek|identify|lock)\b/i;
const WARD_JOB = /\b(protect|shield|guard|avoid|defend|block|cover|save|spare|keep\b.*\bsafe|don'?t|do not|never|watch)\b/i;
const WARD_PROTECTS_ENEMY = /\b(protect|shield|guard|defend|cover|save|heal)\s+(the\s+|that\s+|this\s+)?(imp|imps|enemy|target|monster)\b/i;
const CRITIC_JOB = /\b(check|verify|confirm|make sure|test|inspect|double[-\s]?check|prove|real|fake)\b/i;
const TEAM_RULE =
  /\b(share|tell each other|one job|own job|each (do|take|stick)|out of (each other'?s|one another'?s) way|in (each other'?s|one another'?s) way|bump|take turns|coordinate|work together|sync|overlap|collide|crowd|wait for|one at a time|stick to)\b/i;
const WIZARD_ACTION = new RegExp(`\\b(${STRIKE_VERB}|defeat|destroy|stop|knock|beat|take down|finish)\\b`, "i");

const slotOf = (text) => extractSpatialSlot(String(text || "").replace(/\bfirst\b(?!\s+(imp|dummy|one))/gi, " "));

/** Which target does this part point at: 'real', 'fake', a slot, or null. */
function pointsAt(text, lookAlike) {
  const t = String(text || "").replace(NEGATED, " ");
  const slot = slotOf(t);
  if (!lookAlike) {
    if (FAKE_LOOK.test(t)) return { slot, looks: "fake" };
    if (REAL_LOOK.test(t)) return { slot, looks: "real" };
  }
  return { slot, looks: null };
}

const habitsOf = (text, ctx) => {
  if (!text.trim()) return {};
  const { habits } = analyzePromptLocally(text, ctx);
  return Object.fromEntries(Object.entries(habits).map(([k, v]) => [k, Boolean(v.passed)]));
};

const LINES = {
  goal: "Your helpers are ready, but what should YOU do? Add your own action, like: hit it with fire.",
  scoutMissing: "The Scout chased a butterfly! Tell it which one: Scout, find the imp with a shadow.",
  scoutVague: "The Scout didn't know which one to find. Say which: the one with a shadow, or where it stands.",
  scoutFake: "The Scout marked the mirage! Point it at the real one: the imp with a shadow.",
  wardMissing: "Splash! Nobody guarded the lantern. Give the Ward a job: Ward, protect the lantern.",
  wardProtectsEnemy: "The Ward shielded the imp, right where the Scout was aiming! Ward protects the lantern, not the enemy.",
  criticMissing: "The look-alike fooled everyone! Give the Critic a job: Critic, check it's the real one first.",
  scoutCriticClash: "The Scout and the Critic went after different imps and bumped! Point them at the same one.",
  team: "Too many cooks! All three rushed the same imp and bumped. Give the team a rule: Team, share what you find and stay out of each other's way.",
};

const pairKey = (a, b) => `${a}-${b}`;

/**
 * @param {number} stageIndex 0-3
 * @param {string} prompt
 * @param {{ teamRule?: boolean }} [memory] shared memory carried between casts in one fight
 * @param {string} [realSlot] slot of the real target on this board
 */
export function judgeHelperCast(stageIndex, prompt, memory = {}, realSlot) {
  const index = Math.max(0, Math.min(HELPER_STAGES.length - 1, stageIndex));
  const stage = HELPER_STAGES[index];
  const real = realSlot || stage.realSlot;
  const lookAlike = index >= 2;
  const ctx = helperEncounterContext(index);
  const parts = splitHelperSpell(prompt);
  const active = stage.helpers;
  const teamRule = Boolean(memory?.teamRule) || TEAM_RULE.test(parts.team) || TEAM_RULE.test(String(prompt || ""));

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
    jobs.scout = { said, clear, onFake: said && onFake, line: !said ? LINES.scoutMissing : onFake ? LINES.scoutFake : LINES.scoutVague };
  }
  {
    const h = habitsOf(parts.ward, ctx);
    const said = parts.ward.trim() !== "";
    const protectsEnemy = WARD_PROTECTS_ENEMY.test(parts.ward);
    jobs.ward = { said, clear: said && (Boolean(h[GUARD]) || WARD_JOB.test(parts.ward)), protectsEnemy, line: LINES.wardMissing };
  }
  const criticAim = pointsAt(parts.critic, true);
  {
    const h = habitsOf(parts.critic, ctx);
    const said = parts.critic.trim() !== "";
    jobs.critic = { said, clear: said && (Boolean(h[CHECK]) || CRITIC_JOB.test(parts.critic)), line: LINES.criticMissing };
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
  if (!wizardHasGoal) return result(false, "fizzle", { kind: "goal", line: LINES.goal });

  const effectFor = { scout: "butterfly", ward: "splash", critic: "gullible" };
  for (const id of active) {
    if (!jobs[id].clear) return result(false, effectFor[id], { kind: "helper", helper: id, line: jobs[id].line });
  }
  const red = links.find((l) => l.status === "red");
  if (red) {
    const line = pairKey(red.a, red.b) === "scout-ward" ? LINES.wardProtectsEnemy : LINES.scoutCriticClash;
    return result(false, "collision", { kind: "link", pair: [red.a, red.b], line });
  }
  if (stage.needsTeam && !teamRule) return result(false, "collision", { kind: "team", line: LINES.team });

  return result(true, stage.needsTeam ? "golden" : "hit", null);
}

const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);

/** Clickable example spells: full, then partial, then none. */
export function helperChips(stageIndex, element = "fire") {
  const stage = HELPER_STAGES[stageIndex];
  if (!stage) return [];
  if (stage.help === "full") return [`Scout, find the imp with a shadow. Hit it with ${element}`];
  if (stage.help === "partial") return [`Scout, find the ___ imp. Ward, protect the ___. Hit it with ${element}`];
  return [];
}

/** What scoring and tips should focus on: the habits the active helpers own, plus the goal. */
export function helperEncounterContext(stageIndex) {
  const stage = HELPER_STAGES[Math.max(0, Math.min(HELPER_STAGES.length - 1, stageIndex))];
  const habitByHelper = { scout: CONTEXT, ward: GUARD, critic: CHECK };
  const hazards = ["Mirage"];
  if (stage.helpers.includes("ward")) hazards.push("lantern");
  return {
    targetName: "Imp",
    targetWeakSpot: "floor shadow",
    hazards,
    requiredHabits: [GOAL, ...stage.helpers.map((h) => habitByHelper[h])],
  };
}

export { HELPERS };
