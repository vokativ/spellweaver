# Spellweaver

**Teach AI habits that last, not buttons that expire.**

Spellweaver is a calm, 20-minute browser game where learners speak or type plain-English spells in turn-based battles. Every spell builds four universal AI habits—**What**, **Which**, **Avoid**, and **Check the Field Scroll**—that transfer to Gemini, Copilot, ChatGPT, Claude, or any future tool.

*Free, open source, no accounts. Runs in Offline Mode with no AI service needed (typed spells stay on your device).*

**Website:** [vokativ.github.io/spellweaver](https://vokativ.github.io/spellweaver/) &middot; **Play Offline:** [vokativ.github.io/spellweaver/play/](https://vokativ.github.io/spellweaver/play/)

![Stage 1 Training Ground battle showing a solid real dummy, a see-through Mirage Dummy, near-hero tip, Duolingo-style Edit & Retry banner, and four labeled habit gems](docs/screenshots/battle-tutorial.png)

---

## Start Here (Guides & Printable Handouts)

Open [`docs/index.html`](docs/index.html) or jump straight to the page written for you:

| Who you are | Open this | What you get |
| :--- | :--- | :--- |
| **Teachers & Classrooms** | **[For Teachers](docs/teachers.html)** | Why calm, turn-based play works with mixed ages, silent rooms, and under-18 privacy. |
| **Teachers (Running a Class)** | **[20–30 Min Lesson Script](docs/teacher-guide.html)** | Prep checklist, copy-ready spells for the board, and 5 wrap-up discussion questions. |
| **Students / Workshop Desk** | **[1-Page Broadsheet](docs/classroom-sheet.html)** | Printable **School** or **Work** reference sheet with B&W photocopy-friendly patterns. |
| **Everyone** | **[Overview Hub](docs/index.html)** | Plain-English tour of the game and why visual habits stick better than slide decks. |
| **HR & Training Teams** | **[For HR & Training](docs/hr-training.html)** | Team rollout cost estimator and a 1-click email to send IT. |
| **Leaders** | **[For Executives](docs/executives.html)** | Why a 20-minute sandbox reduces risky AI use before staff touch real data. |
| **IT & Developers** | **[IT Setup Guide](docs/setup-guide.html)** & **[Architecture](docs/architecture.html)** | Local setup, Cloud Run hosting, Docker, optional Gemini API keys, and cost breakdown. |

---

## What Learners Practice

1. **◆ What** — Say the exact action you want instead of leaving AI to guess.
2. **● Which** — Point to the right target, background, or source text.
3. **⬡ Avoid** — Set clear safety rules (and remove personal details *before* pasting).
4. **▲ Check the Field Scroll** — Point to a real source of truth instead of asking AI *"are you sure?"*, then check the source yourself.

Along the way, learners also:
- **Coordinate three helpers** in Stage 2 (**Scout** finds the right one, **Ward** guards fragile things, **Critic** checks the Field Scroll), then rely on them in Stages 3 and 4.
- **Learn from mistakes like Duolingo** — Every slip shows what was missing right in battle with a 1-click **Edit & Retry** button. To pass outright, learners reach **`≥ 75%` overall and `≥ 60%` on every habit**; if they finish below passing, a quick **Fix My Mistakes** round lets them mend up to 3 slipped spells and unlock their **Practice Badge (PNG)**.
- **Switch between School & Work examples** on the welcome screen (no age collected; teachers can also add `?for=school` or `?for=work` to the link).

---

## Visual Tour

| Stage 1 Meadow (Calm Start) | Stage 1 Training Ground (Learn One Habit at a Time) |
| :---: | :---: |
| ![Overworld Meadow](docs/screenshots/overworld-meadow.png) | ![Stage 1 Tactical Battle](docs/screenshots/battle-tutorial.png) |
| *Walk or click the dummy and press `E` to begin — no timers, no surprises.* | *Solid dummy vs. see-through mirage, live habit gems, and **Edit & Retry** mistake feedback.* |

| Stage 3 Team Trial (Helpers & Safety Rules) | Stage 4 Hydra Finale (Check the Field Scroll) |
| :---: | :---: |
| ![Stage 3 Team Trial](docs/screenshots/battle-swarm-lab.png) | ![Stage 4 Hydra Boss](docs/screenshots/battle-hydra-boss.png) |
| *Your trained Scout, Ward, and Critic work together while you protect the fragile lantern.* | *All three heads look real—read the **Field Scroll** card at top-right before striking.* |

---

## Try It Free

- **Play right now (no install, best on a laptop or Chromebook):** open **[vokativ.github.io/spellweaver/play/](https://vokativ.github.io/spellweaver/play/)** ([School examples](https://vokativ.github.io/spellweaver/play/?for=school) · [Work examples](https://vokativ.github.io/spellweaver/play/?for=work)). This hosted link is always in Offline Mode—no logins, no API key, and typed spells stay on your device (you only need internet to open the page).
- **Or run it locally (works fully offline once installed):**
  1. Install **Node.js 22+** from [nodejs.org](https://nodejs.org) (and Git, or download the ZIP on GitHub).
  2. Download and start Spellweaver:
     ```bash
     git clone https://github.com/vokativ/spellweaver.git
     cd spellweaver
     npm install
     npm run dev
     ```
  3. Open **http://localhost:5173** in any modern browser. It starts in **Offline Mode** automatically—no login, no API key, $0.

**Don't want to run commands yourself?** Point any AI coding agent (Cursor, Claude Code, Codex, Antigravity, Gemini CLI, Copilot) to this repo and say:
> *"Clone `https://github.com/vokativ/spellweaver`, run `npm install` and `npm run dev`, and help me open Spellweaver in Offline Mode for my class."*

---

## Offline Mode vs. Live AI Mode

Both versions have the same four stages, habits, and lesson. The main difference is how the game reads a spell.

| | **Offline Mode** | **Live AI Mode (18+, self-hosted)** |
| :--- | :--- | :--- |
| **Best for** | Classrooms, and anyone who wants to start now | Adult workshops (18+) |
| **How it reads spells** | Matches English words and patterns. Clear, direct wording works best. | Gemini also scores the spell, accepting more ways of saying the same thing (some checks still use fixed rules). |
| **What it can miss** | Unusual wording (*"Hit the dummy with fire"* works; *"Toast the dummy"* fizzles). | AI can misjudge too, and replies can take a few seconds. |
| **Tips & reviews** | Prewritten, chosen by which habit was missed | Written for the learner's own spells, including stuck hints and stage reviews |
| **Privacy** | Typed spells stay on the device | Spells go to your server and to Google |
| **Setup** | Open `/play/` (always offline, cannot use an API key) | Host locally or on Cloud Run and add a Gemini API key ([IT Setup Guide](docs/setup-guide.html)) |
| **Cost** | Free | About **$0.21** per learner at 2027 rates (~$0.15 without optional portrait) |

*Tip:* If a good spell fizzles offline, try a plainer verb such as *hit*, *protect*, or *check*.

---

## Safety, Under-18 & Privacy

- **Under-18 & Classroom Notice:** Google's [Gemini API terms](https://aistudio.google.com/docs/terms) require API users to be 18+ and restrict apps likely to be accessed by under-18s (and unpaid quota may be reviewed by humans). For learners under 18, use **Offline Mode with keyboard typing**—no key is required and no typed text leaves the device.
- **Hosted `/play/` link:** Runs strictly in Offline Mode (needs internet to load the page, calls no AI service, and cannot accept an API key). In *Auto* mode on a self-hosted server with a server key or class link, typed spells go to that server for Live scoring; switch to *Always Offline* in Settings to keep typed spells local.
- **Microphone note:** Optional voice casting uses your browser's `SpeechRecognition` service, which sends audio to the browser vendor. Typing always works and keeps everything on the device.
- **English only:** Offline Mode currently matches English phrasing.
- **Shared computers:** Click **Settings → Reset Progress** (or open `/?reset=1`) between classes to wipe saved progress, settings, class code, and any local key.

---

## Cost Summary (2027 Standard Pricing)

All artwork, music, and all **179 pre-recorded wizard voice lines** are bundled in the repo—there are no recurring art or music fees.

| Mode | Per Learner | Class of 30 | Notes |
| :--- | :--- | :--- | :--- |
| **Offline Simulator Mode** | **$0** | **$0** | Recommended for under-18 classrooms and zero-data setups. |
| **Optional Live Gemini (18+)** | **~$0.21 typical** *(~$0.15 without optional photo portrait)* | **~$6.50** | Range ~$0.08 (perfect run) to ~$0.70 (5 tries per step). Full breakdown in [`docs/cost/ESTIMATE.md`](docs/cost/ESTIMATE.md). |
| **Cloud Run Hosting (optional)** | — | **~$0–$2/mo** | Scales to zero when idle. |

---

<details>
<summary><strong>For Developers & IT: Scripts, Hosting, Configuration & Code Map</strong></summary>

### Project Layout

```text
├── src/game/
│   ├── battleArena.ts        # Turn-based tactical arena, painted backdrops, Hydra boss, Field Scroll beams
│   ├── sprites.ts & world.ts # Top-down 2D Canvas overworld, hero, dummy, and helper sprites
│   ├── sfx.ts                # Bundled BGM tracks + pre-recorded wizard voice playback
│   ├── assetUrl.ts           # Relative BASE_URL resolver for static/GitHub Pages hosting
│   └── engine.ts             # Main game loop, progression, mistake tracking, save/restore
├── src/components/
│   ├── HudTopBar.tsx         # Top status bar, Teacher ▾ menu (Zone Jump, Mode), Offline/Live badge
│   ├── SpellCastBar.tsx      # Command dock, labeled 4-habit gems, Field Scroll text, Edit & Retry banner
│   ├── ZoneReviewModal.tsx   # Opt-in after-zone transfer scroll + Mistake Spotlight
│   └── VictoryModal.tsx      # Passing gate, Duolingo-style Fix My Mistakes round, PNG Practice Badge
├── shared/
│   ├── promptEvaluator.js    # <2ms local 4-habit & Field Scroll scorer (powers Offline Mode & live gems)
│   ├── mistakeReview.js      # Passing threshold (>=75% overall, >=60%/habit) & mistake follow-up evaluator
│   ├── trainingGround.js     # Zone 1 cumulative lessons
│   ├── helperLessons.js      # Zone 2 Scout / Ward / Critic / Team rule lessons
│   └── examples.js           # School & Work real-world transfer examples
├── server/services/
│   ├── decisionsService.js   # Optional live Gemini spell & familiar scoring
│   ├── coachService.js       # Optional opt-in after-zone coaching
│   ├── stuckCoachService.js  # Optional stuck hint after repeated misses
│   ├── ttsService.js         # Single movie-Gandalf voice profile (gemini-3.8-flash-tts, Algenib)
│   └── avatarService.js      # Opt-in photo-to-wizard portrait (never saved to disk)
├── public/
│   ├── assets/battle/        # Bundled painted backgrounds for all 4 zones
│   └── audio/                # Bundled BGM tracks & 179 pre-recorded Gandalf-style wizard MP3 clips
└── test/                     # node:test offline unit, API & headless BattleArena/GameEngine campaign tests
```

### Common Scripts

| Command | What it does |
| :--- | :--- |
| `npm run dev` | Dev servers: UI on `:5173`, API on `127.0.0.1:3001` |
| `npm run doctor` | Environment check (add `-- --check-key` to verify your Gemini key online) |
| `npm run check` | `tsc --noEmit` + `node --test` + `vite build` |
| `npm run build:static` | Self-contained offline bundle into `dist/` with relative `./` paths (GitHub Pages friendly) |
| `npm start` / `npm run classroom` | Build and serve `dist/` + API on `:8080` (prints a `/?class=CODE` link when a key is set) |
| `npm run cloud:check` / `cloud:start` / `cloud:stop` | Deploy/manage on Google Cloud Run with your key in Secret Manager |
| `node scripts/generate-wizard-voices.mjs` | Re-record fixed wizard lines (`--dry-run` to preview, `--force` to redo all) |
| `node scripts/capture-screenshots.mjs` | Retake docs screenshots (`npm run dev` first; headless Chrome) |
| `node scripts/playtest-report.mjs` | Convert a play-test recording (`?playtest=1`) into a readable `.md` report |
| `node scripts/measure-usage.mjs` / `estimate-cost.mjs` | Re-measure live token usage and regenerate `docs/cost/ESTIMATE.md` |

### Key Environment Variables (all optional, see [`.env.example`](.env.example))

- `GEMINI_API_KEY` — leave empty for $0 Offline Simulator Mode.
- `PORT` / `HOST` — defaults: `3001`/`127.0.0.1` in dev, `8080`/`0.0.0.0` in prod.
- `CLASS_CODE` — fixed code for `/?class=CODE` links (`off` disables only on trusted private LANs; ignored on Cloud Run).
- `SERVER_KEY_ROUTES`, `RATE_LIMIT_PER_MINUTE`, `AVATAR_RATE_LIMIT_PER_HOUR`, `TRUST_PROXY`.
- Model overrides: `GEMINI_DECISIONS_MODEL`, `GEMINI_TIP_MODEL`, `GEMINI_COACH_MODEL`, `GEMINI_STUCK_MODEL`, `GEMINI_TTS_MODEL`, `GEMINI_TTS_FALLBACK_MODEL`, `GEMINI_AVATAR_MODEL`.

### Troubleshooting

- **Port 3001 already in use:** Run `npm run doctor` or set `PORT=3002` in `.env`.
- **Mic not working:** Use Chrome or Edge on `http://localhost` or HTTPS (plain-HTTP LAN addresses block the mic). Typing always works.
- **Key set but HUD shows Offline:** Check Settings isn't on *Always Offline*, then run `npm run doctor -- --check-key`.
- **GitHub Pages static site:** `.github/workflows/pages.yml` builds `dist/` with `npm run build:static` and publishes `docs/` at `/` plus the offline game at `/play/` on every push to `main`. Enable under **GitHub → Settings → Pages → Source: GitHub Actions**.
- **Docker:** `docker build -t spellweaver . && docker run -p 8080:8080 spellweaver` (Offline Mode).
- **BYOK security note:** A key pasted into Settings lives in that browser's `localStorage` and transits the hosting server to Google—only paste a key into an instance you trust.

</details>

## License

Spellweaver is distributed under the **GNU General Public License v3.0 only** (`GPL-3.0-only`); see [`LICENSE`](LICENSE).
