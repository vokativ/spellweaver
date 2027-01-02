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
  // Benchmarked 2027-01-02: gemini-helium ran ~25% faster than gemini-3.8-flash (2.66s vs 3.56s)
  // at the same 2027 standard rate ($1.50 in / $7.50 out).
  coach: pick("GEMINI_COACH_MODEL", "gemini-helium"),
  coachFallback: pick("GEMINI_COACH_FALLBACK_MODEL", "gemini-3.5-flash-lite"),
  // "Stuck" hints after repeated misses: same fast model as the zone coach (minimal/off thinking)
  stuck: pick("GEMINI_STUCK_MODEL", "gemini-helium"),
  // Single movie-Gandalf voice across the board: never silently drop to robotic flash-lite-tts.
  tts: pick("GEMINI_TTS_MODEL", "gemini-3.8-flash-tts"),
  ttsFallback: pick("GEMINI_TTS_FALLBACK_MODEL", ""),
  // Upgraded to gemini-nano-banana-3 (avatar creator UI stays disabled via AVATAR_CREATOR_ENABLED = false).
  avatar: pick("GEMINI_AVATAR_MODEL", "gemini-nano-banana-3"),
  avatarFallback: pick("GEMINI_AVATAR_FALLBACK_MODEL", "gemini-3.1-flash-image"),
});
