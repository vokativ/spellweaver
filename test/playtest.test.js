// Play-test recorder (server side): per-request usage and the event log on disk.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import express from "express";
import { playtestEnabled, playtestRouter, playtestUsageMiddleware } from "../server/playtest.js";
import { recordUsage } from "../server/services/usageMeter.js";

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "playtest-"));
let server;
let base;

before(async () => {
  const app = express();
  app.use(express.json());
  app.use("/api", playtestUsageMiddleware(dir));
  app.use("/api", playtestRouter(dir));
  app.post("/api/fake-cast", async (_req, res) => {
    recordUsage("gemini-decision-1", "cast", { usage: { input_tokens: 100, output_tokens: 0 } });
    res.json({ ok: true });
    // A slower parallel call that finishes after the reply still reaches the log
    await new Promise((r) => setTimeout(r, 20));
    recordUsage("gemini-3.5-flash-lite", "tip", { usageMetadata: { promptTokenCount: 50, candidatesTokenCount: 10 } });
  });
  await new Promise((resolve) => {
    server = app.listen(0, "127.0.0.1", resolve);
  });
  base = `http://127.0.0.1:${server.address().port}`;
});

after(() => {
  server.close();
  fs.rmSync(dir, { recursive: true, force: true });
});

const read = (session) =>
  fs.readFileSync(path.join(dir, `${session}.jsonl`), "utf8").trim().split("\n").map((l) => JSON.parse(l));

test("a play-test request gets its usage back in a header and on disk, late calls included", async () => {
  const res = await fetch(`${base}/api/fake-cast`, { method: "POST", headers: { "x-playtest-session": "s1" } });
  const usage = JSON.parse(res.headers.get("x-playtest-usage"));
  assert.equal(usage.length, 1);
  assert.equal(usage[0].feature, "cast");
  assert.equal(usage[0].inTok, 100);
  await new Promise((r) => setTimeout(r, 60));
  const lines = read("s1");
  assert.deepEqual(lines.map((l) => [l.feature, l.afterReply]), [["cast", false], ["tip", true]]);
});

test("requests without a session are not logged", async () => {
  const res = await fetch(`${base}/api/fake-cast`, { method: "POST" });
  assert.equal(res.headers.get("x-playtest-usage"), null);
  assert.equal(fs.existsSync(path.join(dir, ".jsonl")), false);
});

test("browser events are appended; bad session ids are refused", async () => {
  const post = (body) =>
    fetch(`${base}/api/playtest/events`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const ok = await post({ session: "s2", events: [{ t: 1, seq: 1, type: "caption", text: "hi" }] });
  assert.equal(ok.status, 200);
  assert.deepEqual(read("s2")[0], { t: 1, seq: 1, type: "caption", text: "hi", src: "client" });
  const bad = await post({ session: "../escape", events: [{ type: "x" }] });
  assert.equal(bad.status, 400);
});

test("the recorder is off in production unless PLAYTEST_LOG is set", () => {
  assert.equal(playtestEnabled({ NODE_ENV: "development" }), true);
  assert.equal(playtestEnabled({ NODE_ENV: "production" }), false);
  assert.equal(playtestEnabled({ NODE_ENV: "production", PLAYTEST_LOG: "1" }), true);
});

test("oversized events are dropped from the play-test log", async () => {
  const session = "2026-12-08T00-00-00-caps";
  const res = await fetch(`${base}/api/playtest/events`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ session, events: [{ type: "ok" }, { type: "huge", blob: "x".repeat(20_000) }] }),
  });
  assert.equal(res.status, 200);
  assert.deepEqual(read(session).map((e) => e.type), ["ok"]);
});
