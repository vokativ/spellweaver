#!/usr/bin/env node
/**
 * Spellweaver preflight check — works on Windows, macOS and Linux with only
 * Node built-ins (so it can run before `npm install`, and on old Node versions
 * it still prints a helpful upgrade message instead of a syntax error).
 *
 *   npm run doctor               full report
 *   npm run doctor -- --check-key   also verify GEMINI_API_KEY + models with Google (network call)
 *   node scripts/doctor.mjs --quick [--prod]   fast hard-failure check used by `npm run dev` / `npm start`
 *
 * Never prints the API key itself.
 */

import fs from "node:fs";
import net from "node:net";
import http from "node:http";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const args = new Set(process.argv.slice(2));
const QUICK = args.has("--quick");
const PROD = args.has("--prod");
const CHECK_KEY = args.has("--check-key");
const IS_WIN = process.platform === "win32";
const MIN_NODE_MAJOR = 22;

const useColor = process.stdout.isTTY && !process.env.NO_COLOR;
const paint = (code, s) => (useColor ? `\x1b[${code}m${s}\x1b[0m` : s);
const TAG = {
  ok: paint("32", "[ OK ]"),
  warn: paint("33", "[WARN]"),
  fail: paint("31", "[FAIL]"),
  info: paint("36", "[INFO]"),
};

let failures = 0;
let warnings = 0;
const report = (level, msg, hint) => {
  if (level === "fail") failures++;
  if (level === "warn") warnings++;
  if (QUICK && (level === "ok" || level === "info")) return;
  console.log(`${TAG[level]} ${msg}`);
  if (hint) console.log(`       ${paint("2", "→ " + hint)}`);
};
const section = (title) => {
  if (!QUICK) console.log(`\n${paint("1", title)}`);
};

function run(cmd, cmdArgs) {
  // shell:true lets Windows resolve .cmd shims (npm.cmd, gcloud.cmd)
  const res = spawnSync(cmd, cmdArgs, { encoding: "utf8", shell: IS_WIN, timeout: 15000 });
  if (res.error || res.status !== 0) return null;
  return (res.stdout || res.stderr || "").trim();
}

function readEnvFile() {
  const file = path.join(ROOT, ".env");
  if (!fs.existsSync(file)) return null;
  const values = {};
  for (const rawLine of fs.readFileSync(file, "utf8").split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;
    const eq = line.indexOf("=");
    if (eq === -1) continue;
    const key = line.slice(0, eq).replace(/^export\s+/, "").trim();
    let val = line.slice(eq + 1).trim();
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
      val = val.slice(1, -1);
    }
    values[key] = val;
  }
  return values;
}

function portStatus(port, host) {
  return new Promise((resolve) => {
    const server = net.createServer();
    server.once("error", (err) => resolve(err && err.code === "EADDRINUSE" ? "busy" : "unknown"));
    server.once("listening", () => server.close(() => resolve("free")));
    server.listen(port, host);
  });
}

function probeSpellweaver(port) {
  return new Promise((resolve) => {
    const req = http.get({ host: "127.0.0.1", port, path: "/api/health", timeout: 1500 }, (res) => {
      let body = "";
      res.on("data", (c) => (body += c));
      res.on("end", () => {
        try {
          resolve(JSON.parse(body).ok === true);
        } catch {
          resolve(false);
        }
      });
    });
    req.on("error", () => resolve(false));
    req.on("timeout", () => {
      req.destroy();
      resolve(false);
    });
  });
}

async function checkPort(label, port, host, isOurs) {
  const status = await portStatus(port, host);
  if (status === "free") {
    report("ok", `${label} port ${port} is free`);
  } else if (status === "busy") {
    if (isOurs && (await probeSpellweaver(port))) {
      report("warn", `${label} port ${port} is in use by a Spellweaver server that is already running`, "Stop it first (Ctrl+C in its terminal), or just open it in your browser.");
    } else {
      report(
        "warn",
        `${label} port ${port} is in use by another program`,
        IS_WIN
          ? `Find it: netstat -ano | findstr :${port}   (or set a different port, e.g. PORT=3002 in .env)`
          : `Find it: lsof -i :${port}   (or set a different port, e.g. PORT=3002 in .env)`
      );
    }
  } else {
    report("info", `Could not test port ${port} (${label})`);
  }
}

async function main() {
  if (!QUICK) {
    console.log(paint("1", "Spellweaver doctor") + paint("2", `  (${process.platform}/${process.arch}, ${ROOT})`));
  }

  // ── Runtime ──────────────────────────────────────────────────────────────
  section("Runtime");
  const nodeMajor = Number(process.versions.node.split(".")[0]);
  if (nodeMajor >= MIN_NODE_MAJOR) {
    report("ok", `Node.js ${process.versions.node}`);
  } else {
    report(
      "fail",
      `Node.js ${process.versions.node} is too old (need ${MIN_NODE_MAJOR}+, 22 LTS recommended)`,
      IS_WIN
        ? "Install: winget install OpenJS.NodeJS.LTS   (or https://nodejs.org), then open a NEW terminal"
        : process.platform === "darwin"
          ? "Install: brew install node   (or nvm install 22, or https://nodejs.org)"
          : "Install via your package manager, nvm (nvm install 22) or https://nodejs.org"
    );
  }

  if (!QUICK) {
    const npmVersion = run("npm", ["-v"]);
    if (!npmVersion) report("warn", "npm not found on PATH", "npm ships with Node.js — reinstall Node.js.");
    else if (Number(npmVersion.split(".")[0]) < 9) report("warn", `npm ${npmVersion} is old (9+ recommended)`, "npm install -g npm@latest");
    else report("ok", `npm ${npmVersion}`);
  }

  if (IS_WIN && !QUICK) {
    if (/onedrive/i.test(ROOT)) {
      report("warn", "Project is inside a OneDrive folder", "OneDrive sync can lock node_modules files. Prefer a folder like C:\\dev\\spellweaver.");
    }
    if (ROOT.length > 120) {
      report("warn", `Project path is long (${ROOT.length} chars)`, "Deep paths can hit Windows' 260-char limit inside node_modules. Move the repo to a short path like C:\\dev\\spellweaver.");
    }
  }

  // ── Dependencies ─────────────────────────────────────────────────────────
  section("Dependencies");
  const nm = path.join(ROOT, "node_modules");
  if (!fs.existsSync(nm)) {
    report("fail", "Dependencies are not installed (no node_modules/)", "Run: npm install");
  } else {
    const required = ["express", "vite", "react", "react-dom", "@google/genai", "concurrently", "cross-env", "dotenv"];
    const missing = required.filter((p) => !fs.existsSync(path.join(nm, ...p.split("/"), "package.json")));
    if (missing.length) {
      report("fail", `Missing packages: ${missing.join(", ")}`, "Run: npm install");
    } else {
      report("ok", "npm dependencies installed");
    }

    // node_modules copied from another OS (e.g. a zip made on a Mac) lacks this platform's native binaries
    const esbuildPkg = path.join(nm, "@esbuild", `${process.platform}-${process.arch}`);
    if (fs.existsSync(path.join(nm, "esbuild")) && !fs.existsSync(esbuildPkg)) {
      report(
        "fail",
        `Build tools are missing the native binary for ${process.platform}-${process.arch}`,
        "node_modules was probably copied from another computer. Delete node_modules and run: npm install"
      );
    }

    const lockFile = path.join(ROOT, "package-lock.json");
    const installedLock = path.join(nm, ".package-lock.json");
    if (fs.existsSync(lockFile) && fs.existsSync(installedLock)) {
      if (fs.statSync(lockFile).mtimeMs > fs.statSync(installedLock).mtimeMs + 1000) {
        report("warn", "package-lock.json changed since the last install", "Run: npm install");
      }
    }
  }

  if (PROD || !QUICK) {
    const hasDist = fs.existsSync(path.join(ROOT, "dist", "index.html"));
    if (hasDist) report("ok", "Production build found (dist/)");
    else report(PROD ? "fail" : "info", "No production build yet (dist/)", "Run: npm run build   (needed for npm start, not for npm run dev)");
  }

  if (QUICK) {
    if (failures > 0) {
      console.log(paint("31", `\nSpellweaver can't start yet — fix the item(s) above, then retry. Full report: npm run doctor\n`));
      process.exit(1);
    }
    return;
  }

  // ── Configuration ────────────────────────────────────────────────────────
  section("Configuration (.env)");
  const envFile = readEnvFile();
  const env = { ...(envFile || {}), ...process.env };
  if (!envFile) {
    report("info", "No .env file — that's fine: Simulator Mode needs no key", "Optional: copy .env.example to .env  (Windows PowerShell: Copy-Item .env.example .env)");
  } else {
    report("ok", ".env file found");
  }

  const key = (env.GEMINI_API_KEY || "").trim();
  if (!key) {
    report("info", "GEMINI_API_KEY not set → offline Simulator Mode (players can still paste their own key in Settings)");
  } else {
    report("ok", "GEMINI_API_KEY is configured (value hidden)");
    if (!/^AIza[0-9A-Za-z_\-]{20,}$/.test(key)) {
      report("warn", "GEMINI_API_KEY doesn't look like a Google AI Studio key (usually starts with 'AIza')", "Re-copy it from https://aistudio.google.com/apikey — no quotes or spaces.");
    }
  }

  const gitAvailable = run("git", ["--version"]);
  if (gitAvailable && fs.existsSync(path.join(ROOT, ".git"))) {
    const tracked = run("git", ["-C", ROOT, "ls-files", ".env"]);
    if (tracked) {
      report("fail", ".env is tracked by git — your key could be committed!", "Run: git rm --cached .env   then rotate the key at https://aistudio.google.com/apikey");
    }
    const ignored = run("git", ["-C", ROOT, "check-ignore", "-q", ".env"]);
    if (ignored === null && fs.existsSync(path.join(ROOT, ".env")) && !tracked) {
      report("warn", ".env is not ignored by git", "Make sure .gitignore contains a line: .env");
    }
  }

  const host = env.HOST?.trim();
  if (host && host !== "127.0.0.1" && host !== "localhost" && key) {
    report("warn", `HOST=${host} exposes the server (and your GEMINI_API_KEY) to other machines on the network`, "Fine for a classroom you trust; otherwise remove HOST or set SERVER_KEY_ROUTES to limit what the key can be used for.");
  }

  // ── Ports ────────────────────────────────────────────────────────────────
  section("Ports");
  const apiPort = Number(env.PORT) || 3001;
  const webPort = Number(env.VITE_PORT) || 5173;
  await checkPort("Dev API (npm run dev)", apiPort, "127.0.0.1", true);
  await checkPort("Dev web UI (npm run dev)", webPort, "127.0.0.1", false);
  await checkPort("Production (npm start)", Number(env.PORT) || 8080, "0.0.0.0", true);

  // ── Optional tools ───────────────────────────────────────────────────────
  section("Optional tools");
  if (gitAvailable) report("ok", gitAvailable);
  else report("info", "git not found (only needed to clone/update the repo)", IS_WIN ? "winget install Git.Git" : "https://git-scm.com/downloads");

  const gcloud = run("gcloud", ["--version"]);
  if (gcloud) report("ok", `${gcloud.split(/\r?\n/)[0]} (for Cloud Run deploys)`);
  else report("info", "gcloud not found (only needed for ./infra/deploy-cloud-run.sh)");

  if (IS_WIN) {
    const bash = run("bash", ["--version"]);
    report(bash ? "ok" : "info", bash ? "bash available (Git Bash/WSL) for infra/*.sh scripts" : "bash not found — only needed for infra/*.sh deploy scripts (use Git Bash or WSL)");
  }

  const docker = run("docker", ["--version"]);
  if (docker) report("ok", `${docker} (optional: docker build -t spellweaver .)`);

  report("info", "Voice casting needs Chrome or Edge + microphone permission, on http://localhost or HTTPS. Typing works in every browser.");

  // ── Optional live key check ──────────────────────────────────────────────
  if (CHECK_KEY) {
    section("Gemini API key check (network)");
    if (!key) {
      report("info", "Skipped — GEMINI_API_KEY is not set");
    } else {
      await checkKeyWithGoogle(key, env);
    }
  } else if (key) {
    report("info", "Tip: npm run doctor -- --check-key  verifies the key and model names with Google");
  }

  // ── Summary ──────────────────────────────────────────────────────────────
  console.log("");
  if (failures > 0) {
    console.log(paint("31", `✗ ${failures} problem(s) must be fixed before Spellweaver can run.`));
    process.exitCode = 1;
  } else {
    console.log(paint("32", `Ready${warnings ? ` (with ${warnings} warning(s))` : ""}. Next steps:`));
    console.log("   npm run dev        → open http://localhost:" + webPort);
    console.log("   npm run build && npm start   → open http://localhost:" + (Number(env.PORT) || 8080));
    console.log("   npm run classroom            → same, and prints the class link for students on your Wi-Fi");
  }
}

async function checkKeyWithGoogle(key, env) {
  if (typeof fetch !== "function") {
    report("warn", "This Node.js version has no fetch(); skipping key check");
    return;
  }
  try {
    const res = await fetch("https://generativelanguage.googleapis.com/v1beta/models?pageSize=1000", {
      headers: { "x-goog-api-key": key },
      signal: AbortSignal.timeout(10000),
    });
    if (res.status === 400 || res.status === 401 || res.status === 403) {
      let reason = "";
      try {
        const body = await res.json();
        reason = body?.error?.details?.[0]?.reason || body?.error?.status || "";
      } catch {
        /* ignore */
      }
      const hint =
        reason === "API_KEY_INVALID"
          ? "The key is wrong, revoked or rotated. Create a new one at https://aistudio.google.com/apikey and update .env."
          : res.status === 403
            ? "The key exists but can't use the Gemini API (API not enabled, restricted key, or region). Check it in Google AI Studio."
            : "Check the key at https://aistudio.google.com/apikey";
      report("warn", `Google rejected GEMINI_API_KEY (HTTP ${res.status}${reason ? ", " + reason : ""}) — live casts will fall back to Simulator Mode`, hint);
      return;
    }
    if (!res.ok) {
      report("warn", `Could not list models (HTTP ${res.status})`);
      return;
    }
    const data = await res.json();
    const available = new Set((data.models || []).map((m) => String(m.name).replace(/^models\//, "")));
    report("ok", `GEMINI_API_KEY is valid (${available.size} models visible)`);

    const configured = {
      GEMINI_TIP_MODEL: env.GEMINI_TIP_MODEL || "gemini-3.5-flash-lite",
      GEMINI_COACH_MODEL: env.GEMINI_COACH_MODEL || "gemini-3.8-flash",
      GEMINI_TTS_MODEL: env.GEMINI_TTS_MODEL || "gemini-3.8-flash-tts",
      GEMINI_AVATAR_MODEL: env.GEMINI_AVATAR_MODEL || "gemini-3.1-flash-image",
    };
    for (const [name, model] of Object.entries(configured)) {
      if (available.has(model)) report("ok", `${name}: ${model}`);
      else report("warn", `${name}: ${model} is not listed for this key`, `That feature will fall back gracefully. Override with ${name}=<model> in .env.`);
    }
    report("info", `GEMINI_DECISIONS_MODEL (${env.GEMINI_DECISIONS_MODEL || "gemini-decision-1"}) uses the Decisions API and isn't in the models list; the in-game Settings → "Test Key" button checks it.`);
  } catch (err) {
    report("warn", `Could not reach Google to check the key (${err && err.name === "TimeoutError" ? "timeout" : "network error"})`, "Check your internet connection or proxy. Simulator Mode works offline.");
  }
}

main().catch((err) => {
  console.error(`${TAG.fail} doctor crashed: ${err && err.message}`);
  process.exit(1);
});
