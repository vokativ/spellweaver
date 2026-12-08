import { test } from "node:test";
import assert from "node:assert/strict";
import {
  nextHelperLesson,
  nextRuinsTrial,
  ruinsPackMembers,
  packStart,
  stepPack,
  packTouchesPlayer,
  lessonCastOutcome,
  voiceDecision,
  PACK_PATROL,
  PACK_NOTICE_RADIUS,
  PACK_CHASE_SPEED,
  PACK_BUMP_MARGIN,
  VOICE_MIN_GAP_MS,
  VOICE_REPEAT_GAP_MS,
} from "../shared/gameRules.js";

// ---- Zone 2: Summoning Circle lesson order ----

test("helper lessons run Scout, then Ward, then Critic, then stop", () => {
  assert.equal(nextHelperLesson({}), "z2_dojo_scout");
  assert.equal(nextHelperLesson({ scout_sprite: true }), "z2_dojo_ward");
  assert.equal(nextHelperLesson({ scout_sprite: true, ward_golem: true }), "z2_dojo_critic");
  assert.equal(nextHelperLesson({ scout_sprite: true, ward_golem: true, critic_wisp: true }), null);
});

test("an untrained earlier helper is always taught first", () => {
  // e.g. a jump-to-zone or a reset left only the Critic trained
  assert.equal(nextHelperLesson({ critic_wisp: true }), "z2_dojo_scout");
  assert.equal(nextHelperLesson({ scout_sprite: true, critic_wisp: true }), "z2_dojo_ward");
  assert.equal(nextHelperLesson(undefined), "z2_dojo_scout");
});

// ---- Zone 3: Garden Ruins trial order and packs ----

test("ruins trials run Ring, then Swarm, then stop", () => {
  assert.equal(nextRuinsTrial(new Set()), "z3_ring_trial");
  assert.equal(nextRuinsTrial(new Set(["z3_ring_trial"])), "z3_swarm_trial");
  assert.equal(nextRuinsTrial(new Set(["z3_ring_trial", "z3_swarm_trial"])), null);
  // Other zones' encounters don't count
  assert.equal(nextRuinsTrial(new Set(["z1_tutorial", "z2_dojo_critic"])), "z3_ring_trial");
});

test("the Ring pack is four real imps; the Swarm pack has two see-through decoys", () => {
  const ring = ruinsPackMembers("z3_ring_trial");
  assert.equal(ring.length, 4);
  assert.equal(ring.filter((m) => m.mirage).length, 0);
  const swarm = ruinsPackMembers("z3_swarm_trial");
  assert.equal(swarm.length, 4);
  assert.equal(swarm.filter((m) => m.mirage).length, 2);
  assert.deepEqual(ruinsPackMembers(null), []);
});

test("a new pack starts on the east side of its loop", () => {
  const p = packStart();
  assert.equal(p.x, PACK_PATROL.cx + PACK_PATROL.rx);
  assert.equal(p.y, PACK_PATROL.cy);
});

test("a far-away player is ignored: the pack keeps patrolling its loop", () => {
  let pack = packStart();
  const player = { x: 100, y: 100 };
  for (let i = 0; i < 600; i++) pack = stepPack(pack, player, 1 / 60, true);
  assert.ok(pack.patrol > 0, "patrol angle advances");
  // Stays near the ellipse: normalized radius close to 1
  const nx = (pack.x - PACK_PATROL.cx) / PACK_PATROL.rx;
  const ny = (pack.y - PACK_PATROL.cy) / PACK_PATROL.ry;
  assert.ok(Math.abs(Math.hypot(nx, ny) - 1) < 0.15, `on the loop, got ${Math.hypot(nx, ny)}`);
});

test("a nearby player is noticed and the pack walks toward them", () => {
  const pack = packStart();
  const player = { x: pack.x - (PACK_NOTICE_RADIUS - 40), y: pack.y };
  const next = stepPack(pack, player, 0.5, true);
  assert.equal(next.curious, true);
  assert.ok(next.x < pack.x, "moved west, toward the player");
  assert.ok(Math.abs(pack.x - next.x - PACK_CHASE_SPEED * 0.5) < 1e-9, "at chase speed");
  assert.equal(next.patrol, pack.patrol, "patrol pauses while chasing");
});

test("just after a battle the pack does not chase (no instant re-bump)", () => {
  const pack = packStart();
  const player = { x: pack.x - 60, y: pack.y };
  const next = stepPack(pack, player, 0.5, false);
  assert.equal(next.curious, false);
  assert.ok(next.patrol > pack.patrol);
});

test("stepPack does not change its input and ignores dt <= 0", () => {
  const pack = packStart();
  const copy = { ...pack };
  stepPack(pack, { x: pack.x - 10, y: pack.y }, 0.1, true);
  assert.deepEqual(pack, copy);
  assert.deepEqual(stepPack(pack, { x: 0, y: 0 }, 0, true), copy);
});

test("bumping: only a live pack imp within reach starts the trial", () => {
  const player = { x: 500, y: 300 };
  const imp = (over) => ({ x: 500 + 10 + PACK_BUMP_MARGIN, y: 300, r: 14, hp: 1, poofTimer: 0, packSlot: 0, ...over });
  assert.equal(packTouchesPlayer([imp()], player), true);
  assert.equal(packTouchesPlayer([imp({ x: 500 + 14 + PACK_BUMP_MARGIN + 1 })], player), false, "just out of reach");
  assert.equal(packTouchesPlayer([imp({ packSlot: undefined })], player), false, "ordinary map imp");
  assert.equal(packTouchesPlayer([imp({ hp: 0 })], player), false, "defeated");
  assert.equal(packTouchesPlayer([imp({ poofTimer: 0.3 })], player), false, "poofing away");
  assert.equal(packTouchesPlayer([], player), false);
});

// ---- Lesson verdicts re-count casts ----

test("a lesson pass keeps a critical and turns anything else into a solid", () => {
  assert.equal(lessonCastOutcome("critical", "pass"), "critical");
  assert.equal(lessonCastOutcome("solid", "pass"), "solid");
  // "hit it with fire" is exactly right once helpers know their jobs
  assert.equal(lessonCastOutcome("miscast", "pass"), "solid");
});

test("a lucky hit or a miss in a lesson counts as a miscast", () => {
  for (const counted of ["critical", "solid", "miscast"]) {
    assert.equal(lessonCastOutcome(counted, "lucky"), "miscast");
    assert.equal(lessonCastOutcome(counted, "miss"), "miscast");
  }
});

// ---- Voice lines ----

const idle = {
  text: "Hello",
  priority: false,
  protect: false,
  now: 100_000,
  busy: false,
  currentProtected: false,
  currentText: "",
  lastText: "",
  lastAt: 0,
};

test("a line plays when nothing else is speaking", () => {
  assert.equal(voiceDecision(idle), "play");
});

test("an instruction is never cut off: priority lines wait, chatter is dropped", () => {
  const speaking = { ...idle, busy: true, currentProtected: true, currentText: "Say the goal first." };
  assert.equal(voiceDecision({ ...speaking, priority: true }), "queue");
  assert.equal(voiceDecision({ ...speaking, protect: true }), "queue");
  assert.equal(voiceDecision(speaking), "skip-busy");
});

test("an ordinary line may interrupt an ordinary line only if it is priority", () => {
  const speaking = { ...idle, busy: true, currentText: "Nice!", lastText: "Nice!", lastAt: idle.now - 1000 };
  assert.equal(voiceDecision({ ...speaking, priority: true }), "play");
  assert.equal(voiceDecision(speaking), "skip-recent");
});

test("ordinary lines keep a gap; repeats keep a longer one", () => {
  const recent = { ...idle, lastText: "Other", lastAt: idle.now - (VOICE_MIN_GAP_MS - 1) };
  assert.equal(voiceDecision(recent), "skip-recent");
  const afterGap = { ...idle, lastText: "Other", lastAt: idle.now - VOICE_MIN_GAP_MS };
  assert.equal(voiceDecision(afterGap), "play");
  const repeat = { ...idle, lastText: "Hello", lastAt: idle.now - (VOICE_REPEAT_GAP_MS - 1) };
  assert.equal(voiceDecision(repeat), "skip-repeat");
  assert.equal(voiceDecision({ ...repeat, lastAt: idle.now - VOICE_REPEAT_GAP_MS }), "play");
});

test("re-sending the line that is playing restarts it (priority) instead of queuing a copy", () => {
  const speaking = { ...idle, busy: true, currentProtected: true, currentText: "Hello", lastText: "Hello", lastAt: idle.now - 500 };
  assert.equal(voiceDecision({ ...speaking, priority: true }), "play");
  assert.equal(voiceDecision(speaking), "skip-recent");
});

test("card words are not spells; real spells are", async () => {
  const { isCardWord } = await import("../shared/gameRules.js");
  for (const w of ["continue", "Continue.", "next", "OK!", "okay", "yes", " go "]) assert.equal(isCardWord(w), true, w);
  for (const w of ["continue hitting it with fire", "hit it", "go hit the imp", ""]) assert.equal(isCardWord(w), false, w);
});

test("waiting voice lines play in order, without duplicates, and the queue stays short", async () => {
  const { enqueueVoiceLine, VOICE_QUEUE_MAX } = await import("../shared/gameRules.js");
  const l = (text) => ({ text, protect: true });
  let q = [];
  q = enqueueVoiceLine(q, l("You won!"));
  q = enqueueVoiceLine(q, l("At work or school: ..."));
  q = enqueueVoiceLine(q, l("You won!"));
  assert.deepEqual(q.map((x) => x.text), ["You won!", "At work or school: ..."], "in order, no duplicate");
  for (const t of ["a", "b", "c", "d"]) q = enqueueVoiceLine(q, l(t));
  assert.equal(q.length, VOICE_QUEUE_MAX);
  assert.deepEqual(q.map((x) => x.text), ["b", "c", "d"], "oldest dropped first");
});
