# Zone 1 Training Ground — Design

Date: 2026-12-07 · Status: approved in conversation ("This looks fine. Please implement it")

## Intent

First-time players (often people who have never written a prompt) currently don't know what
to type, fights start inconsistently, and tips appear far from where they are looking. Zone 1
becomes a focused lesson: hear the four habits, practise them one at a time with help that
fades, then use them all at once with no help.

The four habits, in the Archmage's words: a good wizard makes clear **what** they want (goal),
**how/where** it should happen (context), makes sure it **doesn't go sideways** (guardrails),
and **checks it worked** (verification).

## Goals

- Archmage explains the four habits with voice and on-screen text at the same time; each
  habit's gem lights as it is named.
- One confirmed training fight with four dummies in sequence, each adding one habit while
  keeping the earlier ones (cumulative), then a finale against a real enemy.
- Help fades: dummy 1 full example → 2 partial → 3 hint → 4 none → finale none
  (scaffold-then-fade; the finale is unaided retrieval).
- Fights start only on purpose, consistently in every zone: when near, a prompt appears above
  the wizard; start with E, a click, or by typing/saying "yes".
- Tips appear near the wizard, and per-cast coaching is spoken in battles too.

## Non-goals (later projects)

- Zone 2 split into three helper lessons; a teamwork/shared-memory level.
- Real-world examples section (more prominent, several contexts).
- Content changes to Zones 3–4 beyond the shared fight-start prompt and spoken tips.

## Anti-goals

- Coaching that names a habit the current dummy doesn't need.
- A finale that re-shows the example (defeats retrieval practice).
- Any fight starting without the player choosing to start it.

## Approaches considered

- **Screens:** (1) one training-ground fight containing all four dummies + finale — chosen:
  one transition, one confirmation, uninterrupted lesson; (2) four meadow stations with four
  battle transitions — rejected: too many interruptions for beginners; (3) practice in the
  meadow, finale in battle — rejected: practice would use different controls than real fights.
- **Guardrails mechanic:** (A) fragile neighbour with a visible splash circle — chosen;
  (B) overeager spell that does too much — deferred (strong lesson, hard to show);
  (C) friend in the line of fire — rejected (close to A, less visual). The old Protection
  Ring is dropped: it taught "follows me as I move", which turn-based fights no longer have.
- **Extra level between training and helpers:** rejected; instead fade help within Zone 1,
  make the finale unaided, and open Zone 2 with a short recall of the four habits (Zone 2 work).

## The design

### Flow

1. Zone 1 opens in the meadow. Archmage narration (voice + text panel near the wizard,
   four gems lighting in turn), skippable with Enter/click. Ends with "Walk to the training
   ground".
2. Near the training ground a bubble appears above the wizard: "Ready to train? E · click ·
   say 'yes'".
3. Battle screen runs stages 1–4 then the finale. A progress track shows d1–d4 + finale.
4. Victory → existing Zone 1 review.

### Stages (cumulative requirements)

| Stage | Board | Pass requires | Miss behaviour | Help shown |
|---|---|---|---|---|
| 1 Goal | one dummy | goal | vague spell fizzles | full example, e.g. "Hit the dummy with fire" |
| 2 Context | real dummy (shadow) + mirage (no shadow) | goal + context | spell hits the mirage | partial example (which one? name it by its shadow) |
| 3 Guardrails | dummy flanked by two lanterns; splash circle shrinks live as a guardrail is typed | goal + context + guardrail | splash cracks the lanterns; they are mended; retry | hint only ("say what to avoid") |
| 4 Verification | real dummy + mirage that look alike | all four | spell hits the mirage | none |
| Finale | imp + mirage imp + lantern | all four defeats the imp in one spell | a miss does no damage and the imp hits back (8 of 100 HP) | none before casting; feedback after |

From dummy 4 on, a spell aimed at the look-alike is a *checking* mistake, not a "which one"
mistake: asking the spell to check rescues it (the check finds the real one). Before dummy 4,
naming the wrong one is a "which one" mistake.

Coaching after a miss names the stage's missing habit (lesson order: goal → context →
guardrail → check), using the live AI tip when available, and is spoken.

### Builder's calls (made by the implementer, not decided in conversation)

- Keep the encounter id `z1_tutorial`; stages live inside it.
- Stage rules live in `shared/trainingGround.js` (pure, unit-tested); the arena calls it.
- The engine's encounter context for Zone 1 reports the current stage's required habits and
  hazards, so scoring and tips target the right habit.
- Legacy Zone 1 tutorial steps (Astral Ring, Fractured Spark, vague-imp, Protection Ring, holo
  twin) are bypassed and then removed once the new flow works.
- Remove auto-start on proximity and cast-to-engage in all zones; replace with the prompt.
- Battle coaching prefers the AI tip over the canned "missing X" line, and is spoken.
- New fixed Archmage lines get pre-recorded clips (offline-friendly) via the existing script.
- Fight prompts are drawn on the canvas above the wizard and are clickable there; a visually
  hidden button keeps them reachable for screen readers. Typed/spoken "yes" is handled before
  scoring, so it costs no API call.
- The aim reticle is hidden from dummy 2 on (it would point at the answer).
- `window.__spellweaver` exposes the engine in `npm run dev` only, for play-testing.
- Also in scope (agreed quick fixes): hide the Avatar Creator; make familiar colours clearly
  distinct (verify on screen).

## Testing

- Unit tests for stage judging (pass/miss per stage, cumulative rules, help level).
- Browser play-through in Simulator Mode and Live mode: intro, confirm prompt, each stage's
  pass and miss, finale, review. Iterate on what feels wrong.
