/**
 * Gemini TTS service (`gemini-3.8-flash-tts` primary, `gemini-3.8-flash-lite-tts` fallback)
 * for warm, wise, resonant elderly British fantasy wizard Archmage narration.
 *
 * Security hygiene: NEVER log apiKey, request headers, or raw error objects.
 */

import { getModels } from "../config/models.js";

import { recordUsage } from "./usageMeter.js";

const TTS_BASE_URL = "https://generativelanguage.googleapis.com/v1beta/models";
const TTS_TIMEOUT_MS = 8000;
const MAX_TEXT_LENGTH = 420;
const MAX_CACHE_ENTRIES = 40;

const WIZARD_STYLE_PROMPT =
  "Deep, resonant, weathered elderly British fantasy wizard in the style of movie Gandalf from The Lord of the Rings (Ian McKellen cadence): rich commanding baritone with warm grandfatherly twinkle, unhurried cinematic pacing, crisp theatrical diction, encouraging gravitas.";
export const WIZARD_VOICE_NAME = "Algenib";
export const WIZARD_VOICE_PROFILE = "gandalf-lotr-v1";

/** @type {Map<string, { buffer: Buffer, contentType: string, model: string }>} */
const audioCache = new Map();

function normalizeText(raw) {
  if (typeof raw !== "string") return "";
  return raw
    .replace(/[^\w\s.,!?'"\-:;()]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, MAX_TEXT_LENGTH);
}

function getCached(key) {
  const entry = audioCache.get(key);
  if (!entry) return null;
  // Refresh LRU recency
  audioCache.delete(key);
  audioCache.set(key, entry);
  return entry;
}

function setCached(key, value) {
  if (audioCache.has(key)) {
    audioCache.delete(key);
  } else if (audioCache.size >= MAX_CACHE_ENTRIES) {
    const oldestKey = audioCache.keys().next().value;
    if (oldestKey !== undefined) {
      audioCache.delete(oldestKey);
    }
  }
  audioCache.set(key, value);
}

/**
 * Wraps raw 16-bit signed little-endian mono PCM in a standard 44-byte RIFF WAV header
 * so browsers can play it directly via HTMLAudioElement.
 */
function wrapPcm16ToWav(pcmBuffer, sampleRate = 24000, numChannels = 1) {
  const bitsPerSample = 16;
  const byteRate = (sampleRate * numChannels * bitsPerSample) / 8;
  const blockAlign = (numChannels * bitsPerSample) / 8;
  const dataSize = pcmBuffer.length;
  const header = Buffer.alloc(44);

  header.write("RIFF", 0);
  header.writeUInt32LE(36 + dataSize, 4);
  header.write("WAVE", 8);
  header.write("fmt ", 12);
  header.writeUInt32LE(16, 16); // PCM subchunk size
  header.writeUInt16LE(1, 20); // AudioFormat = PCM
  header.writeUInt16LE(numChannels, 22);
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(byteRate, 28);
  header.writeUInt16LE(blockAlign, 32);
  header.writeUInt16LE(bitsPerSample, 34);
  header.write("data", 36);
  header.writeUInt32LE(dataSize, 40);

  return Buffer.concat([header, pcmBuffer]);
}

function extractAudioFromResponse(data) {
  const parts = data?.candidates?.[0]?.content?.parts;
  if (!Array.isArray(parts)) return null;

  for (const part of parts) {
    const inline = part?.inlineData || part?.inline_data;
    if (inline?.data && typeof inline.data === "string") {
      const rawMime = String(inline.mimeType || inline.mime_type || "audio/wav");
      const rawBuffer = Buffer.from(inline.data, "base64");
      if (rawBuffer.length === 0) continue;

      const lowerMime = rawMime.toLowerCase();
      if (lowerMime.startsWith("audio/l16") || lowerMime.startsWith("audio/pcm")) {
        const rateMatch = /rate=(\d+)/i.exec(rawMime);
        const sampleRate = rateMatch ? Number(rateMatch[1]) || 24000 : 24000;
        return {
          buffer: wrapPcm16ToWav(rawBuffer, sampleRate, 1),
          contentType: "audio/wav",
        };
      }

      // Normalize clean container MIME (strip codec params if wav/mpeg)
      const baseMime = lowerMime.split(";")[0].trim() || "audio/wav";
      return {
        buffer: rawBuffer,
        contentType: baseMime,
      };
    }
  }
  return null;
}

async function requestGeminiTtsModel(model, text, apiKey, timeoutMs, includeSpeechMetadata = true) {
  const url = `${TTS_BASE_URL}/${encodeURIComponent(model)}:generateContent`;

  const part = includeSpeechMetadata
    ? {
        text,
        speechMetadata: {
          style: WIZARD_STYLE_PROMPT,
        },
      }
    : {
        text,
      };

  const payload = {
    contents: [
      {
        role: "user",
        parts: [part],
      },
    ],
    generationConfig: {
      responseModalities: ["AUDIO"],
      speechConfig: {
        voiceConfig: {
          prebuiltVoiceConfig: {
            voiceName: WIZARD_VOICE_NAME,
          },
        },
        languageCode: "en-GB",
      },
    },
  };

  const res = await fetch(url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-goog-api-key": apiKey,
    },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(timeoutMs),
  });

  if (!res.ok) {
    const err = new Error(`Gemini TTS HTTP ${res.status}`);
    err.status = res.status;
    if (res.status === 429) {
      // Tell a per-day quota (resets tomorrow) from a per-minute one (retry soon)
      const body = await res.text().catch(() => "");
      if (/per_day|PerDay/.test(body)) err.daily = true;
    }
    throw err;
  }

  const json = await res.json();
  recordUsage(model, "tts", json);
  const extracted = extractAudioFromResponse(json);
  if (!extracted) {
    throw new Error("Gemini TTS response contained no audio");
  }
  return extracted;
}

/**
 * Synthesizes Archmage wizard speech via Gemini TTS with LRU caching and clean fallback.
 * `models` and `timeoutMs` let the voice recording script pin the premium model
 * (no lite fallback) and allow long lines more time than live play does.
 * @param {{ text: string, apiKey: string, models?: string[], timeoutMs?: number }} params
 * @returns {Promise<{ ok: true, buffer: Buffer, contentType: string, model: string, cached: boolean, latencyMs: number } | { ok: false, reason: string, latencyMs: number }>}
 */
export async function synthesizeWizardSpeech({ text, apiKey, models, timeoutMs = TTS_TIMEOUT_MS }) {
  const startedAt = Date.now();
  const cleanText = normalizeText(text);

  if (!cleanText) {
    return { ok: false, reason: "empty_text", latencyMs: Date.now() - startedAt };
  }

  const modelsToTry = (Array.isArray(models) && models.length ? models : [getModels().tts, getModels().ttsFallback])
    .filter((m, idx, arr) => Boolean(m) && arr.indexOf(m) === idx);

  const cacheKey = `${modelsToTry[0] || ""}|${cleanText.toLowerCase()}`;
  const cached = getCached(cacheKey);
  if (cached) {
    return {
      ok: true,
      buffer: cached.buffer,
      contentType: cached.contentType,
      model: cached.model,
      cached: true,
      latencyMs: Date.now() - startedAt,
    };
  }

  if (!apiKey) {
    return { ok: false, reason: "no_api_key", latencyMs: Date.now() - startedAt };
  }

  let lastReason = "tts_error";

  for (const model of modelsToTry) {
    const remainingMs = timeoutMs - (Date.now() - startedAt);
    if (remainingMs <= 400) {
      lastReason = "timeout";
      break;
    }

    try {
      const audio = await requestGeminiTtsModel(model, cleanText, apiKey, remainingMs, true);
      setCached(cacheKey, { ...audio, model });
      return {
        ok: true,
        buffer: audio.buffer,
        contentType: audio.contentType,
        model,
        cached: false,
        latencyMs: Date.now() - startedAt,
      };
    } catch (err) {
      // If speechMetadata caused a 400 schema error on this endpoint, retry once without it
      if (err?.status === 400) {
        const retryMs = timeoutMs - (Date.now() - startedAt);
        if (retryMs > 400) {
          try {
            const audio = await requestGeminiTtsModel(model, cleanText, apiKey, retryMs, false);
            setCached(cacheKey, { ...audio, model });
            return {
              ok: true,
              buffer: audio.buffer,
              contentType: audio.contentType,
              model,
              cached: false,
              latencyMs: Date.now() - startedAt,
            };
          } catch (retryErr) {
            lastReason =
              retryErr?.name === "TimeoutError" || retryErr?.name === "AbortError"
                ? "timeout"
                : `http_${retryErr?.status || "error"}`;
            continue;
          }
        }
      }

      if (err?.name === "TimeoutError" || err?.name === "AbortError") {
        lastReason = "timeout";
        break;
      }
      lastReason = err?.status ? `http_${err.status}${err.daily ? "_daily" : ""}` : "tts_error";
    }
  }

  return {
    ok: false,
    reason: lastReason,
    latencyMs: Date.now() - startedAt,
  };
}
