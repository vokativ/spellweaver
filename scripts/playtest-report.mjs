#!/usr/bin/env node
/**
 * Turns a play-test recording (playtests/<session>.jsonl, or a downloaded playtest-*.jsonl) into a
 * readable report: every spell in order with what the scorer recognised and what the game did next,
 * a list of likely misfires, and the API cost of the run (from docs/cost/prices.json).
 *
 * Run: `node scripts/playtest-report.mjs`            (newest recording in playtests/)
 *      `node scripts/playtest-report.mjs <file.jsonl>`
 * Writes <file>.md next to the recording and prints the summary. No API calls.
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const DIR = path.join(ROOT, "playtests");

function pickFile() {
  const arg = process.argv[2];
  if (arg) return path.resolve(arg);
  if (!fs.existsSync(DIR)) throw new Error("No playtests/ folder yet: record a play-through first (Settings → Play-test recorder).");
  const files = fs
    .readdirSync(DIR)
    .filter((f) => f.endsWith(".jsonl"))
    .map((f) => ({ f, m: fs.statSync(path.join(DIR, f)).mtimeMs }))
    .sort((a, b) => b.m - a.m);
  if (!files.length) throw new Error("No recordings in playtests/.");
  return path.join(DIR, files[0].f);
}

const file = pickFile();
const events = fs
  .readFileSync(file, "utf8")
  .split("\n")
  .filter(Boolean)
  .map((l) => {
    try {
      return JSON.parse(l);
    } catch {
      return null;
    }
  })
  .filter(Boolean)
  .sort((a, b) => a.t - b.t || (a.seq ?? 0) - (b.seq ?? 0));

const isCastStart = (e) => (e.type === "api-request" && e.path === "/api/cast") || e.type === "local-command";

// ---- cost ----
const prices = JSON.parse(fs.readFileSync(path.join(ROOT, "docs/cost/prices.json"), "utf8"));
const periods = Object.keys(prices.periods);
function usd(u, period) {
  const p = prices.periods[period][u.model];
  if (!p) return null;
  return (
    ((u.inTok ?? 0) * (p.in ?? 0) +
      ((u.outTok ?? 0) + (u.thinkTok ?? 0)) * (p.out ?? 0) +
      (u.audioOutTok ?? 0) * (p.audioOut ?? 0) +
      (u.imageOutTok ?? 0) * (p.imageOut ?? 0)) /
    1e6
  );
}
const money = (v) => (v == null ? "?" : v < 0.01 ? `$${v.toFixed(4)}` : `$${v.toFixed(3)}`);

// Server usage events are complete (they include calls that finish after the reply). A downloaded
// browser-only file has usage only on api-response events.
const serverUsage = events.filter((e) => e.type === "usage");
const usageEvents = serverUsage.length
  ? serverUsage
  : events.filter((e) => e.type === "api-response" && Array.isArray(e.usage)).flatMap((e) => e.usage.map((u) => ({ ...u, t: e.t, route: e.path })));

// ---- group into casts ----
const setup = [];
const casts = [];
let cur = null;
for (const e of events) {
  if (e.src === "client" || e.src === undefined || e.type === "usage") {
    if (isCastStart(e)) {
      cur = { start: e, events: [] };
      casts.push(cur);
      continue;
    }
    (cur ? cur.events : setup).push(e);
  }
}

const time = (t) => new Date(t).toLocaleTimeString("en-GB", { hour12: false });
const q = (s) => `"${String(s ?? "").replace(/\s+/g, " ").trim()}"`;
const flags = [];
const flag = (n, text) => flags.push(`- Cast ${n}: ${text}`);

const out = [];
const session = events.find((e) => e.type === "session-start");
out.push(`# Play-test report: ${path.basename(file, ".jsonl")}`);
out.push("");
if (session?.label) out.push(`Player: ${session.label}  `);
if (events.length) out.push(`Recorded ${new Date(events[0].t).toLocaleString("en-GB")} – ${time(events[events.length - 1].t)}, ${events.length} events.`);
const firstCastAt = events.find(isCastStart)?.t ?? Infinity;
const firstSettings = events.filter((e) => e.type === "settings" && e.t <= firstCastAt).pop() ?? events.find((e) => e.type === "settings");
if (firstSettings) {
  out.push(
    `Settings at start: mode ${firstSettings.castMode}, AI tips ${firstSettings.aiTips ? "on" : "off"}, voice ${firstSettings.voice ? "on" : "off"}` +
      `${firstSettings.silentClassroom ? "  (classroom keyboard-only mode)" : ""}, element ${firstSettings.element}, key: ${firstSettings.serverKey ? "server" : firstSettings.ownKey ? "own" : "none (Simulator)"}.`
  );
}
out.push("");

const encounterStats = new Map();
const castBlocks = [];
casts.forEach((c, i) => {
  const n = i + 1;
  const lines = [];
  const s = c.start;
  const evs = c.events;
  if (s.type === "local-command") {
    lines.push(`### ${n}. ${time(s.t)} · typed ${q(s.text)} (handled in the game, no API call)`);
  } else {
    const req = s.request ?? {};
    const enc = req.encounter ?? {};
    lines.push(`### ${n}. ${time(s.t)} · ${enc.zoneId ?? "?"}${enc.lessonId ? ` / ${enc.lessonId}` : ""}`);
    lines.push(`> ${q(req.transcript)}`);
    lines.push("");
    const res = evs.find((e) => e.type === "api-response" && e.path === "/api/cast");
    if (res?.response) {
      const r = res.response;
      lines.push(
        `- **Scorer**: ${r.engine}${r.fallbackReason && r.fallbackReason !== "none" ? ` (fallback: ${r.fallbackReason})` : ""}, ${res.ms} ms → **${r.outcome}**` +
          `${r.miscastCause && r.miscastCause !== "none" ? ` (cause: ${r.miscastCause})` : ""}`
      );
      lines.push(`- Habits: ${Object.entries(r.habits ?? {}).map(([k, v]) => `${k} ${v}`).join(" · ")}`);
      if (enc.requiredHabits?.length) lines.push(`- Needed here: ${enc.requiredHabits.join(", ")}`);
      lines.push(`- Recognised words: ${r.recognised?.length ? r.recognised.join(" · ") : "none"}`);
      if (r.coachTip) lines.push(`- Tip (${r.tipSource ?? "?"}): ${q(r.coachTip)}`);
      if (r.familiarTriggers) lines.push(`- Helpers: ${JSON.stringify(r.familiarTriggers)}`);
      if (res.ms > 4000) flag(n, `slow scoring (${res.ms} ms)`);
      if (r.fallbackReason && !["none", "simulator_mode", "no_api_key"].includes(r.fallbackReason)) flag(n, `scorer fell back (${r.fallbackReason})`);
      c.scorer = r.outcome;
    } else if (res) {
      lines.push(`- **Scorer**: HTTP ${res.status}${res.error ? ` (${res.error})` : ""}`);
      flag(n, `cast request failed (${res.error ?? `HTTP ${res.status}`})`);
    } else {
      lines.push("- **Scorer**: no reply recorded");
      flag(n, "no reply recorded for the cast");
    }
  }

  lines.push("- What happened next:");
  let lastCaption = "";
  const verdicts = [];
  for (const e of evs) {
    switch (e.type) {
      case "cast-applied":
        if (e.encounter) lines.push(`  - battle: ${e.encounter}`);
        break;
      case "verdict":
        verdicts.push(e);
        lines.push(`  - **verdict: ${e.outcome}** (${e.what})${e.outcome !== "pass" ? `, miss streak → ${(e.missStreakBefore ?? 0) + 1}` : ""}`);
        break;
      case "caption":
        if (e.text === lastCaption) flag(n, `same caption twice: ${q(e.text)}`);
        lastCaption = e.text;
        lines.push(`  - ${e.speaker} says: ${q(e.text)}`);
        break;
      case "voice":
        lines.push(`  - 🔊 ${e.source}: ${q(e.text).slice(0, 90)}`);
        if (String(e.source).startsWith("skipped (another")) flag(n, `voice line dropped: ${q(e.text)}`);
        break;
      case "voice-cut":
        lines.push(`  - 🔇 cut off: ${q(e.text).slice(0, 90)}`);
        flag(n, `wizard cut off mid-line: ${q(e.text).slice(0, 80)}`);
        break;
      case "state":
        lines.push(`  - state: ${e.mode}${e.encounter ? ` ${e.encounter}` : ""}${e.phase ? ` · ${e.phase}` : ""}${e.round ? ` r${e.round}` : ""}${e.targets?.length ? ` · ${e.targets.join(", ")}` : ""}${e.ring?.active ? ` · ring${e.ring.safe ? " (safe)" : " (unsafe)"}` : ""}${e.training ? ` · ${e.training}` : ""}`);
        break;
      case "victory":
        lines.push(`  - 🏆 victory: ${e.encounter}`);
        break;
      case "rewind":
        lines.push(`  - ⏪ rewind: ${q(e.reason)}`);
        break;
      case "stuck-hint-asked":
        lines.push(`  - 🤔 asked the stronger model for a hint (miss streak ${e.missStreak})`);
        break;
      case "zone-enter":
        lines.push(`  - ➡️ entered zone ${e.zone}`);
        break;
      case "api-request":
        if (e.path !== "/api/tts") lines.push(`  - API ${e.path}`);
        break;
      case "api-response":
        if (e.path === "/api/stuck-coach" && e.response) lines.push(`  - hint reply (${e.ms} ms): ${JSON.stringify(e.response).slice(0, 200)}`);
        if (e.path === "/api/tts") lines.push(`  - TTS reply: ${typeof e.response === "object" ? JSON.stringify(e.response) : e.response ?? e.error} (${e.ms} ms)`);
        if (e.status && e.status >= 400) flag(n, `${e.path} returned HTTP ${e.status}`);
        break;
      case "local-command":
        lines.push(`  - typed ${q(e.text)} (handled in game)`);
        break;
      default:
        break;
    }
  }

  // Scorer vs game disagreements are the usual misfires
  const v = verdicts[0];
  if (c.scorer && v) {
    if (c.scorer !== "miscast" && v.outcome === "miss") flag(n, `scorer said ${c.scorer} but the game counted a miss (${v.what})`);
    if (c.scorer === "miscast" && v.outcome === "pass") flag(n, `scorer said miscast but the game counted a pass (${v.what})`);
  }
  if (c.scorer && !v && s.type !== "local-command") {
    const inBattle = evs.some((e) => e.type === "cast-applied" && e.encounter);
    if (inBattle) flag(n, "battle cast with no pass/miss verdict");
  }

  // cost of this cast
  const end = casts[i + 1]?.start.t ?? Infinity;
  const mine = usageEvents.filter((u) => u.t >= s.t && u.t < end);
  if (mine.length) {
    const byFeature = {};
    for (const u of mine) byFeature[u.feature] = (byFeature[u.feature] ?? 0) + 1;
    lines.push(
      `- API calls: ${Object.entries(byFeature).map(([f, k]) => `${f}×${k}`).join(", ")} · ` +
        periods.map((p) => `${money(mine.reduce((a, u) => a + (usd(u, p) ?? 0), 0))} (${p})`).join(", ")
    );
  }

  const encKey = s.type === "local-command" ? null : verdicts[0]?.encounter ?? s.request?.encounter?.lessonId ?? s.request?.encounter?.zoneId;
  if (encKey) {
    const st = encounterStats.get(encKey) ?? { casts: 0, pass: 0, miss: 0, lucky: 0, won: false };
    st.casts += 1;
    for (const vv of verdicts) st[vv.outcome] = (st[vv.outcome] ?? 0) + 1;
    if (evs.some((e) => e.type === "victory")) st.won = true;
    encounterStats.set(encKey, st);
  }
  castBlocks.push(lines.join("\n"));
});

// ---- summary ----
out.push("## Summary");
out.push("");
out.push(`Spells: ${casts.filter((c) => c.start.type !== "local-command").length} scored, ${casts.filter((c) => c.start.type === "local-command").length} handled in the game.`);
out.push("");
if (encounterStats.size) {
  out.push("| Encounter | Spells | Pass | Lucky | Miss | Won |");
  out.push("|---|---|---|---|---|---|");
  for (const [k, st] of encounterStats) out.push(`| ${k} | ${st.casts} | ${st.pass ?? 0} | ${st.lucky ?? 0} | ${st.miss ?? 0} | ${st.won ? "yes" : ""} |`);
  out.push("");
}
const byFeature = new Map();
for (const u of usageEvents) {
  const key = `${u.feature}|${u.model}`;
  const r = byFeature.get(key) ?? { feature: u.feature, model: u.model, calls: 0, inTok: 0, outTok: 0, audioOutTok: 0, cost: Object.fromEntries(periods.map((p) => [p, 0])) };
  r.calls += 1;
  r.inTok += u.inTok ?? 0;
  r.outTok += (u.outTok ?? 0) + (u.thinkTok ?? 0);
  r.audioOutTok += u.audioOutTok ?? 0;
  for (const p of periods) r.cost[p] += usd(u, p) ?? 0;
  byFeature.set(key, r);
}
if (byFeature.size) {
  out.push("| API use | Model | Calls | In tok | Out tok | Audio tok | " + periods.map((p) => `USD ${p}`).join(" | ") + " |");
  out.push("|---|---|---|---|---|---|" + periods.map(() => "---").join("|") + "|");
  const total = Object.fromEntries(periods.map((p) => [p, 0]));
  for (const r of byFeature.values()) {
    for (const p of periods) total[p] += r.cost[p];
    out.push(`| ${r.feature} | \`${r.model}\` | ${r.calls} | ${r.inTok} | ${r.outTok} | ${r.audioOutTok} | ` + periods.map((p) => money(r.cost[p])).join(" | ") + " |");
  }
  out.push(`| **Total** | | | | | | ` + periods.map((p) => `**${money(total[p])}**`).join(" | ") + " |");
  out.push("");
  if (!serverUsage.length) out.push("_Usage from the browser copy only: parallel tips that finished after the reply are missing._\n");
} else {
  out.push("No API usage recorded (Simulator Mode, or no key).\n");
}
const ttsReq = events.filter((e) => e.type === "voice");
if (ttsReq.length) {
  const bySource = {};
  for (const e of ttsReq) bySource[e.source] = (bySource[e.source] ?? 0) + 1;
  out.push(`Wizard voice lines: ${Object.entries(bySource).map(([k, v]) => `${k} ×${v}`).join(", ")}.`);
  out.push("");
}

out.push("## Possible misfires");
out.push("");
out.push(flags.length ? flags.join("\n") : "None flagged automatically. Read the timeline for anything that felt wrong to the player.");
out.push("");
if (setup.length) {
  out.push("## Before the first spell");
  out.push("");
  for (const e of setup) {
    if (e.type === "caption") out.push(`- ${time(e.t)} ${e.speaker}: ${q(e.text)}`);
    else if (e.type === "zone-enter") out.push(`- ${time(e.t)} entered zone ${e.zone}`);
    else if (e.type === "voice") out.push(`- ${time(e.t)} 🔊 ${e.source}`);
  }
  out.push("");
}
out.push("## Timeline");
out.push("");
out.push(castBlocks.join("\n\n"));
out.push("");

const target = file.replace(/\.jsonl$/, "") + ".md";
fs.writeFileSync(target, out.join("\n"));
const summaryEnd = out.indexOf("## Before the first spell") > 0 ? out.indexOf("## Before the first spell") : out.indexOf("## Timeline");
console.log(out.slice(0, summaryEnd).join("\n"));
console.log(`Full report: ${path.relative(process.cwd(), target)}`);
