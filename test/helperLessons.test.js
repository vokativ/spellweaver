import { test } from "node:test";
import assert from "node:assert/strict";
import {
  HELPER_STAGES,
  LESSON_STEPS,
  judgeHelperInstruction,
  teachChips,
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
  assert.deepEqual(helperChips(0, "fire"), ["Hit it with fire"]);
  assert.ok(helperChips(1, "fire").length > 0);
  assert.ok(teachChips("scout")[0].includes("solid purple"));
  assert.deepEqual(teachChips("critic"), []);
  assert.deepEqual(helperChips(2, "fire"), []);
  assert.deepEqual(helperChips(3, "fire"), []);
});

test("scoring context grows with the helpers", () => {
  assert.deepEqual(helperEncounterContext(0).requiredHabits, ["clear_goal", "context_pointing"]);
  assert.equal(helperEncounterContext(3).requiredHabits.length, 4);
});

test("each lesson is meet, teach, fight; the Critic lesson also teaches the team rule", () => {
  assert.deepEqual(LESSON_STEPS.z2_dojo_scout.map((s) => s.kind), ["meet", "teach", "fight"]);
  assert.deepEqual(
    LESSON_STEPS.z2_dojo_critic.map((s) => `${s.kind}:${s.helper ?? s.stage}`),
    ["meet:critic", "teach:critic", "meet:team", "teach:team", "fight:3"]
  );
});

test("teaching the Scout: what a kid would say about what's on screen", () => {
  for (const t of [
    "find the purple imp",
    "Scout, find the solid one",
    "find the real one",
    "the one that's not see-through",
    "find the purple one not the blue one",
  ]) {
    assert.equal(judgeHelperInstruction("scout", t).clear, true, t);
  }
  assert.equal(judgeHelperInstruction("scout", "find the imp").effect, "vague");
  assert.equal(judgeHelperInstruction("scout", "find the blue imp").effect, "fake");
  const slotOnly = judgeHelperInstruction("scout", "find the top imp", "top");
  assert.equal(slotOnly.clear, true);
  assert.match(slotOnly.tip, /solid purple/);
});

test("teaching the Ward, Critic and team rule", () => {
  assert.equal(judgeHelperInstruction("ward", "protect the lantern").clear, true);
  assert.equal(judgeHelperInstruction("ward", "keep me safe").clear, true);
  assert.equal(judgeHelperInstruction("ward", "shield the imp").effect, "enemy");
  assert.equal(judgeHelperInstruction("critic", "check the Field Scroll before we strike").clear, true);
  assert.equal(judgeHelperInstruction("critic", "check which one is real").effect, "need_source");
  assert.equal(judgeHelperInstruction("critic", "go fast").clear, false);
  assert.equal(judgeHelperInstruction("team", "take turns and share what you find").clear, true);
  assert.equal(judgeHelperInstruction("team", "work together").clear, true);
});

test("fights use saved instructions: the player only casts their own spell", () => {
  const saved = { scout: "find the solid purple imp" };
  assert.equal(judgeHelperCast(0, "Hit it with fire", {}, "top", saved).passed, true);
  const all = {
    scout: "find the purple imp",
    ward: "protect the lantern",
    critic: "check the Field Scroll before we strike",
    team: "take turns",
  };
  assert.equal(judgeHelperCast(3, "hit it with fire", {}, "top", all).effect, "golden");
  // naming a helper in the spell overrides its saved job for that cast
  assert.equal(judgeHelperCast(1, "Ward, shield the imp. Hit it with fire", {}, "top", all).effect, "collision");
});

test("a vague team rule ('be nice') is not a plan for taking turns", () => {
  const full = "Scout, find the imp. Ward, protect the lantern. Critic, check it's real first. Hit it with fire.";
  assert.equal(judgeHelperCast(3, full + " Team, everyone be nice.").teamRule, false);
  assert.equal(judgeHelperCast(3, full + " Team, take turns and share what you find.").teamRule, true);
});

test("play-test: strike words and elements players really use count as the wizard's action", () => {
  // "Kill it with thunder and water" fizzled in a play-test even though the goal was clear
  const saved = { scout: "find the solid purple imp" };
  for (const spell of ["Kill it with thunder and water", "Destroy it with rocks", "Throw rocks at it", "Hit the imp with water"]) {
    const v = judgeHelperCast(0, spell, {}, undefined, saved);
    assert.equal(v.passed, true, spell);
  }
  // Still a fizzle when there is no action at all
  assert.equal(judgeHelperCast(0, "the imp please", {}, undefined, saved).passed, false);
});

test("helper instruction judge blocks negations and requires Field Scroll for Critic", () => {
  assert.equal(judgeHelperInstruction("scout", "don't find the solid purple one").clear, false);
  assert.equal(judgeHelperInstruction("ward", "don't protect the lantern").clear, false);
  assert.equal(judgeHelperInstruction("ward", "ignore the lantern").clear, false);
  assert.equal(judgeHelperInstruction("ward", "break the lantern").clear, false);
  assert.equal(judgeHelperInstruction("critic", "do not check anything").clear, false);
  assert.equal(judgeHelperInstruction("critic", "never read or check the Field Scroll").clear, false);
  assert.equal(judgeHelperInstruction("team", "don't share anything").clear, false);
  assert.equal(judgeHelperInstruction("team", "bump into each other").clear, false);
  assert.equal(judgeHelperInstruction("team", "don't bump into each other").clear, true);

  const bare = judgeHelperInstruction("critic", "check which imp is real");
  assert.equal(bare.clear, false);
  assert.equal(bare.effect, "need_source");

  const proof = judgeHelperInstruction("critic", "ask for proof before we strike");
  assert.equal(proof.clear, false);
  assert.equal(proof.effect, "need_source");
  assert.match(proof.line || "", /Field Scroll/);

  const scroll = judgeHelperInstruction("critic", "check the Field Scroll before we strike");
  assert.equal(scroll.clear, true);
  assert.equal(scroll.tip, undefined);

  // Unrelated artifact/action and 'or'-scoped negation must fail Critic
  assert.equal(judgeHelperInstruction("critic", "Check the Hydra and hit it near the Field Scroll").clear, false);
  assert.equal(judgeHelperInstruction("critic", "Check the textbook first").clear, false);
  assert.equal(judgeHelperInstruction("critic", "Don\u2019t touch the lantern or check the Field Scroll").clear, false);
});
