#!/usr/bin/env node
/**
 * Retake the documentation screenshots (1280x720) from the running game.
 *
 *   npm run dev                                   # in another terminal
 *   node scripts/capture-screenshots.mjs           # all shots
 *   node scripts/capture-screenshots.mjs battle-tutorial yt-02-z1-cast   # some shots
 *
 * Uses Chrome (or Chromium/Edge, set CHROME_PATH) headless with a throwaway profile, so your
 * own browser, settings and play-test recordings are never touched. Talks to it over the
 * DevTools protocol with Node's built-in WebSocket (Node 22+); no extra packages.
 * Spells are cast for real: with a key in .env that is a few live Gemini calls (cents).
 */

import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT = path.join(ROOT, "docs", "screenshots");
const GAME_URL = process.env.GAME_URL || "http://localhost:5173/";
const W = 1280;
const H = 720;

const CHROME_CANDIDATES = [
  process.env.CHROME_PATH,
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  "/Applications/Chromium.app/Contents/MacOS/Chromium",
  "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge",
  "/usr/bin/google-chrome",
  "/usr/bin/chromium",
  "/usr/bin/chromium-browser",
  "C:/Program Files/Google/Chrome/Application/chrome.exe",
  "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
].filter(Boolean);

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function launchChrome() {
  const exe = CHROME_CANDIDATES.find((p) => fs.existsSync(p));
  if (!exe) throw new Error("Chrome not found: set CHROME_PATH");
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), "spellweaver-shots-"));
  const port = 9300 + Math.floor(Math.random() * 500);
  const proc = spawn(
    exe,
    [
      "--headless=new",
      `--remote-debugging-port=${port}`,
      `--user-data-dir=${profile}`,
      `--window-size=${W},${H}`,
      "--hide-scrollbars",
      "--mute-audio",
      "--no-first-run",
      "--no-default-browser-check",
      "--autoplay-policy=no-user-gesture-required",
      "about:blank",
    ],
    { stdio: "ignore" }
  );
  for (let i = 0; i < 50; i++) {
    try {
      const list = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
      const page = list.find((t) => t.type === "page");
      if (page) return { proc, profile, wsUrl: page.webSocketDebuggerUrl };
    } catch {
      /* not up yet */
    }
    await sleep(200);
  }
  proc.kill();
  throw new Error("Chrome did not start");
}

function connect(wsUrl) {
  const ws = new WebSocket(wsUrl);
  let id = 0;
  const pending = new Map();
  ws.addEventListener("message", (ev) => {
    const msg = JSON.parse(ev.data);
    if (msg.id && pending.has(msg.id)) {
      const { resolve, reject } = pending.get(msg.id);
      pending.delete(msg.id);
      if (msg.error) reject(new Error(msg.error.message));
      else resolve(msg.result);
    }
  });
  const send = (method, params = {}) =>
    new Promise((resolve, reject) => {
      const n = ++id;
      pending.set(n, { resolve, reject });
      ws.send(JSON.stringify({ id: n, method, params }));
    });
  return new Promise((resolve, reject) => {
    ws.addEventListener("open", () => resolve({ send, close: () => ws.close() }));
    ws.addEventListener("error", reject);
  });
}

/** Page helpers handed to each shot */
function pageApi(cdp) {
  const evaluate = async (expr) => {
    const res = await cdp.send("Runtime.evaluate", {
      expression: `(async () => { ${expr} })()`,
      awaitPromise: true,
      returnByValue: true,
    });
    if (res.exceptionDetails) throw new Error(res.exceptionDetails.exception?.description || "page error");
    return res.result.value;
  };
  return {
    evaluate,
    sleep,
    async goto(url = GAME_URL) {
      await cdp.send("Page.navigate", { url });
      for (let i = 0; i < 60; i++) {
        await sleep(250);
        if (await evaluate("return Boolean(window.__spellweaver)").catch(() => false)) break;
      }
      await sleep(800);
    },
    /** Click the first button whose text matches */
    async clickText(re) {
      return evaluate(`
        const b = [...document.querySelectorAll('button')].find((el) => ${re}.test(el.textContent || '') && el.offsetParent);
        if (b) b.click();
        return Boolean(b);`);
    },
    /** Type into the spell box (React-friendly) and optionally cast it */
    async typeSpell(text, cast = false) {
      await evaluate(`
        const el = [...document.querySelectorAll('input.gg-cast-input')].find((e) => e.offsetParent) || document.querySelector('input.gg-sr-input');
        el.focus();
        const proto = el.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
        Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, ${JSON.stringify(text)});
        el.dispatchEvent(new Event('input', { bubbles: true }));`);
      if (cast) {
        await sleep(200);
        await cdp.send("Input.dispatchKeyEvent", { type: "keyDown", key: "Enter", code: "Enter", windowsVirtualKeyCode: 13 });
        await cdp.send("Input.dispatchKeyEvent", { type: "keyUp", key: "Enter", code: "Enter", windowsVirtualKeyCode: 13 });
      }
    },
    /** Press a key on the page (e.g. "e" to continue a lesson card) */
    async key(k) {
      await evaluate("document.activeElement?.blur()");
      await cdp.send("Input.dispatchKeyEvent", { type: "keyDown", key: k, text: k });
      await cdp.send("Input.dispatchKeyEvent", { type: "keyUp", key: k });
    },
    engine: (expr) => evaluate(`const g = window.__spellweaver; ${expr}`),
    async waitFor(expr, timeoutMs = 20000) {
      const until = Date.now() + timeoutMs;
      while (Date.now() < until) {
        if (await evaluate(`const g = window.__spellweaver; return Boolean(${expr})`).catch(() => false)) return true;
        await sleep(250);
      }
      throw new Error(`timed out waiting for: ${expr}`);
    },
    async shoot(file) {
      const { data } = await cdp.send("Page.captureScreenshot", { format: "png" });
      const out = path.join(OUT, file);
      fs.mkdirSync(path.dirname(out), { recursive: true });
      fs.writeFileSync(out, Buffer.from(data, "base64"));
      console.log(`  saved docs/screenshots/${file}`);
    },
  };
}

/** Close any opening scroll / chapter modal so play can start */
async function dismissScrolls(p) {
  for (let i = 0; i < 4; i++) {
    const clicked = await p.clickText(/Enter the Trial|Begin Helper Training|Begin|Continue|Got it|Start/i);
    if (!clicked) break;
    await sleep(700);
  }
}

const DEFAULT_SETTINGS = {
  classroomSilentMode: true,
  reducedMotion: true,
  voiceCoachEnabled: false,
  musicEnabled: false,
  captionsAlwaysOn: true,
  showQuickCastChips: true,
  castMode: "auto",
  enableAiTips: true,
  playerElement: "fire",
  spiritAnimal: "owl",
};

async function freshGame(p, extra = "") {
  await p.goto();
  await p.evaluate(`
    localStorage.clear();
    localStorage.setItem('gg_settings_v4', ${JSON.stringify(JSON.stringify(DEFAULT_SETTINGS))});
    localStorage.setItem('gg_window_hint_dismissed', '1');
    ${extra}`);
  await p.goto();
  await dismissScrolls(p);
}

/** Skip the Zone 1 narration and stand by the dummy */
async function zone1Ready(p) {
  await p.engine("g.jumpToZone(1);");
  await sleep(1200);
  await dismissScrolls(p);
  await p.engine("for (let i = 0; i < 30 && !g.zone1NarrationDone; i++) g.advanceNarration();");
}

const SHOTS = {
  async "02-zone1-meadow"(p) {
    await freshGame(p);
    await zone1Ready(p);
    await p.engine("g.player.x = 560; g.player.y = 360;");
    await sleep(2500);
    await p.shoot("02-zone1-meadow.png");
  },
  async "overworld-meadow"(p) {
    await freshGame(p);
    await zone1Ready(p);
    await p.engine("g.player.x = 700; g.player.y = 340;");
    await sleep(2500);
    await p.shoot("overworld-meadow.png");
  },
  async "battle-tutorial"(p) {
    await freshGame(p);
    await zone1Ready(p);
    await p.engine("g.startBattleEncounter('z1_tutorial');");
    await sleep(2500);
    await p.typeSpell("Hit the dummy with fire", true);
    await sleep(6000); // first dummy falls; the mirage dummy appears next
    await p.typeSpell("Hit it with fire", true); // missing WHICH one: the tip appears by the hero
    await sleep(6000);
    await p.shoot("battle-tutorial.png");
  },
  async "yt-02-z1-cast"(p) {
    await freshGame(p);
    await zone1Ready(p);
    await p.engine("g.startBattleEncounter('z1_tutorial');");
    await sleep(2500);
    await p.typeSpell("Hit the dummy with fire", true);
    await sleep(6000);
    await p.typeSpell("Hit the solid top dummy with fire");
    await sleep(1200);
    await p.shoot("youtube/yt-02-z1-cast.png");
  },
  async "04-zone2-dojo"(p) {
    await freshGame(p);
    await p.engine("g.jumpToZone(2);");
    await sleep(1500);
    await p.shoot("04-zone2-dojo.png"); // the Chapter 2 scroll introduces all three helpers
  },
  async "yt-03-z2-dojo"(p) {
    await freshGame(p);
    await p.engine("g.jumpToZone(2);");
    await sleep(1200);
    await dismissScrolls(p);
    await p.waitFor("g.getSnapshot().battle");
    await sleep(4000);
    await p.key("e"); // past the "New helper" card
    await sleep(1500);
    await p.typeSpell("Scout, find the solid purple imp, not the see-through one");
    await sleep(1200);
    await p.shoot("youtube/yt-03-z2-dojo.png");
  },
  async "07-compact-hud-arena"(p) {
    await freshGame(p);
    await p.engine("g.jumpToZone(3);");
    await sleep(1200);
    await dismissScrolls(p);
    await p.engine("g.player.x = 420; g.player.y = 360;");
    await sleep(3500);
    await p.shoot("07-compact-hud-arena.png");
  },
  async "battle-swarm-lab"(p) {
    await freshGame(p);
    await p.engine("g.jumpToZone(3); g.completedEncounters.add('z3_ring_trial');");
    await sleep(1200);
    await dismissScrolls(p);
    await p.engine("g.startBattleEncounter('z3_swarm_trial');");
    await sleep(4500);
    await p.shoot("battle-swarm-lab.png");
  },
  async "yt-05-z3-swarm"(p) {
    await freshGame(p);
    await p.engine("g.jumpToZone(3); g.completedEncounters.add('z3_ring_trial');");
    await sleep(1200);
    await dismissScrolls(p);
    await p.engine("g.startBattleEncounter('z3_swarm_trial');");
    await sleep(4500);
    await p.typeSpell("Hit the real imp with ice and don't touch the lantern");
    await sleep(1200);
    await p.shoot("youtube/yt-05-z3-swarm.png");
  },
  async "05-summoning-shrine"(p) {
    await freshGame(p);
    await p.engine("g.jumpToZone(3); g.completedEncounters.add('z3_ring_trial');");
    await sleep(1200);
    await dismissScrolls(p);
    await p.engine("g.startBattleEncounter('z3_swarm_trial');");
    await sleep(3500);
    await p.clickText(/^\s*Swarm\s*$/i);
    await sleep(1500);
    await p.shoot("05-summoning-shrine.png");
  },
};

async function main() {
  const wanted = process.argv.slice(2);
  const names = wanted.length ? wanted : Object.keys(SHOTS);
  for (const n of names) if (!SHOTS[n]) throw new Error(`unknown shot: ${n} (have: ${Object.keys(SHOTS).join(", ")})`);

  try {
    await fetch(GAME_URL);
  } catch {
    console.error(`The game is not running at ${GAME_URL}. Start it with: npm run dev`);
    process.exit(1);
  }

  const chrome = await launchChrome();
  const cdp = await connect(chrome.wsUrl);
  try {
    await cdp.send("Page.enable");
    await cdp.send("Runtime.enable");
    await cdp.send("Emulation.setDeviceMetricsOverride", { width: W, height: H, deviceScaleFactor: 1, mobile: false });
    const p = pageApi(cdp);
    for (const n of names) {
      console.log(`- ${n}`);
      try {
        await SHOTS[n](p);
      } catch (err) {
        console.error(`  failed: ${err.message}`);
        process.exitCode = 1;
      }
    }
  } finally {
    cdp.close();
    const exited = new Promise((r) => chrome.proc.once("exit", r));
    chrome.proc.kill();
    await Promise.race([exited, sleep(5000)]);
    fs.rmSync(chrome.profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 });
  }
}

main();
