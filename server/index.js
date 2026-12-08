/**
 * Spellweaver Express server (Node 20+ ESM).
 * Serves `/api/*` and, in production, the static Vite `dist/` bundle.
 *
 * Environment (all optional — see .env.example):
 *   PORT            API/app port. Default 3001 in dev, 8080 in production.
 *   HOST            Bind address. Default 127.0.0.1 in dev (a key in .env is not
 *                   reachable from your LAN), 0.0.0.0 in production / containers.
 *   CORS_ORIGINS    Comma-separated origins allowed to call the API cross-origin.
 *                   Default: none (the game itself is always same-origin).
 *   TRUST_PROXY     Set to 1 behind one reverse proxy (Cloud Run, nginx) so rate
 *                   limiting sees the real client IP.
 *   CLASS_CODE      Code in the class link that lets players use the server key
 *                   (see server/classCode.js). Unset: random when others can reach the server.
 */

import "dotenv/config";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import cors from "cors";
import express from "express";
import { resetUsage, usageSnapshot } from "./services/usageMeter.js";
import castRouter from "./routes/cast.js";
import { classLink, lanAddresses, resolveClassCode, setActiveClassCode } from "./classCode.js";
import { playtestDir, playtestEnabled, playtestRouter, playtestUsageMiddleware } from "./playtest.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, "..");
const DIST_DIR = path.join(ROOT_DIR, "dist");

export function resolveServerConfig(env = process.env) {
  const isProd = env.NODE_ENV === "production";
  const port = Number(env.PORT) || (isProd ? 8080 : 3001);
  const host = env.HOST?.trim() || (isProd ? "0.0.0.0" : "127.0.0.1");
  const corsOrigins = (env.CORS_ORIGINS || "")
    .split(",")
    .map((o) => o.trim())
    .filter(Boolean);
  const trustProxy = /^(1|true|yes)$/i.test(env.TRUST_PROXY?.trim() || "");
  return { isProd, port, host, corsOrigins, trustProxy };
}

export function createApp(config = resolveServerConfig()) {
  const app = express();

  app.disable("x-powered-by");
  if (config.trustProxy) app.set("trust proxy", 1);

  if (config.corsOrigins.length > 0) {
    app.use("/api", cors({ origin: config.corsOrigins }));
  }

  // Small bodies by default; only the photo upload, voice spells and play-test batches are big
  app.use("/api/avatar", express.json({ limit: "4mb" }));
  app.use("/api/cast", express.json({ limit: "1mb" }));
  app.use("/api/playtest", express.json({ limit: "1mb" }));
  app.use(express.json({ limit: "64kb" }));

  // Development only: token totals since start (or since the last reset), to measure a play-through
  if (!config.isProd) {
    app.get("/api/usage", (_req, res) => res.json({ ok: true, usage: usageSnapshot() }));
    app.post("/api/usage/reset", (_req, res) => {
      resetUsage();
      res.json({ ok: true });
    });
  }

  // Play-test recorder (dev, or PLAYTEST_LOG=1): per-request usage + an event log on disk
  if (playtestEnabled(process.env, config.isProd)) {
    const dir = playtestDir(ROOT_DIR);
    app.use("/api", playtestUsageMiddleware(dir));
    app.use("/api", playtestRouter(dir));
  }

  // API routes
  app.use("/api", castRouter);

  // Unknown API paths get JSON, not the SPA shell
  app.use("/api", (_req, res) => {
    res.status(404).json({ ok: false, error: "Not found" });
  });

  // Serve static Vite build in production
  const servingDist = config.isProd && fs.existsSync(path.join(DIST_DIR, "index.html"));
  if (servingDist) {
    app.use(express.static(DIST_DIR));
    app.get("*", (_req, res) => {
      res.sendFile(path.join(DIST_DIR, "index.html"));
    });
  } else if (config.isProd) {
    app.get("*", (_req, res) => {
      res
        .status(503)
        .type("text/plain")
        .send("Spellweaver: no production build found. Run `npm run build` first, then `npm start`.");
    });
  }

  // Generic safe error handler (never echo headers, bodies or secrets)
  // eslint-disable-next-line no-unused-vars
  app.use((err, _req, res, _next) => {
    if (err?.type === "entity.parse.failed") {
      res.status(400).json({ ok: false, error: "Request body must be valid JSON" });
      return;
    }
    if (err?.type === "entity.too.large") {
      res.status(413).json({ ok: false, error: "Request body too large" });
      return;
    }
    console.error(JSON.stringify({ event: "unhandled_error", name: err?.name || "Error" }));
    res.status(500).json({ ok: false, error: "Internal server error" });
  });

  return { app, servingDist };
}

function start() {
  const config = resolveServerConfig();
  const { code: classCode, generated } = resolveClassCode(process.env, config.host);
  setActiveClassCode(classCode);
  const { app, servingDist } = createApp(config);

  const server = app.listen(config.port, config.host, () => {
    const shownHost = config.host === "0.0.0.0" || config.host === "::" ? "localhost" : config.host;
    console.info(
      JSON.stringify({
        event: "server_started",
        host: config.host,
        port: config.port,
        env: process.env.NODE_ENV || "development",
        servingDist,
        geminiKey: process.env.GEMINI_API_KEY?.trim() ? "configured" : "not set (Simulator Mode / BYOK)",
      })
    );
    const reachable = config.host === "0.0.0.0" || config.host === "::";
    const inContainer = fs.existsSync("/.dockerenv") || Boolean(process.env.K_SERVICE);
    if (servingDist && process.env.K_SERVICE) {
      // Cloud Run: the code stays out of the logs; npm run cloud:status prints the class link
    } else if (servingDist && inContainer && classCode) {
      // The container can't see the host's address: print the link shape and the code
      console.info(`\n  Class link: http://<this-host>:<port>/?class=${classCode}\n`);
    } else if (servingDist && reachable && !inContainer) {
      // A classroom computer: print the link students open on the same network
      const links = lanAddresses().map((ip) => classLink(`http://${ip}:${config.port}`, classCode));
      console.info(`\n  Spellweaver is running → http://localhost:${config.port}`);
      if (links.length) {
        console.info(`\n  Students on the same Wi-Fi open:`);
        for (const l of links) console.info(`    ${l}`);
      }
      if (classCode) {
        console.info(
          `\n  The class code in the link (${classCode}) lets students use your Gemini key.` +
            (generated ? " It changes each time you start the server; set CLASS_CODE in .env to keep it." : "")
        );
      }
      console.info("");
    } else if (servingDist) {
      console.info(`\n  Spellweaver is running → ${classLink(`http://${shownHost}:${config.port}`, classCode)}\n`);
    } else if (!config.isProd) {
      console.info(`\n  API ready on http://${shownHost}:${config.port} — open the game at the Vite URL (default http://localhost:5173)\n`);
    }
  });

  server.on("error", (err) => {
    if (err?.code === "EADDRINUSE") {
      console.error(
        `\n  Port ${config.port} is already in use. Stop the other process or set a different PORT ` +
          `(e.g. in .env: PORT=3002). Run \`npm run doctor\` for details.\n`
      );
    } else if (err?.code === "EACCES") {
      console.error(`\n  No permission to listen on ${config.host}:${config.port}. Try a port above 1024.\n`);
    } else {
      console.error(JSON.stringify({ event: "listen_error", code: err?.code || "unknown" }));
    }
    process.exit(1);
  });
}

// Only start listening when run directly (tests import createApp instead)
const isDirectRun =
  process.argv[1] && path.resolve(process.argv[1]) === path.resolve(__filename);
if (isDirectRun) start();
