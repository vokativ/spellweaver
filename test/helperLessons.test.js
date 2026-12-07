import { test } from "node:test";
import assert from "node:assert/strict";
import {
  HELPER_STAGES,
  splitHelperSpell,
  judgeHelperCast,
  helperChips,
  helperEncounterContext,
} from "../shared/helperLessons.js";

test("four stages: scout, ward, critic, sync with cumulative helpers and fading help", () => {
  assert.deepEqual(HELPER_STAGES.map((s) => s.id), ["scout", "ward", "critic", "sync"]);
  assert.deepEqual(HELPER_STAGES.map((s) => s.helpers.length), [1, 2, 3, 3]);
  assert.deepEqual(HELPER_STAGES.map((s) => s.help), ["full", "partial", "hint", "none"]);
  assert.equal(HELPER_STAGES[3].needsTeam, true);
});

test("split: punctuated spell", () => {
  const p = splitHelperSpell("Scout, find the imp with a shadow. Ward: protect the lantern. Hit it with fire!");
  assert.match(p.scout, /find the imp with a shadow/);
  assert.match(p.ward, /protect the lantern/);
  assert.match(p.wizard, /hit it with fire/i);
  assert.equal(p.critic, "");
});

test("split: voice transcript with no punctuation", () => {
  const p = splitHelperSpell("scout find the imp with a shadow ward protect the lantern hit it with fire");
  assert.match(p.scout, /find the imp with a shadow/);
  assert.match(p.ward, /protect the lantern/);
  assert.doesNotMatch(p.ward, /hit/);
  assert.match(p.wizard, /hit it with fire/);
});

test("split: team words and wizard first", () => {
  const p = splitHelperSpell("Blast the imp with water. Critic, check it's real. Everyone, share what you find");
  assert.match(p.wizard, /blast the imp/i);
  assert.match(p.critic, /check it's real/);
  assert.match(p.team, /share what you find/);
});

test("2.1 scout: a clear Scout job passes, no Scout or a Scout aimed at the mirage misses", () => {
  assert.equal(judgeHelperCast(0, "Scout, find the imp with a shadow. Hit it with fire").passed, true);
  const none = judgeHelperCast(0, "Hit the imp with fire");
  assert.equal(none.passed, false);
  assert.equal(none.effect, "butterfly");
  assert.equal(none.problem.helper, "scout");
  assert.equal(judgeHelperCast(0, "Scout, find the blue imp. Hit it with fire").effect, "butterfly");
  const vague = judgeHelperCast(0, "Scout, go look around. Hit it with fire");
  assert.equal(vague.effect, "butterfly");
});

test("2.1: no action for the wizard fizzles", () => {
  assert.equal(judgeHelperCast(0, "Scout, find the imp with a shadow").effect, "fizzle");
});

test("2.1: 'check it first' is not read as the front slot", () => {
  const r = judgeHelperCast(0, "Scout, find the top imp and check it first. Hit it with fire", {}, "top");
  assert.equal(r.passed, true);
});

test("2.2 ward: missing Ward splashes; a Ward protecting the enemy is a red link", () => {
  const noWard = judgeHelperCast(1, "Scout, find the imp with a shadow. Hit it with fire");
  assert.equal(noWard.effect, "splash");
  assert.equal(noWard.problem.helper, "ward");
  const red = judgeHelperCast(1, "Scout, find the imp with a shadow. Ward, shield the imp. Hit it with fire");
  assert.equal(red.effect, "collision");
  assert.equal(red.chemistry.links[0].status, "red");
  const good = judgeHelperCast(1, "Scout, find the imp with a shadow. Ward, protect the lantern. Hit it with fire");
  assert.equal(good.passed, true);
  assert.equal(good.chemistry.links[0].status, "green");
});

test("2.3A critic: missing check is gullible; Scout and Critic on different targets is red", () => {
  const base = "Scout, find the imp. Ward, protect the lantern. Hit it with fire.";
  assert.equal(judgeHelperCast(2, base).effect, "gullible");
  const red = judgeHelperCast(
    2,
    "Scout, mark the top imp. Ward, protect the lantern. Critic, check the bottom one is real. Hit it with fire",
    {},
    "bottom"
  );
  assert.equal(red.effect, "collision");
  assert.ok(red.chemistry.links.some((l) => l.status === "red"));
  assert.equal(judgeHelperCast(2, base + " Critic, check it's the real one first.").passed, true);
});

test("2.3B sync: no team rule collides; with it, golden; the rule is remembered", () => {
  const full =
    "Scout, find the imp. Ward, protect the lantern. Critic, check it's real first. Hit it with fire.";
  const noTeam = judgeHelperCast(3, full);
  assert.equal(noTeam.effect, "collision");
  assert.equal(noTeam.problem.kind, "team");
  assert.ok(noTeam.chemistry.links.every((l) => l.status !== "green"));
  const withTeam = judgeHelperCast(3, full + " Team, share what you find and stay out of each other's way.");
  assert.equal(withTeam.effect, "golden");
  assert.equal(withTeam.teamRule, true);
  assert.equal(withTeam.chemistry.total, 9);
  assert.equal(withTeam.chemistry.max, 9);
  assert.equal(judgeHelperCast(3, full, { teamRule: true }).effect, "golden");
});

test("chemistry max per lesson and chips fade", () => {
  assert.equal(judgeHelperCast(0, "Hit it").chemistry.max, 1);
  assert.equal(judgeHelperCast(1, "Hit it").chemistry.max, 4);
  assert.ok(helperChips(0, "fire")[0].includes("Scout"));
  assert.ok(helperChips(1, "fire").length > 0);
  assert.deepEqual(helperChips(2, "fire"), []);
  assert.deepEqual(helperChips(3, "fire"), []);
});

test("scoring context grows with the helpers", () => {
  assert.deepEqual(helperEncounterContext(0).requiredHabits, ["clear_goal", "context_pointing"]);
  assert.equal(helperEncounterContext(3).requiredHabits.length, 4);
});
