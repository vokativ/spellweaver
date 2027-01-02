/**
 * Express API routes:
 *  - GET  /api/health
 *  - POST /api/cast
 *  - POST /api/familiar-eval
 *  - POST /api/tts
 *  - POST /api/zone-coach
 *  - POST /api/avatar
 *
 * Security hygiene: NEVER log `x-gemini-api-key`, `req.headers`, user photos, or raw error objects.
 */

import { getActiveClassCode, rateLimitKey, requestHasClassAccess } from "../classCode.js";
import { Router } from "express";
import { playtestEnabled } from "../playtest.js";
import { AI_MODELS } from "../../shared/constants.js";
import {
  evaluateCast,
  evaluateFamiliarSwarm,
} from "../services/decisionsService.js";
import { synthesizeWizardSpeech } from "../services/ttsService.js";
import { generateZoneCoachReview } from "../services/coachService.js";
import { generateStuckCoaching } from "../services/stuckCoachService.js";
import { generateWizardAvatar } from "../services/avatarService.js";
import { createRateLimiter, readLimit } from "../middleware/rateLimit.js";

const router = Router();

const ALL_KEYED_ROUTES = ["cast", "familiar-eval", "tts", "zone-coach", "stuck-coach", "avatar"];

/**
 * Which routes may spend the SERVER's GEMINI_API_KEY (BYOK header keys are
 * always allowed). Unset = all routes (fine for localhost). Public deployments
 * should restrict this, e.g. SERVER_KEY_ROUTES=cast,familiar-eval,zone-coach
 */
export function parseServerKeyRoutes(raw) {
  if (typeof raw !== "string" || raw.trim() === "") return new Set(ALL_KEYED_ROUTES);
  const normalized = raw.trim().toLowerCase();
  if (normalized === "none") return new Set();
  return new Set(
    normalized
      .split(",")
      .map((r) => r.trim())
      .filter(Boolean)
  );
}

export function resolveApiKey(req, routeName) {
  const headerKey = req.header("x-gemini-api-key");
  if (typeof headerKey === "string" && headerKey.trim().length > 0) {
    return headerKey.trim();
  }
  const envKey = process.env.GEMINI_API_KEY;
  // The server's key is only spent for players who joined through the class link
  if (typeof envKey === "string" && envKey.trim().length > 0 && requestHasClassAccess(req)) {
    const allowed = parseServerKeyRoutes(process.env.SERVER_KEY_ROUTES);
    if (!routeName || allowed.has(routeName)) return envKey.trim();
  }
  return "";
}

/** Express 4 does not catch rejected promises from async handlers. */
const safe = (handler) => (req, res, next) => {
  Promise.resolve(handler(req, res, next)).catch(next);
};

const MAX_TRANSCRIPT_CHARS = 600;

// Per-IP rate limits (in memory). Set a value to 0 to disable.
const apiLimiter = createRateLimiter({
  name: "api",
  keyFor: rateLimitKey, // per player for class-link players (a school can share one IP)
  windowMs: 60_000,
  max: readLimit(process.env.RATE_LIMIT_PER_MINUTE, 120),
});
const avatarLimiter = createRateLimiter({
  name: "avatar",
  windowMs: 60 * 60_000,
  max: readLimit(process.env.AVATAR_RATE_LIMIT_PER_HOUR, 10),
});

// Class-link players get their own bucket, but one address can't mint endless player ids:
// this per-address cap still fits a whole school behind one IP (40 players)
const addressLimiter = createRateLimiter({
  name: "api-address",
  windowMs: 60_000,
  max: readLimit(process.env.RATE_LIMIT_PER_MINUTE, 120) * 40,
});

router.use((req, res, next) => {
  if (req.method === "GET" && req.path === "/health") return next();
  return addressLimiter(req, res, () => apiLimiter(req, res, next));
});

/** Encounter fields go into Gemini prompts: keep them as short as the game ever sends. */
function clipEncounter(raw) {
  if (!raw || typeof raw !== "object") return {};
  const str = (v, n = 80) => (typeof v === "string" ? v.slice(0, n) : undefined);
  const list = (v) => (Array.isArray(v) ? v.slice(0, 6).filter((x) => typeof x === "string").map((x) => x.slice(0, 40)) : undefined);
  const out = {
    zoneId: str(raw.zoneId, 40),
    lessonId: str(raw.lessonId, 60),
    targetName: str(raw.targetName),
    targetWeakSpot: str(raw.targetWeakSpot, 120),
    hazards: list(raw.hazards),
    activeFamiliars: list(raw.activeFamiliars),
    requiredHabits: list(raw.requiredHabits),
    aiTips: typeof raw.aiTips === "boolean" ? raw.aiTips : undefined,
    sourceArtifact: str(raw.sourceArtifact, 180),
  };
  if (raw.habitWeights && typeof raw.habitWeights === "object") {
    out.habitWeights = Object.fromEntries(
      Object.entries(raw.habitWeights).slice(0, 4).filter(([, v]) => typeof v === "number")
    );
  }
  return Object.fromEntries(Object.entries(out).filter(([, v]) => v !== undefined));
}

function resolveCastMode(req) {
  const raw = req.header("x-cast-mode");
  if (typeof raw !== "string") return "auto";
  const normalized = raw.trim().toLowerCase();
  if (normalized === "simulator" || normalized === "live" || normalized === "auto") {
    return normalized;
  }
  return "auto";
}

router.get("/health", (req, res) => {
  // "Configured" means usable by THIS player: a player without the class code plays offline
  const serverKeyConfigured = Boolean(process.env.GEMINI_API_KEY?.trim()) && requestHasClassAccess(req);
  res.json({
    ok: true,
    serverKeyConfigured,
    classCodeRequired: Boolean(getActiveClassCode()),
    defaultMode: serverKeyConfigured ? "live" : "simulator",
    playtestServerLog: playtestEnabled(),
    models: {
      decisions: AI_MODELS.DECISIONS,
      tips: process.env.GEMINI_TIP_MODEL?.trim() || AI_MODELS.TIPS_DEFAULT,
    },
  });
});

router.post("/cast", safe(async (req, res) => {
  const body = req.body && typeof req.body === "object" ? req.body : {};
  // A spell is a sentence or two: cap it so nobody can burn the server key with huge prompts
  const transcript = typeof body.transcript === "string" ? body.transcript.slice(0, MAX_TRANSCRIPT_CHARS) : "";
  const audio =
    body.audio && typeof body.audio === "object" && body.audio.base64
      ? {
          base64: String(body.audio.base64),
          mimeType: String(body.audio.mimeType || "audio/webm"),
        }
      : null;

  const encounter = clipEncounter(body.encounter);
  const options =
    body.options && typeof body.options === "object" ? body.options : {};

  const apiKey = resolveApiKey(req, "cast");
  const castMode = resolveCastMode(req);

  const result = await evaluateCast({
    transcript,
    audio,
    encounter,
    options,
    apiKey,
    castMode,
  });

  // Safe structured log only — never log headers, API keys, or raw error objects
  console.info(
    JSON.stringify({
      route: "/api/cast",
      engine: result.engine,
      latencyMs: result.latencyMs,
      outcome: result.outcome,
      tipSource: result.tipSource,
      fallbackReason: result.fallbackReason,
    })
  );

  res.json(result);
}));

router.post("/familiar-eval", safe(async (req, res) => {
  const body = req.body && typeof req.body === "object" ? req.body : {};
  const raw = body.config && typeof body.config === "object" ? body.config : body;
  // Helper prompts go into a Gemini prompt: at most 3 helpers, each a short spell
  const config = {
    ...raw,
    familiars: Array.isArray(raw.familiars)
      ? raw.familiars.slice(0, 3).map((f) =>
          f && typeof f === "object"
            ? Object.fromEntries(
                Object.entries(f).map(([k, v]) => [k, typeof v === "string" ? v.slice(0, MAX_TRANSCRIPT_CHARS) : v])
              )
            : f
        )
      : raw.familiars,
    swarm:
      raw.swarm && typeof raw.swarm === "object"
        ? { ...raw.swarm, handoffOrder: Array.isArray(raw.swarm.handoffOrder) ? raw.swarm.handoffOrder.slice(0, 3).map((x) => String(x).slice(0, 30)) : [] }
        : raw.swarm,
  };

  const apiKey = resolveApiKey(req, "familiar-eval");
  const castMode = resolveCastMode(req);

  const result = await evaluateFamiliarSwarm({
    config,
    apiKey,
    castMode,
  });

  console.info(
    JSON.stringify({
      route: "/api/familiar-eval",
      engine: result.engine,
      latencyMs: result.latencyMs,
      fallbackReason: result.fallbackReason,
    })
  );

  res.json(result);
}));

router.post("/tts", safe(async (req, res) => {
  if (resolveCastMode(req) === "simulator") {
    res.status(200).json({ fallback: true, reason: "forced_simulator" });
    return;
  }
  const body = req.body && typeof req.body === "object" ? req.body : {};
  const text = typeof body.text === "string" ? body.text : "";
  const apiKey = resolveApiKey(req, "tts");

  const result = await synthesizeWizardSpeech({ text, apiKey });

  console.info(
    JSON.stringify({
      route: "/api/tts",
      ok: result.ok,
      cached: result.ok ? result.cached : false,
      model: result.ok ? result.model : null,
      latencyMs: result.latencyMs,
      fallbackReason: result.ok ? null : result.reason,
    })
  );

  if (!result.ok) {
    res.status(200).json({ fallback: true, reason: result.reason });
    return;
  }

  res.setHeader("Content-Type", result.contentType);
  res.setHeader("Cache-Control", "private, max-age=3600");
  res.setHeader("X-TTS-Cache", result.cached ? "HIT" : "MISS");
  res.send(result.buffer);
}));

router.post("/stuck-coach", safe(async (req, res) => {
  const body = req.body && typeof req.body === "object" ? req.body : {};
  // Simulator Mode never spends a key: it gets the local hint
  const apiKey = resolveCastMode(req) === "simulator" ? "" : resolveApiKey(req, "stuck-coach");
  const result = await generateStuckCoaching({ body, apiKey });
  console.info(JSON.stringify({ route: "/api/stuck-coach", engine: result.engine, latencyMs: result.latencyMs }));
  res.json(result);
}));

router.post("/zone-coach", safe(async (req, res) => {
  const body = req.body && typeof req.body === "object" ? req.body : {};
  const zoneId = Number(body.zoneId) || 1;
  const zoneName = typeof body.zoneName === "string" ? body.zoneName.slice(0, 60) : "";
  const castHistory = Array.isArray(body.castHistory) ? body.castHistory.slice(-20) : [];
  // Simulator Mode never spends a key: it gets the local tip
  const apiKey = resolveCastMode(req) === "simulator" ? "" : resolveApiKey(req, "zone-coach");

  const result = await generateZoneCoachReview({
    zoneId,
    zoneName,
    castHistory,
    apiKey,
  });

  console.info(
    JSON.stringify({
      route: "/api/zone-coach",
      zoneId,
      engine: result.engine,
      latencyMs: result.latencyMs,
    })
  );

  res.json(result);
}));

router.post("/avatar", avatarLimiter, safe(async (req, res) => {
  const body = req.body && typeof req.body === "object" ? req.body : {};
  const imageBase64 = typeof body.imageBase64 === "string" ? body.imageBase64 : "";
  const mimeType = typeof body.mimeType === "string" ? body.mimeType : "image/jpeg";
  const element = typeof body.element === "string" ? body.element : "fire";
  const spiritAnimal = typeof body.spiritAnimal === "string" ? body.spiritAnimal : "owl";
  const apiKey = resolveApiKey(req, "avatar");

  const result = await generateWizardAvatar({
    imageBase64,
    mimeType,
    element,
    spiritAnimal,
    apiKey,
  });

  // Never log image data or API keys
  console.info(
    JSON.stringify({
      route: "/api/avatar",
      ok: result.ok,
      model: result.ok ? result.model : null,
      latencyMs: result.latencyMs,
      fallbackReason: result.ok ? null : result.reason,
    })
  );

  res.json(result);
}));

export default router;
