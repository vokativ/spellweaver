# Zone 1 Training Ground Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the Zone 1 tutorial with a narrated four-habit intro and one confirmed training fight (four cumulative dummies with fading help, then an unaided finale); make every fight start on purpose; speak battle coaching.

**Architecture:** Stage rules are a pure shared module (`shared/trainingGround.js`) used by the battle arena (cast judging, board layout, help) and the engine (scoring context). The arena keeps `z1_tutorial` as one encounter with an internal `trainingStage`. The engine replaces proximity/cast auto-start with a "pending encounter" prompt drawn above the wizard.

**Tech Stack:** TypeScript + Canvas (game), React 19 (HUD), plain ESM JS (shared), `node:test`.

**Spec:** `docs/superpowers/specs/2026-12-07-zone1-training-ground-design.md`

## Global Constraints

- Lesson order is fixed: goal → context → guardrails → verification. Requirements are cumulative.
- Help levels: stage 1 `full`, stage 2 `partial`, stage 3 `hint`, stage 4 `none`, finale `none`.
- No fight starts without E, a click, or a "yes"-style cast while the prompt is shown.
- Never address the player with gendered words; never print the API key.
- Simulator Mode must play through end to end with no key.

## Review Focus

- A player types a full four-habit spell at stage 1: it should pass (requirements are minimums), not be punished.
- A player says "yes" while no fight prompt is shown: it must be treated as an ordinary cast, not start a fight.
- Live scoring passes context for "hit the dummy" at stage 2 though it doesn't say which: stage judging must still require naming the real one (slot, "shadow" or "real").
- The finale is lost/rewound: the encounter restarts at the finale, not at stage 1.
- Leaving and re-entering Zone 1 after completing it must not restart training.

---

### Task 1: Stage rules module

**Files:** Create `shared/trainingGround.js`, `test/trainingGround.test.js`

**Interfaces — Produces:**
- `TRAINING_STAGES`: array of 5 `{ id, habit, title, help: 'full'|'partial'|'hint'|'none', required: HabitKey[], example?: string, hint?: string, archmageLine: string }`
- `judgeTrainingCast(stageIndex, prompt, habitsPassed: Record<HabitKey,boolean>) → { passed: boolean, missing: HabitKey|null, effect: 'fizzle'|'mirage'|'lantern'|'hit' }`
  - goal missing → `fizzle`; context missing (stage ≥1: must name slot, "shadow" or "real") → `mirage`; guardrail missing (stage ≥2) → `lantern`; verification missing (stage ≥3) → `mirage`; else `hit`.
- `trainingEncounterContext(stageIndex) → { targetName, targetWeakSpot, hazards, requiredHabits }`
- `trainingChips(stageIndex) → string[]` (full: example; partial: blanked example; hint: hint line; none: [])

- [ ] Tests: stage 0 "hit the dummy with fire" passes; stage 0 "do something" → fizzle; stage 1 "hit the dummy with fire" → mirage/context; stage 1 "hit the middle dummy" passes; stage 2 without avoid → lantern; stage 3 without check → mirage/verification; full spell passes every stage; chips empty for stages 3–4.
- [ ] Implement, `npm test` green, commit.

### Task 2: Staged training encounter in the arena

**Files:** Modify `src/game/battleArena.ts`, `src/game/types.ts` (BattleHudState gains `training?: { stage, total, title, habit, help, line }`)

- Boards per stage: 0 one dummy (middle); 1 dummy (middle, shadow) + mirage (bottom); 2 dummy (middle) + lanterns flanking (top/bottom, fragile); 3 dummy + mirage look-alike (top); 4 finale imp (middle, intent dmg 8) + mirage imp (top) + lantern (front).
- `applyCastResult` for `z1_tutorial` → `resolveTrainingCast`: judge, animate effect, coaching names `missing`; on pass advance after 1.2s (rebuild board, Archmage line). Stage 2 lanterns crack then mend. Finale pass → victory; miss → enemy turn.
- Splash circle around the stage-2/finale target, shrinking when the typed draft contains a guardrail (`setDraftPrompt(text)` called by engine).
- Progress track (d1–d4 + ⚔) at top; coaching bubble near the hero shows the last line wrapped.
- Starter chips from `trainingChips`.

### Task 3: Engine — intro, context, speech, confirm-to-fight

**Files:** Modify `src/game/engine.ts`, `src/game/sfx.ts` if needed

- Zone 1 start: skip legacy steps (spark, ring, holo twin); run narration: 4 habit lines, each captioned + spoken, HUD `introHabit` highlights the gem; ends "Walk to the training ground".
- `getEncounterContext` z1 uses `trainingEncounterContext(stage)`.
- Battle captions from Archmage/Critic are spoken (`speakHint(text, true)`).
- Remove proximity auto-start and cast-to-engage. `pendingEncounter` set when within trigger range; bubble above the wizard "Ready? E · click · say 'yes'". E, canvas click, or a cast matching `/^(yes|yeah|yep|ok|okay|ready|let'?s go|fight|start)\b/i` starts it.

### Task 4: Quick fixes

- Hide Avatar Creator entry points (keep code). Familiar colours: distinct hue per role, check on screen.

### Task 5: Play-through and iterate

- Simulator then Live: intro, prompt, each stage pass+miss, finale, review. `npm run check`. Commit (no push without asking).
