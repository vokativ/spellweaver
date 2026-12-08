# Zone 2 Redo: One Helper at a Time, Then Team Sync

Status: draft for approval · 2026-12-07

## Why

Zone 1 now teaches the four habits one at a time, then combines them. The player liked that a lot.
Zone 2 throws everything at once: all three helpers circle the wizard from the start, every dojo
fight has several enemies, and the helpers are set up in a separate Shrine screen. The player
doesn't learn what each helper does or why they need to work together.

Zone 2 should feel like Zone 1: introduce one helper per lesson, keep each board small, fade help,
and end with the whole team working together.

The real-world lesson is delegation. Give each AI helper one clear job, then give the team shared
rules so they don't get in each other's way. A swarm needs its own guardrails.

## Goals

- Three lessons, each adding one helper (cumulative): Scout, then Ward, then Critic plus team sync.
- The player directs helpers in the spell itself. Example: "Scout, find the imp with a shadow.
  Ward, protect the lantern. Hit it with fire."
- A chemistry display, inspired by FIFA Ultimate Team, shows how well the helpers fit together.
  Each helper is a card, and links between cards show green, amber or red.
- Lesson 3 teaches shared memory as a guardrail for the swarm: share what you find, one job each,
  stay out of each other's way. Without it, the helpers bump into each other ("too many cooks").
- A ~10-second recall of the four habits when Zone 2 starts.
- In fights, the helpers hover and drift near their spot so they look alive. They move to act.
- It works in Simulator Mode (no key) with the same rules.

## Non-goals

- Redesigning Zone 3 (Moonlit Arena) or the Hydra. That comes next and depends on this.
- Removing the Shrine code. It is only taken out of the Zone 2 flow.
- New art for the helpers beyond the cards, links and hover motion.

## Anti-goals (a failure even if it works)

- More than one new idea per lesson.
- Busy boards. No lesson starts with more than two enemies plus one fragile object.
- A chemistry display that needs reading a manual. Green, amber and red, with one-line reasons.
- Punishing a good spell because of exact wording. As in Zone 1, requirements are minimums, and
  plain descriptions ("the purple one", "the one with a shadow") count.

## The lessons

All three happen in the dojo. Each lesson is one confirmed fight (E, a click or "yes"), with
internal stages like Zone 1's training ground.

| Lesson | Helpers | Board | What the player learns | Help |
|---|---|---|---|---|
| 2.1 Scout | Scout | real imp (shadow) + mirage imp | Give the Scout context, and it marks the real one; your strike follows the mark. "Find the imp with a shadow." | full example chip |
| 2.2 Ward | Scout, Ward | imp that shoots at you + a fragile lantern | Give the Ward a guardrail: protect the lantern or you. The Scout still needs its job. | partial example |
| 2.3 Team | Scout, Ward, Critic | look-alike twins (the fake twin isn't an enemy) + lantern + attacking imp | The Critic checks before the strike. Then a team rule (shared memory): one job each, share findings, don't get in each other's way. Without it, two helpers chase the same target and the Ward blocks the Scout. | stage A: hint; stage B (finale): none |

Lesson 2.3 has two stages:
- **A, Critic:** add the Critic's check.
- **B, Sync finale:** the same board plus a second wave. Without a team rule, the helpers collide
  and the chemistry links go red. With the team rule and all jobs clear, chemistry is full and the
  team does a combined golden strike.

In exploration, only the helpers learned so far follow the wizard. The Scout joins after the recall,
the Ward after 2.1, and the Critic after 2.2.

## Directing helpers in the spell

One spell. Each helper is addressed by name: "Scout, …", "Ward: …", "Critic …". "Team, …",
"everyone, …" and "all of you, …" address the whole team. Anything else is the wizard's own action
(the strike).

Each helper's part is judged on its own habit:
- **Scout:** context. It must say which target, or how to tell (shadow, colour, position).
- **Ward:** guardrail. It must say what to protect or avoid.
- **Critic:** verification. It must ask for a check before the strike.
- **Wizard's part:** goal. It must say what to do.

Local, deterministic parsing decides who got which instruction. Splitting the spell by helper names
is a text rule, so it must not depend on the API. The existing habit scoring (live decisions API,
or local analyzer in Simulator Mode) judges each part.

A helper the player doesn't address idles (at full help, a chip shows how to address it). A helper
given the wrong kind of job misbehaves as it does today: a Scout without context chases a butterfly,
a Ward without a guardrail shields the wrong way, a Critic without a check stamps anything.

## Chemistry (FUT-inspired)

Cards sit bottom-left, one per active helper, in the helper's role colour, with portrait and name.
Each card shows:
- its job as the player gave it (short),
- a chemistry rating of 0–3 dots.

Links join the cards: a line for Scout–Ward in lesson 2.2, and a triangle in 2.3. Link colour:
- **green:** both helpers have a clear job and the jobs fit (same target, no overlap).
- **amber:** one helper has no clear job, or the jobs overlap (two helpers told to do the same thing).
- **red:** the jobs contradict, e.g. the Scout marks the top imp and the Critic checks the bottom one,
  or the Ward is told to block the path the Scout needs.

Card dots = 1 if its own job is clear, +1 for each green link (capped at 3). Team chemistry is the
sum. It is shown as "Team chemistry 7/9".

The team rule (shared memory) matters in 2.3B. Without it, the best link colour is amber ("they don't
share what they find"). With it, links can go green. Full team chemistry triggers the combined strike.

Each link shows a one-line reason on hover/focus, and the coach line names the weakest link.

## Recall at the start of Zone 2

On entering Zone 2 for the first time, a short panel in the same style as the Zone 1 narration lights
the four gems in turn with one-word labels (What, Which, Avoid, Check). It ends with: "Your helpers
each own one of these. Let's meet the Scout." It is skippable with a click or E.

## Helpers in battle

Each active helper hovers near its anchor: a small figure-eight drift plus a bob, in its role-colour
halo. When it acts, it flies to its target and back. With reduced motion, it holds still at its
anchor. This replaces the fixed positions they have today.

## Real-world lesson cards

The victory card (from the Zone 1 work) shows, per lesson:
- 2.1: "Point AI to the exact thing it needs."
- 2.2: "Tell each AI what it must not touch."
- 2.3: "Give each AI one job and shared rules, so they don't trip over each other."

Colour coding is as in Zone 1.

## What stays the same

- Fight start confirmation, spoken coaching, Simulator Mode, scoring APIs.
- Zone 3 and 4 encounters keep their current swarm setup (the Shrine config) until their own
  redesign. The new lessons write the dojoTrained flags those zones already read.

## Decisions (my calls; check these)

- **Scoring cost stays the same.** There is still one live API call per spell, on the whole spell,
  for the tip and the overall habit scores. There is no server change. Splitting the spell by helper
  and judging each part happen locally, using the same analyzer Simulator Mode uses, as Zone 1's
  training judge does. Live and Simulator Mode follow the same rules.
- **Links are judged locally.** Each part is resolved to a board target the same way Zone 1 does it:
  slot words, looks (shadow, colour) or "the one the Scout found". Two parts aimed at different
  targets make a red link. "Block", "wall" or "stand in front" aimed at the Scout's target lane makes
  a red Ward–Scout link.
- **Passing a stage** needs every active helper's job to be clear and no red link. An amber link is
  a miss with a coach line naming it, because the lesson is that every helper needs a clear job.
  In 2.3B, full chemistry is required, and the golden combined strike is the winning blow.
- **The team rule** is any "Team / everyone / all of you" part that asks them to share findings, keep
  to one job each, or stay out of each other's way. Any one of those counts, in plain words. Once
  given, it stays in shared memory for the rest of the fight, including the second wave. That
  carry-over is what shared memory means.
- **Zones 3 and 4** keep the preset helper setup for now. The Zone 3 redesign decides what they
  should use.
- **Progress:** 2.1 sets Scout trained, 2.2 Ward, and 2.3B Critic, which completes the dojo. Saves
  that already have the old dojo flags count the dojo as complete. Jumping to Zone 2 from the top
  bar resets the lessons for a replay.

## Approaches considered

1. **Per-helper instructions in the spell, with chemistry links (chosen).** It keeps everything in
   one place (the spell), it's the same skill as prompting real AI agents, and the links make team
   fit visible.
2. **Keep the Shrine screen for helper setup and only split the fights.** Less work, but helper setup
   stays in a menu, away from the fight, and the "sync" idea stays invisible.
3. **A fourth "conductor" helper for sync.** It adds a character but turns a team habit into one more
   job. Shared rules belong to the whole team, which is the point of the lesson.

## Left to the builder

- Exact board positions, HP values, timings and wording of coach lines.
- The parser's synonym list for helper names and team words.
- Card visuals, within the rules above.
- How the existing `too_many_cooks` misbehaviour is reused for collisions.

## Revision (play-test 3, 2026-12-07)

Play-testing with a young child showed three problems: each lesson mixed teaching and fighting;
the Scout forgot its instruction on the next cast, so a second helper arriving was confusing; and
the tips talked about shadows, which players don't notice.

Decisions, made by the user:

- **Meet → Teach → Fight.** Each lesson has three steps:
  - **Meet:** a card introduces the helper by name and job; the player continues with click, E or
    "continue".
  - **Teach:** a practice board with no attacks. The player writes the helper's instruction once.
    The helper tries it, the player sees whether it worked, and a working instruction is
    **saved** on the helper's card.
  - **Fight:** the player casts only their own spell, and helpers follow their saved jobs.
  - In the Critic lesson, the team rule gets its own meet step (a bump demo) and teach step,
    then the finale fight.
- Saved jobs carry into later lessons. Naming a helper in a fight re-teaches it.
- A helper follows the wizard in the dojo only after its lesson is finished.
- **Lucky guess (Zone 1, look-alikes and finale):** naming the right one without asking to check
  lands the spell, but the step isn't passed; the coach explains it was luck. A passing check is
  shown on screen: the fake turns see-through and is stamped before the spell flies.

My calls:

- Targets are described by what is on screen: solid / purple / straw versus see-through / blue /
  ghostly (`shared/targetLooks.js`). "Shadow" is still accepted, but no tip uses it.
- The fight boards swap the real imp's position from the teach board, so a saved job that
  describes the imp works and one that only names a position doesn't (the teach step warns
  about this).
- The intro narration waits for each voice line to finish before moving on.
- Fixed voice lines are read from the shared modules by `scripts/generate-wizard-voices.mjs`.
  Files are named by a hash of the text, so only changed lines are re-recorded, and unused
  files are deleted.
