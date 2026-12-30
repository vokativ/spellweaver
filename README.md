# Spellweaver

**Teach AI principles that last, not buttons that expire.**

Spellweaver is a calm, 20-minute browser RPG inspired by *Zelda*, *Heroes of Might and Magic*, and *Slay the Spire*. Players speak or type plain-English spells in turn-based tactical battles—building four universal AI habits and multi-agent teamwork skills that transfer directly to Gemini, Copilot, ChatGPT, Claude, or any future tool.

> **Run it yourself in ~2 minutes.** No account and no API key needed. See the [Quickstart](#quickstart-2-minutes).  
> **Documentation Site (GitHub Pages):** [https://vokativ.github.io/spellweaver/](https://vokativ.github.io/spellweaver/)

![Stage 1 Observatory Meadow Training Ground battle with a solid real dummy, a see-through Mirage Dummy, near-hero tip, and 2-row command dock](docs/screenshots/battle-tutorial.png)

*Visual cause-and-effect beats slide decks: the real dummy is solid, the Mirage Dummy is see-through and flickers, a short coaching tip appears right beside the hero, and four colored habit gems light up live as you type.*

---

## Guides for Every Audience

All guides live under [`docs/`](docs/index.html) as zero-build static HTML pages ready for GitHub Pages:

| Audience | Guide | What You'll Find |
| :--- | :--- | :--- |
| **Everyone** | **[Overview Hub](docs/index.html)** | Plain-English explanation of why universal AI principles and visual tactical play work, plus a code overview. |
| **C-Level Leaders** | **[For Executives](docs/executives.html)** | How safe-sandbox practice cuts operational risk, speeds up real AI adoption, and pays back a 20-minute rollout. |
| **HR & L&D Teams** | **[For HR & Training](docs/hr-training.html)** | Interactive 25 / 100 / 500-employee cost estimator and a **1-click copy-paste email to IT**. |
| **Educators** | **[For Teachers](docs/teachers.html)** & **[Lesson Script](docs/teacher-guide.html)** | Why calm turn-based play works in mixed-age classrooms, Silent Mode, zero-login privacy, and a printable 20–30 min script. |
| **IT & Developers** | **[IT Setup & Self-Hosting Guide](docs/setup-guide.html)** | Local quickstart, Docker/Cloud Run scale-to-zero deploy, Gemini API key steps, and Zero-Cost Simulator Mode. |
| **Developers** | **[Architecture](docs/architecture.html)** | How a spell travels from the browser to Gemini and back, which model does what, fallbacks, and where cost comes from. |

---

## Visual Tour: Why Spatial Learning Sticks

Human memory locks onto space and immediate consequence far faster than bullet points on a slide.

| Sunlit Overworld (Stage 1 Meadow) | Training Ground Battle (Real vs. Mirage) |
| :---: | :---: |
| ![Overworld Meadow](docs/screenshots/overworld-meadow.png) | ![Stage 1 Tactical Battle](docs/screenshots/battle-tutorial.png) |
| *A welcoming top-down meadow: the Archmage narrates the four habits, then you walk to the training dummy.* | *Five dummies teach one habit at a time; near-hero coaching bubbles and see-through mirages teach verification at a glance.* |

| Multi-Agent Swarm & Guardrails (Stage 3 Ruins) | Hallucination Hydra Boss (Stage 4 Temple) |
| :---: | :---: |
| ![Stage 3 Swarm Trial](docs/screenshots/battle-swarm-lab.png) | ![Stage 4 Hydra Boss](docs/screenshots/battle-hydra-boss.png) |
| *Imps roam the ruins; bump into them for the Protection Ring and Swarm Trials. The **Scout**, **Ward**, and **Critic** you taught in Stage 2 find the real imp, guard the lantern, and pop the fakes.* | *Find the real head among the mirages and call your helpers by name, then download a PNG Mastery Badge.* |

---

## Principles Over Tools

Software menus change every quarter. Good AI habits last for years. Every spell in Spellweaver practices four universal rules:

1. **Clear Goal** — State the exact outcome you want instead of leaving the AI to guess.
2. **Context Pointing** — Point to what is actually in front of you (the real target, the right constraint).
3. **Constraints & Guardrails** — Set explicit boundaries (e.g., *"moves with me and doesn't hurt me"*, *"don't touch the lanterns"*).
4. **Verification** — Ask it to check which one is real, so fake **Mirages** and look-alike twins are caught before committing.

In Stage 2, the **Summoning Circle**, players stop asking one AI to do everything. Lesson battles run back to back: they meet three specialized helpers—**Scout** (which one), **Ward** (what to avoid), and **Critic** (check)—teach each one its job in a single spell (it remembers, like custom instructions for an AI agent), and finish by giving the team one shared rule. Those helpers then fight alongside them in Stages 3 and 4, mirroring modern multi-agent enterprise workflows.

---

## Under the Hood: Elements of the Game Code

Spellweaver is a clean, modular TypeScript + React + Express app with no heavy 3D engine and no database:

```text
├── src/game/
│   ├── battleArena.ts        # Turn-based tactical arena, 4 painted backdrops, articulated Hydra boss, near-hero tips
│   ├── sprites.ts & world.ts # Sunlit 2D Canvas overworld, stone paths, hero, dummy, and Familiar sprites
│   ├── sfx.ts                # Crossfading 4 bundled RPG music tracks + pre-recorded wizard voice playback
│   └── engine.ts             # Main 60fps game loop, input handling, and zone progression
├── src/components/
│   ├── HudTopBar.tsx         # Slim top status bar, Zone Jump tabs, and Sim/Live badge
│   ├── SpellCastBar.tsx      # Slay-the-Spire style 2-row command dock (starter cards + 4 live habit gems)
│   ├── ShrineModal.tsx       # Familiar swarm configuration & Chaos Mode demo
│   └── VictoryModal.tsx      # Downloadable 900×520 PNG Wizard Mastery Badge export
├── shared/
│   └── promptEvaluator.js    # <2ms deterministic 4-habit scorer powering live gems & 100% offline Simulator Mode
├── server/services/
│   ├── decisionsService.js   # Optional live Gemini spell & familiar scoring
│   ├── coachService.js       # Optional plain-English post-zone coaching
│   ├── ttsService.js         # Optional dynamic wizard voice (with LRU cache)
│   └── avatarService.js      # 100% opt-in photo-to-wizard portrait (never saved to disk)
├── server/middleware/rateLimit.js # Dependency-free per-IP rate limiter
├── scripts/doctor.mjs        # Cross-platform preflight check (npm run doctor)
├── test/                     # node:test unit + API tests (npm test)
└── public/
    ├── assets/battle/        # Bundled painted backgrounds for all 4 zones
    └── audio/                # Bundled orchestral BGM tracks & pre-recorded Archmage voice clips
```

---

## Quickstart (2 Minutes)

Works on **macOS, Linux and Windows 10/11** (PowerShell, cmd or Git Bash). Every `npm` script is cross-platform.

### 1. Install the prerequisites

| | macOS | Windows 10/11 | Linux |
| :--- | :--- | :--- | :--- |
| **Node.js 22+** (LTS, includes npm) | `brew install node` or [nodejs.org](https://nodejs.org) | `winget install OpenJS.NodeJS.LTS` or [nodejs.org](https://nodejs.org) | your package manager, [nvm](https://github.com/nvm-sh/nvm) (`nvm install 22`) or [nodejs.org](https://nodejs.org) |
| **Git** (or *Code → Download ZIP* on GitHub) | `xcode-select --install` or `brew install git` | `winget install Git.Git` | `sudo apt install git` (or equivalent) |
| **Browser** | Chrome or Edge for voice casting. Any modern browser works with the keyboard. | same | same |

After installing Node.js on Windows, **open a new terminal** so `node` and `npm` are on your PATH.

### 2. Get the code, check it and run it

```bash
git clone https://github.com/vokativ/spellweaver.git
cd spellweaver
npm install
npm run doctor     # cross-platform preflight: Node version, deps, .env, free ports, optional tools
npm run dev
```

Open **http://localhost:5173** and play. The API runs on `http://127.0.0.1:3001` and Vite proxies it, so you only need the one URL.

**Check it's working:** open http://127.0.0.1:3001/api/health. You should see `"ok":true` and `"defaultMode":"simulator"` (no key) or `"live"` (key configured).

### 3. (Optional) Turn on Live Gemini mode

The game runs fully offline in **Simulator Mode** by default: $0 cost and no data leaves your machine. For live Gemini scoring and coaching:

1. Get a key at [Google AI Studio](https://aistudio.google.com/apikey).
2. Create `.env` from the template:
   - macOS/Linux: `cp .env.example .env`
   - Windows PowerShell: `Copy-Item .env.example .env`
   - Windows cmd: `copy .env.example .env`
3. Set `GEMINI_API_KEY=...` in `.env`, then restart `npm run dev`.
4. Verify the key and model names with Google: `npm run doctor -- --check-key`

Alternatively, paste a key in-game under **Settings → BYOK** (see [Security & privacy](#security--privacy)).

### 4. Play with a class: two paths

Both paths use the same key from step 3, and students only open a link (no installs, no logins). Full step-by-step for teachers: [setup guide, section 4](docs/setup-guide.html#paths).

| | **A. From your laptop (same Wi-Fi)** | **B. On Google Cloud Run (link works anywhere)** |
| :--- | :--- | :--- |
| Start / stop | `npm run classroom` / Ctrl+C | `npm run cloud:start` / `npm run cloud:stop` |
| You install | Node.js | Node.js + Google Cloud CLI |
| Each class | Laptop on, awake, on the school Wi-Fi | Nothing |
| Students speak spells | No, they type (the mic needs https) | Yes |
| Laptop must stay on | Yes | No |
| Your key | In `.env` on the laptop | In Secret Manager (deleted by `cloud:stop`) |
| Main risk | School networks often block devices from reaching each other | One more tool to set up (`npm run cloud:check` says what's missing) |

Either way the server prints a **class link** (`.../?class=CODE`). Only players who opened it use your key; anyone else who finds the address plays offline. On Cloud Run the key and the code live in Secret Manager. A key from AI Studio already sits in a Google Cloud project, so Path B uses that project. **We recommend Path B.** On Path A the game runs on your laptop at a plain `http://` address: school networks often block it, browsers disable the microphone on `http`, and the class ends when the laptop sleeps. Cloud Run serves it at `https://` from Google, on any network, with the laptop off, and hosting usually stays within the free allowance. Path A is fine for a quick try-out.

`npm run classroom` builds the game and runs `npm start`, which binds `0.0.0.0` on port 8080. `CLASS_CODE` in `.env` keeps the same link across restarts: use 8+ random letters and digits (`CLASS_CODE=off` only on a trusted private network; Cloud Run ignores "off" and short codes and keeps its own code between starts).

### All scripts

| Command | What it does |
| :--- | :--- |
| `npm run dev` | Dev servers: UI on :5173, API on 127.0.0.1:3001 (runs a quick preflight first) |
| `npm run build` | Production bundle into `dist/` |
| `npm start` | Serve `dist/` + API on :8080 |
| `npm run classroom` | Build, then serve to the school network and print the class link |
| `npm run cloud:check` | Is gcloud installed, signed in, project and billing ready, key in `.env`? Changes nothing |
| `npm run cloud:start` | Put the game on Cloud Run with your key in Secret Manager; prints the class link (`-- --project ID`, `--no-key`, `--new-code`) |
| `npm run cloud:status` | Is it online? Prints the class link again |
| `npm run cloud:stop` | Take it offline and delete the stored key and class code |
| `npm run doctor` | Full environment check (add `-- --check-key` to verify your Gemini key online) |
| `npm test` | Unit + API tests (offline, never uses your key) |
| `npm run typecheck` | TypeScript check |
| `npm run check` | typecheck + tests + build, the same as CI |
| `node scripts/measure-usage.mjs` | Measure real tokens per kind of Gemini call (uses your key, a few cents at most) |
| `node scripts/estimate-cost.mjs` | Recompute the per-student cost estimate (no API calls) |
| `node scripts/playtest-report.mjs` | Turn a play-test recording into a readable report: spells, what was recognised, what the game did, likely misfires, cost (see [Play-test recorder](#play-test-recorder)) |
| `node scripts/generate-wizard-voices.mjs` | Pre-record fixed wizard lines (only new or changed lines; `--dry-run` to preview) |
| `node scripts/capture-screenshots.mjs` | Retake the docs screenshots (1280×720) from the running game (`npm run dev` first); headless Chrome with a throwaway profile |

### Play-test recorder

Watching a real player is the best way to find what confuses them. Turn on **Settings → Play-test recorder** (or open the game with `?playtest=1`; `?playtest=0` turns it off). A **● REC** badge shows in the corner while it records. Optionally type who is playing; it goes into the file name.

It writes down, in order:

- every spell typed, and where the player was (zone, lesson, what the spell had to do);
- what the scorer recognised: each habit with its score, the highlighted words, the tip, and any fallback;
- what the game did next: its pass/miss verdict, every caption, every wizard line and where its voice came from (pre-recorded, Gemini TTS, browser speech, or skipped), lines cut off, battle phases and health, victories, stuck hints;
- the tokens and model of every Gemini call, including the TTS and the parallel tips that finish after the reply.

On a dev server the recording is saved to `playtests/<date>-<name>.jsonl` (git-ignored). The browser keeps a copy too, so **Download log** works on any server. Then:

```bash
node scripts/playtest-report.mjs                 # newest recording
node scripts/playtest-report.mjs path/to/file.jsonl
```

The report (`.md` next to the recording) has a summary per encounter, the API cost of the run, a list of **possible misfires** (the scorer and the game disagreeing, failed or slow calls, the wizard cut off or a line dropped, repeated captions) and the full timeline per spell.

The recording contains what the player typed, so treat it like any classroom notes. It never contains the API key or a photo.

---

## Troubleshooting

| Symptom | Fix |
| :--- | :--- |
| `Port 3001 is already in use` / `EADDRINUSE` | Another program (or a second Spellweaver) is using the port. `npm run doctor` tells you which. Stop it, or set `PORT=3002` in `.env` (the Vite proxy follows automatically). |
| `npm install` fails | Check `node -v` is 20+. Delete `node_modules` and retry. **Windows:** use a short path outside OneDrive (e.g. `C:\dev\spellweaver`). |
| Errors about esbuild/rollup binaries | `node_modules` was copied from another computer or OS. Delete it and run `npm install`. |
| `npm start` says "no production build found" | Run `npm run build` first. |
| Mic / voice casting doesn't work | Use Chrome or Edge, allow microphone permission, and open via `http://localhost` (not a LAN IP). Typing always works. |
| Key is set but the HUD still says **Sim ⚠** | Hover the badge to see why (invalid key, model unavailable, quota exceeded…). Check Settings isn't on *Force Simulator*, then run `npm run doctor -- --check-key`. |
| A Gemini model was renamed or retired | Override it in `.env`, e.g. `GEMINI_TIP_MODEL=...` (see [Configuration](#configuration)). The game falls back to Simulator Mode meanwhile. |
| `./infra/*.sh: $'\r': command not found` (Windows) | Your checkout converted line endings. Run `git config core.autocrlf input`, then re-clone. The repo's `.gitattributes` prevents this for fresh clones. |

---

## Configuration

Everything is optional. All settings are listed with explanations in [`.env.example`](.env.example).

| Variable | Default | Purpose |
| :--- | :--- | :--- |
| `GEMINI_API_KEY` | *(empty → Simulator Mode)* | Server-side Gemini key |
| `PORT` / `HOST` | dev `3001` / `127.0.0.1`, prod `8080` / `0.0.0.0` | Where the server listens |
| `SERVER_KEY_ROUTES` | all | Which routes may spend the server key (`cast,familiar-eval,zone-coach,stuck-coach,tts,avatar` or `none`) |
| `RATE_LIMIT_PER_MINUTE` / `AVATAR_RATE_LIMIT_PER_HOUR` | `120` / `10` | Per-IP limits; class-link players are counted one by one, with a per-address cap of 40× (`0` disables) |
| `TRUST_PROXY` | off | Set `1` behind Cloud Run/nginx so limits see real client IPs |
| `PLAYTEST_LOG` | on in dev, off in production | Set `1` to let a production server save play-test recordings to `playtests/` |
| `GEMINI_DECISIONS_MODEL`, `GEMINI_TIP_MODEL`, `GEMINI_COACH_MODEL`, `GEMINI_STUCK_MODEL`, `GEMINI_TTS_MODEL`, `GEMINI_AVATAR_MODEL` | see `.env.example` | Swap models without code changes |

---

## Security & privacy

- **Simulator Mode makes no external calls.** Scoring runs locally in `shared/promptEvaluator.js`.
- **`npm run dev` only listens on `127.0.0.1`**, so a key in your `.env` can't be used by other machines on your network. `npm start` / `npm run classroom` listen on all interfaces on purpose (classrooms). With a server key, only players who opened the **class link** (`/?class=CODE`, printed at start) can spend it; others play offline. `SERVER_KEY_ROUTES` and the rate limits (per player for class-link players) contain it further.
- **BYOK (paste-a-key in Settings):** the key is stored in that browser's `localStorage` and sent with each request to *the server hosting the game*, which forwards it to Google. Spellweaver never logs it or writes it to disk, but whoever runs the server could, in principle, see it in transit. **Only paste your key into an instance you or someone you trust runs.** Self-hosting is the safest option.
- Webcam avatar photos are sent to Gemini only when you opt in. They are never logged or saved on the server.

---

## Cost Summary (Pilot to Company-Wide)

All painted art, orchestral music and core wizard narration clips are bundled in the repo, so there are **no recurring art or music generation fees**.

| Mode | 25 Learners | 100 Learners | 500 Learners | Notes |
| :--- | :--- | :--- | :--- | :--- |
| **Offline Simulator Mode** | **$0** | **$0** | **$0** | Runs locally or on internal hosting. Zero external API calls. |
| **Live Gemini API** (typical learner) | **~$4–$5** | **~$15–$21** | **~$75–$107** | Measured: ~$0.15–$0.21 per learner for a typical run (~36 spells), $0.04–$0.70 from a perfect run to 5 tries per step. See [cost breakdown](docs/cost/ESTIMATE.md). Set a budget alert in Google Cloud. |
| **Cloud Run Hosting** | **~$0–$1/mo** | **~$0–$2/mo** | **~$1–$5/mo** | Scale-to-zero (`--min-instances=0`, `512Mi`). `--max-instances` caps servers, **not** API spend. |

### Where the API money goes (per learner)

Every Gemini call logs the tokens it used (one JSON line per call, never the prompt or key), so the estimate is built from measured usage, not guesses. Prices below are Gemini API Standard paid tier, checked 2026-12-07; some double on 2027-01-01, so both are shown.

| Learner | Spells cast | Until 2026-12-31 | From 2027-01-01 |
| :--- | :--- | :--- | :--- |
| Perfect (every step right first time) | 20 | $0.043 | $0.075 |
| Typical (2 tries per step) | 36 | $0.15 | $0.21 |
| Struggling (5 tries per step) | 84 | $0.41 | $0.70 |

| What a learner triggers | Model | Cost per call |
| :--- | :--- | :--- |
| Spell scoring (every cast) | `gemini-decision-1` | ~$0.0001 |
| 4 short coaching tips written in parallel (every cast) | `gemini-3.5-flash-lite` | ~$0.0001 each |
| Wizard voice for a generated line (AI tips, hints) | `gemini-3.8-flash-tts` (premium voice; lite is the fallback) | ~$0.0019 (≈ 8 s of audio) |
| "Stuck" hint after 2 misses in a row | `gemini-3.8-flash` (low thinking) | ~$0.0023 |
| After-zone review (optional) | `gemini-3.8-flash` | ~$0.0011 |
| Wizard portrait from a photo (optional, once) | `gemini-3.1-flash-image` | ~$0.067 |

**Generated voice lines are the biggest share for students who struggle;** the optional portrait is the biggest single item. Fixed wizard lines are pre-recorded MP3s and cost nothing. To spend less: turn off AI tips or the wizard voice in Settings, limit `SERVER_KEY_ROUTES` (e.g. drop `avatar`), or use Simulator Mode.

### Voice limits for a whole class (Tier 2)

The wizard's **fixed lines are pre-recorded** and never use your quota. Only *generated* lines (AI tips and "stuck" hints) call the Gemini voice models, and those have a **daily limit per project**:

| Your project's tier | How you get it | Voice requests per day (each voice model) |
| :--- | :--- | :--- |
| Free | Just an API key | Very few (enough to try it, not for a class) |
| Tier 1 | Turn on billing for the key's project | 100 |
| Tier 2 | $100 paid in total on that billing account (see below) | Much higher (about 10,000 reported; check yours) |

When both voice models hit their daily limit, the game keeps working: the wizard switches to the **browser's own voice** for generated lines until the next day (Pacific time). On Tier 1 that can happen within one class period, so **for a class, use a Tier 2 key** or accept the browser voice for tips.

**How to get Tier 2**, following Google's official [Billing guide](https://aistudio.google.com/docs/billing) ("Set up billing to access the Paid Tier", with screens):

1. On AI Studio's [API keys](https://aistudio.google.com/apikey) page, next to your key's project under **Billing Tier**, click **Set up billing**.
2. Choose or create a billing account, pick **Prepay** and add at least $5: that is Tier 1.
3. Bring the prepaid total to **$100**: Tier 2 follows automatically, no waiting period. (Pay-as-you-go instead: $100 paid *and* 3 days since your first payment.)
4. Check your project's limits (see Google's [Rate limits](https://aistudio.google.com/docs/rate-limits) page); Google says upgrades usually show within 10 minutes.

The prepaid credit is not an extra fee: the game's normal usage is drawn from it (a class of 30 costs about $4.50 a session at today's prices, see the table above). Tier 2 also raises the monthly spend cap from $250 to $2,000. Set a [budget alert](https://docs.cloud.google.com/billing/docs/how-to/budgets) in Google Cloud Billing if you want an email before spending passes a figure you choose.

Already have a Tier 2 key in a different project? Put it in `.env` as `GEMINI_API_KEY`. To re-record the pre-recorded lines with it without swapping keys: `node scripts/generate-wizard-voices.mjs --key-env BACKUP_GEMINI_API_KEY` (any variable name from `.env` works).

Full breakdown: [`docs/cost/ESTIMATE.md`](docs/cost/ESTIMATE.md). To re-measure for your own models and prompts:

```bash
node scripts/measure-usage.mjs   # ~30 real calls with your key (well under $0.05); writes docs/cost/measured-usage.json
node scripts/estimate-cost.mjs   # no API calls; combines usage + docs/cost/prices.json + docs/cost/scenarios.json
```

While `npm run dev` is running, `GET http://localhost:3001/api/usage` shows the tokens used since start (development only; `POST /api/usage/reset` clears it), so you can play a session and see exactly what it cost.

### Deploy to Google Cloud Run (Scale-to-Zero)

Requires the [gcloud CLI](https://docs.cloud.google.com/sdk/docs/install). For teachers (any OS, key included, plain-word errors):

```bash
gcloud auth login
npm run cloud:check -- --project your-gcp-project-id
npm run cloud:start            # prints the class link; the project is remembered
npm run cloud:stop             # after the course
```

The setup guide has copy-paste prompts for doing this with an AI helper. The Bash scripts below do the same for developers (macOS/Linux, or Git Bash/WSL):

```bash
PROJECT_ID=your-gcp-project-id REGION=europe-west1 ./infra/deploy-cloud-run.sh
```

- **The Bash script's default deploy has no server key** (`npm run cloud:start` includes it unless `--no-key`). Visitors play in Simulator Mode or paste their own key.
- `DEPLOY_WITH_SERVER_KEY=1` stores the key from `.env` in **Secret Manager**, makes a class code (kept across redeploys; change it with `CLASS_CODE=...`), and prints the class link. Only class-link players use the key, never for avatar images, rate-limited per player.
- Tear down: `PROJECT_ID=your-gcp-project-id ./infra/teardown.sh` (also deletes the stored key and class code)

**Docker** (any host): `docker build -t spellweaver . && docker run -p 8080:8080 spellweaver` → http://localhost:8080 (Simulator Mode). With `-e GEMINI_API_KEY=...` the server makes a class code: live mode is only for players who open the class link printed in the logs.

See **[docs/setup-guide.html](docs/setup-guide.html)** for the full IT checklist, platform table and AI-assistant preflight prompt.

---

## Contributing

Run `npm run check` before opening a PR. CI runs the same checks, plus a real `npm start` smoke test, on **Windows, macOS and Linux** with Node 22 and 24.

## License

Spellweaver is distributed under the **GNU General Public License v3.0 only** (`GPL-3.0-only`); see [`LICENSE`](LICENSE).
