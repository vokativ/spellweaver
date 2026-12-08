/**
 * Play-test recorder (server side). Off in production unless PLAYTEST_LOG=1.
 *
 * - Requests with `x-playtest-session: <id>` run inside a usage context: every Gemini call they make
 *   is appended to playtests/<id>.jsonl as a `usage` event (including calls that finish after the
 *   reply, like slower parallel tips), and the calls made before the reply are sent back in the
 *   `x-playtest-usage` response header so the browser can attach them to the cast.
 * - POST /api/playtest/events appends the browser's events (casts, captions, voice, verdicts) to
 *   the same file. `node scripts/playtest-report.mjs` turns a file into a readable report.
 *
 * Player text is written to disk on purpose (that is the point of a play-test); the API key never is.
 */
import fs from "node:fs";
import path from "node:path";
import express from "express";
import { usageContext } from "./services/usageMeter.js";

const SESSION_RE = /^[\w-]{1,80}$/;
const MAX_EVENTS_PER_POST = 500;

export function playtestEnabled(env = process.env, isProd = env.NODE_ENV === "production") {
  return !isProd || /^(1|true|yes)$/i.test(env.PLAYTEST_LOG?.trim() || "");
}

export function playtestDir(rootDir) {
  return path.join(rootDir, "playtests");
}

// One play-through is well under 1 MB; these caps stop a client from filling the disk
const MAX_EVENT_BYTES = 16 * 1024;
const MAX_FILE_BYTES = 20 * 1024 * 1024;

function appendLines(dir, session, events) {
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, `${session}.jsonl`);
  let size = 0;
  try {
    size = fs.statSync(file).size;
  } catch {
    // new file
  }
  if (size >= MAX_FILE_BYTES) return;
  const body =
    events
      .map((e) => JSON.stringify(e))
      .filter((line) => line.length <= MAX_EVENT_BYTES)
      .join("\n") + "\n";
  if (body.trim()) fs.appendFileSync(file, body);
}

/** Express middleware: wraps play-test requests in a usage context. */
export function playtestUsageMiddleware(dir) {
  return (req, res, next) => {
    const session = String(req.get("x-playtest-session") || "");
    if (!SESSION_RE.test(session)) return next();
    const route = req.path;
    let replied = false;
    const ctx = {
      calls: [],
      onUsage: (entry) => {
        try {
          appendLines(dir, session, [{ t: Date.now(), src: "server", type: "usage", route, afterReply: replied, ...entry }]);
        } catch {
          // A failed log write must never break the game
        }
      },
    };
    const writeHead = res.writeHead;
    res.writeHead = function patchedWriteHead(...args) {
      replied = true;
      if (!res.headersSent && ctx.calls.length) {
        try {
          res.setHeader("x-playtest-usage", JSON.stringify(ctx.calls));
        } catch {
          // ignore
        }
      }
      return writeHead.apply(this, args);
    };
    usageContext.run(ctx, () => next());
  };
}

/** Router: POST /playtest/events { session, events: [...] } */
export function playtestRouter(dir) {
  const router = express.Router();
  router.post("/playtest/events", (req, res) => {
    const session = String(req.body?.session || "");
    const events = Array.isArray(req.body?.events) ? req.body.events.slice(0, MAX_EVENTS_PER_POST) : [];
    if (!SESSION_RE.test(session)) {
      res.status(400).json({ ok: false, error: "Bad session id" });
      return;
    }
    try {
      if (events.length) appendLines(dir, session, events.map((e) => ({ ...e, src: "client" })));
      res.json({ ok: true, file: `playtests/${session}.jsonl` });
    } catch {
      res.status(500).json({ ok: false, error: "Could not write the play-test log" });
    }
  });
  return router;
}
