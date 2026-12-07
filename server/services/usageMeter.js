/**
 * Token usage meter: every Gemini call reports what it used, so self-hosters can see real cost.
 *
 * - Each call logs one JSON line: {"usage":{"model","feature","inTok","outTok","thinkTok","audioOutTok","imageOutTok"}}
 *   (never the prompt, the key or any player text).
 * - Totals per model+feature are kept in memory; in development they are served at
 *   GET /api/usage (and reset with POST /api/usage/reset) so a play-through can be measured.
 * - `scripts/estimate-cost.mjs` turns these numbers into a cost per student.
 */

import { AsyncLocalStorage } from "node:async_hooks";

/**
 * Play-test recorder context: when a request carries `x-playtest-session`, every Gemini call made
 * while serving it is also reported to that session (see server/playtest.js).
 * @type {AsyncLocalStorage<{ calls: any[], onUsage?: (entry: any) => void }>}
 */
export const usageContext = new AsyncLocalStorage();

/** @type {Map<string, {model:string, feature:string, calls:number, inTok:number, outTok:number, thinkTok:number, audioOutTok:number, imageOutTok:number}>} */
const totals = new Map();

const n = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0);

/**
 * Normalise a response's usage block: Gemini `usageMetadata`, or the Decisions API `usage`.
 * @param {any} data the parsed API response
 */
export function parseUsage(data) {
  const meta = data?.usageMetadata;
  if (meta) {
    const details = Array.isArray(meta.candidatesTokensDetails) ? meta.candidatesTokensDetails : [];
    const byModality = (m) => details.filter((d) => String(d?.modality).toUpperCase() === m).reduce((a, d) => a + n(d.tokenCount), 0);
    const audioOutTok = byModality("AUDIO");
    const imageOutTok = byModality("IMAGE");
    const candidates = n(meta.candidatesTokenCount);
    return {
      inTok: n(meta.promptTokenCount),
      outTok: Math.max(0, candidates - audioOutTok - imageOutTok),
      thinkTok: n(meta.thoughtsTokenCount),
      audioOutTok,
      imageOutTok,
    };
  }
  const u = data?.usage;
  if (u) {
    return {
      inTok: n(u.total_input_tokens ?? u.input_tokens),
      outTok: n(u.total_output_tokens ?? u.output_tokens),
      thinkTok: 0,
      audioOutTok: 0,
      imageOutTok: 0,
    };
  }
  return null;
}

/**
 * @param {string} model
 * @param {string} feature what the call was for (cast, tip, coach, stuck, tts, avatar, familiar)
 * @param {any} data parsed API response
 */
export function recordUsage(model, feature, data) {
  const usage = parseUsage(data);
  if (!usage) return;
  const key = `${model}|${feature}`;
  const row = totals.get(key) ?? { model, feature, calls: 0, inTok: 0, outTok: 0, thinkTok: 0, audioOutTok: 0, imageOutTok: 0 };
  row.calls += 1;
  row.inTok += usage.inTok;
  row.outTok += usage.outTok;
  row.thinkTok += usage.thinkTok;
  row.audioOutTok += usage.audioOutTok;
  row.imageOutTok += usage.imageOutTok;
  totals.set(key, row);
  const ctx = usageContext.getStore();
  if (ctx) {
    const entry = { model, feature, ...usage };
    ctx.calls.push(entry);
    ctx.onUsage?.(entry);
  }
  if (process.env.NODE_ENV !== "test") {
    console.info(JSON.stringify({ usage: { model, feature, ...usage } }));
  }
}

export function usageSnapshot() {
  return [...totals.values()].map((r) => ({ ...r }));
}

export function resetUsage() {
  totals.clear();
}
