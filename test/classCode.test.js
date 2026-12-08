import { test, before, after, afterEach } from "node:test";
import assert from "node:assert/strict";

// Set BEFORE importing the server so a developer's real .env key is never used
process.env.GEMINI_API_KEY = "";
process.env.RATE_LIMIT_PER_MINUTE = "3";
delete process.env.SERVER_KEY_ROUTES;

const {
  resolveClassCode,
  classCodeMatches,
  generateClassCode,
  setActiveClassCode,
  rateLimitKey,
  classLink,
  lanAddresses,
} = await import("../server/classCode.js");
const { createApp, resolveServerConfig } = await import("../server/index.js");
const { resolveApiKey } = await import("../server/routes/cast.js");

const fakeReq = (headers = {}, ip = "10.0.0.5") => ({
  ip,
  header: (n) => headers[n.toLowerCase()],
});

afterEach(() => {
  setActiveClassCode(null);
  process.env.GEMINI_API_KEY = "";
});

test("no code on a localhost-only server or without a server key", () => {
  assert.deepEqual(resolveClassCode({ GEMINI_API_KEY: "k" }, "127.0.0.1"), { code: null, generated: false });
  assert.deepEqual(resolveClassCode({}, "0.0.0.0"), { code: null, generated: false });
});

test("a reachable server with a key gets a fresh random code", () => {
  const a = resolveClassCode({ GEMINI_API_KEY: "k" }, "0.0.0.0");
  const b = resolveClassCode({ GEMINI_API_KEY: "k" }, "0.0.0.0");
  assert.equal(a.generated, true);
  assert.match(a.code, /^[a-z2-9]{8}$/);
  assert.notEqual(a.code, b.code);
  assert.doesNotMatch(generateClassCode(200), /[01oil]/, "no look-alike characters");
});

test("CLASS_CODE sets the code, or turns it off", () => {
  assert.deepEqual(resolveClassCode({ GEMINI_API_KEY: "k", CLASS_CODE: " room12 " }, "0.0.0.0"), {
    code: "room12",
    generated: false,
  });
  assert.equal(resolveClassCode({ GEMINI_API_KEY: "k", CLASS_CODE: "off" }, "0.0.0.0").code, null);
});

test("codes match ignoring case and spaces; a missing or wrong code does not", () => {
  assert.equal(classCodeMatches(null, undefined), true, "no code required");
  assert.equal(classCodeMatches("abc123", " ABC123 "), true);
  assert.equal(classCodeMatches("abc123", "abc124"), false);
  assert.equal(classCodeMatches("abc123", ""), false);
  assert.equal(classCodeMatches("abc123", undefined), false);
});

test("the server key is only spent for players with the class code; BYOK always works", () => {
  process.env.GEMINI_API_KEY = "server-key";
  setActiveClassCode("abc123");
  assert.equal(resolveApiKey(fakeReq(), "cast"), "");
  assert.equal(resolveApiKey(fakeReq({ "x-class-code": "nope" }), "cast"), "");
  assert.equal(resolveApiKey(fakeReq({ "x-class-code": "abc123" }), "cast"), "server-key");
  assert.equal(resolveApiKey(fakeReq({ "x-gemini-api-key": "own-key" }), "cast"), "own-key");
  setActiveClassCode(null);
  assert.equal(resolveApiKey(fakeReq(), "cast"), "server-key", "no code configured: as before");
});

test("class players are rate-limited one by one, others by address", () => {
  setActiveClassCode("abc123");
  const id = "0123456789abcdef";
  assert.equal(rateLimitKey(fakeReq({ "x-class-code": "abc123", "x-player-id": id })), `10.0.0.5|${id}`);
  assert.equal(rateLimitKey(fakeReq({ "x-player-id": id })), "10.0.0.5", "no code: per address");
  assert.equal(rateLimitKey(fakeReq({ "x-class-code": "abc123", "x-player-id": "bad id!" })), "10.0.0.5");
  setActiveClassCode(null);
  assert.equal(rateLimitKey(fakeReq({ "x-player-id": id })), "10.0.0.5");
});

test("class link adds the code", () => {
  assert.equal(classLink("http://192.168.1.20:8080", "abc123"), "http://192.168.1.20:8080/?class=abc123");
  assert.equal(classLink("http://x", null), "http://x");
});

test("the class link uses the real Wi-Fi address, not VM or VPN adapters", () => {
  const v4 = (address) => [{ family: "IPv4", internal: false, address }];
  assert.deepEqual(
    lanAddresses({
      lo0: [{ family: "IPv4", internal: true, address: "127.0.0.1" }],
      bridge0: v4("192.168.3.1"),
      en0: v4("192.168.86.32"),
      utun4: v4("100.113.103.67"),
      bridge100: v4("192.168.2.1"),
    }),
    ["192.168.86.32"]
  );
  assert.deepEqual(lanAddresses({ bridge0: v4("192.168.3.1") }), ["192.168.3.1"], "falls back to all");
});

// ---- over HTTP ----

let server;
let base;
before(async () => {
  const { app } = createApp(resolveServerConfig({ NODE_ENV: "test" }));
  await new Promise((r) => (server = app.listen(0, "127.0.0.1", r)));
  base = `http://127.0.0.1:${server.address().port}`;
});
after(() => new Promise((r) => server.close(r)));

test("health tells a player without the code to play offline", async () => {
  process.env.GEMINI_API_KEY = "server-key";
  setActiveClassCode("abc123");
  const without = await (await fetch(`${base}/api/health`)).json();
  assert.equal(without.serverKeyConfigured, false);
  assert.equal(without.classCodeRequired, true);
  const withCode = await (await fetch(`${base}/api/health`, { headers: { "x-class-code": "abc123" } })).json();
  assert.equal(withCode.serverKeyConfigured, true);
});

test("a whole class behind one address is not rate-limited as one player", async () => {
  setActiveClassCode("abc123");
  const cast = (player) =>
    fetch(`${base}/api/cast`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-class-code": "abc123", "x-player-id": player },
      body: JSON.stringify({ transcript: "Hit the dummy" }),
    });
  // Limit is 3 a minute: 3 students x 3 casts all pass, a 4th cast by one student does not
  for (const p of ["student-aaaa1", "student-bbbb2", "student-cccc3"]) {
    for (let i = 0; i < 3; i++) assert.equal((await cast(p)).status, 200);
  }
  assert.equal((await cast("student-aaaa1")).status, 429);
});

test("only the photo upload, spells and play-test batches accept big bodies", async () => {
  const big = JSON.stringify({ transcript: "x", pad: "y".repeat(100 * 1024) });
  const res = await fetch(`${base}/api/zone-coach`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: big,
  });
  assert.equal(res.status, 413);
});
