# Genie Grimoire: 100% Local Zero-Token & Desktop NPU Architecture (2025–2026)

> **Scope:** Practical, up-to-date architectural blueprint for running **Genie Grimoire** 100% locally on `localhost` with **zero cloud token usage**, preserving its Gandalf/Dumbledore Archmage voice, Duolingo-style `<1ms` rune highlighting, nuanced 4-habit incantation judging, and hardware acceleration across **Apple Silicon, Intel Core Ultra, AMD Ryzen AI, and Qualcomm Snapdragon X** NPUs.

---

## Executive Summary

Genie Grimoire already has an ideal foundation for zero-token local execution:
- **Static Wizard Audio:** ~30 pre-recorded Gemini `Algenib` wizard clips live in [`public/audio/wizard/`](../public/audio/wizard/) (including [`chapter-1-scroll.mp3`](../public/audio/wizard/chapter-1-scroll.mp3) at 241 KB — a clean ~12–15s reference recording).
- **Shared Deterministic Core:** [`shared/promptEvaluator.js`](../shared/promptEvaluator.js) already executes `<1ms` rune highlighting and `<5ms` spell/familiar evaluation with zero external dependencies.
- **Pluggable Backend Services:** [`server/services/ttsService.js`](../server/services/ttsService.js) and [`server/services/decisionsService.js`](../server/services/decisionsService.js) already isolate cloud calls behind clean Express boundaries.

To eliminate cloud API calls completely without sacrificing magic or responsiveness, we recommend a **3-Layer Local-First Architecture**:

| Layer | Install Friction | Latency | Wizard Voice (TTS) | Incantation Judging (4 Habits) | Hardware Target |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Layer 0: Instant Core** | Zero (0 MB) | `<2ms` judge / instant audio | Pre-recorded `public/audio/wizard/*.mp3` + Web Speech API / macOS `say` fallback | **Tier A Upgraded Deterministic NLP** (stemming, fuzzy matching, negation/scope binding, clause ordering) | Any CPU / browser |
| **Layer 1: In-Browser AI** | Zero-install (cached in IndexedDB) | `15–90ms` NLI / `150–400ms` TTS | **`kokoro-js` (`bm_george` Q8 ~92 MB)** in Web Worker + Web Audio wizard EQ/reverb | **Chrome Built-in AI (`LanguageModel` Gemini Nano, 0 MB download)** OR **Transformers.js v3 ONNX NLI/Embeddings** (`all-MiniLM-L6-v2` / `nli-deberta-v3-small`) | WebNN (`npu`) → WebGPU → WASM |
| **Layer 2: Optional Local Sidecar** | Opt-in local daemon | `150–350ms` TTS / `100–400ms` LLM | **Chatterbox TTS** (MIT, zero-shot cloned from `chapter-1-scroll.mp3`) or **Piper (`en_GB-alan-medium`)** | **OpenAI-compatible Local LLM** (`Phi-4-mini` / `Qwen3-4B` / `gemma-3n-E2B`) via **Ollama**, **MLX**, **Microsoft Foundry Local**, or **AMD Lemonade SDK** | Apple ANE/GPU, Intel AI Boost, AMD XDNA 2, Qualcomm Hexagon |

**Key Architectural Decisions:**
1. **Never bundle 4 native C++ NPU Execution Providers into Node.js.** Instead, let the browser use **WebNN / WebGPU** for lightweight models, and let the Express server talk over `localhost` HTTP (OpenAI-compatible `/v1/chat/completions`) to OS-native NPU daemons (**Foundry Local** on Windows, **Ollama/MLX** on macOS, **Lemonade SDK** on AMD).
2. **Keep Tier A deterministic NLP for real-time keystroke/interim-STT highlighting (`<2ms`)**, and reserve Tier B (Gemini Nano / ONNX NLI / Local SLM) for final cast adjudication and custom coaching tips.
3. **Reuse `public/audio/wizard/chapter-1-scroll.mp3` as the zero-shot voice prompt** when running Layer 2 local cloning (Chatterbox / `mlx-audio`), making dynamically synthesized coaching lines acoustically seamless with our pre-baked Gemini `Algenib` story clips.

---

## Pillar 1: Local Zero-Token Text-to-Speech (Gandalf / Dumbledore Wizard Voice)

Currently, [`server/services/ttsService.js`](../server/services/ttsService.js) calls `gemini-3.8-flash-tts` (voice `Algenib`, elderly British wizard mentor style) for dynamic coaching lines, while scripted zone lines play instantly from [`public/audio/wizard/`](../public/audio/wizard/). Replacing dynamic Gemini TTS locally requires balancing **download footprint**, **Time-to-First-Audio (TTFA)**, **British gravitas**, and **browser vs. sidecar complexity**.

### 1.1 Candidate Deep-Dive

#### A. Kokoro-82M (`kokoro-js` / ONNX Runtime WebGPU & WASM / `mlx-audio`)
- **What it is:** An 82M-parameter open-weight neural TTS model (`onnx-community/Kokoro-82M-v1.0-ONNX`) runnable directly inside a browser Web Worker via `kokoro-js` or locally via Python/MLX (`mlx-audio`).
- **Footprint by Quantization (`dtype`):**
  - `fp32`: ~326 MB (most stable on WebGPU)
  - `fp16`: ~163 MB (good WebGPU balance)
  - `q8`: **~92.4 MB** (sweet spot for WASM/CPU and fast IndexedDB caching)
  - `q4` / `q4f16`: ~154–305 MB (mixed precision; minor prosody trade-offs)
- **British Male Voices:**
  - `bm_george`: Best UK male option in Kokoro (community Grade C / target-style B broadcast baritone). Cleanest base timbre for an Archmage.
  - `bm_lewis`: Grade D+ (warmer, slightly rougher cadence).
  - `bm_daniel`: Grade D (lighter training data; less consistent on fantasy proper nouns).
- **Wizard Voice Tuning Recipe (Zero Extra Model Cost):** Because `bm_george` sounds like a crisp 40-year-old British narrator out of the box, run the synthesized PCM through a lightweight **Web Audio API DSP chain** before playback:
  - Slight tempo/pitch drop (`speed: 0.90–0.93` in Kokoro or `playbackRate: 0.94` without pitch preservation for subtle deeper resonance).
  - Warm low-shelf EQ (`+3 dB` at `160 Hz`) + gentle high-shelf roll-off (`-2 dB` at `6 kHz`) to add elderly chest resonance.
  - Subtle convolver reverb (`10–15%` wet mix, short stone-hall impulse) to match the Archmage's Sanctum aesthetic.
- **Latency:** Using `kokoro-js`'s `TextSplitterStream`, audio streams sentence-by-sentence. Warm WebGPU TTFA is typically **~150–350ms**; WASM CPU is **~400–900ms** (still well within our 8-second timeout and faster than cloud round-trips on slow networks).

#### B. Piper TTS (ONNX)
- **What it is:** Ultra-lightweight VITS-based ONNX TTS built for offline edge devices (Home Assistant, Raspberry Pi, Node/Python sidecars, and experimental WASM builds like `@mintplex-labs/piper-tts-web`).
- **British Male Voices:**
  - `en_GB-alan-medium`: Crisp, classic British male (~60 MB).
  - `en_GB-northern_english_male-medium`: Distinct Northern UK accent (~60 MB) with charming storybook character.
- **Footprint & Latency:** **30–65 MB** per voice (`low`/`medium`), **<50ms TTFA** on a single CPU core — zero GPU/NPU required.
- **Trade-off:** No zero-shot voice cloning, and prosody is flatter/more robotic than Kokoro-82M or Gemini `Algenib`. Best as an ultra-fast low-spec CPU fallback.

#### C. Local Zero-Shot Voice Cloning (Chatterbox TTS, F5-TTS, CosyVoice)
Because we already ship [`public/audio/wizard/chapter-1-scroll.mp3`](../public/audio/wizard/chapter-1-scroll.mp3) (studio-clean Gemini `Algenib` wizard narration), a local sidecar can **clone our exact Archmage voice** from a 7–10 second slice of that file:
- **Chatterbox TTS (Resemble AI):** ~1B parameters, **MIT license** (safe for commercial/hackathon distribution), needs only ~7s reference audio, achieves **~150–200ms** streaming TTFA on consumer GPUs/Apple Silicon (also supported in `mlx-audio` on macOS). Includes optional PerTh audio watermarking. **Best overall cloning choice.**
- **F5-TTS:** Non-autoregressive flow-matching/diffusion (~0.5B–1B, ~1–2 GB weights). Arguably the most natural, theatrical emotional prosody from a ~10s reference clip, with **~250–350ms** GPU TTFA. **License caveat:** Code is MIT, but pre-trained weights are `CC-BY-NC` (non-commercial).
- **CosyVoice (Alibaba):** ~1B+ token-based autoregressive model (~4–6 GB VRAM), **~150–250ms** streaming TTFA, excels at cross-lingual cloning and expressive pauses/laughs, heavier footprint.

#### D. Zero-Footprint OS & Browser Fallbacks
- **macOS `say` (Local Node Sidecar on macOS):** Zero download. `say -v Daniel -r 165 -o /tmp/line.aiff` (or Enhanced/Premium Siri UK voices like `Arthur`, `Daniel (Enhanced)`). Instant `<80ms` synthesis; can be spawned from `server/services/ttsService.js` when `process.platform === "darwin"`.
- **Web Speech API (`window.speechSynthesis`):** 0 MB, built into every browser. Filter `speechSynthesis.getVoices()` for `en-GB` male voices (`Google UK English Male`, `Daniel`, `Microsoft Ryan Online/Natural`, `Arthur`) with `rate = 0.88`, `pitch = 0.82`. Quality varies wildly by OS, so keep it as the universal last-resort floor.

### 1.2 Local TTS Comparison Matrix

| Engine | Footprint (Disk / RAM) | Warm TTFA | Wizard Voice Quality | Zero-Shot Cloning? | Runtime Location | License | Recommended Role |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **Static `.mp3` Clips** (Existing) | ~4.7 MB total | **0 ms** (instant) | **10/10** (Gemini `Algenib`) | N/A (pre-baked) | Browser static assets | Project-owned | **Primary** for all scripted story/zone/ring lines |
| **Kokoro-82M (`kokoro-js`)** | **92 MB (`q8`)** – 163 MB (`fp16`) | 150–350ms (WebGPU) / 400–900ms (WASM) | **8/10** (`bm_george` + wizard EQ/reverb) | No | **Browser Web Worker** (or `mlx-audio`) | Apache 2.0 | **Default local dynamic TTS** (zero-install) |
| **Chatterbox TTS** | ~1.5–2 GB (~3–4 GB VRAM/UMA) | 150–200ms (GPU/MLX) | **9.5/10** (clones `chapter-1-scroll.mp3`) | **Yes (~7s ref)** | Local Python/MLX Sidecar | **MIT** | **Premium local sidecar** (exact `Algenib` continuity) |
| **F5-TTS** | ~1–2 GB (~3–4 GB VRAM) | 250–350ms (GPU) | **9.5/10** (theatrical prosody) | **Yes (~10s ref)** | Local Python/MLX Sidecar | MIT code / **CC-BY-NC weights** | Optional dev/non-commercial cloning |
| **CosyVoice** | ~1.5–2.5 GB (~4–6 GB VRAM) | 150–250ms (GPU) | **9/10** (expressive) | **Yes** | Local Python Sidecar | Apache 2.0 | Alternative heavy sidecar |
| **Piper TTS (ONNX)** | **30–65 MB** (`en_GB-alan-medium`) | **<50ms** (CPU) | **6.5/10** (clean, slightly flat) | No | Node/Python Sidecar or WASM | MIT | Ultra-fast low-spec CPU fallback |
| **macOS `say` / Web Speech API** | **0 MB** | <80ms | **5–6.5/10** (OS-dependent) | No | OS / Browser native | Built-in | Universal Layer-0 fallback |

### 1.3 Browser vs. Local Node Sidecar Trade-offs
- **Browser (`kokoro-js` in Web Worker):** Zero setup for players running `npm run dev` or opening a static build; caches the ~92 MB Q8 ONNX model in the browser Cache API / IndexedDB after first load; offloads audio rendering to WebGPU without touching the Express server. Downside: cannot run 1B+ cloning models smoothly inside browser tab memory limits.
- **Local Sidecar (Express → localhost TTS server / `mlx-audio` / Chatterbox):** Unlocks true zero-shot cloning of `Algenib`, native Apple Silicon MLX / NVIDIA CUDA / Windows NPU speed, and disk-backed LRU WAV caching shared across browser reloads. Downside: requires the user to run a local Python/MLX/Docker service.
- **Recommended TTS Waterfall:**
  1. Exact match in `public/audio/wizard/manifest.json` (0 ms, 0 tokens).
  2. Optional local sidecar (`http://localhost:8880/v1/audio/speech` — Chatterbox/Kokoro-MLX/Piper) if detected at startup.
  3. In-browser `kokoro-js` (`bm_george`, `q8` on WASM or `fp16`/`fp32` on WebGPU) + Web Audio wizard EQ.
  4. macOS `say` (via `/api/tts` local fallback on `darwin`) → Web Speech API `speechSynthesis`.

---

## Pillar 2: Local Incantation Judging (Upgrading Beyond Current Regex)

### 2.1 Audit of Current `shared/promptEvaluator.js`
Reading [`shared/promptEvaluator.js`](../shared/promptEvaluator.js) reveals a very clean, zero-dependency design:
- `analyzePromptLocally()` runs regexes (`ACTION_VERBS_RE`, `OUTCOME_PHRASES_RE`, `FAMILIAR_OR_POSITION_RE`, `NEGATIVE_GUARDRAIL_RE`, `SCOPE_LIMIT_RE`, `PROTECTED_ENTITY_RE`, `VERIFY_PHRASES_RE`, `VERIFY_TARGET_RE`) plus dynamic encounter keyword regexes (`targetName`, `targetWeakSpot`, `hazards`) in `<1ms`.
- `computeSpellOutcome()` maps the 4 habit probabilities (`clear_goal`, `context_pointing`, `constraints_guardrails`, `verification`) to `critical` / `solid` / `miscast`, mana cost, XP, familiar triggers, and deterministic 1-line tips.

**Where current regex-only judging breaks down in real voice/text play:**
1. **Morphology & STT Typos:** Word-boundary regexes miss inflections (`freezing`, `blasted`, `verifying`, `shielding`) and minor Web Speech API transcription errors (`gloving core`, `lanturns`, `hyrdra`, `decoy's`).
2. **Negation-Target Inversion (False Positives):** *"Don't freeze the Imp"* matches `ACTION_VERBS_RE` (`freeze`), `targetRe` (`imp`), AND `NEGATIVE_GUARDRAIL_RE` (`don't`) — rewarding a prompt that literally cancels the attack!
3. **Constraint-Scope Misbinding:** *"Avoid the Imp and blast the lanterns"* matches `NEGATIVE_GUARDRAIL_RE`, `PROTECTED_ENTITY_RE`, `ACTION_VERBS_RE`, and `targetRe` — scoring high even though the player inverted the target and the hazard.
4. **Paraphrase Blindness:** Natural kid/adult phrasings like *"make sure it casts a silhouette before you strike"* or *"keep the hanging lights intact"* miss literal regex vocabularies.
5. **Clause Ordering & Temporal Logic:** *"Strike the hydra, then check if it's real"* gives full verification credit even though verifying *after* blasting defeats the purpose of spotting a mirage.

---

### 2.2 Tier A: 0 MB Upgraded Deterministic NLP (`<2ms`, Pure ESM)

We can upgrade [`shared/promptEvaluator.js`](../shared/promptEvaluator.js) with **zero external dependencies and 0 MB download** to eliminate ~75% of regex false positives while preserving `<2ms` real-time Duolingo rune highlighting:

1. **Lightweight Stemmer & Irregular Verb Table (~60 lines of JS):**
   - Normalize inflections (`-ing`, `-ed`, `-es`, `-s`) and map common fantasy/action irregulars (`froze/frozen → freeze`, `struck → strike`, `lit → light`, `kept → keep`, `held → hold`, `shot → shoot`).
2. **Bounded Fuzzy Target/Hazard Matcher (Damerau-Levenshtein):**
   - For dynamic encounter terms (`targetName`, `targetWeakSpot`, `hazards`, familiar names), allow edit distance `≤ 1` for 5–7 char words and `≤ 2` for `≥ 8` char words (with first-character match guard to avoid spurious hits). Instantly fixes STT misspellings like `lanterens` → `lanterns` or `gloving` → `glowing`.
3. **Clause Segmentation + Negation/Scope Binding:**
   - Split the transcript into clauses on `,`, `;`, `and`, `but`, `then`, `before`, `after`, `while`, `without`, `except`, `only`.
   - Within each clause, tag whether a negation/avoidance cue (`don't`, `avoid`, `never`, `spare`, `keep ... safe`, `without`) governs a **protected entity/hazard** (valid `constraints_guardrails` bonus: `+0.60`) versus the **primary target** (penalty on `clear_goal`: `-0.35`, no guardrail credit).
   - Detect **inverted hazard attacks** (action verb + protected entity in an *affirmative* clause, e.g., *"blast the lanterns"*) and trigger a guardrail penalty + specific coach tip.
4. **Temporal Ordering Check (Verification Before Action):**
   - Compare character offsets of verification clauses vs. offensive action clauses, or detect explicit connectors (`before striking`, `first verify`, `if real then`). Reward pre-action verification (`+0.15` bonus) over post-action checks.
5. **Expanded Semantic Frame Lexicon:**
   - Group synonyms into frames (e.g., `VERIFY_EVIDENCE`: `shadow`, `silhouette`, `reflection`, `footprint`, `aura`, `flicker`, `glitch`, `real`, `fake`, `authentic`; `PROTECT_ACTION`: `spare`, `intact`, `unharmed`, `untouched`, `safe`, `clear of`).

---

### 2.3 Tier B: Local Semantic Models (NLI, Embeddings, Chrome Built-in AI & Small LLMs)

For **final cast adjudication** (on submit, where `50–400ms` is imperceptible during the spell-cast windup animation) and **custom dynamic coaching**, we have three strong 2025–2026 local AI options:

#### Option B1: ONNX Zero-Shot NLI & Embedding Classifiers (`Transformers.js v3`, WebGPU / WebNN / WASM)
- **How it works:** Runs entirely inside a browser **Web Worker** using `@huggingface/transformers` v3. Never blocks the 60fps Three.js/React canvas.
- **Two Sub-Approaches:**
  1. **Embedding Prototype Similarity (`Xenova/all-MiniLM-L6-v2`, Q8 ~25–30 MB):** Embed the player's incantation once (**15–40ms on WebGPU**, 80–150ms on WASM) and compute cosine similarity against 4 pre-embedded habit prototype banks + encounter target/hazard descriptions. Ultra-fast, tiny footprint, great for paraphrase recall.
  2. **Zero-Shot NLI Classifier (`Xenova/nli-deberta-v3-small`, Q8 ~70–80 MB):** Evaluates `(premise = incantation, hypothesis = habit statement)` for all 4 habits in a batched forward pass (**50–90ms on WebGPU**, 200–350ms on WASM). NLI models natively understand **negation, entailment, and contradiction** — solving *"don't hit the imp"* vs *"don't hit the lanterns"* accurately.
- **Best use in Genie Grimoire:** Ideal **always-available in-browser semantic booster** blended `60/40` with Tier A probabilities when no LLM is present.

#### Option B2: Chrome Built-in AI (`LanguageModel` / Prompt API — Gemini Nano)
- **What it is:** Google's on-device **Gemini Nano** managed directly by Chrome/Edge — **0 MB app download** and **0 cloud tokens**.
- **2025–2026 Status:**
  - Dedicated APIs (`Translator`, `LanguageDetector`, `Summarizer`) reached **Stable** starting Chrome 138+.
  - `LanguageModel` (Prompt API) is **Stable for Chrome Extensions** and in **Origin Trial / experimental flag** (`#prompt-api-for-gemini-nano`) on open web origins.
  - Supports **`responseConstraint` with JSON Schema** (since Chrome 137+), guaranteeing strict, valid JSON output matching Genie Grimoire's 4-habit rubric schema without markdown drift.
- **Hardware Prerequisites:** Desktop only (Windows 10/11, macOS 13+, Linux, Chromebook Plus), `≥ 22 GB` free disk space on profile volume, and either a GPU with `> 4 GB VRAM` or `≥ 16 GB RAM` + `≥ 4 CPU cores`.
- **Integration Pattern:**
  ```javascript
  if (typeof LanguageModel !== "undefined") {
    const status = await LanguageModel.availability();
    if (status === "available" || status === "readily") {
      const session = await LanguageModel.create({
        initialPrompts: [{ role: "system", content: GRIMOIRE_JUDGE_SYSTEM_PROMPT }],
      });
      const jsonStr = await session.prompt(incantationContext, {
        responseConstraint: HABIT_SCORE_JSON_SCHEMA,
      });
    }
  }
  ```

#### Option B3: Local Small LLMs (In-Browser WebLLM vs. Local Sidecar)
| Model | Params / Q4 Footprint | Structured JSON Fidelity | Strengths for Genie Grimoire | Best Runtime |
| :--- | :--- | :--- | :--- | :--- |
| **`gemma-3-1b-it`** | 1B (~700 MB Q4) | Good with strict grammar | Ultra-fast in browser, tiny RAM; keep JSON schema flat & concise | WebLLM (WebGPU), Ollama, MLX |
| **`gemma-3n` (E2B / E4B)** | E2B (~1.3–2.9 GB) / E4B (~2.5–4.2 GB) | Very Good | Google's MatFormer/PLE edge architecture; native multimodal (text + audio + image) — future path for **direct voice-to-judge without separate STT** | Ollama, `llama.cpp`, MLX, LiteRT |
| **`Qwen3` (1.7B / 4B)** | 1.7B (~1.1 GB) / 4B (~2.5 GB) | **Excellent** | Best-in-class JSON/tool calling at 4B. **Critical:** disable `<think>` reasoning mode (`/no_think` or template flag) to avoid 2–3x latency spikes | Ollama, MLX, WebLLM, Foundry Local |
| **`Phi-4-mini` (3.8B)** | 3.8B (~2.5–3 GB) | **Excellent** | Exceptional logical constraint/negation reasoning and rock-solid JSON schema compliance; first-class Windows NPU support | **Foundry Local (NPU)**, Ollama, MLX, WebLLM |

**Critical Engineering Rule for 1B–4B Models:** Never rely on prompt instructions alone (*"output valid JSON"*). Always enforce **grammar-constrained decoding**:
- **Ollama:** Pass the JSON schema in the `format` field of `/api/chat`.
- **Foundry Local / `llama.cpp` / Lemonade:** Use `response_format: { type: "json_schema", json_schema: ... }`.
- **WebLLM (MLC-LLM):** Pass `response_format: { type: "json_object", schema: ... }` (enforced via XGrammar logit masking in-browser).
- **MLX (`mlx-lm`):** Pair with Outlines / `mlx-lm` grammar logit processors.

### 2.4 Local Incantation Judging Comparison Matrix

| Approach | Download Size | Latency (Warm) | Negation & Scope Accuracy | Custom Wizard Coach Tip? | Offline / Zero-Token? |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Current Regex (`promptEvaluator.js`)** | 0 MB | `<1 ms` | Low (breaks on inverted targets/typos) | Template only | 100% |
| **Tier A: Upgraded Deterministic NLP** | **0 MB** | **`<2 ms`** | Medium-High (clause/scope + fuzzy) | Richer templates | 100% |
| **Tier B1: ONNX MiniLM / DeBERTa NLI (Web Worker)** | 25–80 MB | `15–90 ms` (WebGPU/WebNN) | High (semantic entailment) | Template only | 100% |
| **Tier B2: Chrome Built-in AI (Gemini Nano)** | **0 MB** (browser-managed) | `150–400 ms` | High (with `responseConstraint`) | **Yes** (1-line custom tip) | 100% |
| **Tier B3a: WebLLM (`gemma-3-1b-it` / `Qwen3-1.7B`)** | 700 MB – 1.2 GB | `150–500 ms` (WebGPU) | High (XGrammar JSON) | **Yes** | 100% |
| **Tier B3b: Local Sidecar (`Phi-4-mini` / `Qwen3-4B` / `gemma-3n-E2B`)** | 1.3–3.0 GB | **`80–300 ms`** (NPU/MLX/GPU) | **Very High** (near cloud Flash-Lite) | **Yes** (rich persona coaching) | 100% |

---

## Pillar 3: Leveraging Desktop NPUs Across All 4 Silicon Ecosystems (2025–2026)

Modern 2025–2026 laptops ship dedicated 16–50+ TOPS Neural Processing Units (NPUs) designed specifically to run quantized INT4/INT8/FP16 transformers at 2–8W without starving the GPU (which Genie Grimoire needs for smooth 60fps Three.js/Canvas spell VFX!).

### 3.1 Ecosystem-by-Ecosystem Breakdown

#### 1. Apple Silicon (M1–M4+ Neural Engine & Unified Memory)
- **Hardware Advantage:** Unified Memory Architecture (UMA) lets CPU, Metal GPU, and the 16-core Apple Neural Engine (ANE) share model weights with zero host-to-device copies.
- **Native SDKs & Runtimes:**
  - **MLX (`mlx-lm` / `mlx-audio`):** Apple's open-source array framework on Metal/UMA. Fastest open-weight inference on macOS for both LLMs (`gemma-3n`, `Phi-4-mini`, `Qwen3`) and TTS (`Kokoro`, `Chatterbox`, `F5-TTS`). Ollama also integrates MLX acceleration on Apple Silicon.
  - **Core ML (`coremltools` / `.mlpackage`) & Core AI:** Direct ANE execution for compiled ONNX/PyTorch encoders (NLI, embeddings, WhisperKit ASR).
  - **Apple Foundation Models Framework:** Native macOS/Swift API exposing Apple's on-device ~3B model with `@Generable` structured output macros (ideal if Genie Grimoire ever ships a native macOS wrapper or local Swift helper daemon).
  - **ONNX Runtime CoreML EP (`onnxruntime-node`):** Supported out of the box for running ONNX models on ANE/Metal.
- **Browser Path:** **WebGPU (Metal)** is rock-solid in Chrome/Safari/Edge on macOS; **WebNN (`navigator.ml`)** routes directly to **Core ML** under the hood in Chromium builds.

#### 2. Intel Core Ultra (AI Boost NPU — Meteor Lake / Lunar Lake / Arrow Lake)
- **Hardware Advantage:** Integrated Intel AI Boost NPU (up to 48 TOPS on Lunar Lake) alongside Arc iGPU.
- **Native SDKs & Runtimes:**
  - **OpenVINO & `onnxruntime-openvino` (OpenVINO EP):** Intel's primary NPU/iGPU compiler and ONNX Runtime Execution Provider. Excels at INT4/INT8 quantized SLMs (`Phi-4-mini`, `Qwen3`) and encoder models (DeBERTa/MiniLM).
  - **Windows ML & Microsoft Foundry Local:** Microsoft's 2025–2026 local runtime dynamically fetches the **OpenVINO EP** via Windows Update and exposes an **OpenAI-compatible REST API** (`http://localhost:<port>/v1/chat/completions`) targeting the Intel NPU automatically (`winget install Microsoft.FoundryLocal`).
  - **DirectML:** Broad fallback across Intel Arc iGPUs.
- **Browser Path:** **WebNN (`navigator.ml`, `deviceType: 'npu'`)** in Edge/Chrome bridges to DirectML/OpenVINO on Windows.

#### 3. AMD Ryzen AI (XDNA / XDNA 2 NPU — Ryzen AI 300 Series+)
- **Hardware Advantage:** XDNA 2 NPU delivers 50+ TOPS (INT8/BF16 block floating point) paired with Radeon RDNA 3.5 iGPU.
- **Native SDKs & Runtimes:**
  - **AMD Ryzen AI Software (1.7+) & Vitis AI EP:** Maps quantized ONNX graphs directly onto the XDNA NPU tiles.
  - **Lemonade SDK:** AMD's open-source multi-vendor LLM toolkit built on `onnxruntime-genai` (OGA) and `llama.cpp`. Supports **hybrid NPU + iGPU execution** (prefill on NPU, decode on iGPU/NPU) and exposes a drop-in **OpenAI-compatible localhost server** for `Qwen`, `Llama`, `Phi`, and `DeepSeek-R1-Distill` models.
  - **Windows ML / Foundry Local & DirectML:** Foundry Local dynamically loads AMD Vitis AI EP (NPU) or DirectML (Radeon iGPU) without manual driver bundling.
- **Browser Path:** **WebGPU** (Radeon iGPU) + **WebNN** (`deviceType: 'npu'` via DirectML/Windows ML).

#### 4. Qualcomm Snapdragon X Elite / Plus (Hexagon NPU — Copilot+ PCs)
- **Hardware Advantage:** 45 TOPS Hexagon NPU with industry-leading performance-per-watt on Windows-on-ARM laptops.
- **Native SDKs & Runtimes:**
  - **Qualcomm AI Hub & QNN EP (`onnxruntime-qnn`):** The Qualcomm Neural Network Execution Provider compiles quantized ONNX graphs directly to the Hexagon NPU. Qualcomm AI Hub hosts pre-quantized, NPU-verified checkpoints (including Whisper, MiniLM, DeBERTa, and Phi/Llama/Gemma variants).
  - **Windows ML & Microsoft Foundry Local:** First-class Copilot+ PC integration — automatically provisions the QNN EP and serves `Phi-4-mini` / `Qwen` over localhost OpenAI-compatible HTTP.
  - **DirectML:** Fallback to Adreno GPU.
- **Browser Path:** **WebNN (`navigator.ml`, `deviceType: 'npu'`)** in Chromium/Edge maps to QNN/DirectML on Snapdragon X.

### 3.2 WebNN (`navigator.ml`) & `onnxruntime-node` Reality Check
- **WebNN (`navigator.ml`) Status (2025–2026):** W3C Candidate Recommendation with `MLTensor` zero-copy WebGPU buffer sharing. Available in Chromium (Chrome/Edge) across Windows (DirectML/Windows ML), macOS (Core ML), and Android/Linux (LiteRT/XNNPACK), though still rolling out behind flags (`#web-machine-learning-neural-network`) or Canary/Beta channels for `deviceType: 'npu'`. **Always feature-detect (`'ml' in navigator`) and gracefully fall back `webnn (npu)` → `webgpu` → `wasm`.**
- **Why NOT to bundle all 4 NPU EPs into `onnxruntime-node`:** While `onnxruntime-node` supports `executionProviders: ['coreml', 'directml', 'cpu']`, specialized NPU EPs (`openvino`, `qnn`, `vitisai`) typically require **custom C++ builds from source** and host-matched shared libraries. Shipping a single Node repo that tries to compile 4 vendor EPs is a maintenance nightmare. Instead, **treat native NPU acceleration as an HTTP sidecar contract**: let **Foundry Local** (Windows Intel/AMD/Qualcomm), **Lemonade SDK** (AMD), or **Ollama / MLX** (macOS/Linux) own the silicon drivers, while Genie Grimoire simply speaks standard OpenAI-compatible JSON over `localhost`.

### 3.3 Cross-Silicon NPU Ecosystem Matrix

| Silicon Vendor | NPU Hardware | In-Browser Acceleration | Native ONNX EP | Recommended Local LLM Sidecar (OpenAI API) | Recommended Local TTS Sidecar |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Apple Silicon** (M1–M4+) | Apple Neural Engine (ANE) + Metal UMA | WebGPU (Metal) + WebNN → Core ML | `CoreMLExecutionProvider` | **Ollama (MLX)** or **`mlx-lm` server** | **`mlx-audio`** (Kokoro / Chatterbox) or macOS `say` |
| **Intel Core Ultra** | Intel AI Boost NPU | WebNN (`npu`) → DirectML/OpenVINO + WebGPU | `OpenVINOExecutionProvider` | **Microsoft Foundry Local** (OpenVINO EP) or Ollama | **Piper ONNX** / Kokoro ONNX (OpenVINO) |
| **AMD Ryzen AI** | XDNA / XDNA 2 NPU | WebGPU (Radeon) + WebNN (`npu`) | `VitisAIExecutionProvider` | **AMD Lemonade SDK** or **Foundry Local** | **Chatterbox** (Radeon/CPU) / **Piper ONNX** |
| **Qualcomm Snapdragon X** | Hexagon NPU (45 TOPS) | WebNN (`npu`) → QNN/DirectML + WebGPU | `QNNExecutionProvider` | **Microsoft Foundry Local** (QNN EP) | **Piper ONNX** / Kokoro ONNX (QNN/CPU) |

---

## The Unifying Architecture for Genie Grimoire

Instead of picking one fragile runtime, Genie Grimoire should implement a **Unified Capability-Probing Local Stack** that automatically upgrades itself based on whatever hardware is present — while guaranteeing **100% playability at 0 MB / 0 tokens** on any machine.

```mermaid
flowchart TD
    Player["Player Voice / Text Incantation"] --> LiveTier["Layer 0: Upgraded Tier A NLP (<2ms)\nshared/promptEvaluator.js\n(Live Rune Highlights + Negation/Scope)"]
    LiveTier --> CastSubmit{"On Spell Cast Submit"}

    CastSubmit --> JudgeProbe["Local Judge Router\n(Auto-Probed at Startup)"]
    JudgeProbe -->|"1. Detected on localhost"| SidecarLLM["Layer 2: Local NPU/GPU Sidecar\nFoundry Local / Lemonade / Ollama / MLX\n(Phi-4-mini / Qwen3-4B / gemma-3n-E2B)\nStrict JSON Schema"]
    JudgeProbe -->|"2. Chrome LanguageModel ready"| NanoLLM["Layer 1A: Chrome Built-in AI\nGemini Nano (0 MB Download)\nresponseConstraint JSON Schema"]
    JudgeProbe -->|"3. Web Worker Cached"| OnnxNLI["Layer 1B: Transformers.js v3 Worker\nDeBERTa-v3-small NLI / MiniLM\nWebNN (NPU) -> WebGPU -> WASM"]
    JudgeProbe -->|"4. Zero-Download Fallback"| TierAFinal["Layer 0: Upgraded Tier A NLP\n(100% Deterministic Fallback)"]

    SidecarLLM --> Outcome["shared/promptEvaluator.js\ncomputeSpellOutcome()"]
    NanoLLM --> Outcome
    OnnxNLI --> Outcome
    TierAFinal --> Outcome

    Outcome --> VoiceRouter["Local Wizard Voice Router"]
    VoiceRouter -->|"1. Scripted Line Hit"| StaticMP3["public/audio/wizard/*.mp3\n(0ms, Gemini Algenib)"]
    VoiceRouter -->|"2. Local TTS Sidecar"| SidecarTTS["Layer 2: Chatterbox / mlx-audio\n(Zero-Shot Cloned from chapter-1-scroll.mp3)\nor Piper ONNX"]
    VoiceRouter -->|"3. In-Browser Worker"| KokoroWeb["Layer 1: kokoro-js (bm_george Q8 ~92MB)\nWebGPU/WASM + Web Audio Wizard EQ/Reverb"]
    VoiceRouter -->|"4. Zero-MB Fallback"| NativeTTS["Layer 0: macOS say / Web Speech API\n(en-GB Male, rate 0.88, pitch 0.82)"]
```

### Unified Sidecar Discovery Contract (`localhost`)
At server startup (and via `GET /api/capabilities`), Express probes a single configurable `LOCAL_LLM_BASE_URL` (plus well-known localhost defaults with a `250ms` timeout):
- **Ollama:** `http://127.0.0.1:11434/v1`
- **LM Studio / MLX-LM / Lemonade SDK:** `http://127.0.0.1:1234/v1` or `http://127.0.0.1:8000/v1`
- **Microsoft Foundry Local:** dynamically discovered via `foundry service status` or `LOCAL_LLM_BASE_URL`
- **Local TTS Sidecar (Chatterbox / Kokoro-FastAPI / Piper):** `http://127.0.0.1:8880/v1/audio/speech`

Because all four NPU ecosystems expose an **OpenAI-compatible `/v1/chat/completions`** endpoint, Genie Grimoire needs **only one ~80-line `localLlmService.js` client** (using native `fetch`, zero new npm packages!) to harness Apple Silicon, Intel AI Boost, AMD XDNA 2, and Qualcomm Hexagon NPUs seamlessly.

---

## Phased Build Recommendation

| Phase | Deliverables | Effort | Token Savings | Primary Files Touched |
| :--- | :--- | :--- | :--- | :--- |
| **Phase 1: Zero-MB Core Upgrade** | Upgrade [`shared/promptEvaluator.js`](../shared/promptEvaluator.js) to **Tier A NLP** (stemming, fuzzy target/hazard matching, negation-target inversion check, clause ordering). Add macOS `say` / Web Speech `en-GB` fallback in TTS chain. | **Small (2–4 hrs)** | **100% playable offline** | `shared/promptEvaluator.js`, `server/services/ttsService.js`, client audio hook |
| **Phase 2: In-Browser Zero-Install AI** | Add a dedicated Web Worker running **`kokoro-js`** (`bm_george`, `q8`, `TextSplitterStream`) + Web Audio wizard EQ/reverb. Add **Chrome Built-in AI (`LanguageModel`)** probe with JSON schema `responseConstraint`. | **Medium (1 day)** | **100% zero-token** with neural wizard voice & LLM judging in Chrome | `src/workers/kokoroWorker.js`, `src/services/localAiJudge.js` |
| **Phase 3: Cross-Silicon NPU Sidecar Bridge** | Add `LOCAL_LLM_BASE_URL` & `LOCAL_TTS_BASE_URL` auto-discovery in Express speaking OpenAI-compatible JSON schema (`Phi-4-mini` / `Qwen3-4B` / `gemma-3n-E2B`) + Chatterbox/Piper TTS. Document 1-command setup scripts for **Ollama/MLX (Mac)**, **Foundry Local (Intel/Qualcomm/AMD Windows)**, and **Lemonade SDK (AMD)**. | **Medium (1 day)** | **100% zero-token** + exact `Algenib` cloned voice + NPU offload | `server/services/localLlmService.js`, `server/services/ttsService.js`, `docs/local-npu-setup.md` |
| **Phase 4: WebNN NPU & ONNX NLI Worker** | Add `Transformers.js v3` Web Worker running `Xenova/nli-deberta-v3-small` (`q8`) with `executionProviders: ['webnn' (npu), 'webgpu', 'wasm']` as the universal non-Chrome semantic judge fallback. | **Medium (1 day)** | Universal semantic judging across Safari, Firefox, Edge, Chrome | `src/workers/nliJudgeWorker.js` |

### Bottom-Line Recommendation for Immediate Next Step
Start with **Phase 1 + Phase 2**: upgrading `shared/promptEvaluator.js` with Tier A negation/scope/fuzzy NLP gives an immediate accuracy leap at **0 MB / `<2ms`**, while adding `kokoro-js` (`bm_george` + wizard EQ) and Chrome `LanguageModel` (Gemini Nano) delivers a magical, **zero-install, zero-token** browser experience. Then layer **Phase 3**'s single OpenAI-compatible localhost bridge to unlock full desktop NPU acceleration across Apple, Intel, AMD, and Qualcomm without maintaining a single native C++ Execution Provider binary.
