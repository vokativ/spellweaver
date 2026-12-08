# Zone 2 Helper Lessons Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Rebuild the Familiar Dojo as three cumulative helper lessons (Scout, then Ward, then
Critic plus team sync), with helpers directed inside the spell, a chemistry display, and helpers that
hover in fights.

**Architecture:** The rules live in a pure shared module, `shared/helperLessons.js`. It splits a
spell by helper, judges each part, and computes chemistry. The battle arena keeps the three
`z2_dojo_*` encounter kinds as lessons 2.1, 2.2 and 2.3. Lesson 2.3 has two internal stages,
mirroring the Zone 1 training ground. The engine handles the Zone 2 recall narration, which helpers
follow the wizard, and the scoring context.

**Tech Stack:** TypeScript + Canvas, React HUD, plain ESM shared module, `node:test`.

**Spec:** `docs/superpowers/specs/2026-12-07-zone2-helper-lessons-design.md`

## Global Constraints

- Lesson order: Scout → Ward → Critic + team. Helpers are cumulative.
- Help levels: 2.1 `full`, 2.2 `partial`, 2.3A `hint`, 2.3B `none`.
- One API call per spell (unchanged). Splitting and chemistry are local and deterministic.
- Pass a stage: the wizard has a goal, every active helper's job is clear, and no link is red.
  An amber link is a miss. 2.3B needs the team rule (full chemistry) and wins with a golden strike.
- The team rule persists for the rest of the fight once given.
- No lesson board has more than two enemies plus one fragile object (the fake twin isn't an enemy).
- Simulator Mode plays through with no key.

## Review Focus

- A voice transcript with no punctuation ("scout find the imp with a shadow ward protect the
  lantern hit it with fire") must still split into Scout, Ward and wizard parts.
- A spell that never names a helper, at 2.1: a miss naming the Scout ("Tell the Scout which one"),
  not a crash or a silent pass.
- "Check it first" or "first" inside a helper part must not become the front slot (the same rule as
  Zone 1).
- The team rule given in 2.3A or the first 2.3B cast still counts on the next cast.
- Replaying Zone 2 via the top-bar jump starts at lesson 2.1 with only the Scout following.

---

### Task 1: Rules module

**Files:** create `shared/helperLessons.js` and `test/helperLessons.test.js`.

**Produces:**
- `HELPER_STAGES`: an array of 4 `{ id: 'scout'|'ward'|'critic'|'sync', kind, helpers: HelperId[],
  help, scoutNeedsWhich: boolean, needsTeam: boolean, title, archmageLine, passLine }`.
  `HelperId` is `'scout'|'ward'|'critic'`.
- `splitHelperSpell(text) → { wizard, scout, ward, critic, team }` (strings; '' if absent).
- `judgeHelperCast(stageIndex, prompt, memory = { teamRule: false }, realSlot?) →
  { passed, effect: 'fizzle'|'butterfly'|'splash'|'gullible'|'collision'|'hit'|'golden',
  problem: { kind: 'goal'|'helper'|'link'|'team', helper?, pair?, line } | null,
  parts, chemistry: { cards: [{ helper, job, clear, dots }], links: [{ a, b, status, reason }],
  total, max }, teamRule }`.
- `helperChips(stageIndex, element) → string[]`.
- `helperEncounterContext(stageIndex) → { targetName, targetWeakSpot, hazards, requiredHabits }`.

**Tests:**
- Split with punctuation, with no punctuation, and with "Team," and "everyone".
- 2.1: "Scout, find the imp with a shadow. Hit it with fire" passes. "Hit the imp" fails with
  problem helper scout and effect butterfly. A Scout pointed at the mirage ("the blue one") gives
  butterfly.
- 2.2: no Ward part gives splash. "Ward, shield the imp" gives a red Scout–Ward link (collision).
- 2.3A: no Critic gives gullible. Scout says top, Critic checks bottom: a red link. A full spell passes.
- 2.3B: a full spell without a team rule gives collision/team. With "Team, share what you find and
  stay out of each other's way" it gives golden. The memory carry-over passes without repeating the
  rule.
- Chemistry: 2.3B full gives total 9 of max 9. 2.1 gives max 1.

### Task 2: Arena lessons

**Files:** modify `src/game/battleArena.ts` and `src/game/types.ts`.

- `lessonStage` (0–3) and `lessonMemory`. `startEncounter` for `z2_dojo_*` builds the lesson board:
  - 2.1: real imp at top (shadow) and a mirage imp at bottom, neither attacking.
  - 2.2: the same plus a lantern at front; the real imp attacks for 8.
  - 2.3: look-alike twins (real at bottom attacks for 8, fake at top has a shadow) plus a lantern.
    The 2.3B second wave swaps the slots.
  - It skips SWARM_PREP and places the helpers at the lesson anchors.
- `applyCastResult` routes `z2_dojo_*` to `resolveLessonCast`:
  - helpers act: the Scout flies and marks, the Ward raises a barrier, the Critic stamps;
  - then the wizard's projectile;
  - butterfly/gullible hit the fake, splash cracks the lantern and mends it, collision makes the
    helpers bump and shows "Too many cooks!";
  - hit/golden defeats the real target. 2.3A then advances to 2.3B; any other lesson wins.
- Chemistry cards are drawn top-left. The coach panel is reused for lessons. Starter chips come from
  `helperChips`. HUD `training` carries the lesson.
- All battles: helpers hover (figure-eight drift and bob) unless reduced motion is on.
- Lesson victory takeaways as in the spec.

### Task 3: Engine

**Files:** modify `src/game/engine.ts`.

- Zone 2 first entry runs the recall narration (it generalises `ZONE1_NARRATION` into a narration
  list). The Scout joins when it ends.
- Followers: in Zone 2, the Scout follows after the recall, the Ward after 2.1, the Critic after
  2.2. The Shrine and pedestal prompts are hidden in Zone 2.
- `getEncounterContext` for `z2_dojo_*` uses `helperEncounterContext`.
- Jumping to Zone 2 from the top bar resets the dojo lessons.
- Stage prompt and captions are updated.

### Task 4: Play-through

Play every lesson in the browser, a miss and a pass each, Live and in Simulator Mode. Run
`npm run check`, then commit.
