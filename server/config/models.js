/**
 * Gemini model IDs, overridable via environment variables so a renamed or
 * retired model can be swapped without a code change. Read lazily so tests
 * and `dotenv` loading order never matter.
 */
import { AI_MODELS } from "../../shared/constants.js";

const pick = (name, fallback) => process.env[name]?.trim() || fallback;

export const getModels = () => ({
  decisions: pick("GEMINI_DECISIONS_MODEL", AI_MODELS.DECISIONS),
  tips: pick("GEMINI_TIP_MODEL", AI_MODELS.TIPS_DEFAULT),
  // Benchmarked 2026-12-07 (median of 3, real coach prompt, best thinking setting):
  //   gemini-3.8-flash 2.4s (most specific feedback) · gemini-3.5-flash-lite 1.1s
  //   gemini-4-hydrogen 5.3s · gemini-4-carbon 5.5s · gemini-4-neon 9.4s
  coach: pick("GEMINI_COACH_MODEL", "gemini-3.8-flash"),
  coachFallback: pick("GEMINI_COACH_FALLBACK_MODEL", "gemini-3.5-flash-lite"),
  // "Stuck" hints after repeated misses: same strong model as the zone coach (low thinking)
  stuck: pick("GEMINI_STUCK_MODEL", "gemini-3.8-flash"),
  // Premium voice by default: flash-lite-tts sounds robotic for the Archmage (play-test 2026-12-08).
  // Lite is only the fallback when the premium model is rate-limited.
  tts: pick("GEMINI_TTS_MODEL", "gemini-3.8-flash-tts"),
  ttsFallback: pick("GEMINI_TTS_FALLBACK_MODEL", "gemini-3.8-flash-lite-tts"),
  // gemini-3.1-flash-image: best likeness/speed trade-off (~7.7s vs ~14s for
  // nano-banana-2.1 / 3-pro-image with similar likeness)
  avatar: pick("GEMINI_AVATAR_MODEL", "gemini-3.1-flash-image"),
  avatarFallback: pick("GEMINI_AVATAR_FALLBACK_MODEL", "gemini-2.5-flash-image"),
});
