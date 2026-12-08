# Spellweaver — YouTube Walkthrough Script & Production Guide

**Target Runtime:** 6:30–7:45 (plus optional 60-second API Key bonus chapter)  
**Primary Audience:** People who teach or roll out AI to others (HR, L&D managers, executives, teachers) **and** self-learners who want AI habits that actually stick.  
**Tone:** Crisp, warm, Hemingway-style spoken English. Short sentences. Show, don't lecture. Every `[TYPE / SPEAK THIS]` cue matches the live game's exact encounter names, targets, and starter cards.

---

## 1. YouTube Packaging (Copy-Paste Ready)

### Title Options (Pick 1 — Ranked for CTR)
1. **Stop Teaching AI Buttons. Teach These 4 Habits in 20 Minutes (Free Browser Game)** *(Best overall — hits HR, teachers, and self-learners)*
2. **I Replaced a 3-Hour AI Workshop with a 20-Minute RPG (Open Source & Free)** *(Strongest curiosity hook for L&D, executives, and builders)*
3. **Learn Prompting & Multi-Agent AI in 20 Minutes — No Code, No Login, $0** *(Best search-friendly title for self-learners and educators)*

### Thumbnail Concept
- **Visual:** Split-screen screenshot of Stage 1 (`./screenshots/youtube/yt-02-z1-meadow.png`) or Stage 4 Hydra (`./screenshots/youtube/yt-06-z4-hydra.png`) on the right, with a clean dark-emerald gradient on the left.
- **Foreground Callout:** Circle the real target's **dark ground shadow** with a bright gold arrow, and point a red dashed arrow at the floating **shadowless Mirage** (`FAKE`).
- **Text Overlay (3 words max, bold sans-serif):** `TEACH AI IN 20 MIN` (or `4 AI HABITS`).
- **Rule:** Keep the presenter's face small or omit it—the colorful RPG battle arena + ground shadow visual contrast does the heavy lifting in a feed full of gray ChatGPT screenshots.

### Pinned Comment (Copy-Paste Ready)
> Run Spellweaver yourself — it's free, open source, and runs locally in ~2 minutes (no API key needed): https://github.com/vokativ/spellweaver
>
> Want to pilot this with your company or classroom? Grab the 3-minute guides, cost estimator, and 1-click IT email here: https://vokativ.github.io/spellweaver/
>
> Which of the 4 habits (Goal, Context, Guardrails, Verification) do you see people skip most at work? Drop it below!

### Ready-to-Paste YouTube Description
```text
Most AI workshops fail because they teach people which buttons to click in today's software. Six months later, the menu moves and the slide deck is obsolete.

Spellweaver is a free, open-source 20-minute browser RPG that teaches four universal AI habits—Clear Goal, Context Pointing, Constraints & Guardrails, and Verification—plus multi-agent teamwork. It works for executives, HR teams, classrooms, and self-learners, and transfers straight to Gemini, Copilot, ChatGPT, and Claude.

🎮 LINKS
• Run It Locally in ~2 Minutes (Open-Source GitHub Repo): https://github.com/vokativ/spellweaver
• Guides for Executives, HR, Teachers & IT: https://vokativ.github.io/spellweaver/
• Setup Guide (macOS / Windows / Linux): https://vokativ.github.io/spellweaver/setup-guide.html

🔑 OPTIONAL: FREE GEMINI API KEY (LIVE AI MODE)
Spellweaver runs 100% free offline in Simulator Mode ($0 API spend). If you want live Gemini coaching, grab a free API key in 60 seconds:
• Google AI Studio API Keys: https://aistudio.google.com/apikey
• Official Google AI Studio Quickstart Docs: https://aistudio.google.com/docs/get-started

⏱️ CHAPTERS
0:00 Why Tool-Specific AI Workshops Fail
0:45 Stage 1: Observatory Meadow (Vague vs. Clear Prompts & Shadows)
2:00 Stage 2: Summoning Circle (Delegating Roles to AI Agents)
3:15 Stage 3: Ancient Ruins (Guardrails, Crystal Lantern & Test Swarm)
4:45 Stage 4: Hallucination Hydra Boss (All 4 Habits + Resonance Finisher)
5:45 Who This Is For & How to Run It for $0
6:45 Bonus: Get a Free Gemini API Key in 60 Seconds

#AILiteracy #PromptEngineering #MultiAgentAI #GeminiAPI #CorporateTraining #EdTech #OpenSource
```

---

## 2. Pre-Recording Checklist (2 Minutes)

- **Local Game:** Run `npm install`, then `npm run dev` in the repo and open `http://localhost:5173` (voice casting needs `localhost` or HTTPS).
- **Browser Window:** Open `http://localhost:5173` at **1920×1080** (or 1280×720) in Chrome or Edge. Hide your bookmarks bar.
- **Audio Hygiene:** Click the music/mute toggles in the top HUD bar if you are recording a separate mic track, or leave game SFX low (~20%) so the ascending Habit Gem chimes still cut through cleanly.
- **Emergency Shortcut:** If a fight takes too long or you want to jump straight to the next chapter, use the **Zone Jump tabs** in the top bar (`Z1 Trial`, `Z2 Circle`, `Z3 Arena`, `Z4 Boss`).
- **Voice vs. Typing:** Speaking spells via `[SPACE]` looks great on camera, **but** if your mic mishears a word, just type or click one of the 3 **Quick Spell Cards** in Row 1 of the bottom dock. Never waste 20 seconds re-recording a voice typo.
- **Privacy Check (for Bonus Chapter):** If you record `aistudio.google.com/apikey` live, **blur or delete the generated API key** before publishing! Never leave an active key visible on screen.

---

## 3. Beat-by-Beat Script

---

### `0:00` — Hook & The Problem (0:00–0:45)

> **[SCREENSHOT / B-ROLL]:** Open on `./screenshots/youtube/yt-01-onboarding.png` (Spellweaver title/onboarding screen), then cut briefly to the presenter or a quick pan over the sunlit meadow.

**[SPEAK]:**
Most AI training fails before the workshop even ends.

Why? Because it teaches people where to click. Slide three shows a menu in ChatGPT. Slide seven shows a button in Copilot. Six months later, the menu moves, the model updates, and nobody remembers a thing.

Good AI work is not about memorizing buttons. It is about four human habits:
1. State a **Clear Goal**.
2. Point to real **Context**.
3. Set **Guardrails** so nothing breaks.
4. **Verify** the answer before you trust it.

Whether you train a 500-person company, teach a classroom, or just want to get sharper with AI yourself, those four habits work everywhere.

This is **Spellweaver**. It is a free, open-source 20-minute browser game. No login. No install. And in the next six minutes, I'll play through all four stages live so you can see why visual cause-and-effect beats a three-hour slide deck.

---

### `0:45` — Stage 1: Observatory Meadow (0:45–2:00)

- **Encounter:** `Observatory Meadow — Spellcraft Basics`
- **Targets on screen:** `Straw Dummy` (`middle` slot, dark ground shadow, Fire weakness) and `Mirage Dummy` (`bottom` slot, floating, **no shadow**)
- **Starter Cards in Row 1:** `Frost bolt middle dummy` · `Check shadow on bottom dummy` · `Fire bolt middle dummy, verify shadow`

> **[SCREENSHOT / B-ROLL]:** `./screenshots/youtube/yt-02-z1-meadow.png` — Zoom briefly on the ground shadows beneath `Straw Dummy` vs. the floating `Mirage Dummy`, then highlight the 4 Habit Gems (`◆ GOAL`, `● CONTEXT`, `⬡ RULES`, `▲ CHECK`) in the bottom dock.

**[SPEAK]:**
Here is Stage 1: **Observatory Meadow**. Notice two things right away. First, it is turn-based. There is no countdown timer, so nobody panics. Second, look at the ground.

The **Straw Dummy** in the middle casts a dark shadow. The **Mirage Dummy** at the bottom floats with no shadow at all. That is an AI hallucination—confident on the surface, fake underneath.

Watch what happens when I give AI a lazy, vague prompt—the kind we all type when we are in a hurry.

**[TYPE / SPEAK THIS — Vague Contrast]:**
> `Do magic!`

**[SPEAK]:**
Look at the bottom bar. Almost none of the four Habit Gems lit up. When I cast it, the spell fizzles. No lecture, no red error wall—you just *feel* why vague instructions waste time.

Now watch the four gems—**Goal**, **Context**, **Rules**, and **Check**—light up in real time as I type a clear instruction.

**[TYPE / SPEAK THIS — Clear Prompt (or click Card 3)]:**
> `Fire bolt middle dummy, verify shadow`

**[SPEAK]:**
Boom. **Goal**: Fire bolt. **Context**: middle dummy. **Verification**: verify shadow. The real dummy takes a clean hit, the Mirage pops, and at the end of the stage, Spellweaver connects the mechanic straight to daily work: *state your goal, name your target, and verify AI claims.*

> **Presenter Tip ("Do NOT get stuck here"):** You only need one vague cast and one clean cast to land the point. If the Straw Dummy still has a sliver of HP, click Card 3 (`Fire bolt middle dummy, verify shadow`) once more to finish the fight cleanly and move on.

---

### `2:00` — Stage 2: Summoning Circle (2:00–3:15)

- **Encounters:**
  1. `Summoning Circle — Scout Sprite` (`Armored Dummy` in `top` slot, Spark weakness; `Holo Decoy` in `bottom` slot)
  2. `Summoning Circle — Ward Golem` (`Bubble Launcher` in `front` slot, telegraphs `🫧 14`)
  3. `Summoning Circle — Critic Wisp` (`Glitch Imp` in `top` slot, telegraphs `⚔ 12`; `Mirage Imp` in `bottom` slot)
- **Starter Cards to show:**
  - Scout: `Spark bolt top dummy core`
  - Ward: `Safe protection ring that moves with me`
  - Critic: `Verify shadow on bottom, strike top imp`

> **[SCREENSHOT / B-ROLL]:** `./screenshots/youtube/yt-03-z2-dojo.png` — Show the Summoning Circle with the active Familiar orbiting beside the hero and its role tag (`Scout • Spot`, `Ward • Shield`, `Critic • Check`).

**[SPEAK]:**
Once people learn basic prompting, they hit the next wall: they dump a massive, 10-step job into one single AI prompt and wonder why the output gets messy.

Stage 2—the **Summoning Circle**—fixes that. It introduces **multi-agent teamwork** in plain English. Instead of doing everything yourself, you train three specialized helpers, one drill at a time:

- First, **Scout Sprite** — *Context*. Give Scout clear context, and Scout locks onto the real **Armored Dummy** at the top instead of chasing decoys.

**[TYPE / SPEAK THIS — Drill 1 (Scout)]:**
> `Spark bolt top dummy core`

**[SPEAK]:**
- Second, **Ward Golem** — *Guardrails*. Ward shields the front lane against the **Bubble Launcher** so incoming damage never lands.

**[TYPE / SPEAK THIS — Drill 2 (Ward)]:**
> `Safe protection ring that moves with me`

**[SPEAK]:**
- Third, **Critic Wisp** — *Verification*. Critic fact-checks the shadowless **Mirage Imp** at the bottom before you commit your spell to the real **Glitch Imp** at the top.

**[TYPE / SPEAK THIS — Drill 3 (Critic)]:**
> `Verify shadow on bottom, strike top imp`

**[SPEAK]:**
That is the exact mental model behind modern multi-agent AI workflows: **Scout** gathers the right files, **Ward** enforces the rules, and **Critic** checks the facts. A ten-year-old gets it in two minutes. An executive gets it in two minutes.

> **Presenter Tip ("Do NOT get stuck here"):** Keep Stage 2 moving briskly—show one full cast in Drill 1 (Scout), then either jump-cut through Drills 2 and 3 or narrate over quick B-roll so you don't spend three minutes on Dojo drills.

---

### `3:15` — Stage 3: Ancient Ruins — Protective Rings & Swarm Lab (3:15–4:45)

- **Encounter 3A:** `Ancient Ruins — Protective Ring Trial` (`Volley Imp A` in `top`, `Volley Imp B` in `bottom`, each telegraphing `⚔ 18`)
  - Starter Card: `Safe protection ring that moves with me`
- **Encounter 3B:** `Ancient Ruins — Swarm Lab` (`Real Imp` in `top`, `Mirage Decoy` in `bottom`, fragile allied **`Crystal Lantern`** in `front`/center lane with `🛡 Ally`)
  - Starter Card: `Strike only top imp, avoid lantern, verify shadow`
  - **Key UI Button:** Glowing emerald **`Test Swarm`** button on the right side of Row 1!

> **[SCREENSHOT / B-ROLL]:** Cut from `./screenshots/youtube/yt-04-z3-ring.png` (Protective Ring Trial) to `./screenshots/youtube/yt-05-z3-swarm-lab.png` (Swarm Lab showing the Crystal Lantern in the center lane and the emerald `Test Swarm` button).

**[SPEAK]:**
Stage 3—the **Ancient Ruins**—is my favorite part of the game, because it teaches **guardrails** visually.

First, in the **Protective Ring Trial**, two Volley Imps aim heavy attacks at you. If you just type *"fire ring"*, the ring traps you and burns you—classic monkey's-paw AI. You have to add an explicit guardrail.

**[TYPE / SPEAK THIS — Ring Trial]:**
> `Safe protection ring that moves with me`

**[SPEAK]:**
Now the ring follows you, blocks the volley, and reflects it back.

Then you enter the **Swarm Lab**. Look at the center lane: a fragile, allied **Crystal Lantern**. Think of that lantern as your company's pricing sheet, customer database, or compliance policy. You must defeat the **Real Imp** at the top, pop the **Mirage Decoy** at the bottom, and **never** splash the lantern.

Even better—look at this glowing green button in the command dock: **`Test Swarm`**. Let's click it live.

**[ACTION ON CAMERA]:** Click **`Test Swarm`** in Row 1 of the bottom dock.

**[SPEAK]:**
Watch the handoff happen in real time without risking a single point of health: **Scout** spots the real imp, **Critic** pops the decoy, and **Ward** shields the lane. Testing a workflow in a sandbox *before* running it on live data—that is a habit every team needs.

Now let's finish the room with a scoped guardrail spell.

**[TYPE / SPEAK THIS — Swarm Lab]:**
> `Strike only top imp, avoid lantern, verify shadow`

**[SPEAK]:**
Clean hit. Lantern untouched. And if a learner *does* accidentally shatter the lantern? There is no harsh "Game Over" screen—just a calm **Time Rewind** with one short hint so they fix the rule and try again.

> **Presenter Tip ("Do NOT get stuck here"):** Do not skip clicking **`Test Swarm`**—it is the single best visual payoff for HR/L&D viewers watching multi-agent handoffs. If you accidentally splash the Crystal Lantern during recording, keep it in! Showing the calm **Time Rewind** proves safe-sandbox failure better than talking about it.

---

### `4:45` — Stage 4: Hallucination Hydra Boss (4:45–5:45)

- **Encounter:** `Highland Temple — The Hallucination Hydra`
- **Targets on screen:** 3 Hydra heads — `Crown Viper`, `Visor Drake`, `Collar Serpent`. Only **one** casts a dark ground shadow (real head, telegraphs `🔥 24`); the other two are Mirages (`🌀 Shuffle`).
- **Key Mechanic:** Heads **only** shuffle during `Foe Turn`—never while you are thinking. When Scout, Critic, and Ward sync, the command dock glows gold for the **Swarm Resonance** finisher.
- **Starter Cards in Row 1:** `Verify shadow, strike real head, avoid mirages` · `Safe protection ring that moves with me` · `Frost bolt verified real head, skip mirages`

> **[SCREENSHOT / B-ROLL]:** `./screenshots/youtube/yt-06-z4-hydra.png` — Show the articulated 3-headed Hydra, the dark ground shadow under the real head, and the golden Resonance border on the command dock.

**[SPEAK]:**
Finally, Stage 4: **Highland Temple — The Hallucination Hydra**.

Three heads: **Crown Viper**, **Visor Drake**, and **Collar Serpent**. Two are convincing illusions. Only one casts a real shadow. And notice the calm design: the heads *only* shuffle during the enemy turn—never while you are thinking.

Here, all four habits and all three Familiars come together. Watch **Scout** and **Critic** expose the shadowed head, while **Ward** holds the line. When the dock glows gold, we trigger the **Swarm Resonance** finisher.

**[TYPE / SPEAK THIS — Boss Cast (or click Card 1 / Card 3)]:**
> `Verify shadow, strike real head, avoid mirages`

**[SPEAK]:**
And when the Hydra is tamed, you don't just get a "You Win" screen. You get two things you can actually use tomorrow:
1. A downloadable **Wizard Mastery Badge** (a clean PNG learners can share with their team or teacher).
2. A **4-Habit AI Cheatsheet** that translates every stage side-by-side into real prompts for Gemini, Copilot, ChatGPT, and Claude.

> **Presenter Tip ("Do NOT get stuck here"):** The Hydra has 240 HP and usually takes 2–3 casts. Record the first cast and the golden Resonance finisher, and speed-ramp or jump-cut the middle turn if needed so pacing stays snappy.

---

### `5:45` — Who This Is For & How to Run It Free (5:45–6:45)

> **[SCREENSHOT / B-ROLL]:** Switch browser tab to the GitHub Pages documentation hub (`https://vokativ.github.io/spellweaver/`), scroll briefly through **For Executives**, **For HR & Training** (highlighting the 25 / 100 / 500-employee cost estimator and the **1-click copy-paste email to IT**), and **For Teachers**.

**[SPEAK]:**
So who is Spellweaver actually built for—and what does it cost?

- **For HR, L&D, and Executives:** A 20-minute run fits inside a single lunch-and-learn. On the documentation site linked below, there is a 3-minute executive brief, an interactive **25 / 100 / 500-employee cost estimator**, and a **1-click copy-paste email to IT** so you can launch a pilot this week.
- **For Teachers & Classrooms:** Zero student logins, zero personal data stored, and a **Silent Mode** with captions always on—so a full room of students can play on keyboards with headphones off.
- **For Self-Learners:** Grab the GitHub link in the description, run it locally in about two minutes, and play through once. You will feel the four habits kick in the very next time you open Gemini or ChatGPT.

And the cost? By default, Spellweaver runs in **Zero-Cost Simulator Mode**—**$0** in API fees, zero data leaving your network, and every stage works locally. If you want to self-host it for your organization, it is open source on GitHub and deploys scale-to-zero on Google Cloud Run for a couple dollars a month.

If you *also* want live Gemini Flash coaching and custom feedback, stay for the next 60 seconds—I'll show you how to grab a free Gemini API key in three clicks. Otherwise, grab the GitHub link below, run it locally in about two minutes, and try Stage 1 yourself.

---

### `6:45` — Bonus Chapter (Optional): Get a Free Gemini API Key in 60 Seconds (6:45–7:45)

> **Presenter Option:** You can either record this 60-second click-by-click walkthrough live, **or** skip recording it and point viewers to the verified official Google links in the description:
> - **Direct API Keys Page:** [https://aistudio.google.com/apikey](https://aistudio.google.com/apikey)
> - **Official Google AI Studio Quickstart Docs:** [https://aistudio.google.com/docs/get-started](https://aistudio.google.com/docs/get-started)

> **[SCREENSHOT / B-ROLL]:** Screen-record a clean browser tab opening `https://aistudio.google.com/apikey` (blur the key string before exporting!).

**[SPEAK]:**
Want to turn on Live Gemini Mode? Here is how to get a free Gemini API key from Google AI Studio in under a minute.

1. Open **`aistudio.google.com/apikey`**—the direct link is in the description—and sign in with your Google account.
2. Click the blue **Create API key** button. If this is your first time, Google AI Studio automatically sets up a project for you—no credit card required for the free tier.
3. Click **Copy** next to your new key. *(Treat it like a password—never post it in a public video or GitHub repo.)*
4. Switch back to Spellweaver, click the **Settings** gear icon in the top-right bar, open **BYOK** (*Bring Your Own Key*), paste your key, and save. *(Or put it in `.env` as `GEMINI_API_KEY=...`. The pasted key is sent to whichever server hosts the game, so only paste it into a copy you or someone you trust runs—your own machine is safest.)*

You will see the top badge flip from **Sim** to **Live**. That's it—you now have live Gemini Flash spell evaluation and personalized plain-English coaching at the end of every stage.

Links to the setup guide, the HR and teacher guides, the GitHub repo, and Google AI Studio are all right below. Thanks for watching—go tame the Hydra.

---

## 4. Visual Asset Reference (B-Roll & Cutaways)

| Timestamp | Asset Path | What It Shows |
| :--- | :--- | :--- |
| `0:00` | `./screenshots/youtube/yt-01-onboarding.png` | Title / onboarding entry screen & welcoming meadow tone |
| `0:45` | `./screenshots/youtube/yt-02-z1-meadow.png` | Stage 1 Observatory Meadow (`Straw Dummy` shadow vs. floating `Mirage Dummy` + 4 live Habit Gems) |
| `2:00` | `./screenshots/youtube/yt-03-z2-dojo.png` | Stage 2 Summoning Circle (`Scout`, `Ward`, `Critic` role delegation drills) |
| `3:15` | `./screenshots/youtube/yt-04-z3-ring.png` | Stage 3A Protective Ring Trial (`Volley Imp A/B` + `"moves with me"` guardrail) |
| `3:45` | `./screenshots/youtube/yt-05-z3-swarm-lab.png` | Stage 3B Swarm Lab (`Crystal Lantern` ally in center lane + glowing emerald `Test Swarm` button) |
| `4:45` | `./screenshots/youtube/yt-06-z4-hydra.png` | Stage 4 Hallucination Hydra Boss (3 heads, shadowed real head, golden Resonance finisher) |
