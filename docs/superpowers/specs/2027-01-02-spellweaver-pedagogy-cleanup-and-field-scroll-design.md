# Spellweaver Pedagogy Cleanup, Field Scroll & Plain-English Redesign

Date: 2027-01-02 · Status: draft for approval · Branch: `t3/review-ai-learning-experience`

## Intent

Spellweaver's core learning loop — Zone 1's fading help, "lucky" verdicts, and Zone 2's saved
helper lessons — is strong. What holds it back is leftover prototype baggage, tech-heavy copy,
inconsistent encounter starts, reversed fading in Zones 3–4, and a verification habit that teaches
learners to ask AI to check *itself* rather than pointing at a real source of truth.

This design applies a strict **cut-by-default** rule: every vestige, button, stat, or mechanic is
**cut** unless keeping or fixing it produces a clear pedagogical improvement.

Evidence base: [`research/09-pedagogy-walkthrough-and-decision-audit.md`](../../../research/09-pedagogy-walkthrough-and-decision-audit.md).

## Evidence from Phase 1 (Live `gemini-decision-1` Probe, 2027-01-02)

22 real `gemini-decision-1` calls (`0` output tokens, `168–438ms`, zero fallbacks) confirmed:

- **Negation handling:** Live `gemini-decision-1` scored `"don't check"` / `"do not verify"` at
  `0.01–0.03` (Simulator regex falsely gave `0.65–0.90` and passed Dummy 4!).
- **Natural paraphrases:** Live scored `"Turn the dummy into a frog"` (`0.99`), `"Set the dummy
  ablaze"` (`0.99`), and `"Be sure it is the real one..."` (`0.87`), where Simulator gave `0.15–0.25`.
- **Field Scroll rubric:** Adding `asks_for_check_positive`, `source_verification`, and a 3-way
  `source_type` (`none_or_refused` | `bare_check` | `source_grounded_check`) achieved **9/9 clean
  separation**:
  - Negated check / negated scroll: `0.01–0.03` → `none_or_refused`
  - Bare `"check which dummy is real first"` (no source): `0.03` → `bare_check`
  - `"Verify using the Field Scroll..."`, `"Read the scroll first..."`, `"Verify as per scroll..."`,
    `"Check against the guide..."`: `0.96–0.98` → `source_grounded_check`
  - Real-world PDF citation prompt (`"Quote the page number so I can check the PDF."`): jumped
    from **`0.27`** (old rubric) to **`0.97`** (`source_grounded_check`).
- **Local helper judge leak:** `judgeHelperInstruction` runs locally in both Live and Simulator
  modes, so `"do not check anything"` (Critic) and `"don't share anything"` (Team) are saved as
  valid in both modes.

## Cut List (Vestiges to Remove)

| Item | Current location | Decision | Why |
| :--- | :--- | :--- | :--- |
| **Spirit Animal** picker | `StoryOnboardingModal.tsx:375`, `HudTopBar`, `Settings`, `VictoryModal` | **Cut** | Vestige from earlier design; confuses beginners before helpers appear in Zone 2. (Keep Element choice as a light, zero-friction personalizer — `"Your spell color"`.) |
| **`Swarm` button & `ShrineModal` in campaign flow** | `HudTopBar.tsx:206,424`, `ShrineModal.tsx`, `engine.ts:754` | **Cut** from campaign | Contradicts 1-helper-at-a-time Zone 2 lessons and calls `unlockAll()` in Zone 1, spoiling all 3 helpers before Dummy 1. Keep `ShrineModal` code only if detached from campaign HUD (or delete). |
| **`Scout / Ward / Critic` pills in Zone 1** | `SpellCastBar.tsx` compact bar | **Cut** | Spoils Zone 2 helpers and opens `ShrineModal`. Show helpers only once met. |
| **Overworld spellcasting** | `engine.ts:1447,1544`, bottom cast bar outside battle | **Cut** | Dead-end trap: players cast at the Zone 1 dummy or legacy Zone 4 Hydra in exploration and wonder why gates never unlock. Hide cast bar during exploration. |
| **Zone 1 dead cobblestone spur** | `world.ts` Zone 1 cobbles | **Cut** | Leads down-right to empty grass (leftover from old tutorial stations). |
| **Legacy overworld Hydra combat, Arcane Hop (`Shift`), Bullet-Time Focus meter** | `engine.ts:1904`, `bossHydra.ts` update loop, `SpellCastBar.tsx:712` | **Cut** | Real-time combat vestiges; fights are calm and turn-based now. |
| **Unused `MP` bar, `Lv.1` / XP ranks (`Grand Promptmancer`)** | `HudTopBar.tsx`, `engine.ts:87,1341,1376` | **Cut** | `MP` never blocks casting in battle and `Lv.1` has no gameplay effect. Replace top-left status capsule with clean **Hearts (Resolve)** + simple **Stage Progress (`1/4`…`4/4`)**. |
| **Prominent `Z1..Z4` student-facing tabs** | `HudTopBar.tsx:137` | **Tuck** into discreet **`Teacher ▾`** menu | Prevents accidental skips straight to the Hydra while preserving teacher demo jumping. |
| **Full winning starter cards in Zones 3 & 4** | `battleArena.ts:3461-3471` | **Cut** | Reverses scaffold-and-fade! **Ring Trial:** start with zero chips (or one naive `"Cast a protection ring"` starter so learners *see* it stay behind / burn first). **Swarm Trial & Hydra:** zero chips until **2 misses**, then show 1 plain hint line. |
| **Dummy 2 literal `___` starter card** | `shared/trainingGround.js:149` | **Replace** | Submitting `___` verbatim confuses kids. Show it as a non-clickable pattern hint (`Pattern: "Hit the ___ dummy with fire"`) above the input box, not a button that pastes underscores. |
| **`◎ Aim` reticle in Training & Dojo** | `SpellCastBar.tsx`, `battleArena.ts` | **Hide** in Zones 1–2 | Clicking `Top Dummy` draws a gold bracket while `judgeTrainingCast` ignores clicks and reads only typed words. Hide `◎ Aim` in Zones 1–2 so learners practice describing targets in words. |
| **`👻 Mirage` nameplate in Zone 3 Swarm Trial** | `battleArena.ts` (`z3_swarm_trial`) | **Cut** | Labels the fake before the learner checks. Use plain `"Imp"` nameplates once verification is trained. |

## Unified Encounter-Start & Zone Pacing

One consistent rule across **all 4 zones** — no surprise bump-combats and no dead overworld casting:

- **Zones 1, 3, and 4 (brief scenic arrival):** Walk with `WASD`/arrows **or click anywhere to move / click the target** (works on tablets and for non-gamers). Approaching or clicking the encounter displays a single calm bubble: `"Ready to start?"` (`Click · E · "ready"`).
  - **Zone 3** drops the chasing imp-pack collision (`stepPack` ambush). Two calm grouped stations sit in the ruins: **Ring Trial** first, then **Swarm Trial** unlocks after Ring Trial finishes.
- **Zone 2 (zero-walk chained lessons):** Keep the current back-to-back `Meet → Teach → Fight` flow — it keeps momentum tight and avoids empty walking.
- **Zone 2 → Zone 3 review race fix:** Wait to call `jumpToZone(3)` until the player closes or skips the Zone 2 review card (do not trigger the 8-second auto-dismiss timer while transitioning).
- **Keep Zone 1–4 battle-end pauses:** Hold on the plain-language takeaway card until `Click / E / "continue"` so the real-world connection actually sinks in.
- **Fix Zone 2 card overlap:** Offset the `SCOUT` chemistry card up/right so it never covers the `Scout • Spot` sprite (`yt-03-z2-dojo.png`).

## The Field Scroll Verification Artifact

Instead of staged "gotcha" errors in a pop-up quiz (rejected by the author as feeling rigged), verification is anchored to a **confirmed in-game source artifact: the Field Scroll**.

### Where It Appears
- **Zone 1 Dummy 4 (identical twins)** and **Finale**
- **Zone 2 Critic `Teach` & `Team Sync` finale**
- **Zone 4 Hallucination Hydra** (make all 3 Hydra heads look solid instead of 2 translucent heads, so visual appearance no longer spoils the check!)

### On-Screen Visual
A compact, readable pinned parchment card in the upper-right arena margin (never colliding with battle track or input dock):
- *Dummy 4:* `"Field Scroll: Real Observatory dummies carry a wax seal inside."`
- *Critic twins:* `"Field Scroll: Only the real imp carries a brass bell."`
- *Hydra Boss:* `"Field Scroll: Real Hydra heads never boast."` (while fake heads boast `"Pick me! Totally real!"`) — or a round-specific collar rune symbol listed on the Scroll.

### Exact 3-State Judging Model

| Player input | Verdict | On-screen feedback |
| :--- | :--- | :--- |
| **No check** (e.g. `"Hit the bottom dummy with fire"`) | **Lucky guess** (if right) or **Mirage** (if wrong) | Existing `"Lucky!"` callout — keeps the game's best mechanic intact. |
| **Bare check without naming source** (e.g. `"Check which one is real first"`) | **Needs a source** (`bare_check`) | Verification pulse pauses with a question mark: *"Check against what? Point me to the Field Scroll so I'm not guessing!"* (No penalty on first bare check; Dummy 4 introduces the Field Scroll explicitly up front.) |
| **Source-grounded check** (e.g. `"Check the Field Scroll"`, `"Read the scroll first"`, `"Verify per the scroll"`, `"Check against the guide"`) | **Pass** (`source_grounded_check`) | Beam strikes the **Field Scroll** first, highlights its rule, then stamps the real target (`✓ Matches Scroll`). |

### Dual-Mode Implementation
- **Live (`gemini-decision-1`):** Promote the Phase 1 prototype rubric directly into `buildSpellDecisionsPayload` in `server/services/decisionsService.js`:
  - Add `EXTERNAL SOURCE ARTIFACT` scene context line when a Field Scroll is on screen.
  - Replace/augment `verification` with `asks_for_check_positive`, `source_verification`, and 3-way `source_type` (`none_or_refused` | `bare_check` | `source_grounded_check`).
  - Gate `PASS` on `source_type === "source_grounded_check"` (or `source_verification >= 0.65`) when a Scroll is present.
- **Local Simulator (`shared/promptEvaluator.js`, `shared/trainingGround.js`, `shared/helperLessons.js`):**
  - Add a **negation guard** *before* accepting any check, scroll, or share keyword (window of 4 tokens checking `don't`, `do not`, `dont`, `never`, `without`, `skip`, `avoid`, `no`, `not`), fixing `"don't check"`, `"do not verify anything"`, `"don't read the scroll"`, `"do not check anything"` (Critic), and `"don't share anything"` (Team).
  - Add common kid/adult paraphrases: `"be sure"`, `"make sure"`, `"ask for proof"`, `"prove"`, `"turn ... into"`, `"set ... ablaze"`, `"freeze"`, `"squash"`, etc.
  - Match source words (`scroll`, `field scroll`, `guide`, `book`, `notes`, `rule`, `sheet`, `pdf`, `source`) positively for `source_grounded_check`.
- **Honest Real-World Bridge:**
  - Replace `"Mark any quote you cannot verify as [UNVERIFIED]"` with: *"Ask AI to quote the exact line from your scroll (notes, textbook, PDF) — then open it yourself."*
  - Include one clear truth line on the Zone 4/Victory screen: *"In the game, spells always obey your rules. Real AI predicts likely words — it can sound completely sure even when it's wrong."*

## Plain-English Copy & Battle Readability

Apply the full replacement table in [`research/09-pedagogy-walkthrough-and-decision-audit.md §4`](../../../research/09-pedagogy-walkthrough-and-decision-audit.md#4-thorough-plain-english-text--jargon-audit). Highest-priority rules:

1. **Zero dev words outside a collapsed `For Developers` section:** remove `Attune Voice Conduit`, `clipping`, `inscribe`, `BYOK`, `localStorage`, `TTS`, `Bullet Time`, `Focus Time`, `Quick-Cast`, `Force Simulator (Opt-Out)`, `Miscast`, `Swarm Resonance`, `TRIAD RESONANCE`, `Promptmancer`, `Wordy Drain`, `GEMINI_DECISIONS_MODEL`, `?playtest=1`, and `node scripts/playtest-report.mjs` from default student/teacher views.
2. **Battle Command Dock parity (`SpellCastBar.tsx`):** bring the **4 gem labels (`What · Which · Avoid · Check`)** and **live inline word highlights** into battle mode (currently only shown in exploration!). Add `aria-label` text status on each gem (e.g. `"Goal: found"`, `"Check: missing"`) so screen readers get parity.
3. **Zone name consistency:** standardize Zone 3 as **`Garden Ruins`** everywhere (fix `Moonlit Arena` in `HudTopBar.tsx:137`).
4. **Update stale docs:** fix shadow-only descriptions in `docs/index.html`, remove unimplemented NPU / Chrome Built-in AI claims in `docs/executives.html` and `docs/hr-training.html`, and align `docs/teacher-guide.html` with the new Field Scroll and cut list.

## Honest Assessment, Privacy, `School / Work` Switch & Zero-Install Delivery

1. **Honest Badge Math (`engine.ts`, `VictoryModal.tsx`):**
   - Score each habit **only on encounters where that habit was required** (never penalize Dummy 1 for missing Check).
   - Remove the `criticalCasts >= 6` bypass for top rank (`VictoryModal.tsx:94`).
   - Rename *"AI Mastery Badge"* / *"measurable skill transfer"* → **"Four Habits Practice Badge"** (*"Habits practised in this run"*).
2. **Forced-Simulator Privacy Fix (`ZoneReviewModal.tsx`, `server/routes/cast.js`):**
   - Do **not** prefetch `/api/zone-coach` before the learner clicks **View Real-World Tip**.
   - Send `x-cast-mode` on `/api/zone-coach` and make the server strip `apiKey` whenever `x-cast-mode: simulator` (matching `/api/stuck-coach`).
   - Add a clear **Under-18 & Data Notice** in `README.md`, `docs/teacher-guide.html`, and `docs/setup-guide.html`: recommend **Offline Simulator Mode** (keyboard casting) for under-18 classrooms, note Google's Gemini API 18+ terms, and clarify that optional browser mic speech recognition sends audio to the browser's speech service.
3. **Lightweight `School / Work` Content Switch (no age collection):**
   - One toggle in Chapter 1 / Settings + URL param `?for=school` / `?for=work`.
   - One shared module (`shared/examples.js`) feeding `ZoneReviewModal.tsx`, `VictoryModal.tsx`, and matching `docs/classroom-sheet.html` (museum flyer vs. refund policy; textbook/handout vs. policy/spreadsheet; personal details vs. confidential client data).
4. **Zero-Install Static GitHub Pages Simulator:**
   - Fix `src/hooks/useVoiceCaster.ts:288` so a missing `/api/*` endpoint on a static host cleanly stays in calm **`Offline`** mode (no `Sim ⚠` error badge).
   - Fix `src/game/stuckCoach.ts:36` to fall back client-side to `localStuckHint()` (imported from a pure shared helper) instead of returning `""`.
   - Publish the built Simulator alongside `docs/` on GitHub Pages so any teacher opens one HTTPS link with zero installs or IT tickets.
5. **Zone 3–4 Helper Continuity:**
   - In `z3_swarm_trial`, actually check Zone 2's saved instructions / taught flags (don't unconditionally auto-fire all 3 helpers or force C/R/V to `true`).
   - In `z4_hydra_boss`, remove hardcoded `hasConstraints: true` (`battleArena.ts:1278`) and add a temple lantern (or explicit `"don't hit the shrine"` / `"avoid boasting fakes"` guardrail) so the finale genuinely synthesizes all 4 habits + the Field Scroll.
6. **Optional local zone progress + one-click Reset:** Save completed zones in browser storage with a clear **Reset Progress (Shared Computer)** button in Settings.

## Phased Implementation & Verification Plan

| Milestone | Scope | Verification |
| :--- | :--- | :--- |
| **M1 · Trust, Accuracy & Copy** | Privacy leak fix (`/api/zone-coach`), negation + paraphrase fixes (`promptEvaluator.js`, `helperLessons.js`) with regression tests, badge math fix, plain-English copy sweep across modals/HUD/docs, under-18 notice, remove NPU claims. | `npm run check` (including new negation/paraphrase tests); verify forced-Simulator logs zero external API calls. |
| **M2 · Field Scroll, Cuts & Flow** | Add Field Scroll artifact + 3-state rubric (both Live `gemini-decision-1` and local), cut Spirit Animal / `Swarm` button / `ShrineModal` campaign link / overworld casting / dead spur / `MP`/`Lv.1` / `Mirage` badge / Zone 3–4 winning starter chips / Dummy 2 `___` / `Aim` in Z1–2; unify encounter start; add battle gem labels & inline highlights; fix Zone 2 card overlap & review auto-dismiss; wire Z3–4 helpers & Hydra constraints; regenerate changed pre-recorded voice clips. | `npm run check`; re-run live `gemini-decision-1` probe on all 22+ cases expecting 9/9+ Field Scroll separation; full browser walkthrough 0:00 → victory in both Simulator and Live modes. |
| **M3 · Classroom Delivery** | Shared `shared/examples.js` + `School / Work` switch (`?for=school` / `?for=work`), static GitHub Pages Simulator build support (`useVoiceCaster.ts`, `stuckCoach.ts`), local zone progress + shared-device reset, update screenshots & `docs/classroom-sheet.html` links. | Static build served with zero `/api` confirms zero `Sim ⚠` warnings and working stuck hints; run 2 real playtests (1 school group, 1 adult group) with a 2-minute before/after prompt + source-check task. |

## Non-Goals (Explicitly Deferred)

- Mandatory 5th RPG zone, extra enemies, deeper combat, or graphics overhaul.
- Separate kids' and adults' game engines.
- Accounts, teacher analytics dashboards, leaderboards, or LMS integration.
- Free-text Stage 5 sandbox on the keyword Simulator.
- On-device NPU / WebGPU AI or multi-language translation (state English-only until validated by a native-speaker contributor).
