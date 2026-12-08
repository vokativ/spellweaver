import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const doctor = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "scripts", "doctor.mjs");

test("doctor --quick passes in an installed checkout", () => {
  const res = spawnSync(process.execPath, [doctor, "--quick"], { encoding: "utf8" });
  assert.equal(res.status, 0, res.stdout + res.stderr);
});

test("doctor full report runs and never prints the API key", () => {
  const secret = "AIzaTESTKEY_should_never_be_printed_123456";
  const res = spawnSync(process.execPath, [doctor], {
    encoding: "utf8",
    env: { ...process.env, GEMINI_API_KEY: secret, NO_COLOR: "1" },
  });
  assert.ok(!res.stdout.includes(secret) && !res.stderr.includes(secret));
  assert.match(res.stdout, /GEMINI_API_KEY is configured \(value hidden\)/);
});
