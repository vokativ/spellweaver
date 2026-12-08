/**
 * Optional Photo-to-Wizard Avatar Creator service using Gemini image editing
 * (`gemini-2.5-flash-image` primary, `gemini-3.1-flash-image-preview` fallback).
 *
 * Privacy & security hygiene:
 * - NEVER save user photos to disk.
 * - NEVER log imageBase64, apiKey, request headers, or raw error objects.
 */

import { getModels } from "../config/models.js";

import { recordUsage } from "./usageMeter.js";

const GEMINI_BASE_URL = "https://generativelanguage.googleapis.com/v1beta/models";
const AVATAR_TIMEOUT_MS = 20000;
const MAX_BASE64_LENGTH = 3_500_000; // ~2.5MB binary cap

const ELEMENT_DESCRIPTIONS = {
  fire: "glowing ember-gold and crimson flame runes along the hat brim and warm flickering starlight",
  thunder: "crackling sky-blue and golden lightning runes along the hat brim with bright electric sparks",
  water: "shimmering aquamarine tide runes and luminous water-droplet gems along the hat brim",
  rock: "carved emerald-and-amber crystal runes and sturdy gilded earth emblems along the hat brim",
};

const ANIMAL_DESCRIPTIONS = {
  owl: "a tiny golden owl crest clasp on the cloak",
  fox: "a tiny golden fox crest clasp on the cloak",
  wolf: "a tiny silver-gold wolf crest clasp on the cloak",
  dragon: "a tiny friendly winged dragon crest clasp on the cloak",
  cat: "a tiny golden starry cat crest clasp on the cloak",
};

function sanitizeBase64(raw) {
  if (typeof raw !== "string") return "";
  const stripped = raw.replace(/^data:image\/[a-zA-Z0-9.+-]+;base64,/, "").trim();
  if (!stripped || stripped.length > MAX_BASE64_LENGTH) return "";
  return stripped;
}

function sanitizeMimeType(raw) {
  if (typeof raw !== "string") return "image/jpeg";
  const lower = raw.trim().toLowerCase();
  if (lower === "image/png" || lower === "image/jpeg" || lower === "image/webp") {
    return lower;
  }
  return "image/jpeg";
}

function extractGeneratedImage(json) {
  const candidates = json?.candidates;
  if (!Array.isArray(candidates)) return null;

  for (const cand of candidates) {
    const parts = cand?.content?.parts;
    if (!Array.isArray(parts)) continue;
    for (const part of parts) {
      const inline = part?.inlineData || part?.inline_data;
      if (inline?.data && typeof inline.data === "string" && inline.data.length > 64) {
        const mimeType = String(inline.mimeType || inline.mime_type || "image/png").split(";")[0];
        return {
          mimeType: mimeType.startsWith("image/") ? mimeType : "image/png",
          data: inline.data,
        };
      }
    }
  }
  return null;
}

async function callGeminiImageModel(model, prompt, imageBase64, mimeType, apiKey, timeoutMs) {
  const url = `${GEMINI_BASE_URL}/${encodeURIComponent(model)}:generateContent`;
  const payload = {
    contents: [
      {
        role: "user",
        parts: [
          { text: prompt },
          {
            inlineData: {
              mimeType,
              data: imageBase64,
            },
          },
        ],
      },
    ],
    generationConfig: {
      responseModalities: ["IMAGE"],
      imageConfig: {
        aspectRatio: "1:1",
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
    const err = new Error(`Gemini Avatar HTTP ${res.status}`);
    err.status = res.status;
    throw err;
  }

  const json = await res.json();
  recordUsage(model, "avatar", json);
  const img = extractGeneratedImage(json);
  if (!img) {
    throw new Error("Gemini Avatar response contained no image");
  }
  return img;
}

/**
 * Transforms an uploaded/webcam photo into a friendly stylized medieval fantasy RPG wizard portrait.
 * @param {{ imageBase64?: string, mimeType?: string, element?: string, spiritAnimal?: string, apiKey?: string }} params
 */
export async function generateWizardAvatar({
  imageBase64 = "",
  mimeType = "image/jpeg",
  element = "fire",
  spiritAnimal = "owl",
  apiKey = "",
}) {
  const startedAt = Date.now();
  const cleanData = sanitizeBase64(imageBase64);

  if (!cleanData) {
    return {
      ok: false,
      fallback: true,
      reason: "invalid_image",
      latencyMs: Date.now() - startedAt,
    };
  }

  if (!apiKey) {
    return {
      ok: false,
      fallback: true,
      reason: "no_api_key",
      latencyMs: Date.now() - startedAt,
    };
  }

  const safeMime = sanitizeMimeType(mimeType);
  const elemDesc = ELEMENT_DESCRIPTIONS[element] || ELEMENT_DESCRIPTIONS.fire;
  const animalDesc = ANIMAL_DESCRIPTIONS[spiritAnimal] || ANIMAL_DESCRIPTIONS.owl;

  const prompt = [
    "Create a hand-painted, storybook cel-shaded fantasy RPG wizard portrait of the person in the reference photo.",
    // The previous wording ("keep the person's smile, hair, glasses") made models
    // INVENT glasses, hair and a grin. Likeness-first wording fixed that in testing.
    "LIKENESS IS THE TOP PRIORITY: preserve their exact face shape, eye colour, nose, eyebrows, skin tone, apparent age, hairline and hair length, and facial hair (style and colour, including any grey) exactly as in the photo.",
    "Do NOT add anything that is not in the photo: no glasses unless they are wearing glasses, no extra hair, no makeup. Keep their natural expression, softened into a gentle, friendly look.",
    `Dress them in a cozy royal-indigo wizard robe with ${animalDesc}, and a pointed wizard hat accented with ${elemDesc}. The element should be clearly visible in the hat and lighting.`,
    "Background: softly glowing starry astral library alcove with warm candlelight.",
    "Square 1:1 head-and-shoulders framing, bright, welcoming, completely classroom-safe and all-ages appropriate, no text or watermarks.",
  ].join(" ");

  const modelsToTry = [
    getModels().avatar,
    getModels().avatarFallback,
  ].filter((m, idx, arr) => Boolean(m) && arr.indexOf(m) === idx);

  let lastReason = "avatar_error";

  for (const model of modelsToTry) {
    const remainingMs = AVATAR_TIMEOUT_MS - (Date.now() - startedAt);
    if (remainingMs <= 1500) {
      lastReason = "timeout";
      break;
    }

    try {
      const img = await callGeminiImageModel(
        model,
        prompt,
        cleanData,
        safeMime,
        apiKey,
        remainingMs
      );
      return {
        ok: true,
        avatarDataUrl: `data:${img.mimeType};base64,${img.data}`,
        model,
        latencyMs: Date.now() - startedAt,
      };
    } catch (err) {
      if (err?.name === "TimeoutError" || err?.name === "AbortError") {
        lastReason = "timeout";
        break;
      }
      lastReason = err?.status ? `http_${err.status}` : "avatar_error";
    }
  }

  return {
    ok: false,
    fallback: true,
    reason: lastReason,
    latencyMs: Date.now() - startedAt,
  };
}
