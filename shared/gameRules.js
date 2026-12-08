// Pure game rules shared by the engine and the tests: what comes next in each zone, how the
// Zone 3 imp pack moves, how a lesson's verdict re-counts a cast, and when a voice line plays.
// No canvas, audio or timers here, so every rule can be tested in Node.

/** Zone 2 Summoning Circle: helpers are taught in order, one battle each. */
export const HELPER_LESSON_ORDER = [
  { helper: "scout_sprite", encounter: "z2_dojo_scout" },
  { helper: "ward_golem", encounter: "z2_dojo_ward" },
  { helper: "critic_wisp", encounter: "z2_dojo_critic" },
];

/**
 * The next Summoning Circle lesson, or null when every helper is trained.
 * @param {Partial<Record<string, boolean>>} trained helper id -> trained
 * @returns {"z2_dojo_scout" | "z2_dojo_ward" | "z2_dojo_critic" | null}
 */
export function nextHelperLesson(trained) {
  const step = HELPER_LESSON_ORDER.find((s) => !trained?.[s.helper]);
  return /** @type {any} */ (step ? step.encounter : null);
}

/** Zone 3 Garden Ruins: the first pack is the Ring Trial, the second the Swarm Trial. */
export const RUINS_TRIAL_ORDER = ["z3_ring_trial", "z3_swarm_trial"];

/**
 * The next Garden Ruins trial, or null when both are done.
 * @param {{ has(kind: string): boolean }} completed completed encounter kinds
 * @returns {"z3_ring_trial" | "z3_swarm_trial" | null}
 */
export function nextRuinsTrial(completed) {
  return /** @type {any} */ (RUINS_TRIAL_ORDER.find((k) => !completed.has(k)) ?? null);
}

/**
 * Who is in the next roaming pack: four real imps for the Ring Trial; two real imps and two
 * see-through decoys for the Swarm Trial.
 * @param {string | null} trial
 * @returns {Array<{ mirage: boolean; callout?: string }>}
 */
export function ruinsPackMembers(trial) {
  if (trial === "z3_ring_trial") {
    return [{ mirage: false, callout: "Volley ready!" }, { mirage: false }, { mirage: false }, { mirage: false }];
  }
  if (trial === "z3_swarm_trial") {
    return [
      { mirage: false, callout: "Guard the lantern!" },
      { mirage: false },
      { mirage: true, callout: "Totally real!" },
      { mirage: true },
    ];
  }
  return [];
}

/** The loop the Zone 3 pack patrols (an ellipse in world pixels). */
export const PACK_PATROL = { cx: 780, cy: 360, rx: 220, ry: 140 };
/** Closer than this, the pack notices the player and comes over. */
export const PACK_NOTICE_RADIUS = 240;
export const PACK_CHASE_SPEED = 80;
export const PACK_PATROL_SPEED = 70;
/** A bump is a pack imp within its radius plus this many pixels of the player. */
export const PACK_BUMP_MARGIN = 22;

/** Where a new pack starts: the east side of the loop, away from the Zone 3 entrance. */
export function packStart() {
  return { x: PACK_PATROL.cx + PACK_PATROL.rx, y: PACK_PATROL.cy, patrol: 0, spin: 0 };
}

/**
 * One movement step of the pack. Returns a new pack state; the input is not changed.
 * The pack chases a nearby player unless `canNotice` is false (just after a battle, so a
 * player who fled is not bumped again at once); otherwise it walks its patrol loop.
 * @param {{ x: number; y: number; patrol: number; spin: number }} pack
 * @param {{ x: number; y: number }} player
 * @param {number} dt seconds
 * @param {boolean} canNotice
 */
export function stepPack(pack, player, dt, canNotice) {
  if (dt <= 0) return { ...pack };
  const spin = pack.spin + dt * 1.6;
  let patrol = pack.patrol;
  const curious = canNotice && Math.hypot(player.x - pack.x, player.y - pack.y) < PACK_NOTICE_RADIUS;
  let tx;
  let ty;
  let speed;
  if (curious) {
    tx = player.x;
    ty = player.y;
    speed = PACK_CHASE_SPEED;
  } else {
    patrol += dt * 0.32;
    tx = PACK_PATROL.cx + Math.cos(patrol) * PACK_PATROL.rx;
    ty = PACK_PATROL.cy + Math.sin(patrol) * PACK_PATROL.ry;
    speed = PACK_PATROL_SPEED;
  }
  let { x, y } = pack;
  const d = Math.hypot(tx - x, ty - y);
  if (d > 1) {
    const step = Math.min(d, speed * dt);
    x += ((tx - x) / d) * step;
    y += ((ty - y) / d) * step;
  }
  return { x, y, patrol, spin, curious };
}

/**
 * Did the player walk into the pack? Only live pack imps count (not ones poofing away, and
 * not ordinary map imps, which have no packSlot).
 * @param {Array<{ x: number; y: number; r: number; hp: number; poofTimer: number; packSlot?: number }>} enemies
 * @param {{ x: number; y: number }} player
 */
export function packTouchesPlayer(enemies, player) {
  return enemies.some(
    (e) =>
      e.packSlot !== undefined &&
      e.hp > 0 &&
      e.poofTimer <= 0 &&
      Math.hypot(e.x - player.x, e.y - player.y) < e.r + PACK_BUMP_MARGIN
  );
}

/**
 * Lessons judge a spell by the lesson's goal, not the general four-habit score. Given how a
 * cast was first counted and the lesson's verdict, return how it should be counted:
 * a pass keeps a critical as critical and counts anything else as solid; a lucky hit or a
 * miss is a miscast.
 * @param {"critical" | "solid" | "miscast"} counted
 * @param {"pass" | "lucky" | "miss"} verdict
 * @returns {"critical" | "solid" | "miscast"}
 */
export function lessonCastOutcome(counted, verdict) {
  if (verdict !== "pass") return "miscast";
  return counted === "critical" ? "critical" : "solid";
}

/** Gaps between ordinary (non-priority) voice lines, in milliseconds. */
export const VOICE_MIN_GAP_MS = 7000;
export const VOICE_REPEAT_GAP_MS = 12000;

/**
 * Should a new voice line play now, wait for the current one, or be skipped?
 * Instructions and hints are "protected": a newer line never cuts them off. Priority or
 * protected lines wait for them (the newest waiting line wins); other lines are skipped.
 * Ordinary lines also respect a short gap, and a repeat of the last line a longer one.
 * @param {{
 *   text: string; priority: boolean; protect: boolean; now: number;
 *   busy: boolean; currentProtected: boolean; currentText: string;
 *   lastText: string; lastAt: number;
 * }} s
 * @returns {"play" | "queue" | "skip-busy" | "skip-recent" | "skip-repeat"}
 */
export function voiceDecision(s) {
  if (s.currentProtected && s.busy && s.text !== s.currentText) {
    return s.priority || s.protect ? "queue" : "skip-busy";
  }
  if (!s.priority && s.now - s.lastAt < VOICE_MIN_GAP_MS) return "skip-recent";
  if (!s.priority && s.text === s.lastText && s.now - s.lastAt < VOICE_REPEAT_GAP_MS) return "skip-repeat";
  return "play";
}

/**
 * Words that move a card along ("continue", "next", "ok"...). In a battle with no card waiting
 * they are not a spell: the game reminds the player instead of scoring a miss (a play-tester
 * typed "continue" mid-battle and lost a turn).
 */
const NOT_A_SPELL_RE = /^(continue|next|ok|okay|yes|yeah|yep|go|skip|start|done|ready|sure|proceed)[\s.!?]*$/i;
export function isCardWord(text) {
  return NOT_A_SPELL_RE.test(String(text ?? "").trim());
}

/** Said when a card word is used while it's the player's turn to cast. */
export const YOUR_TURN_LINE = "Your turn! Type a spell, like: hit it with fire.";

/** At most this many lines wait for the current protected line; the oldest waiting is dropped. */
export const VOICE_QUEUE_MAX = 3;

/**
 * Add a line to the waiting queue (first in, first out). A line already waiting is not added
 * twice; past the limit the oldest waiting line is dropped. Returns a new array.
 * @param {Array<{ text: string; protect: boolean }>} queue
 * @param {{ text: string; protect: boolean }} line
 */
export function enqueueVoiceLine(queue, line, max = VOICE_QUEUE_MAX) {
  if (queue.some((q) => q.text === line.text)) return [...queue];
  const next = [...queue, line];
  return next.length > max ? next.slice(next.length - max) : next;
}
