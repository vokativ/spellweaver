import type { FallbackReason } from "../../shared/types";

/** Reasons that mean "live mode was expected but a call failed". */
export function isErrorFallback(reason: FallbackReason | undefined): boolean {
  return Boolean(reason) && reason !== "no_api_key" && reason !== "forced_simulator";
}

/** Plain-English, actionable explanation of why a cast used the Simulator. */
export function describeFallback(reason: FallbackReason | undefined): string {
  switch (reason) {
    case "no_api_key":
      return "Playing offline — no key needed.";
    case "forced_simulator":
      return "Offline practice mode is turned on in Settings.";
    case "api_timeout":
      return "The AI took too long to reply, so this spell was checked offline.";
    case "invalid_api_key":
      return "That key wasn't accepted — check it in Teacher & Developer Options.";
    case "model_unavailable":
      return "That AI model isn't available for this key right now — using offline mode instead.";
    case "quota_exceeded":
      return "The AI usage limit was reached — playing offline until it resets.";
    case "rate_limited":
      return "Too many spells sent at once — slow down a moment; offline mode covered this spell.";
    case "server_unreachable":
      return "Playing offline — couldn't reach the live AI server.";
    case "api_error":
      return "Live AI couldn't answer — this spell was checked offline instead.";
    default:
      return "";
  }
}
