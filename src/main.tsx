import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "./index.css";
import App from "./App";
import { playtest } from "./game/playtest";
import { installClassAccess } from "./classAccess";

// Clear shared-browser state before class access or React hooks read localStorage on ?reset=1
if (typeof window !== "undefined") {
  try {
    const params = new URLSearchParams(window.location.search);
    if (params.get("reset") === "1") {
      for (const k of [
        "gg_progress_v1",
        "gg_class_code",
        "gg_byok_gemini_key",
        "gg_wizard_avatar_v1",
        "gg_settings_v4",
      ]) {
        window.localStorage.removeItem(k);
      }
      params.delete("reset");
      const qs = params.toString();
      const nextUrl = `${window.location.pathname}${qs ? `?${qs}` : ""}${window.location.hash}`;
      window.history?.replaceState?.(null, "", nextUrl);
    }
  } catch {
    // ignore storage / history errors
  }
}

installClassAccess();
playtest.init();

const rootEl = document.getElementById("root");
if (rootEl) {
  createRoot(rootEl).render(
    <StrictMode>
      <App />
    </StrictMode>
  );
}
