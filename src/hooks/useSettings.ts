import { useCallback, useEffect, useState } from "react";

export type CastModePreference = "auto" | "simulator" | "live";
export type PlayerElement = "fire" | "thunder" | "water" | "rock";
export type SpiritAnimal = "owl" | "fox" | "wolf" | "dragon" | "cat";
export type AudienceMode = "school" | "work";

export interface AppSettings {
  classroomSilentMode: boolean;
  reducedMotion: boolean;
  muteSfx: boolean;
  musicEnabled: boolean;
  voiceCoachEnabled: boolean;
  captionsAlwaysOn: boolean;
  showQuickCastChips: boolean;
  castMode: CastModePreference;
  enableAiTips: boolean;
  playerElement: PlayerElement;
  spiritAnimal: SpiritAnimal;
  audienceMode: AudienceMode;
}

const BYOK_STORAGE_KEY = "gg_byok_gemini_key";
const SETTINGS_STORAGE_KEY = "gg_settings_v4";

const VALID_ELEMENTS: PlayerElement[] = ["fire", "thunder", "water", "rock"];

function readAudienceParam(): AudienceMode | null {
  if (typeof window === "undefined") return null;
  try {
    const val = new URLSearchParams(window.location.search).get("for")?.toLowerCase();
    if (val === "school" || val === "work") return val;
  } catch {
    // ignore URL errors
  }
  return null;
}

function getDefaultSettings(): AppSettings {
  return {
    classroomSilentMode: false,
    reducedMotion: true,
    muteSfx: false,
    musicEnabled: true,
    voiceCoachEnabled: true,
    captionsAlwaysOn: true,
    showQuickCastChips: true,
    castMode: "auto",
    enableAiTips: true,
    playerElement: "fire",
    spiritAnimal: "owl",
    audienceMode: readAudienceParam() ?? "school",
  };
}

function loadSettings(): AppSettings {
  const defaults = getDefaultSettings();
  if (typeof window === "undefined") return defaults;
  const urlAudience = readAudienceParam();
  try {
    const raw = window.localStorage.getItem(SETTINGS_STORAGE_KEY);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw) as Partial<AppSettings>;
    return {
      ...defaults,
      ...parsed,
      castMode:
        parsed.castMode === "auto" ||
        parsed.castMode === "simulator" ||
        parsed.castMode === "live"
          ? parsed.castMode
          : defaults.castMode,
      playerElement:
        parsed.playerElement && VALID_ELEMENTS.includes(parsed.playerElement)
          ? parsed.playerElement
          : defaults.playerElement,
      // Spirit animal UI was cut; keep default internal 'owl' for sprite helpers
      spiritAnimal: "owl",
      audienceMode:
        urlAudience ??
        (parsed.audienceMode === "school" || parsed.audienceMode === "work"
          ? parsed.audienceMode
          : defaults.audienceMode),
    };
  } catch {
    return defaults;
  }
}

function loadByokKey(): string {
  if (typeof window === "undefined") return "";
  try {
    return window.localStorage.getItem(BYOK_STORAGE_KEY) || "";
  } catch {
    return "";
  }
}

export type ToggleableSettingKey =
  | "classroomSilentMode"
  | "reducedMotion"
  | "muteSfx"
  | "musicEnabled"
  | "voiceCoachEnabled"
  | "captionsAlwaysOn"
  | "showQuickCastChips"
  | "enableAiTips";

export function useSettings() {
  const [settings, setSettings] = useState<AppSettings>(loadSettings);
  const [byokApiKey, setByokApiKeyState] = useState<string>(loadByokKey);

  useEffect(() => {
    try {
      window.localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(settings));
    } catch {
      // Ignore storage quota / privacy mode errors
    }
  }, [settings]);

  useEffect(() => {
    const root = document.documentElement;
    if (settings.reducedMotion) {
      root.classList.add("reduced-motion");
    } else {
      root.classList.remove("reduced-motion");
    }
  }, [settings.reducedMotion]);

  const updateSetting = useCallback(
    <K extends keyof AppSettings>(key: K, value: AppSettings[K]) => {
      setSettings((prev) => ({ ...prev, [key]: value }));
    },
    []
  );

  const toggleSetting = useCallback(
    (key: ToggleableSettingKey) => {
      setSettings((prev) => ({ ...prev, [key]: !prev[key] }));
    },
    []
  );

  const setByokApiKey = useCallback((nextKey: string) => {
    const trimmed = nextKey.trim();
    setByokApiKeyState(trimmed);
    try {
      if (trimmed) {
        window.localStorage.setItem(BYOK_STORAGE_KEY, trimmed);
      } else {
        window.localStorage.removeItem(BYOK_STORAGE_KEY);
      }
    } catch {
      // Ignore storage errors
    }
  }, []);

  const clearByokApiKey = useCallback(() => {
    setByokApiKeyState("");
    try {
      window.localStorage.removeItem(BYOK_STORAGE_KEY);
    } catch {
      // Ignore storage errors
    }
  }, []);

  return {
    settings,
    byokApiKey,
    updateSetting,
    toggleSetting,
    setByokApiKey,
    clearByokApiKey,
  };
}
