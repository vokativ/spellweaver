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
- **Visual:** Split-screen screenshot of Stage 1 (`./screenshots/youtube/yt-02-z1-cast.png`) or Stage 4 Hydra (`./screenshots/youtube/yt-06-z4-hydra.png`) on the right, with a clean dark-emerald gradient on the left.
- **Foreground Callout:** Circle the solid real target with a bright gold arrow, and point a red dashed arrow at the see-through **Mirage** (`FAKE`).
- **Text Overlay (3 words max, bold sans-serif):** `TEACH AI IN 20 MIN` (or `4 AI HABITS`).
- **Rule:** Keep the presenter's face small or omit it—the colorful RPG battle arena + real-vs-mirage visual contrast does the heavy lifting in a feed full of gray ChatGPT screenshots.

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
0:45 Stage 1: Observatory Meadow (Training Ground: One Habit per Dummy)
2:00 Stage 2: Summoning Circle (Teaching AI Helpers Their Jobs)
3:15 Stage 3: Garden Ruins (Protection Ring & Swarm Trial)
4:45 Stage 4: Hallucination Hydra Boss (Find the Real Head)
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

- **Encounter:** `Observatory Meadow — Training Ground` (5 training dummies, one habit at a time, no timer)
- **Lesson order:** `Dummy 1 · Say WHAT you want` → `Dummy 2 · Say WHICH one` (solid dummy vs. see-through mirage) → `Dummy 3 · Say what to AVOID` (glass lanterns) → `Dummy 4 · Ask it to CHECK` (identical twins) → `Finale · Everything together` (a real imp that bites back)
- **Starter Card on Dummy 1:** `Hit the dummy with fire` (Dummy 2 shows a fill-in-the-blank card; after that, no cards)

> **[SCREENSHOT / B-ROLL]:** `./screenshots/youtube/yt-02-z1-cast.png` — Zoom briefly on the solid dummy vs. the see-through, flickering mirage, then highlight the 4 Habit Gems (`◆ GOAL`, `● CONTEXT`, `⬡ RULES`, `▲ CHECK`) in the bottom dock.

**[SPEAK]:**
Here is Stage 1: the **Training Ground** in the Observatory Meadow. The Archmage names the four habits, then you walk over to the dummy. Notice two things right away. First, it is turn-based. There is no countdown timer, so nobody panics. Second, it teaches one habit at a time—five dummies, each one adding a habit.

Watch what happens when I give AI a lazy, vague prompt—the kind we all type when we are in a hurry.

**[TYPE / SPEAK THIS — Vague Contrast]:**
> `Do magic!`

**[SPEAK]:**
Look at the bottom bar. None of the four Habit Gems lit up. When I cast it, the spell fizzles, and the Archmage says: *the spell didn't know what to do.* No lecture, no red error wall—you just *feel* why vague instructions waste time.

Now watch the gems light up in real time as I say what I want.

**[TYPE / SPEAK THIS — Dummy 1 (or click the card)]:**
> `Hit the dummy with fire`

**[SPEAK]:**
Clean hit. Next dummy: two targets, and one is a see-through mirage. That is an AI hallucination—confident on the surface, fake underneath. Say *which* one—*hit the solid dummy with fire*—and the spell finds it. Then come glass lanterns that crack if the spell splashes, and finally identical twins you can't tell apart by looking. By Dummy 4, one spell carries all four habits:

**[TYPE / SPEAK THIS — Dummy 4]:**
> `Check which dummy is real first, then hit it with fire and don't touch the lanterns`

**[SPEAK]:**
**Goal**: hit it with fire. **Context**: the real dummy. **Guardrail**: don't touch the lanterns. **Check**: which one is real first. And if you pick the right twin without checking? The game tells you it was luck, not skill.

> **Presenter Tip ("Do NOT get stuck here"):** You only need the vague cast, Dummy 1, and the Dummy 4 spell to land the point. Jump-cut Dummies 2, 3 and the Finale, or use the `Z2 Circle` tab to move on.

---

### `2:00` — Stage 2: Summoning Circle (2:00–3:15)

- **No walking:** after the **Chapter 2 scroll**, the lessons start immediately as battles, back to back.
- **Encounters:**
  1. `Summoning Circle — Meet the Scout` (says **WHICH one**: a solid purple imp vs. a see-through mirage)
  2. `Summoning Circle — Meet the Ward` (what to **AVOID** / protect: an imp throws bubbles at a glass lantern)
  3. `Summoning Circle — Meet the Critic` (**CHECK**: twin imps that look exactly the same), then the **Team Sync** finale
- **Each lesson:** meet the helper → teach it its job in one spell → fight with it. The helper remembers its job, so later you only cast your own spell.
- **Team Chemistry cards** show how well the helpers' jobs fit together while you type.

> **[SCREENSHOT / B-ROLL]:** `./screenshots/youtube/yt-03-z2-dojo.png` — Show a Summoning Circle lesson battle with a helper beside the hero.

**[SPEAK]:**
Once people learn basic prompting, they hit the next wall: they dump a massive, 10-step job into one single AI prompt and wonder why the output gets messy.

Stage 2—the **Summoning Circle**—fixes that. It introduces **multi-agent teamwork** in plain English. Instead of doing everything yourself, you teach three helpers, one battle at a time. You type each helper's job *once*, and it remembers—just like custom instructions for an AI agent.

- First, the **Scout** — it finds the *right* target. Two imps: one solid purple, one see-through.

**[TYPE / SPEAK THIS — Teach the Scout]:**
> `Find the solid purple imp, not the see-through one`

**[SPEAK]:**
Its job is saved. In the fight, I don't repeat it. I just say *hit it with fire*, and the Scout finds the real imp by itself.

- Second, the **Ward** — it *protects* what matters. That imp throws bubbles at a glass lantern.

**[TYPE / SPEAK THIS — Teach the Ward]:**
> `Protect the lantern`

**[SPEAK]:**
- Third, the **Critic** — it *checks* before you strike. These twin imps look exactly the same. Nobody can tell by looking.

**[TYPE / SPEAK THIS — Teach the Critic]:**
> `Check which imp is real before we strike`

**[SPEAK]:**
Then the twist: three helpers with no plan all rush the same imp and bump into each other. A team needs one rule everyone follows.

**[TYPE / SPEAK THIS — Team Rule]:**
> `Take turns and share what you find`

**[SPEAK]:**
Now they take turns: find, check, protect. That is the exact mental model behind modern multi-agent AI workflows: **Scout** gathers the right files, **Ward** enforces the rules, **Critic** checks the facts, and a shared rule keeps them from tripping over each other. A ten-year-old gets it in two minutes. An executive gets it in two minutes.

> **Presenter Tip ("Do NOT get stuck here"):** Keep Stage 2 moving briskly—show the Scout lesson in full (teach, then fight with just *hit it with fire*), then jump-cut through the Ward and Critic lessons and land on the Team Sync finale.

---

### `3:15` — Stage 3: Garden Ruins — Ring Trial & Swarm Trial (3:15–4:45)

- **No "start" button:** imps roam the ruins as a pack. Bump into the pack to start each trial.
- **Encounter 3A:** `Garden Ruins — Protective Ring Trial` (`Volley Imp A` and `Volley Imp B` aim a heavy volley at you)
  - Starter Card: `Safe protection ring that moves with me`
- **Encounter 3B:** `Garden Ruins — Swarm Trial` (a second roaming pack, with see-through decoys, and a fragile **`Glass Lantern`**)
  - Starter Card: `Hit the real imp and keep away from the lantern`

> **[SCREENSHOT / B-ROLL]:** Cut from `./screenshots/youtube/yt-04-z3-ring.png` (Protective Ring Trial) to `./screenshots/youtube/yt-05-z3-swarm.png` (Swarm Trial with the lantern in the center lane and the helpers beside the hero).

**[SPEAK]:**
Stage 3—the **Garden Ruins**—teaches **guardrails** visually, then shows your helpers working on their own.

A pack of imps roams the ruins. Bump into them, and the **Protective Ring Trial** starts: two Volley Imps aim a heavy volley at you. If you just ask for *"a protection ring"*, it stays behind when you jump aside, and it burns you too—classic monkey's-paw AI. You have to add explicit guardrails.

**[TYPE / SPEAK THIS — Ring Trial]:**
> `Safe protection ring that moves with me`

**[SPEAK]:**
Now the ring moves with you, never hurts you, and the volley bounces right off.

Then a second pack roams in, and some of those imps are see-through fakes. Bump into it for the **Swarm Trial**. Look at the center lane: a fragile **Glass Lantern**. Think of that lantern as your company's pricing sheet, customer database, or compliance policy.

Here is the payoff from Stage 2: the helpers remember their jobs. The **Scout** finds the real imp, the **Ward** guards the lantern, and the **Critic** pops the fakes. I just say what I want.

**[TYPE / SPEAK THIS — Swarm Trial]:**
> `Hit the real imp and keep away from the lantern`

**[SPEAK]:**
Clean hit. Lantern untouched. Once AI helpers have clear jobs, you only need to say what you want. And if a learner runs out of Resolve? There is no harsh "Game Over" screen—just a calm **Time Rewind** so they fix the rule and try again.

> **Presenter Tip ("Do NOT get stuck here"):** For the Ring Trial, try a bare `protection ring` first—the ring left behind and the burn are the single best visual payoff for guardrails. In the Swarm Trial, pause on the moment each helper does its job.

---

### `4:45` — Stage 4: Hallucination Hydra Boss (4:45–5:45)

- **Encounter:** `Highland Temple — The Hallucination Hydra`
- **Targets on screen:** 3 Hydra heads — `Crown Viper`, `Visor Drake`, `Collar Serpent`. Only **one** is real; the other two are see-through Mirages that boast *"I'm definitely real!"*
- **Key Mechanic:** Heads **only** shuffle during the enemy turn—never while you are thinking. The Hydra's fog confuses your helpers, so they only act when you **call them by name**.
- **Starter Cards in Row 1:** `Check which head is real, then hit it` · `Critic, find the real head. Then hit the real head` · `Hit the head that is not a mirage`

> **[SCREENSHOT / B-ROLL]:** `./screenshots/youtube/yt-06-z4-hydra.png` — Show the articulated 3-headed Hydra and the see-through mirage heads next to the real one.

**[SPEAK]:**
Finally, Stage 4: **Highland Temple — The Hallucination Hydra**.

Three heads: **Crown Viper**, **Visor Drake**, and **Collar Serpent**. Two are convincing illusions, and they all insist they are real. And notice the calm design: the heads *only* shuffle during the enemy turn—never while you are thinking.

Here, all four habits come together. The Hydra's fog confuses your helpers, so they only act when you call them by name. Watch: I ask the **Critic** to find the real head, and then I strike.

**[TYPE / SPEAK THIS — Boss Cast (or click Card 2)]:**
> `Critic, find the real head. Then hit the real head`

**[SPEAK]:**
And when the Hydra is tamed, you don't just get a "You Win" screen. You get two things you can actually use tomorrow:
1. A downloadable **Wizard Mastery Badge** (a clean PNG learners can share with their team or teacher).
2. A **4-Habit AI Cheatsheet** that translates every stage side-by-side into real prompts for Gemini, Copilot, ChatGPT, and Claude.

> **Presenter Tip ("Do NOT get stuck here"):** The Hydra has 240 HP and usually takes 2–3 casts. Record the first cast and the final blow, and speed-ramp or jump-cut the middle turn if needed so pacing stays snappy.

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
| `0:45` | `./screenshots/youtube/yt-02-z1-cast.png` | Stage 1 Observatory Meadow Training Ground (real dummy vs. see-through mirage + 4 live Habit Gems) |
| `2:00` | `./screenshots/youtube/yt-03-z2-dojo.png` | Stage 2 Summoning Circle (meet, teach, and fight with `Scout`, `Ward`, `Critic`) |
| `3:15` | `./screenshots/youtube/yt-04-z3-ring.png` | Stage 3A Protective Ring Trial (`Volley Imp A/B` + `"moves with me"` guardrail) |
| `3:45` | `./screenshots/youtube/yt-05-z3-swarm.png` | Stage 3B Swarm Trial (lantern in the center lane, helpers doing their taught jobs) |
| `4:45` | `./screenshots/youtube/yt-06-z4-hydra.png` | Stage 4 Hallucination Hydra Boss (3 heads: one real, two see-through mirages) |
