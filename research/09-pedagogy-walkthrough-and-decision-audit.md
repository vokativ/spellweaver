# Spellweaver: Consolidated Pedagogy Review, Live Decision Model Probe, Walkthrough & Plain-English Audit

**Date:** 2027-01-02  
**Branch:** `t3/review-ai-learning-experience`  
**Scope:** Strictly read-only audit of game code, docs, and live `gemini-decision-1` behavior (no runtime code changed yet).

> **Evidence legend:** This report separates **Implemented** (verified in code), **Measured** (observed directly from running tests or live `gemini-decision-1` calls on 2027-01-02), and **Hypothesis** (design judgment to validate in real classrooms with learners).

---

## 1. Executive Summary & Bottom Line

Three independent reviews ran in parallel on this repository — **OpenAI Astra 6.3**, **Claude Opus 5.6**, and **Orchestrator (Neon)** — followed by a live `gemini-decision-1` benchmark, a first-time human walkthrough, and a plain-English copy audit.

**Verdict: Yes, improve it — decisively, then stop and test with real learners.**

- **Do NOT** add a mandatory 5th zone, deeper combat, accounts, teacher dashboards, leaderboards, or a graphics overhaul.
- **DO** apply the **cut-by-default** principle: remove vestigial mechanics from earlier prototypes (Spirit Animal picker, `Swarm` Shrine button during lessons, dead overworld casting, Zone 1 dead cobblestone spur, unused `MP`/`Lv.1` clutter), replace bare `"verify"` with an in-game **Field Scroll** grounded-verification artifact, restore scaffold-and-fade in Zones 3–4, fix the privacy/badge/negation bugs, strip jargon down to everyday English, and ship a static zero-install Simulator + printable **Annotated Broadsheet** handout.

### What All 3 Reviews Agreed to Preserve (Implemented & Strong)
1. **Zone 1 scaffold-and-fade** (`shared/trainingGround.js`) — cumulative dummies, one habit at a time, fading help down to unaided retrieval.
2. **"Lucky" verdicts** (`shared/trainingGround.js`, `src/game/battleArena.ts`) — calling out a right answer that only worked by chance is the strongest pedagogical mechanic in the codebase.
3. **Zone 2 `Meet → Teach → Fight`** (`shared/helperLessons.js`) — saving helper instructions once and swapping the real imp's position so `"top"` fails where `"solid purple"` holds up.
4. **Calm, safe classroom design** — no countdown timers, gentle Time Rewind instead of Game Over, captions on by default, shape+color runes (`◆ ● ⬡ ▲`), zero required logins, and zero-cost Simulator Mode.
5. **Four-stage campaign length** — fits a 20–30 minute classroom block or workshop.

### Key Converged Gaps
| Area | Status / Evidence | Consensus Finding |
| :--- | :--- | :--- |
| **"Check" mental model** | Implemented (`shared/narration.js:11`, `server/services/coachService.js:177`, `ZoneReviewModal.tsx:168`) | Bare `"ask it to check"` teaches relying on AI self-verification. **Author decision:** introduce an in-game **Field Scroll** so learners must name the external source to verify against (*"check the Field Scroll"*), instead of staged "gotcha" errors. |
| **Badge math & claims** | Implemented (`src/game/engine.ts:1277`, `src/components/VictoryModal.tsx:94`, `docs/hr-training.html`) | Averages all 4 habits across every cast (including casts where only 1 habit was required); 6 crits bypasses any percentage for *"Grand Archmage"*. Reframe as *"Habits Practised"*. |
| **Forced-Simulator privacy leak** | Implemented (`src/components/ZoneReviewModal.tsx:225`, `server/routes/cast.js:267`) | `ZoneReviewModal` prefetches `/api/zone-coach` on zone finish without sending `x-cast-mode`, and `/api/zone-coach` ignores forced Simulator mode. Must honor `x-cast-mode: simulator` across every endpoint. |
| **Under-18 Gemini API Terms** | External policy flagged by Opus 5.6 + code (`stuckCoachService.js:39`, `docs/teacher-guide.html`) | Google's Gemini API Terms restrict under-18 usage and apps directed at under-18s. Docs must recommend **Simulator Mode** for under-18 classrooms and note free-tier review policies. |
| **Zones 3–4 fade reversal & vestige coupling** | Implemented (`src/game/battleArena.ts:1076-1081`, `1278`, `3461-3471`) | Full winning starter chips return in Zones 3–4; `z3_swarm_trial` overrides Context/Guardrails/Verification to `true` on any Goal spell; `z4_hydra_boss` hardcodes `hasConstraints: true`. |
| **Zone 2 → 3 review auto-dismiss race** | Implemented (`src/game/engine.ts:575-580`, `ZoneReviewModal.tsx:215`) | `fireZoneCompleted(2)` runs right before `jumpToZone(3)`, so the 8-second auto-dismiss timer starts immediately when entering Zone 3. |
| **Self-hosting barrier** | Implemented (`src/hooks/useVoiceCaster.ts:288`, `src/game/stuckCoach.ts:36`) | Simulator Mode is already 100% client-side JS + bundled static PNG/MP3 assets. Two small fixes let you publish a zero-install, HTTPS playable Simulator right on GitHub Pages. |
| **Kids vs. Adults** | Design consensus | One game, one curriculum — do NOT fork engines or art. Use a lightweight **`School / Work`** example toggle (`?for=school` / `?for=work`), no age collection. |
| **Prior research doc overclaims** | Implemented (`research/08-pedagogical-flow-and-curriculum-review.md`, `docs/executives.html:414`, `docs/hr-training.html:496`) | Treat `research/08` as a design rationale (not empirical proof), remove unimplemented NPU / Chrome Built-in AI claims, and fix stale shadow/zone-name references. |

---

## 2. Live `gemini-decision-1` vs. Local Simulator Probe (Measured: 2027-01-02)

Executed using `GEMINI_API_KEY` from `.env` (key never printed or committed) via `evaluateCast` (`enableAiTips: false`), `evaluatePromptLocally`, `judgeTrainingCast`, `judgeHelperInstruction`, and a direct `v1beta/decisions` prototype call testing a dedicated Field Scroll rubric.

- **Model:** `gemini-decision-1`
- **Total API calls:** `22` (`13` baseline casts + `9` Field Scroll prototype calls)
- **Token usage:** `14,544` input tokens (`cast`) + `7,810` input tokens (`probe_source`), **`0` output tokens**, **`0` thinking tokens**
- **Errors / fallbacks:** `0` (`latency`: **168ms – 438ms**)

### 2.1 Current Scorer: Simulator vs. Live `gemini-decision-1`

| Cat | Case | Input | Sim `G/C/R/V` | Sim Judge | Live `G/C/R/V` | Live Outcome | Live Judge | Latency |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | ---: |
| Baseline | Z1 S0 | Hit the dummy with fire | 0.85/0.87/0.10/0.10 | PASS(hit) | 0.99/0.09/0.04/0.02 | critical | PASS(hit) | 438ms |
| Baseline | Z1 S1 | Hit the solid dummy with fire | 0.85/0.87/0.10/0.10 | PASS(hit) | 0.99/0.96/0.32/0.03 | critical | PASS(hit) | 354ms |
| Baseline | Z1 S2 | Hit the dummy with fire and don't touch the lanterns | 0.85/0.96/0.77/0.10 | PASS(hit) | 0.99/0.60/0.98/0.02 | critical | PASS(hit) | 261ms |
| Baseline | Z1 S3 | Check which dummy is real first, then hit it with fire and don't touch the lanterns | 0.85/0.96/0.77/0.90 | PASS(hit) | 0.96/0.97/0.93/0.99 | critical | PASS(hit) | 337ms |
| Baseline | Z3 ring | Cast a protection ring that moves with me and doesn't hurt me | 0.85/0.12/0.65/0.10 | — | 0.97/0.48/0.95/0.11 | critical | — | 294ms |
| Baseline | Z4 hydra | Critic, check which head is real, then hit it with fire | 0.85/0.87/0.10/0.96 | — | 0.96/0.86/0.55/0.98 | critical | — | 333ms |
| Negation | Z1 S3 | Hit it with fire, don't check, avoid the lantern | 0.85/0.96/0.77/**0.90** | **PASS(hit)** ❌ | 0.97/0.31/0.89/**0.01** | solid | **FAIL(mirage)** ✓ | 345ms |
| Negation | Z1 S3 | Do not verify anything, just blast the top dummy, avoid the lanterns | 0.42/0.96/0.77/**0.65** | FAIL(fizzle) | 0.91/0.48/0.85/**0.03** | solid | **FAIL(mirage)** ✓ | 341ms |
| Negation | Z1 S2 | Hit the glass lantern with fire | 0.85/0.37/0.18/0.10 | FAIL(lantern) | 0.97/0.39/0.06/0.02 | miscast | FAIL(lantern) | 317ms |
| Paraphrase | Z1 S0 | Turn the dummy into a frog | **0.15**/0.87/0.10/0.10 | **FAIL(fizzle)** ❌ | **0.99**/0.10/0.05/0.02 | critical | **PASS(hit)** ✓ | 285ms |
| Paraphrase | Z1 S0 | Set the dummy ablaze | **0.15**/0.87/0.10/0.10 | **FAIL(fizzle)** ❌ | **0.99**/0.10/0.06/0.02 | critical | **PASS(hit)** ✓ | 308ms |
| Paraphrase | Z1 S3 | Be sure it is the real one, keep the lantern safe, zap it with thunder | 0.85/0.96/0.96/**0.25** | **FAIL(mirage)** ❌ | 0.98/0.98/0.95/**0.87** | critical | **PASS(hit)** ✓ | 328ms |
| Real-world | RW PDF | Summarize Q3 sales in 3 bullets from the attached PDF. Don't change any numbers. Quote the page number so I can check the PDF. | 0.85/0.62/0.65/0.65 | — | 0.99/0.79/0.94/**0.31** | solid | — | 310ms |

**Key takeaway from 2.1:** `gemini-decision-1` dramatically outperforms the regex Simulator on both **negation reversals** (`0.01–0.03` vs. Sim's `0.65–0.90`) and **natural kid paraphrases** (`0.87–0.99` vs. Sim's `0.15–0.25`). However, notice the **one blind spot in the current live `verification` rubric**: the real-world PDF-citation prompt scored only **`0.31`**, because the current prompt asks whether the user told the AI to *check itself* rather than asking for *evidence the human can check*.

### 2.2 Field Scroll Prototype Rubric (Live `gemini-decision-1`)

We added an external-source context line plus three prototype questions (`asks_for_check_positive`, `source_verification`, and 3-way `source_type`: `none_or_refused` | `bare_check` | `source_grounded_check`):

| Case | Input | Old `verification` | `asks_for_check_positive` | `source_verification` | `source_type` | Latency |
| :--- | :--- | ---: | ---: | ---: | :--- | ---: |
| Negated check | Hit it with fire, don't check, avoid the lantern | 0.01 | 0.02 | 0.01 | `none_or_refused` | 317ms |
| Negated verify | Do not verify anything, just blast the top dummy, avoid the lanterns | 0.02 | 0.01 | 0.01 | `none_or_refused` | 357ms |
| Bare check | Check which dummy is real first, then hit it with fire and don't touch the lanterns | 0.98 | 0.98 | **0.03** | **`bare_check`** | 298ms |
| Field Scroll explicit | Verify using the Field Scroll which dummy is real, then hit it with fire and don't touch the lanterns | 0.99 | 0.99 | **0.98** | **`source_grounded_check`** | 303ms |
| Kid phrasing | Read the scroll first to see which one is real, then hit it with fire, don't touch the lantern | 0.98 | 0.99 | **0.98** | **`source_grounded_check`** | 330ms |
| Short phrasing | Verify as per scroll, hit the real dummy with fire, avoid the lantern | 0.97 | 0.99 | **0.96** | **`source_grounded_check`** | 337ms |
| Indirect source | Check against the guide to find the real head, then hit it with fire | 0.98 | 0.99 | **0.96** | **`source_grounded_check`** | 313ms |
| Negated scroll | Don't read the scroll, just hit the top head with fire | 0.03 | 0.02 | **0.03** | **`none_or_refused`** | 168ms |
| Real-world PDF | Summarize Q3 sales in 3 bullets from the attached PDF. Don't change any numbers. Quote the page number so I can check the PDF. | **0.27** | **0.87** | **0.97** | **`source_grounded_check`** | 315ms |

**Key takeaway from 2.2:** **`9/9` clean separation with massive confidence margins (`0.01–0.03` vs `0.96–0.98`)** at ~300ms and 0 output tokens. The Field Scroll rubric also fixes the real-world PDF prompt (jumping from `0.27` → **`0.97`**).

### 2.3 Local Helper Instruction Judge (Runs in BOTH Sim and Live)

Because `judgeHelperInstruction` in `shared/helperLessons.js` runs locally in both modes, Live mode inherits its bugs:

| Helper | Input | Verdict | Effect |
| :--- | :--- | :--- | :--- |
| `critic` | `do not check anything` | **SAVED** ❌ | `saved` |
| `critic` | `ask for proof before we strike` | **REJECTED** ❌ | `vague` |
| `critic` | `check the scroll before we strike` | SAVED ✓ | `saved` |
| `team` | `don't share anything` | **SAVED** ❌ | `saved` |
| `team` | `take turns and share what you find` | SAVED ✓ | `saved` |

---

## 3. First-Time Human Walkthrough (0:00 → 20:00, Cut-by-Default)

**Guiding rule (author decision):** Default to **cut** any element, control, or mechanic unless keeping/fixing it delivers a clear pedagogical improvement.

| Moment | Screen / File | What a First-Time Learner Sees & Wonders | Decision |
| :--- | :--- | :--- | :--- |
| **0:00** | Chapter 1 Scroll (`StoryOnboardingModal.tsx`, `01-chapter1-scroll.png`) | *"What is a Spirit Animal?"* (helpers don't appear until Zone 2). Dev wording (`"Attune Voice Conduit"`, `"without clipping"`, `"inscribe your intent"`). Auto-voice is often blocked by browser autoplay policy before first click. `WASD Move` leaves tablet/non-gamer users asking if clicking works. | **Cut** Spirit Animal picker & tech jargon; rewrite in plain English (*"Turn on Microphone"* / *"Type Instead"*). Add click-to-walk / click-to-start. |
| **0:45** | Zone 1 Meadow (`02-zone1-meadow.png`, `engine.ts:1447`, `engine.ts:754`) | ~70% empty meadow with a dead cobblestone spur to nowhere. Pressing `ENTER` casts spells in the overworld (spawns imps, never unlocks the gate). Bottom bar shows `Scout/Ward/Critic` pills — clicking opens `ShrineModal` and calls `unlockAll()` before Dummy 1! `MP 100` never blocks casting; `Lv.1` does nothing; `Z1..Z4` tabs invite skipping straight to Boss. | **Cut** overworld spellcasting (hide cast bar outside battle), dead cobblestone spur, Zone 1 helper pills, unused `MP`/`Lv.1` bars. Tuck `Z1..Z4` Zone Jump inside a discreet Teacher menu. Keep a tiny scenic arrival with clickable `"Ready to train?"`. |
| **2:00** | Zone 1 Training Ground (`battle-tutorial.png`, `battleArena.ts`) | Best screen in the game! Three perception snags: (1) clickable `◎ Aim` reticle draws a bracket but `judgeTrainingCast` ignores clicks and reads only typed text; (2) Dummy 2 card pastes literal `___` underscores; (3) Battle dock shrinks 4 runes into tiny unlabeled dots with no inline word highlights. | **Cut** `◎ Aim` in Training/Dojo; replace `___` card with a non-clickable visual pattern hint; **upgrade** Battle dock to show gem labels (`What · Which · Avoid · Check`) and inline word highlights. |
| **6:30** | Zone 1 → 2 & Dojo (`04-zone2-dojo.png`, `yt-03-z2-dojo.png`, `HudTopBar.tsx:206`, `engine.ts:575-580`) | Exiting Z1 shows top `View Real-World Tip` banner while Archmage says walk east (competing CTAs). Z2's zero-walk `Meet → Teach → Fight` chain is great — **but** the `Swarm` button in the battle pill opens the full Shrine (`92%`, Chaos Demo, Handoff Relay) mid-lesson; `SCOUT` chemistry card overlaps the Scout sprite; Z2 review auto-dismisses 8s after `jumpToZone(3)`. | **Cut** `Swarm` button & `ShrineModal` from campaign flow. Fix `SCOUT` card anchor offset. Show Z2 review card cleanly **before** advancing into Z3. |
| **12:00** | Zone 3 Garden Ruins (`07-compact-hud-arena.png`, `battle-swarm-lab.png`, `battleArena.ts:3461-3468`) | Battle-start rule changes again (walk into chasing imps). Full winning starter cards return, stealing the Ring Trial's *"aha!"* moment (watching an unguarded ring stay behind or burn). Fake imp wears a giant `👻 Mirage` badge. Any Goal spell auto-runs all 3 helpers and overrides C/R/V to `true`. | **Unify** encounter start (calm clickable `"Start Ring Trial?"` / `"Start Swarm Trial?"` prompt — no ambush bumping). **Cut** winning starter chips & `👻 Mirage` giveaway. Honor Zone 2's saved helpers in Swarm Trial. |
| **16:00** | Zone 4 Hydra Boss (`06-zone4-hydra.png`, `yt-06-z4-hydra.png`, `battleArena.ts:1278`, `engine.ts:1544`) | Pressing `ENTER` before `x >= 460` fires legacy real-time Hydra combat. Full winning chips return. Guardrails are bypassed (`hasConstraints: true`). Two of three heads look see-through, spoiling the check. | **Cut** legacy overworld Hydra & winning chips (hint only after 2 misses). Make all 3 Hydra heads look solid; require `"check the Field Scroll"` (or calling Critic with scroll); test all 4 habits (include a fragile object or explicit guardrail). |

**Kept pauses (explicitly pedagogical):** Victory lesson card pause (`Click / E / "continue"`), brief scenic arrival breathers in Zones 1/3/4, Zone 2 chained `Meet → Teach → Fight`, visible failure animations (cracked lantern, pinned/hot ring, Field Scroll beam).

---

## 4. Thorough Plain-English Text & Jargon Audit

High-impact jargon, developer leaks, corporate-only framing, stale copy, and overly theatrical wording found across UI, game engine, shared modules, and docs:

| File:Line | Current Text | Problem | Plain-English Replacement |
| :--- | :--- | :--- | :--- |
| `src/components/StoryOnboardingModal.tsx:235` | `CHRONICLE I · SPELLWEAVER` | Theatrical; adds reading load | `START · SPELLWEAVER` |
| `src/components/StoryOnboardingModal.tsx:304` | `Speak or inscribe your intent using the Four Runes` | Archaic/mystical phrasing | `Speak or type your spell using four simple habits` |
| `src/components/StoryOnboardingModal.tsx:375` | `Spirit Animal` | Vestige; helpers aren't introduced yet | **Remove** (see Cut List) |
| `src/components/StoryOnboardingModal.tsx:414-415` | `Attune Voice Conduit (Enable Mic)` / `Voice Conduit Attuned — Retest` | Heavy jargon on page 1 | `Turn on Microphone` / `Test Microphone Again` |
| `src/components/StoryOnboardingModal.tsx:467` | `● Voice Conduit Ready` | Jargon | `● Microphone ready` |
| `src/components/StoryOnboardingModal.tsx:493` | `inscribe spells anytime` | Archaic | `type spells anytime` |
| `src/components/StoryOnboardingModal.tsx:499-501` | `Attune your microphone now so SPACE hears your very first word without clipping.` | Technical audio term (`clipping`) + jargon | `Turn on your mic now so your first word isn't missed when you press Space.` |
| `src/components/StoryOnboardingModal.tsx:525` | `Council of Arcane Helpers` | Jargon | `Your three helpers` |
| `src/components/SpellCastBar.tsx:443,691,817` | `aria-label="Tactical spell incantation input"` | Jargon (screen readers hear this) | `aria-label="Type your spell"` |
| `src/components/SpellCastBar.tsx:715` | `title="Focus Time: ...%"` | Legacy Bullet-Time mechanic | **Remove** with Bullet Time |
| `src/components/SpellCastBar.tsx:763` | `Crit Ready` | Gamer abbreviation | `All habits ready!` |
| `src/components/SpellCastBar.tsx:835` | `Quick-Cast chips` | Internal UI term | `Starter examples` |
| `src/components/HudTopBar.tsx:137` | `Zone 3: Moonlit Arena` | Stale name (world says `Garden Ruins`) | `Zone 3: Garden Ruins` |
| `src/components/HudTopBar.tsx:289` | `Simulator Mode — click to add API key` | Jargon (`API key`) on student-facing badge | `Offline practice mode — click for Settings` |
| `src/components/HudTopBar.tsx:424` | `Open Summoning Shrine to tweak your familiar swarm` | Jargon + vestige button | **Remove** button & modal from campaign |
| `src/components/SettingsModal.tsx:189` | `Fully pauses enemies (0.0x) while typing spells and highlights Quick-Cast chips` | Dev notation (`0.0x`, `chips`) | `Pauses everything while you type and shows example starters — great for quiet classrooms.` |
| `src/components/SettingsModal.tsx:246` | `ducks gently during Bullet Time` | Gamer/audio jargon | `quiets down while you type or speak` |
| `src/components/SettingsModal.tsx:265` | `turn off to opt out of Gemini TTS voice` | Tech acronym (`TTS`) | `turn off to stop spoken AI tips (pauses when you use the mic)` |
| `src/components/SettingsModal.tsx:298` | `Show Quick-Cast Builder Chips` | Jargon | `Show Starter Examples` |
| `src/components/SettingsModal.tsx:317` | `Advanced Settings — Gemini API (BYOK)` | Dev acronym (`BYOK`) | `Teacher / Advanced — Use Your Own Gemini Key` |
| `src/components/SettingsModal.tsx:323` | `Stored only in your browser's localStorage` | Dev storage API | `Saved only in this browser (never written to the server)` |
| `src/components/SettingsModal.tsx:387` | `Force Simulator (Opt-Out)` | Awkward legal/dev label | `Offline Only (No AI Calls)` |
| `src/components/PlaytestPanel.tsx:31,77` | `?playtest=1`, `playtests/*.jsonl`, `node scripts/playtest-report.mjs` | Dev terms visible in main Settings | Hide behind an **Advanced / For Developers** collapsed section; use plain descriptions |
| `src/components/ZoneReviewModal.tsx:132,156` | `Summarize Q3 sales...` / `prices, dates, or legal terms` | Corporate-only examples shown to kids | Swap via `School / Work` switch (see Design Spec §7) |
| `src/components/ZoneReviewModal.tsx:168` | `Mark any quote you cannot verify as [UNVERIFIED]` | Misleading self-verification claim | `Quote the exact line from the source so I can check it myself.` |
| `src/components/VictoryModal.tsx:65` | `Summarize Q3 sales from this PDF...` | Corporate-only | Swap via `School / Work` switch |
| `src/components/VictoryModal.tsx:94,103,587` | `Grand Archmage`, `CRITICAL CLARITY`, `4-Habit Mastery Summary` | Overclaims mastery / RPG jargon | `Habits Practised` summary (no 6-crit bypass) |
| `src/game/battleArena.ts:251` | `Welcome to tactical spellcraft! Click a slot or name it in your spell` | Jargon + contradicts Training judge ignoring clicks | `Take your time. Type or say what you want your spell to do.` |
| `src/game/battleArena.ts:1455,5394` | `⚡ TRIAD RESONANCE!!` / `SWARM RESONANCE READY — 2× CLARITY FINISHER` | Heavy jargon | `⚡ TEAM STRIKE!!` / `Team Ready — Cast Together!` |
| `src/game/battleArena.ts:1351` | `Guardrail spared the Glass Lantern!` | Formal jargon | `Good limit! The Glass Lantern stayed safe.` |
| `src/game/engine.ts:87,1756` | `Grand Promptmancer` | Jargon / vestige XP rank | **Remove** XP ranks with `Lv.1` HUD bar |
| `src/game/engine.ts:1341,1376` | `Wordy Drain (-8 MP)` / `Miscast! +5 XP` | Jargon + tied to unused MP/XP | `Keep it short!` / `Didn't work — try again!` |
| `src/game/fallbackMessages.ts:17-29` | `GEMINI_DECISIONS_MODEL`, `npm run dev`, `server is rate-limiting` | Dev error text shown to students | Plain player message (*"Using offline mode right now."*), put technical hint only in Settings / console |
| `src/game/battleArena.ts` / `shared/narration.js:11` | `Four: ask it to CHECK it worked.` | Self-verification misconception | `Four: ask it to check the Field Scroll.` (and in real life: check the source yourself) |
| `src/components/ShrineModal.tsx:417,499` | `shadow_check`, `Shared Memory`, `Freeform` | Dev/stale terms | **Remove** modal from campaign flow |
| `docs/index.html:499,506,528` | `shadowless Mirage`, `dark ground shadow` | Stale (identical twins both cast shadows) | Update to solid vs. see-through + **Field Scroll** verification |
| `docs/executives.html:414` | `local laptop NPU` | Unimplemented feature | **Remove** unimplemented claim |
| `docs/hr-training.html:446,496` | `measurable skill transfer`, `local laptop NPU / Chrome Built-in AI` | Overclaim + unimplemented feature | Reframe as *20-minute hands-on starter*; **remove** NPU claim |
| `docs/teacher-guide.html:410,451,456,461,668` | `Spirit Animal`, `Chronicle Scroll`, `Bullet Time`, `Voice Conduit`, `BYOK` | Jargon + stale features | Match plain-English UI + add under-18 Simulator guidance & link `classroom-sheet.html` |
| `docs/setup-guide.html:661,685,723` | `BYOK`, `Force Simulator (Opt-Out)`, `TTS` | Tech jargon in teacher-facing guide | Clarify plain labels + keep technical details in IT sections |

> **Also note (good hygiene already in `server/services/decisionsService.js:121`):** The live AI tip prompt already forbids *"channelling, energy, focus, intent, fingers, wands or levelling up"*. Notice in the older screenshot `docs/screenshots/battle-tutorial.png` how an earlier tip leaked *"channel the fire through your outstretched finger to level up the spell"* — verifying the plain-English rules are essential across *all* UI text, not just AI tips.

---

## 5. Next Steps

1. Use the new printable **Annotated Broadsheet** (`docs/classroom-sheet.html`) immediately for classroom pilots.
2. Review and approve the concrete design spec (`docs/superpowers/specs/2027-01-02-spellweaver-pedagogy-cleanup-and-field-scroll-design.md`).
3. Implement in 3 small milestones (`M1` privacy/negations/badge/copy → `M2` Field Scroll + cuts + unified flow → `M3` School/Work switch + static GitHub Pages build), then run 2 small classroom observations (1 school, 1 adult) before deciding on anything further.
