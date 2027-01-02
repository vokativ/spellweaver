// HTTP-level tests for the Express API, run fully offline (no API key).
import { test, before, after } from "node:test";
import assert from "node:assert/strict";

// Must be set BEFORE importing the server: dotenv never overrides existing vars,
// so a developer's real .env key can't leak into (or be spent by) the tests.
process.env.GEMINI_API_KEY = "";
process.env.RATE_LIMIT_PER_MINUTE = "5";
delete process.env.SERVER_KEY_ROUTES;

const { createApp, resolveServerConfig } = await import("../server/index.js");
const { parseServerKeyRoutes, resolveApiKey } = await import("../server/routes/cast.js");

let server;
let base;

before(async () => {
  const { app } = createApp(resolveServerConfig({ NODE_ENV: "test" }));
  await new Promise((resolve) => {
    server = app.listen(0, "127.0.0.1", resolve);
  });
  base = `http://127.0.0.1:${server.address().port}`;
});

after(() => new Promise((resolve) => server.close(resolve)));

const post = (path, body, headers = {}) =>
  fetch(base + path, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...headers },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });

test("GET /api/health reports simulator mode with no key", async () => {
  const res = await fetch(`${base}/api/health`);
  assert.equal(res.status, 200);
  const data = await res.json();
  assert.equal(data.ok, true);
  assert.equal(data.serverKeyConfigured, false);
  assert.equal(data.defaultMode, "simulator");
});

test("POST /api/cast scores a spell offline", async () => {
  const res = await post("/api/cast", { transcript: "Hit the dummy" });
  assert.equal(res.status, 200);
  const data = await res.json();
  assert.equal(data.engine, "simulator");
  assert.equal(data.fallbackReason, "no_api_key");
  assert.equal(data.outcome, "solid");
});

test("POST /api/zone-coach honors x-cast-mode: simulator even when a key header is sent", async () => {
  const res = await post(
    "/api/zone-coach",
    { zoneId: 1, zoneName: "Observatory Meadow", castHistory: [] },
    { "x-cast-mode": "simulator", "x-gemini-api-key": "fake-should-not-be-used" }
  );
  assert.equal(res.status, 200);
  const data = await res.json();
  assert.equal(data.engine, "simulator");
});

test("POST /api/tts honors x-cast-mode: simulator even when a key header is sent", async () => {
  const res = await post(
    "/api/tts",
    { text: "Check the Field Scroll first." },
    { "x-cast-mode": "simulator", "x-gemini-api-key": "fake-should-not-be-used" }
  );
  assert.equal(res.status, 200);
  const data = await res.json();
  assert.equal(data.fallback, true);
  assert.equal(data.reason, "forced_simulator");
});

test("malformed JSON gets a 400, not a 500", async () => {
  const res = await post("/api/cast", "not json");
  assert.equal(res.status, 400);
  assert.equal((await res.json()).ok, false);
});

test("unknown API routes return JSON 404", async () => {
  const res = await fetch(`${base}/api/nope`);
  assert.equal(res.status, 404);
  assert.equal((await res.json()).ok, false);
});

test("no CORS headers are sent by default", async () => {
  const res = await fetch(`${base}/api/health`, { headers: { Origin: "https://evil.example" } });
  assert.equal(res.headers.get("access-control-allow-origin"), null);
});

test("rate limiter returns 429 after the per-minute budget (health is exempt)", async () => {
  // Earlier POSTs in this file already used part of the budget of 5
  let last;
  for (let i = 0; i < 6; i++) last = await post("/api/cast", { transcript: "Hit the dummy" });
  assert.equal(last.status, 429);
  const body = await last.json();
  assert.equal(body.fallbackReason, "rate_limited");
  assert.ok(Number(last.headers.get("retry-after")) > 0);

  const health = await fetch(`${base}/api/health`);
  assert.equal(health.status, 200);
});

test("SERVER_KEY_ROUTES parsing", () => {
  assert.equal(parseServerKeyRoutes(undefined).size, 6); // incl. stuck-coach
  assert.equal(parseServerKeyRoutes("none").size, 0);
  assert.deepEqual([...parseServerKeyRoutes("cast, Zone-Coach")], ["cast", "zone-coach"]);
});

test("server key is only spent on allowed routes; BYOK header always wins", () => {
  const fakeReq = (headerKey) => ({ header: (n) => (n === "x-gemini-api-key" ? headerKey : undefined) });
  const prev = { key: process.env.GEMINI_API_KEY, routes: process.env.SERVER_KEY_ROUTES };
  try {
    process.env.GEMINI_API_KEY = "server-key";
    process.env.SERVER_KEY_ROUTES = "cast,zone-coach";
    assert.equal(resolveApiKey(fakeReq(undefined), "cast"), "server-key");
    assert.equal(resolveApiKey(fakeReq(undefined), "avatar"), "");
    assert.equal(resolveApiKey(fakeReq(undefined), "tts"), "");
    assert.equal(resolveApiKey(fakeReq(" user-key "), "avatar"), "user-key");
  } finally {
    process.env.GEMINI_API_KEY = prev.key;
    if (prev.routes === undefined) delete process.env.SERVER_KEY_ROUTES;
    else process.env.SERVER_KEY_ROUTES = prev.routes;
  }
});

test("server config defaults: dev binds localhost:3001, prod binds 0.0.0.0:8080", () => {
  assert.deepEqual(
    (({ host, port }) => ({ host, port }))(resolveServerConfig({})),
    { host: "127.0.0.1", port: 3001 }
  );
  assert.deepEqual(
    (({ host, port }) => ({ host, port }))(resolveServerConfig({ NODE_ENV: "production" })),
    { host: "0.0.0.0", port: 8080 }
  );
  assert.equal(resolveServerConfig({ PORT: "4000", HOST: "0.0.0.0" }).port, 4000);
});
