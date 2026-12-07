import type { FallbackReason } from "../../shared/types";

/** Reasons that mean "live mode was expected but a call failed". */
export function isErrorFallback(reason: FallbackReason | undefined): boolean {
  return Boolean(reason) && reason !== "no_api_key" && reason !== "forced_simulator";
}

/** Plain-English, actionable explanation of why a cast used the Simulator. */
export function describeFallback(reason: FallbackReason | undefined): string {
  switch (reason) {
    case "no_api_key":
      return "No Gemini API key configured — running in Simulator Mode.";
    case "forced_simulator":
      return "Force Simulator is on in Settings.";
    case "api_timeout":
      return "Gemini took too long to answer — used Simulator Mode for this cast.";
    case "invalid_api_key":
      return "Gemini rejected the API key — check it in Settings (or GEMINI_API_KEY in .env).";
    case "model_unavailable":
      return "The configured Gemini model is unavailable — set GEMINI_DECISIONS_MODEL in .env to a model your key can use.";
    case "quota_exceeded":
      return "Gemini quota exceeded for this key — using Simulator Mode until it resets.";
    case "rate_limited":
      return "This server is rate-limiting requests — slow down a little; Simulator Mode covered this cast.";
    case "server_unreachable":
      return "Could not reach the Spellweaver server — is `npm run dev` / `npm start` still running?";
    case "api_error":
      return "Gemini call failed — used Simulator Mode for this cast. Check your key in Settings.";
    default:
      return "";
  }
}
