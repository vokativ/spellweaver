#!/usr/bin/env node
/**
 * Put the game on Google Cloud Run for a class, check it, and take it down again.
 * Works on Windows, macOS and Linux. Written to be run by a teacher, or by their AI helper.
 *
 *   npm run cloud:check            are the tools, sign-in, project and key ready? (changes nothing)
 *   npm run cloud:start            put the game online with your key; prints the class link
 *   npm run cloud:status           is it online? prints the class link again
 *   npm run cloud:stop             take it offline and delete the stored key and class code
 *
 * Options (after `--`, e.g. `npm run cloud:start -- --project my-project`):
 *   --project ID      Google Cloud project (default: the one you used last, or gcloud's default)
 *   --region NAME     default europe-west1 (or the one you used last)
 *   --service NAME    default spellweaver
 *   --no-key          start without your key (players use Simulator Mode or their own key)
 *   --new-code        start with a new class code (the old class link stops using your key)
 *
 * The class code is kept between starts (stored in Secret Manager). CLASS_CODE in .env is used
 * only for the very first start, and only if it is long enough to be safe on the internet.
 *
 * Your key is read from .env (GEMINI_API_KEY) and handed to Google's Secret Manager through
 * stdin: it never appears on screen, in a command line, or in a log. The project, region and
 * service you used are remembered in .cloud-run.json (not committed), so stop and status need
 * no options.
 */

import "dotenv/config";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { generateClassCode, isWeakClassCode, MIN_CLASS_CODE_LENGTH } from "../server/classCode.js";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const STATE_FILE = path.join(ROOT, ".cloud-run.json");
const IS_WIN = process.platform === "win32";

const args = process.argv.slice(2);
const command = args[0];
const opt = (name) => {
  const i = args.indexOf(`--${name}`);
  return i > 0 ? args[i + 1] : undefined;
};
const flag = (name) => args.includes(`--${name}`);

const saved = fs.existsSync(STATE_FILE) ? JSON.parse(fs.readFileSync(STATE_FILE, "utf8")) : {};
const service = opt("service") || process.env.SERVICE_NAME || saved.service || "spellweaver";
const region = opt("region") || process.env.REGION || saved.region || "europe-west1";

// ---------- small helpers ----------

const say = (msg = "") => console.log(msg);
const ok = (msg) => console.log(`  ✓ ${msg}`);
const bad = (msg, fix) => {
  console.log(`  ✗ ${msg}`);
  if (fix) console.log(`    → ${fix}`);
};

/** Run gcloud. quiet: capture output instead of showing it. input: text for stdin. */
function gcloud(gArgs, { quiet = true, input } = {}) {
  const res = spawnSync("gcloud", gArgs, {
    cwd: ROOT,
    encoding: "utf8",
    input,
    stdio: quiet ? ["pipe", "pipe", "pipe"] : ["pipe", "inherit", "inherit"],
    shell: IS_WIN, // gcloud is gcloud.cmd on Windows
  });
  return { ok: res.status === 0, out: (res.stdout || "").trim(), err: (res.stderr || "").trim(), missing: Boolean(res.error) };
}

function fail(msg, fix) {
  bad(msg, fix);
  say();
  process.exit(1);
}

function findProject() {
  const fromArgs = opt("project") || process.env.PROJECT_ID;
  if (fromArgs) return fromArgs;
  if (saved.project) return saved.project;
  const def = gcloud(["config", "get-value", "project"]);
  return def.ok && def.out && def.out !== "(unset)" ? def.out : "";
}

function remember(project) {
  fs.writeFileSync(STATE_FILE, `${JSON.stringify({ project, region, service }, null, 2)}\n`);
}

const keySecret = `${service}-gemini-key`;
const codeSecret = `${service}-class-code`;

// ---------- checks ----------

/** Returns the project ID when everything needed is ready; prints what to fix otherwise. */
function check({ needKey }) {
  say("Checking what Cloud Run needs:");
  const version = gcloud(["--version"]);
  if (version.missing || !version.ok) {
    fail(
      "The Google Cloud CLI (gcloud) is not installed.",
      "Install it from https://cloud.google.com/sdk/docs/install, then open a NEW terminal and run this again."
    );
  }
  ok("Google Cloud CLI installed");

  const account = gcloud(["auth", "list", "--filter=status:ACTIVE", "--format=value(account)"]);
  if (!account.ok || !account.out) {
    fail("You are not signed in to Google Cloud.", "Run: gcloud auth login   (a browser window opens; sign in with the Google account that owns your API key)");
  }
  ok("Signed in to Google Cloud");

  const project = findProject();
  if (!project) {
    fail(
      "No Google Cloud project chosen.",
      "Find your project ID next to your key at https://aistudio.google.com/apikey (or run: gcloud projects list), then run: npm run cloud:start -- --project YOUR_PROJECT_ID"
    );
  }
  const desc = gcloud(["projects", "describe", project, "--format=value(projectNumber)"]);
  if (!desc.ok) {
    fail(`Project "${project}" was not found, or this account can't use it.`, "Check the ID at https://console.cloud.google.com/ (top bar) and that you signed in with the right account.");
  }
  ok(`Project: ${project}`);

  const billing = gcloud(["billing", "projects", "describe", project, "--format=value(billingEnabled)"]);
  if (billing.ok && billing.out.toLowerCase() === "false") {
    fail(
      "Billing is not turned on for this project (Cloud Run needs it, even when it costs nothing).",
      `Turn it on at https://console.cloud.google.com/billing/linkedaccount?project=${project}`
    );
  }
  ok(billing.ok ? "Billing is on" : "Billing: couldn't check (continuing; Google will say if it's off)");

  if (needKey) {
    if (!process.env.GEMINI_API_KEY?.trim()) {
      fail("No Gemini key in .env.", "Copy .env.example to .env and set GEMINI_API_KEY=your_key (or use --no-key).");
    }
    ok("Gemini key found in .env (not shown)");
  }
  return { project, projectNumber: desc.out };
}

// ---------- secrets ----------

function readSecret(project, name) {
  const r = gcloud(["secrets", "versions", "access", "latest", `--secret=${name}`, `--project=${project}`]);
  return r.ok ? r.out : "";
}

/** Create the secret or add a version only when the value changed. The value goes through stdin. */
function putSecret(project, name, value) {
  const exists = gcloud(["secrets", "describe", name, `--project=${project}`]).ok;
  if (exists) {
    if (readSecret(project, name) === value) return;
    const r = gcloud(["secrets", "versions", "add", name, `--project=${project}`, "--data-file=-"], { input: value });
    if (!r.ok) fail(`Couldn't update the stored ${name}.`, r.err.split("\n").pop());
  } else {
    const r = gcloud(
      ["secrets", "create", name, `--project=${project}`, "--replication-policy=automatic", "--data-file=-"],
      { input: value }
    );
    if (!r.ok) fail(`Couldn't store ${name} in Secret Manager.`, r.err.split("\n").pop());
  }
}

function deleteSecrets(project) {
  for (const s of [keySecret, codeSecret]) {
    if (gcloud(["secrets", "describe", s, `--project=${project}`]).ok) {
      const d = gcloud(["secrets", "delete", s, `--project=${project}`, "--quiet"]);
      if (d.ok) ok(`Deleted ${s}`);
      else bad(`Couldn't delete ${s}`, `Delete it at https://console.cloud.google.com/security/secret-manager?project=${project}`);
    }
  }
}

/** Keep the stored code; first start may use a strong CLASS_CODE from .env; --new-code makes one. */
function pickClassCode(project) {
  if (flag("new-code")) return generateClassCode();
  const stored = readSecret(project, codeSecret);
  if (stored && !isWeakClassCode(stored)) return stored;
  const fromEnv = process.env.CLASS_CODE?.trim();
  if (fromEnv) {
    if (!isWeakClassCode(fromEnv)) return fromEnv;
    say(`  ! CLASS_CODE in .env is "off" or shorter than ${MIN_CLASS_CODE_LENGTH} characters: too easy to guess online. Using a random code instead.`);
  }
  return generateClassCode();
}

// ---------- commands ----------

function start() {
  const withKey = !flag("no-key");
  const { project, projectNumber } = check({ needKey: withKey });
  remember(project);

  say("\nTurning on the Google services the game uses (first time only, can take a minute)...");
  const apis = ["run.googleapis.com", "cloudbuild.googleapis.com", "artifactregistry.googleapis.com"];
  if (withKey) apis.push("secretmanager.googleapis.com");
  const en = gcloud(["services", "enable", ...apis, `--project=${project}`], { quiet: false });
  if (!en.ok) fail("Couldn't turn on the services.", "Make sure billing is on and your account is the project's Owner.");

  // Cloud Run builds the game with the project's default compute service account
  const runSa = `${projectNumber}-compute@developer.gserviceaccount.com`;
  const builder = gcloud([
    "projects", "add-iam-policy-binding", project,
    `--member=serviceAccount:${runSa}`, "--role=roles/run.builder", "--condition=None", "--quiet",
  ]);
  if (!builder.ok) {
    say("  ! Couldn't give Cloud Run permission to build the game (this needs the project's Owner).");
    say("    If the build fails with a permission error, ask the project Owner to run this command once.");
  }

  const envVars = [
    "NODE_ENV=production",
    "TRUST_PROXY=1",
    `RATE_LIMIT_PER_MINUTE=${process.env.RATE_LIMIT_PER_MINUTE || 60}`,
    `AVATAR_RATE_LIMIT_PER_HOUR=${process.env.AVATAR_RATE_LIMIT_PER_HOUR || 5}`,
  ];
  let secretFlag = "--clear-secrets";
  let classCode = "";
  if (withKey) {
    envVars.push(`SERVER_KEY_ROUTES=${process.env.SERVER_KEY_ROUTES || "cast,familiar-eval,zone-coach,stuck-coach,tts"}`);
    say("\nStoring your key and the class code in Secret Manager (never shown)...");
    classCode = pickClassCode(project);
    putSecret(project, keySecret, process.env.GEMINI_API_KEY.trim());
    putSecret(project, codeSecret, classCode);
    for (const s of [keySecret, codeSecret]) {
      const grant = gcloud([
        "secrets", "add-iam-policy-binding", s, `--project=${project}`,
        `--member=serviceAccount:${runSa}`, "--role=roles/secretmanager.secretAccessor", "--quiet",
      ]);
      if (!grant.ok) fail(`Couldn't let the game read ${s}.`, "This needs the project's Owner role. Ask the Owner, or sign in as them, and run npm run cloud:start again.");
    }
    secretFlag = `--set-secrets=GEMINI_API_KEY=${keySecret}:latest,CLASS_CODE=${codeSecret}:latest`;
    ok("Stored");
  } else {
    // No key online: remove any key and code stored by an earlier start, so nothing claims otherwise
    deleteSecrets(project);
  }

  say("\nBuilding and starting the game on Cloud Run (about 3-5 minutes)...");
  // A service first deployed with the key as a plain setting can't switch it to a secret in
  // one step: remove the plain one first (ignored when it isn't there)
  gcloud(["run", "services", "update", service, `--project=${project}`, `--region=${region}`, "--remove-env-vars=GEMINI_API_KEY,CLASS_CODE", "--quiet"]);
  const dep = gcloud(
    [
      "run", "deploy", service,
      `--project=${project}`, `--region=${region}`, "--source=.",
      "--allow-unauthenticated", "--min-instances=0", "--max-instances=2", "--concurrency=80",
      "--cpu=1", "--memory=512Mi", "--timeout=30s", "--cpu-throttling",
      `--set-env-vars=${envVars.join(",")}`, secretFlag, "--quiet",
    ],
    { quiet: false }
  );
  if (!dep.ok) {
    fail(
      "Cloud Run could not start the game (see the messages above).",
      "On a first start, a permission error about secrets can just need a minute to take effect: run npm run cloud:start again. Otherwise run npm run cloud:check and fix what it reports."
    );
  }

  status({ quietCheck: true, classCode });
}

function status({ quietCheck = false, classCode = "" } = {}) {
  const project = quietCheck ? findProject() : check({ needKey: false }).project;
  const url = gcloud(["run", "services", "describe", service, `--project=${project}`, `--region=${region}`, "--format=value(status.url)"]);
  if (!url.ok || !url.out) {
    say(`\nThe game is not online (no Cloud Run service "${service}" in ${region}). Start it with: npm run cloud:start`);
    return;
  }
  const code = classCode || readSecret(project, codeSecret);
  say("");
  if (code) {
    say("The game is online. Share this CLASS LINK with your students:");
    say(`  ${url.out}/?class=${code}`);
    say("Only people who open this link use your Gemini key. Anyone else plays offline (Simulator Mode).");
  } else {
    say(`The game is online without a key: ${url.out}`);
  }
  say("It costs nothing while nobody plays. Take it offline after the course with: npm run cloud:stop");
}

function stop() {
  const { project } = check({ needKey: false });
  say(`\nTaking "${service}" offline in ${region} and deleting its stored key and class code...`);
  const exists = gcloud(["run", "services", "describe", service, `--project=${project}`, `--region=${region}`, "--format=value(metadata.name)"]);
  if (exists.ok) {
    const del = gcloud(["run", "services", "delete", service, `--project=${project}`, `--region=${region}`, "--quiet"], { quiet: false });
    if (!del.ok) fail("Couldn't take the game offline (see the message above). Your key is still stored; nothing was deleted.", "Fix the problem and run npm run cloud:stop again.");
    ok("Game taken offline");
  } else if (/not.?found|could not be found/i.test(exists.err)) {
    say("  (no running game found)");
  } else {
    fail("Couldn't check whether the game is running.", exists.err.split("\n").pop());
  }
  deleteSecrets(project);
  say("\nOffline. The class link no longer works, and your key is no longer stored in Google Cloud.");
  say("Your API key itself still works in AI Studio; delete it there too if you no longer need it.");
}

switch (command) {
  case "check":
    check({ needKey: !flag("no-key") });
    say("\nReady. Put the game online with: npm run cloud:start");
    break;
  case "start":
    start();
    break;
  case "status":
    status();
    break;
  case "stop":
    stop();
    break;
  default:
    say("Usage: npm run cloud:check | cloud:start | cloud:status | cloud:stop   (see scripts/cloud.mjs for options)");
    process.exit(command ? 1 : 0);
}
