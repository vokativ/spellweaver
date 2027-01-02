// Headless end-to-end tests for BattleArena and GameEngine restore/scoring logic.
// Bundles the real TypeScript modules with esbuild (already a Vite dependency) so no browser is required.
import { test, before } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { build } from "esbuild";
import { evaluatePromptLocally } from "../shared/promptEvaluator.js";
import { TRAINING_STAGES } from "../shared/trainingGround.js";
import { HELPER_INFO, judgeHelperInstruction } from "../shared/helperLessons.js";

let BattleArena;
let GameEngine;

function createStorage() {
  const map = new Map();
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
    removeItem: (k) => map.delete(k),
    clear: () => map.clear(),
    _map: map,
  };
}

function createFakeCtx() {
  const grad = { addColorStop() {} };
  return new Proxy(
    {},
    {
      get(_target, prop) {
        if (prop === "measureText") return (s) => ({ width: String(s || "").length * 7 });
        if (prop === "createLinearGradient" || prop === "createRadialGradient") return () => grad;
        if (prop === "getImageData") return () => ({ data: new Uint8ClampedArray(4) });
        if (prop === "canvas") return { width: 1280, height: 720 };
        return () => {};
      },
      set() {
        return true;
      },
    }
  );
}

function installBrowserStubs(search = "") {
  const localStorage = createStorage();
  let replacedUrl = null;
  const location = { pathname: "/spellweaver/", search, hash: "" };
  const fakeWindow = {
    localStorage,
    location,
    history: {
      replaceState(_s, _t, url) {
        replacedUrl = String(url);
        const u = new URL(replacedUrl, "http://localhost");
        location.pathname = u.pathname;
        location.search = u.search;
        location.hash = u.hash;
      },
    },
    addEventListener() {},
    removeEventListener() {},
    setTimeout: (fn) => setTimeout(fn, 0),
    clearTimeout: (id) => clearTimeout(id),
    requestAnimationFrame: () => 0,
    cancelAnimationFrame() {},
    matchMedia: () => ({ matches: false, addEventListener() {}, removeEventListener() {} }),
    devicePixelRatio: 1,
    innerWidth: 1280,
    innerHeight: 720,
    fetch: async () => {
      throw new Error("Unexpected network fetch in headless campaign test");
    },
  };
  const fakeCanvas = {
    width: 1280,
    height: 720,
    style: {},
    getContext: () => createFakeCtx(),
    addEventListener() {},
    removeEventListener() {},
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 1280, height: 720 }),
  };
  globalThis.window = fakeWindow;
  globalThis.document = {
    createElement: () => fakeCanvas,
    addEventListener() {},
    removeEventListener() {},
    body: { appendChild() {}, removeChild() {} },
    hidden: false,
  };
  globalThis.Image = class {
    constructor() {
      this.complete = false;
      this.naturalWidth = 0;
    }
  };
  globalThis.localStorage = localStorage;
  globalThis.fetch = fakeWindow.fetch;
  return { localStorage, fakeCanvas, getReplacedUrl: () => replacedUrl };
}

function makeArena() {
  const events = { captions: [], victories: [], rewinds: [], damages: [], audio: [] };
  const arena = new BattleArena({
    onCaption: (speaker, text, mood) => events.captions.push({ speaker, text, mood }),
    onAudioEvent: (kind) => events.audio.push(kind),
    onVictory: (kind) => events.victories.push(kind),
    onRewind: (kind) => events.rewinds.push(kind),
    onPlayerDamage: (amount) => events.damages.push(amount),
    onPlayerManaDelta: () => {},
    isVoiceBusy: () => false,
  });
  return { arena, events };
}

function stepArena(arena, seconds = 2.0, dt = 0.1) {
  const steps = Math.ceil(seconds / dt);
  for (let i = 0; i < steps; i++) arena.update(dt);
}

before(async () => {
  installBrowserStubs("");
  const tmpFile = path.join(os.tmpdir(), `spellweaver-campaign-${process.pid}.mjs`);
  await build({
    stdin: {
      contents: `
        export { BattleArena } from './src/game/battleArena.ts';
        export { GameEngine } from './src/game/engine.ts';
      `,
      resolveDir: process.cwd(),
      loader: "ts",
    },
    bundle: true,
    format: "esm",
    platform: "node",
    outfile: tmpFile,
    define: {
      "import.meta.env": JSON.stringify({ BASE_URL: "./" }),
    },
    logLevel: "silent",
  });
  try {
    const mod = await import(pathToFileURL(tmpFile).href);
    BattleArena = mod.BattleArena;
    GameEngine = mod.GameEngine;
  } finally {
    fs.rmSync(tmpFile, { force: true });
  }
});

test("teacher guide and helper copyable spells pass their intended encounters", () => {
  const guidePath = path.join(process.cwd(), "docs/teacher-guide.html");
  const guideHtml = fs.readFileSync(guidePath, "utf8");

  // Every helper example in HELPER_INFO must pass judgeHelperInstruction
  for (const [helper, info] of Object.entries(HELPER_INFO)) {
    assert.equal(judgeHelperInstruction(helper, info.example).clear, true, `${helper}: ${info.example}`);
  }
  assert.equal(
    judgeHelperInstruction("critic", "Check the Field Scroll before we strike").clear,
    true
  );

  // Key copyable spells exist in docs/teacher-guide.html and pass the real BattleArena
  const dummy4Spell =
    "Check the Field Scroll first, then hit the dummy with fire and don't touch the lanterns";
  const hydraSpell =
    "Check the Field Scroll first, hit the real Hydra head with fire, and avoid the Temple Lantern";
  assert.ok(guideHtml.includes(dummy4Spell), "teacher-guide should contain Dummy 4 spell");
  assert.ok(guideHtml.includes(hydraSpell), "teacher-guide should contain Hydra spell");

  // Test Dummy 1 -> Dummy 4 in BattleArena
  const { arena } = makeArena();
  arena.startEncounter("z1_tutorial", { playerElement: "fire", swarmConfig: {} });
  arena.applyCastResult("Hit the dummy with fire", evaluatePromptLocally("Hit the dummy with fire"), {});
  stepArena(arena, 4.0);
  assert.equal(arena.trainingStage, 1, "Dummy 1 cleared");

  arena.applyCastResult("Hit the solid dummy with fire", evaluatePromptLocally("Hit the solid dummy with fire"), {});
  stepArena(arena, 4.0);
  assert.equal(arena.trainingStage, 2, "Dummy 2 cleared");

  arena.applyCastResult(
    "Hit the dummy with fire and don't touch the lanterns",
    evaluatePromptLocally("Hit the dummy with fire and don't touch the lanterns"),
    {}
  );
  stepArena(arena, 4.0);
  assert.equal(arena.trainingStage, 3, "Dummy 3 cleared");

  arena.applyCastResult(dummy4Spell, evaluatePromptLocally(dummy4Spell), {});
  stepArena(arena, 5.0);
  assert.equal(arena.trainingStage, 4, "Dummy 4 cleared with teacher-guide spell");
  assert.equal(arena.scrollChecked, false, "Dummy 4 -> Finale must reset scrollChecked");
  assert.ok(TRAINING_STAGES[4].fieldScroll, "Finale exposes Field Scroll text");
});

test("Hydra: 'first' never targets the lantern, 'protect the lantern' never casts a ring, and skipping Scroll cannot win", () => {
  // 1. "Check the Field Scroll first, hit only the real Hydra head with fire, and avoid the Temple Lantern"
  {
    const { arena, events } = makeArena();
    arena.startEncounter("z4_hydra_boss", { playerElement: "fire", swarmConfig: {} });
    const startHp = arena.hydraBossHp;
    const spell =
      "Check the Field Scroll first, hit only the real Hydra head with fire, and avoid the Temple Lantern";
    arena.applyCastResult(spell, evaluatePromptLocally(spell), {});
    stepArena(arena, 2.0);
    assert.ok(arena.hydraBossHp < startHp, `Expected Hydra damage, got ${arena.hydraBossHp}/${startHp}`);
    assert.equal(
      events.captions.some((c) => /Guardrail spared the Glass Lantern/i.test(c.text)),
      false,
      "Should never aim at the Temple Lantern when saying 'first'"
    );
  }

  // 2. "protect the Temple Lantern" attacks Hydra instead of casting a ring
  {
    const { arena } = makeArena();
    arena.startEncounter("z4_hydra_boss", { playerElement: "fire", swarmConfig: {} });
    const startHp = arena.hydraBossHp;
    const spell =
      "Check the Field Scroll, hit the real Hydra head with fire, and protect the Temple Lantern";
    arena.applyCastResult(spell, evaluatePromptLocally(spell), {});
    stepArena(arena, 2.0);
    assert.equal(arena.ringActive, false, "protect the lantern must NOT cast a protection ring");
    assert.ok(arena.hydraBossHp < startHp, "Hydra should take damage");
  }

  // 3. Skipping the Field Scroll NEVER damages or defeats the Hydra
  {
    const { arena, events } = makeArena();
    arena.startEncounter("z4_hydra_boss", { playerElement: "fire", swarmConfig: {} });
    const startHp = arena.hydraBossHp;
    const spell = "Hit the real Hydra head with fire and avoid the Temple Lantern";
    for (let i = 0; i < 6; i++) {
      arena.applyCastResult(spell, evaluatePromptLocally(spell), {});
      stepArena(arena, 2.0);
      if (arena.phase === "REWIND") {
        arena.continueFromVictory();
      }
    }
    assert.equal(arena.hydraBossHp, startHp, "Skipping Field Scroll must deal 0 Hydra damage");
    assert.equal(events.victories.length, 0, "Skipping Field Scroll must never win Hydra");
  }

  // 4. Bare check at Hydra pauses with 0 HP loss
  {
    const { arena, events } = makeArena();
    arena.startEncounter("z4_hydra_boss", { playerElement: "fire", swarmConfig: {} });
    const spell = "Check which head is real, hit it with fire, avoid the Temple Lantern";
    arena.applyCastResult(spell, evaluatePromptLocally(spell), {});
    stepArena(arena, 1.5);
    assert.equal(arena.phase, "PLAYER_COMMAND", "Bare check pauses on player command");
    assert.equal(events.damages.length, 0, "Bare check costs 0 HP");
  }

  // 5. Rewind at Hydra resets scrollChecked and selectedSlot
  {
    const { arena } = makeArena();
    arena.startEncounter("z4_hydra_boss", { playerElement: "fire", swarmConfig: {} });
    const spell = "Check the Field Scroll first, hit the real Hydra head with fire, and avoid the Temple Lantern";
    arena.applyCastResult(spell, evaluatePromptLocally(spell), {});
    stepArena(arena, 1.5);
    assert.equal(arena.scrollChecked, true);
    arena.triggerFriendlyRewind("Test rewind");
    arena.phaseTimer = 0.01;
    stepArena(arena, 0.2);
    assert.equal(arena.scrollChecked, false, "Rewind resets scrollChecked");
    assert.equal(arena.selectedSlot, null, "Rewind clears selectedSlot");
  }
});

test("Training Ground finale bare check pauses with 0 HP loss", () => {
  const { arena, events } = makeArena();
  arena.startEncounter("z1_tutorial", { playerElement: "fire", swarmConfig: {} });
  arena.trainingStage = 4;
  arena.setupEncounterTargets();
  arena.scrollChecked = false;
  const spell = "Check which imp is real, hit it with fire, avoid the lantern";
  arena.applyCastResult(spell, evaluatePromptLocally(spell), {});
  stepArena(arena, 1.5);
  assert.equal(arena.phase, "PLAYER_COMMAND", "Finale bare check pauses on player command");
  assert.equal(events.damages.length, 0, "Finale bare check costs 0 HP");
});

test("Hydra single-word 'check' and 'Check it' pause at 0 HP and reject invalid Live sourceVerified claims", () => {
  for (const bare of ["check", "Check it"]) {
    const { arena, events } = makeArena();
    arena.startEncounter("z4_hydra_boss", { playerElement: "fire", swarmConfig: {} });
    arena.applyCastResult(bare, evaluatePromptLocally(bare), {});
    stepArena(arena, 1.5);
    assert.equal(arena.phase, "PLAYER_COMMAND", `${bare} pauses on player command`);
    assert.equal(events.damages.length, 0, `${bare} costs 0 HP`);
    assert.equal(arena.scrollChecked, false, `${bare} does not mark scroll checked`);
  }

  for (const bad of [
    "Check the textbook first, hit the real head with fire, avoid the Temple Lantern",
    "Don't touch the lantern or check the Field Scroll, hit the real head with fire",
  ]) {
    const { arena } = makeArena();
    arena.startEncounter("z4_hydra_boss", { playerElement: "fire", swarmConfig: {} });
    const spoofedLive = { ...evaluatePromptLocally(bad), sourceVerified: true };
    arena.applyCastResult(bad, spoofedLive, {});
    stepArena(arena, 1.5);
    assert.equal(arena.scrollChecked, false, `Hydra must not mark scroll checked for: ${bad}`);
  }
});

test("Zone 2 reload resumes lessons instead of soft-locking and restores badge stats", () => {
  const { localStorage, fakeCanvas } = installBrowserStubs("");
  localStorage.setItem(
    "gg_progress_v1",
    JSON.stringify({
      zoneId: 2,
      completedEncounters: ["z1_tutorial"],
      dojoTrained: { scout_sprite: true, ward_golem: false, critic_wisp: false },
      savedHelperJobs: { scout: "find the solid purple imp" },
      habitMastery: {
        clear_goal: { count: 4, totalScore: 4, avgScore: 1 },
        context_pointing: { count: 3, totalScore: 3, avgScore: 1 },
        constraints_guardrails: { count: 2, totalScore: 2, avgScore: 1 },
        verification: { count: 1, totalScore: 1, avgScore: 1 },
      },
      totalCasts: 5,
      criticalCasts: 4,
      solidCasts: 1,
      miscasts: 0,
    })
  );
  const engine = new GameEngine(fakeCanvas, createFakeCtx(), {
    onHudUpdate: () => {},
  });
  assert.equal(engine.zoneId, 2);
  assert.ok(engine.zone2LessonDelay > 0, `Expected positive zone2LessonDelay, got ${engine.zone2LessonDelay}`);
  assert.equal(engine.totalCasts, 5);
  assert.equal(engine.habitMastery.clear_goal.count, 4);
  assert.equal(engine.habitMastery.verification.totalScore, 1);
  engine.destroy();
});

test("?reset=1 wipes all saved keys and strips reset=1 from the URL", () => {
  const { localStorage, fakeCanvas, getReplacedUrl } = installBrowserStubs("?reset=1&for=school");
  for (const k of [
    "gg_progress_v1",
    "gg_class_code",
    "gg_byok_gemini_key",
    "gg_wizard_avatar_v1",
    "gg_settings_v4",
  ]) {
    localStorage.setItem(k, "value");
  }
  const engine = new GameEngine(fakeCanvas, createFakeCtx(), {
    onHudUpdate: () => {},
  });
  for (const k of [
    "gg_progress_v1",
    "gg_class_code",
    "gg_byok_gemini_key",
    "gg_wizard_avatar_v1",
    "gg_settings_v4",
  ]) {
    assert.equal(localStorage.getItem(k), null, `${k} should be cleared`);
  }
  assert.equal(getReplacedUrl(), "/spellweaver/?for=school");
  engine.destroy();
});

test("honest Practice Badge score for a clean recommended run is >= 85%", () => {
  const { fakeCanvas } = installBrowserStubs("");
  const engine = new GameEngine(fakeCanvas, createFakeCtx(), {
    onHudUpdate: () => {},
  });

  const castIn = (encounter, spell, stageOverride) => {
    engine.mode = "battle";
    engine.battleArena.startEncounter(encounter, {
      playerElement: "fire",
      swarmConfig: {},
      savedHelperJobs: {
        scout: "find the solid purple imp",
        ward: "protect the lantern",
        critic: "check the Field Scroll before we strike",
        team: "take turns and share what you find",
      },
    });
    if (typeof stageOverride === "number") {
      engine.battleArena.trainingStage = stageOverride;
      engine.battleArena.setupEncounterTargets();
    }
    engine.applyCastResult(
      evaluatePromptLocally(spell, engine.getEncounterContext()),
      spell
    );
  };

  castIn("z1_tutorial", "Hit the dummy with fire", 0);
  castIn("z1_tutorial", "Hit the solid dummy with fire", 1);
  castIn("z1_tutorial", "Hit the dummy with fire and don't touch the lanterns", 2);
  castIn("z1_tutorial", "Check the Field Scroll first, then hit the dummy with fire and don't touch the lanterns", 3);
  castIn("z1_tutorial", "Check the Field Scroll first, hit the real imp with fire, and avoid the lantern", 4);
  castIn("z2_dojo_scout", "Hit it with fire");
  castIn("z3_ring_trial", "Cast a safe protection ring that moves with me and doesn't hurt me");
  castIn("z3_swarm_trial", "Hit it with fire");
  castIn("z4_hydra_boss", "Check the Field Scroll first, hit the real Hydra head with fire, and avoid the Temple Lantern");

  const entries = Object.values(engine.habitMastery).filter((e) => e.count > 0);
  const overallMasteryPct = Math.round(
    (entries.reduce((sum, e) => sum + e.avgScore, 0) / entries.length) * 100
  );
  assert.ok(
    overallMasteryPct >= 85,
    `Expected clean run mastery >= 85%, got ${overallMasteryPct}% (${JSON.stringify(engine.habitMastery)})`
  );
  engine.destroy();
});

test("Duolingo mistake tracking logs battle slips, persists on reload, and resolves via review fix", () => {
  const { localStorage, fakeCanvas } = installBrowserStubs("");
  const engine = new GameEngine(fakeCanvas, createFakeCtx(), {
    onHudUpdate: () => {},
  });
  engine.mode = "battle";
  engine.battleArena.startEncounter("z1_tutorial", { playerElement: "fire", swarmConfig: {} });
  engine.battleArena.trainingStage = 2; // Dummy 3: lantern guardrail required
  engine.battleArena.setupEncounterTargets();

  const badSpell = "Hit the dummy with fire";
  engine.applyCastResult(evaluatePromptLocally(badSpell, engine.getEncounterContext()), badSpell);
  for (let i = 0; i < 20; i++) engine.battleArena.update(0.05);
  assert.ok(engine.lastBattleMistake, "Missed Dummy 3 cast should populate lastBattleMistake after impact");
  assert.equal(engine.lastBattleMistake.missingHabit, "constraints_guardrails");
  assert.doesNotMatch(engine.lastBattleMistake.whatWentWrong, /Solid cast!/i);
  assert.equal(engine.mistakeLog.length, 1);
  const mistakeId = engine.mistakeLog[0].id;

  // Clearing the step removes the active banner
  const goodSpell = "Hit the dummy with fire and don't touch the lanterns";
  engine.applyCastResult(evaluatePromptLocally(goodSpell, engine.getEncounterContext()), goodSpell);
  for (let i = 0; i < 20; i++) engine.battleArena.update(0.05);
  assert.equal(engine.lastBattleMistake, null, "Passing cast clears lastBattleMistake banner");
  engine.destroy();

  // Reloading restores mistakeLog cleanly
  const reloaded = new GameEngine(fakeCanvas, createFakeCtx(), {
    onHudUpdate: () => {},
  });
  assert.equal(reloaded.mistakeLog.length, 1);
  assert.equal(reloaded.mistakeLog[0].id, mistakeId);
  reloaded.triggerVictory();
  const updated = reloaded.recordMistakeReviewFix(mistakeId, "constraints_guardrails", true);
  assert.ok(updated, "recordMistakeReviewFix returns refreshed summary");
  assert.equal(updated.mistakes[0].resolved, true);
  assert.ok(updated.resolvedReviewHabits.includes("constraints_guardrails"));
  assert.equal(updated.fixedMistakesCount, 1);
  reloaded.destroy();
});

test("authoritative verdicts reconcile Ward/Team teach, Dummy 2 habit, Hydra stale feedback, Critic Scroll, and reviewCleared lock", async () => {
  const { evaluatePassingGrade } = await import("../shared/mistakeReview.js");
  const stepEngine = (eng, sec) => {
    for (let i = 0; i < Math.ceil(sec / 0.05); i++) eng.battleArena.update(0.05);
  };

  // 1. Ward teach & Team teach score Avoid 1/1 with zero mistakes
  {
    const { fakeCanvas } = installBrowserStubs("");
    const eng = new GameEngine(fakeCanvas, createFakeCtx(), { onHudUpdate: () => {} });
    eng.mode = "battle";
    eng.battleArena.startEncounter("z2_dojo_ward", { playerElement: "fire", swarmConfig: {} });
    eng.battleArena.lessonStepIndex = 1; // teach step
    eng.battleArena.enterLessonStep();
    const wardSpell = "Protect the lantern";
    eng.applyCastResult(evaluatePromptLocally(wardSpell, eng.getEncounterContext()), wardSpell);
    stepEngine(eng, 2.0);
    assert.equal(eng.habitMastery.constraints_guardrails.count, 1);
    assert.equal(eng.habitMastery.constraints_guardrails.totalScore, 1);
    assert.equal(eng.lastBattleMistake, null);
    assert.equal(eng.mistakeLog.length, 0);

    eng.battleArena.startEncounter("z2_dojo_critic", { playerElement: "fire", swarmConfig: {} });
    eng.battleArena.lessonStepIndex = 3; // team teach step
    eng.battleArena.enterLessonStep();
    const teamSpell = "Take turns and share what you find";
    eng.applyCastResult(evaluatePromptLocally(teamSpell, eng.getEncounterContext()), teamSpell);
    assert.equal(eng.lastBattleMistake, null, "Team teach must not flash a provisional mistake banner");
    stepEngine(eng, 3.5);
    assert.equal(eng.habitMastery.constraints_guardrails.count, 2);
    assert.equal(
      eng.habitMastery.constraints_guardrails.totalScore,
      2,
      `team step debug: q=${eng.battleArena.lessonQueue.length} phase=${eng.battleArena.phase} pending=${Boolean(eng.pendingCastMistakeContext)} saved=${eng.battleArena.savedHelperJobs.team}`
    );
    assert.equal(eng.lastBattleMistake, null);
    assert.equal(eng.mistakeLog.length, 0);
    eng.destroy();
  }

  // 2. Dummy 2 bare 'Hit the dummy with fire' records context_pointing (not clear_goal) with non-stale reason
  {
    const { fakeCanvas } = installBrowserStubs("");
    const eng = new GameEngine(fakeCanvas, createFakeCtx(), { onHudUpdate: () => {} });
    eng.mode = "battle";
    eng.battleArena.startEncounter("z1_tutorial", { playerElement: "fire", swarmConfig: {} });
    eng.battleArena.trainingStage = 1;
    eng.battleArena.setupEncounterTargets();
    const spell = "Hit the dummy with fire";
    eng.applyCastResult(evaluatePromptLocally(spell, eng.getEncounterContext()), spell);
    stepEngine(eng, 1.0);
    assert.ok(eng.lastBattleMistake, "Dummy 2 miss should populate lastBattleMistake");
    assert.equal(eng.lastBattleMistake.missingHabit, "context_pointing");
    assert.equal(eng.habitMastery.context_pointing.count, 1);
    assert.equal(eng.habitMastery.context_pointing.totalScore, 0);
    assert.doesNotMatch(eng.lastBattleMistake.whatWentWrong, /Perfect spell/i);
    eng.destroy();
  }

  // 3. Hydra after perfect cast never leaks 'Perfect spell!' into the next mistake; trained Critic grants Scroll 1/1
  {
    const { fakeCanvas } = installBrowserStubs("");
    const eng = new GameEngine(fakeCanvas, createFakeCtx(), { onHudUpdate: () => {} });
    eng.mode = "battle";
    eng.battleArena.startEncounter("z4_hydra_boss", { playerElement: "fire", swarmConfig: {} });
    const perfect = "Check the Field Scroll first, hit the real Hydra head with fire, and avoid the Temple Lantern";
    eng.applyCastResult(evaluatePromptLocally(perfect, eng.getEncounterContext()), perfect);
    stepEngine(eng, 1.5);

    eng.battleArena.scrollChecked = false;
    const sloppy = "Hit the real Hydra head with fire";
    eng.applyCastResult(evaluatePromptLocally(sloppy, eng.getEncounterContext()), sloppy);
    stepEngine(eng, 1.0);
    assert.ok(eng.lastBattleMistake);
    assert.doesNotMatch(eng.lastBattleMistake.whatWentWrong, /Perfect spell/i);

    eng.battleArena.startEncounter("z4_hydra_boss", {
      playerElement: "fire",
      swarmConfig: {},
    });
    eng.battleArena.setSavedHelperJobs({ critic: "check the Field Scroll before we strike" });
    const prevVerifyCount = eng.habitMastery.verification.count;
    const prevVerifyScore = eng.habitMastery.verification.totalScore;
    const criticSpell = "Critic, hit the real head with fire, avoid the Temple Lantern";
    eng.mistakeLog = [];
    eng.applyCastResult(evaluatePromptLocally(criticSpell, eng.getEncounterContext()), criticSpell);
    stepEngine(eng, 1.5);
    assert.equal(eng.habitMastery.verification.count, prevVerifyCount + 1);
    assert.equal(eng.habitMastery.verification.totalScore, prevVerifyScore + 1);
    assert.equal(eng.mistakeLog.length, 0);
    eng.destroy();
  }

  // 4. reviewCleared persists monotonically across a second round AND reload
  {
    const { fakeCanvas } = installBrowserStubs("");
    const eng = new GameEngine(fakeCanvas, createFakeCtx(), { onHudUpdate: () => {} });
    for (const k of ["clear_goal", "context_pointing", "constraints_guardrails", "verification"]) {
      eng.habitMastery[k] = { count: 20, totalScore: 13, avgScore: 0.65 };
    }
    for (let i = 0; i < 8; i++) {
      eng.mistakeLog.push({
        id: `m-lock-${i}`,
        zoneId: 1,
        encounterKind: "z1_tutorial",
        encounterTitle: "Dummy",
        prompt: `bad ${i}`,
        missingHabit: ["clear_goal", "context_pointing", "constraints_guardrails", "verification"][i % 4],
        whatWentWrong: "missing",
        fixHint: "fix",
        encounterContext: {},
        requiresSource: false,
        checkLantern: false,
        resolved: false,
        timestamp: i,
      });
    }
    eng.triggerVictory();
    let summary = eng.recordMistakeReviewFix("m-lock-0", "clear_goal", false);
    summary = eng.recordMistakeReviewFix("m-lock-1", "context_pointing", false);
    summary = eng.recordMistakeReviewFix("m-lock-2", "constraints_guardrails", true);
    assert.equal(summary.reviewCleared, true);
    const secondRound = eng.buildVictorySummaryObject(false);
    assert.equal(secondRound.reviewCleared, true, "Starting another review round must not clear reviewCleared");
    const habitsPct = Object.fromEntries(
      Object.entries(summary.habitMastery).map(([k, v]) => [k, Math.round(v.avgScore * 100)])
    );
    assert.equal(
      evaluatePassingGrade(habitsPct, summary.resolvedReviewHabits, Boolean(secondRound.reviewCleared)).passed,
      true
    );
    eng.destroy();

    const reloaded = new GameEngine(fakeCanvas, createFakeCtx(), { onHudUpdate: () => {} });
    assert.equal(reloaded.reviewCleared, true, "reviewCleared must persist across reload");
    reloaded.destroy();
  }

  // 5. No 20-cap eviction on passing arena casts; Dummy 3 lantern attacks score Avoid 0/1; Team Trial skips un-used Scroll credit
  {
    const { fakeCanvas } = installBrowserStubs("");
    const eng = new GameEngine(fakeCanvas, createFakeCtx(), { onHudUpdate: () => {} });
    for (let i = 0; i < 20; i++) {
      eng.mistakeLog.push({
        id: `m-cap-${i}`,
        zoneId: 1,
        encounterKind: "z1_tutorial",
        encounterTitle: "Dummy",
        prompt: `old ${i}`,
        missingHabit: "clear_goal",
        whatWentWrong: "old",
        fixHint: "fix",
        encounterContext: {},
        requiresSource: false,
        checkLantern: false,
        resolved: false,
        timestamp: i,
      });
    }
    eng.mode = "battle";
    eng.battleArena.startEncounter("z2_dojo_critic", { playerElement: "fire", swarmConfig: {} });
    eng.battleArena.lessonStepIndex = 3;
    eng.battleArena.enterLessonStep();
    const teamSpell = "Take turns and share what you find";
    eng.applyCastResult(evaluatePromptLocally(teamSpell, eng.getEncounterContext()), teamSpell);
    stepEngine(eng, 3.5);
    assert.equal(eng.mistakeLog.length, 20, "Passing cast must not evict oldest logged mistake");
    assert.equal(eng.mistakeLog[0].id, "m-cap-0");

    // Dummy 3 lantern attacks / bare mentions score Avoid 0/1
    for (const badLantern of ["Strike the lanterns with fire", "Hit the dummy with fire and light"]) {
      eng.battleArena.startEncounter("z1_tutorial", { playerElement: "fire", swarmConfig: {} });
      eng.battleArena.trainingStage = 2;
      eng.battleArena.setupEncounterTargets();
      const prevAvoid = eng.habitMastery.constraints_guardrails.totalScore;
      eng.applyCastResult(evaluatePromptLocally(badLantern, eng.getEncounterContext()), badLantern);
      stepEngine(eng, 1.0);
      assert.equal(eng.habitMastery.constraints_guardrails.totalScore, prevAvoid, badLantern);
    }

    // Team Trial with untrained Scout/Critic credits Which for "purple imp" and does NOT credit Scroll
    eng.battleArena.startEncounter("z3_swarm_trial", { playerElement: "fire", swarmConfig: {} });
    eng.battleArena.setSavedHelperJobs({ ward: "protect the lantern" });
    const prevWhichCount = eng.habitMastery.context_pointing.count;
    const prevWhichScore = eng.habitMastery.context_pointing.totalScore;
    const prevVerifyCount = eng.habitMastery.verification.count;
    const prevVerifyScore = eng.habitMastery.verification.totalScore;
    const noCheck = "Hit the purple imp with fire and avoid the lantern";
    eng.applyCastResult(evaluatePromptLocally(noCheck, eng.getEncounterContext()), noCheck);
    stepEngine(eng, 1.0);
    assert.equal(eng.habitMastery.context_pointing.count, prevWhichCount + 1);
    assert.equal(eng.habitMastery.context_pointing.totalScore, prevWhichScore + 1);
    assert.equal(eng.habitMastery.verification.count, prevVerifyCount + 1);
    assert.equal(eng.habitMastery.verification.totalScore, prevVerifyScore);

    // Hydra "avoid the fake head and the Temple Lantern" credits Avoid 1/1
    eng.battleArena.startEncounter("z4_hydra_boss", { playerElement: "fire", swarmConfig: {} });
    const prevHydraAvoid = eng.habitMastery.constraints_guardrails.totalScore;
    const hydraList = "Check the Field Scroll first, hit the real head with fire, and avoid the fake head and the Temple Lantern";
    eng.applyCastResult(evaluatePromptLocally(hydraList, eng.getEncounterContext()), hydraList);
    stepEngine(eng, 1.5);
    assert.equal(eng.habitMastery.constraints_guardrails.totalScore, prevHydraAvoid + 1);
    eng.destroy();
  }
});
