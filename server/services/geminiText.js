/**
 * Shared short-text generation for coaching tips and zone reviews.
 *
 * Why this exists: most current Gemini models "think" by default, and hidden
 * thinking tokens count against maxOutputTokens. Without an explicit thinking
 * setting, e.g. gemini-4-hydrogen and gemini-3.8-flash spent the whole budget
 * thinking and returned EMPTY text after 6-11s (benchmarked 2026-12-07). Each
 * model family also accepts different thinking settings (e.g. flash-lite
 * models reject thinkingBudget:0, gemini-4-* reject thinkingLevel:"minimal"),
 * so we try the best known setting first and walk a ladder on HTTP 400.
 *
 * Security hygiene: NEVER log apiKey, request headers, or raw error objects.
 */

import { recordUsage } from "./usageMeter.js";

const GEMINI_BASE_URL = "https://generativelanguage.googleapis.com/v1beta/models";

/** Fastest thinking setting that still returned valid output, per model family. */
export function thinkingLadderFor(model) {
  const m = String(model || "").toLowerCase();
  const MINIMAL = { thinkingLevel: "minimal" };
  const LOW = { thinkingLevel: "low" };
  const OFF = { thinkingBudget: 0 };
  if (/flash-lite/.test(m)) return [MINIMAL, LOW, null];
  if (/helium/.test(m)) return [MINIMAL, OFF, LOW, null]; // bench 2027-01-02: minimal/off clean, low wastes budget thinking
  if (/^gemini-[34](\.\d+)?-flash$/.test(m)) return [LOW, OFF, null]; // zone review: low thinking scored best (25.0 vs 24.7)
  if (/^gemini-4-carbon/.test(m)) return [OFF, LOW, null];
  if (/^gemini-4-/.test(m)) return [LOW, OFF, null]; // hydrogen, neon: no "minimal"
  return [MINIMAL, OFF, LOW, null];
}

/** The game is all-ages and for everyone: never address the player with gendered terms. */
export function neutralizeAddress(text) {
  return String(text || "")
    .replace(/\bmy (dear )?(boy|girl|lad|lass|son)\b/gi, (_m, dear) => `my ${dear || ""}friend`)
    .replace(/\b(young )?(lad|lass|laddie|lassie)\b/gi, (_m, young) => `${young || ""}apprentice`)
    .replace(/\b(boy|girl)\b(?=[!,.;?])/gi, "apprentice");
}

export const NEUTRAL_ADDRESS_RULE =
  "Address the player only as 'apprentice', 'young wizard' or 'friend' — never with gendered words such as 'my boy', 'lad', 'lass' or 'girl'.";

/**
 * @returns {Promise<string>} generated text (may be empty), throws on HTTP/timeout errors
 */
export async function generateShortText({
  model,
  prompt,
  apiKey,
  timeoutMs,
  json = false,
  temperature = 0.45,
  maxOutputTokens = 512,
  feature = "text",
}) {
  const deadline = Date.now() + timeoutMs;
  const url = `${GEMINI_BASE_URL}/${encodeURIComponent(model)}:generateContent`;
  let lastStatus = 0;

  for (const thinkingConfig of thinkingLadderFor(model)) {
    const left = deadline - Date.now();
    if (left <= 150) break;

    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey },
      body: JSON.stringify({
        contents: [{ role: "user", parts: [{ text: prompt }] }],
        generationConfig: {
          ...(json ? { responseMimeType: "application/json" } : {}),
          temperature,
          maxOutputTokens,
          ...(thinkingConfig ? { thinkingConfig } : {}),
        },
      }),
      signal: AbortSignal.timeout(left),
    });

    // 400 = this model doesn't accept this thinking setting: try the next rung
    if (res.status === 400) {
      lastStatus = 400;
      continue;
    }
    if (!res.ok) {
      const err = new Error(`Gemini HTTP ${res.status}`);
      err.status = res.status;
      throw err;
    }

    const data = await res.json();
    recordUsage(model, feature, data);
    return (data?.candidates?.[0]?.content?.parts || [])
      .map((p) => (typeof p?.text === "string" ? p.text : ""))
      .join("")
      .trim();
  }

  const err = new Error(`Gemini HTTP ${lastStatus || "timeout"}`);
  err.status = lastStatus || undefined;
  if (!lastStatus) err.name = "TimeoutError";
  throw err;
}
