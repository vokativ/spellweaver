import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Compass,
  Shield,
  CheckCircle2,
  Sparkles,
  BookOpen,
  Zap,
  Check,
  Sliders,
} from "lucide-react";
import { DEFAULT_ENCOUNTER, PRESET_FAMILIAR_CONFIGS } from "../shared/constants.js";
import type {
  CastEngine,
  CastResponse,
  EncounterContext,
  FallbackReason,
  FamiliarEvalResponse,
  FamiliarId,
  FamiliarSwarmConfig,
  HabitKey,
  HealthResponse,
} from "../shared/types";
import { GameEngine } from "./game/engine";
import type {
  BattleSlotId,
  HudSnapshot,
  VictorySummary,
  ZoneId,
} from "./game/types";
import { useSettings } from "./hooks/useSettings";
import { describeFallback, isErrorFallback } from "./game/fallbackMessages";
import { useVoiceCaster } from "./hooks/useVoiceCaster";
import { HudTopBar } from "./components/HudTopBar";
import { SpellCastBar } from "./components/SpellCastBar";
import { CaptionToast, type CaptionTone } from "./components/CaptionToast";
import { ShrineModal } from "./components/ShrineModal";
import { PlaytestBadge } from "./components/PlaytestPanel";
import { playtest } from "./game/playtest";
import { SettingsModal } from "./components/SettingsModal";
import { VictoryModal } from "./components/VictoryModal";
import {
  StoryOnboardingModal,
  CHAPTER_NARRATIONS,
} from "./components/StoryOnboardingModal";
import {
  ZoneReviewModal,
  type ZoneCompletedPayload,
  type ZoneReviewCastEntry,
} from "./components/ZoneReviewModal";
import { AvatarCreatorModal } from "./components/AvatarCreatorModal";

// Webcam avatar creator is parked: the camera stream closed immediately in play-testing (2026-12-07).
const AVATAR_CREATOR_ENABLED = false;

const AVATAR_STORAGE_KEY = "gg_wizard_avatar_v1";

function loadSavedAvatar(): string | null {
  if (typeof window === "undefined") return null;
  try {
    return window.localStorage.getItem(AVATAR_STORAGE_KEY) || null;
  } catch {
    return null;
  }
}

const INITIAL_FAMILIAR_CONFIG =
  PRESET_FAMILIAR_CONFIGS.storybook_starter as FamiliarSwarmConfig;

const FAMILIAR_META_UI: Record<
  FamiliarId,
  { shape: string; color: string; short: string; icon: React.ReactNode }
> = {
  scout_sprite: {
    shape: "●",
    color: "#38BDF8",
    short: "Scout",
    icon: <Compass size={14} color="#38BDF8" aria-hidden="true" />,
  },
  ward_golem: {
    shape: "⬡",
    color: "#F472B6",
    short: "Ward",
    icon: <Shield size={14} color="#F472B6" aria-hidden="true" />,
  },
  critic_wisp: {
    shape: "▲",
    color: "#34D399",
    short: "Critic",
    icon: <CheckCircle2 size={14} color="#34D399" aria-hidden="true" />,
  },
};

const DOJO_HELPERS: FamiliarId[] = ["scout_sprite", "ward_golem", "critic_wisp"];

const DOJO_STAGE_META: Record<
  0 | 1 | 2 | 3,
  { title: string; fallbackPrompt: string; activeHelper: FamiliarId | null }
> = {
  0: {
    title: "Lesson 1/3: Meet the Scout",
    fallbackPrompt: "Walk to a training post and press E.",
    activeHelper: "scout_sprite",
  },
  1: {
    title: "Lesson 2/3: Meet the Ward",
    fallbackPrompt: "Walk to a training post and press E.",
    activeHelper: "ward_golem",
  },
  2: {
    title: "Lesson 3/3: Meet the Critic",
    fallbackPrompt: "Walk to a training post and press E.",
    activeHelper: "critic_wisp",
  },
  3: {
    title: "Summoning Circle complete: team in sync!",
    fallbackPrompt: "Head east to the Garden Ruins.",
    activeHelper: null,
  },
};

function mapCaptionTone(
  tone?: "info" | "crit" | "solid" | "miscast" | "swarm"
): CaptionTone {
  if (tone === "crit" || tone === "swarm") return "crit";
  if (tone === "solid") return "solid";
  if (tone === "miscast") return "miscast";
  return "neutral";
}

/** Below this width the 1280×720 scene (and the text drawn in it) gets hard to read. */
const SMALL_WINDOW_PX = 1000;
const WINDOW_HINT_KEY = "gg_window_hint_dismissed";

function windowShape(): "small" | "tall" | null {
  if (typeof window === "undefined") return null;
  const { innerWidth: w, innerHeight: h } = window;
  if (w < h) return "tall";
  if (w < SMALL_WINDOW_PX) return "small";
  return null;
}

/** Suggest a bigger window while it's small or tall; dismissible for this session. */
function useWindowHint(): ["small" | "tall" | null, () => void] {
  const [shape, setShape] = useState(windowShape);
  const [dismissed, setDismissed] = useState(() => {
    try {
      return sessionStorage.getItem(WINDOW_HINT_KEY) === "1";
    } catch {
      return false;
    }
  });
  useEffect(() => {
    const onResize = () => setShape(windowShape());
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);
  const dismiss = useCallback(() => {
    setDismissed(true);
    try {
      sessionStorage.setItem(WINDOW_HINT_KEY, "1");
    } catch {
      // private mode: the tip just comes back next visit
    }
  }, []);
  return [dismissed ? null : shape, dismiss];
}

export default function App() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const engineRef = useRef<GameEngine | null>(null);
  const [windowHint, dismissWindowHint] = useWindowHint();

  const {
    settings,
    byokApiKey,
    updateSetting,
    toggleSetting,
    setByokApiKey,
    clearByokApiKey,
  } = useSettings();

  const [hud, setHud] = useState<HudSnapshot | null>(null);
  const [engineReady, setEngineReady] = useState(false);
  const [storyIntroOpen, setStoryIntroOpen] = useState(true);
  const [storyChapter, setStoryChapter] = useState<1 | 2>(1);
  const [dojoIntroSeen, setDojoIntroSeen] = useState(false);
  const voiceCoachEnabledRef = useRef(settings.voiceCoachEnabled);
  voiceCoachEnabledRef.current = settings.voiceCoachEnabled;
  const [shrineOpen, setShrineOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [avatarCreatorOpen, setAvatarCreatorOpen] = useState(false);
  const [avatarDataUrl, setAvatarDataUrl] = useState<string | null>(
    loadSavedAvatar
  );
  const [zoneReviewPayload, setZoneReviewPayload] =
    useState<ZoneCompletedPayload | null>(null);
  const [victorySummary, setVictorySummary] = useState<VictorySummary | null>(null);
  const [familiarConfig, setFamiliarConfig] = useState<FamiliarSwarmConfig>(
    INITIAL_FAMILIAR_CONFIG
  );

  const [serverKeyConfigured, setServerKeyConfigured] = useState(false);
  const [lastEngineUsed, setLastEngineUsed] = useState<CastEngine>("simulator");
  const [lastFallbackReason, setLastFallbackReason] = useState<FallbackReason>(null);
  const [toastOverride, setToastOverride] = useState<{
    speaker: string;
    text: string;
    tone: CaptionTone;
  } | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const prevBattleActiveRef = useRef(false);

  const showTransientToast = useCallback(
    (speaker: string, text: string, tone: CaptionTone = "neutral") => {
      if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
      setToastOverride({ speaker, text, tone });
      toastTimerRef.current = window.setTimeout(() => {
        setToastOverride(null);
      }, 4200);
    },
    []
  );

  // Play-test recorder: note the settings that change what the game does
  useEffect(() => {
    playtest.log("settings", {
      castMode: settings.castMode,
      aiTips: settings.enableAiTips,
      voice: settings.voiceCoachEnabled,
      silentClassroom: settings.classroomSilentMode,
      muted: settings.muteSfx,
      element: settings.playerElement,
      ownKey: Boolean(byokApiKey),
      serverKey: serverKeyConfigured,
    });
  }, [settings, byokApiKey, serverKeyConfigured]);

  // Discover backend health & server API key availability
  useEffect(() => {
    let active = true;
    fetch("/api/health")
      .then((r) => (r.ok ? r.json() : null))
      .then((data: HealthResponse | null) => {
        if (!active || !data) return;
        setServerKeyConfigured(Boolean(data.serverKeyConfigured));
        setLastEngineUsed(
          data.defaultMode === "live" ? "gemini-decision-1" : "simulator"
        );
      })
      .catch(() => {
        // Offline / Vite-only fallback stays in Simulator Mode
      });
    return () => {
      active = false;
    };
  }, []);

  // Mount 60fps Canvas GameEngine
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const engine = new GameEngine(canvas, {
      onHudUpdate: (snapshot: HudSnapshot) => {
        setHud(snapshot);
      },
      onOpenShrine: () => {
        setFamiliarConfig(engine.getFamiliarConfig());
        setShrineOpen(true);
      },
      onVictory: (summary: VictorySummary) => {
        setVictorySummary(summary);
      },
      onTriggerStoryIntro: () => {
        setStoryChapter(1);
        setStoryIntroOpen(true);
      },
      onZoneCompleted: (payload: ZoneCompletedPayload) => {
        setZoneReviewPayload(payload);
      },
    } as ConstructorParameters<typeof GameEngine>[1]);

    engineRef.current = engine;
    // Dev-only handle for play-testing from the browser console (stripped from production builds)
    if (import.meta.env.DEV) (window as unknown as { __spellweaver?: GameEngine }).__spellweaver = engine;
    engine.setClassroomSettings({
      classroomSilentMode: settings.classroomSilentMode,
      reducedMotion: settings.reducedMotion,
      muted: settings.muteSfx,
      musicEnabled: settings.musicEnabled,
      voiceCoachEnabled: settings.voiceCoachEnabled,
      captionsAlwaysOn: settings.captionsAlwaysOn,
      playerElement: settings.playerElement,
      spiritAnimal: settings.spiritAnimal,
    } as Parameters<GameEngine["setClassroomSettings"]>[0]);
    engine.start();
    const initialSnap = engine.getSnapshot();
    setHud(initialSnap);
    setEngineReady(true);

    return () => {
      setEngineReady(false);
      engine.destroy();
      engineRef.current = null;
    };
    // Mount once
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Push classroom/audio/affinity settings into engine whenever toggled
  useEffect(() => {
    engineRef.current?.setClassroomSettings({
      classroomSilentMode: settings.classroomSilentMode,
      reducedMotion: settings.reducedMotion,
      muted: settings.muteSfx,
      musicEnabled: settings.musicEnabled,
      voiceCoachEnabled: settings.voiceCoachEnabled,
      captionsAlwaysOn: settings.captionsAlwaysOn,
      playerElement: settings.playerElement,
      spiritAnimal: settings.spiritAnimal,
    } as Parameters<GameEngine["setClassroomSettings"]>[0]);
  }, [
    settings.classroomSilentMode,
    settings.reducedMotion,
    settings.muteSfx,
    settings.musicEnabled,
    settings.voiceCoachEnabled,
    settings.captionsAlwaysOn,
    settings.playerElement,
    settings.spiritAnimal,
  ]);

  // Auto-trigger Archmage narration cleanly after GameEngine mounts whenever a Chronicle opens
  useEffect(() => {
    if (!engineReady || !storyIntroOpen) return;
    if (!voiceCoachEnabledRef.current) return;
    const text = CHAPTER_NARRATIONS[storyChapter];
    (
      engineRef.current as unknown as {
        speakArchmageLine?: (t: string) => void;
      } | null
    )?.speakArchmageLine?.(text);
  }, [engineReady, storyIntroOpen, storyChapter]);

  // Pause/slow engine cleanly when modals open
  useEffect(() => {
    engineRef.current?.setShrineOpen(shrineOpen);
  }, [shrineOpen]);

  useEffect(() => {
    engineRef.current?.setPaused(
      settingsOpen || storyIntroOpen || avatarCreatorOpen
    );
  }, [settingsOpen, storyIntroOpen, avatarCreatorOpen]);

  const activeEncounter: EncounterContext =
    hud?.encounter ?? (DEFAULT_ENCOUNTER as EncounterContext);
  const battleState = hud?.battle ?? null;
  const battleActive = Boolean(battleState?.active);
  const battleInputLocked =
    battleActive && battleState?.phase !== "PLAYER_COMMAND";
  const anyModalOpen =
    storyIntroOpen ||
    shrineOpen ||
    settingsOpen ||
    avatarCreatorOpen ||
    Boolean(victorySummary);

  const handleCastResult = useCallback(
    (response: CastResponse, transcript: string) => {
      setLastEngineUsed(response.engine);
      setLastFallbackReason(response.fallbackReason ?? null);
      engineRef.current?.applyCastResult(response, transcript);
    },
    []
  );

  const handleFocusChange = useCallback((active: boolean) => {
    engineRef.current?.setArcaneFocus(active);
  }, []);

  const handleFocusActivity = useCallback(() => {
    engineRef.current?.notifyFocusActivity();
  }, []);

  const handleMicHot = useCallback(() => {
    engineRef.current?.playMicReadyCue();
  }, []);

  const handleFallbackNotice = useCallback(
    (message: string) => {
      showTransientToast("Grimoire", message, "miscast");
    },
    [showTransientToast]
  );

  const handleBeforeCast = useCallback(
    (text: string) => engineRef.current?.tryConfirmEncounter(text) ?? false,
    []
  );

  const voice = useVoiceCaster({
    encounter: activeEncounter,
    byokApiKey,
    castMode: settings.castMode,
    enableAiTips: settings.enableAiTips,
    classroomSilentMode: settings.classroomSilentMode,
    disabled: anyModalOpen || battleInputLocked,
    onFocusChange: handleFocusChange,
    onFocusActivity: handleFocusActivity,
    onMicHot: handleMicHot,
    onCastResult: handleCastResult,
    onFallbackNotice: handleFallbackNotice,
    onBeforeCast: handleBeforeCast,
  });

  // Live splash-circle preview in the Training Ground follows what the player is typing
  // (debounced: scoring every keystroke made fast typing drop letters)
  useEffect(() => {
    const id = window.setTimeout(() => engineRef.current?.setDraftPrompt(voice.transcript), 180);
    return () => window.clearTimeout(id);
  }, [voice.transcript]);

  // Cancel any Archmage TTS voice coach immediately when player opens mic
  useEffect(() => {
    if (voice.isListening) {
      engineRef.current?.cancelVoiceCoach();
    }
  }, [voice.isListening]);

  // Clear stale exploration transcript whenever entering a tactical battle
  useEffect(() => {
    if (!prevBattleActiveRef.current && battleActive) {
      voice.setTranscript("");
    }
    prevBattleActiveRef.current = battleActive;
  }, [battleActive, voice]);

  // Pass currently lit runes into engine wand-tip glow while focusing
  const litHabits = useMemo(() => {
    return (Object.keys(voice.localAnalysis.habits) as HabitKey[]).filter(
      (k) => voice.localAnalysis.habits[k]?.passed
    );
  }, [voice.localAnalysis.habits]);

  useEffect(() => {
    if (voice.isListening || voice.isTypingFocused) {
      engineRef.current?.setArcaneFocus(true, litHabits);
    }
  }, [voice.isListening, voice.isTypingFocused, litHabits]);

  const effectiveEngineMode: "live" | "simulator" = useMemo(() => {
    if (settings.castMode === "simulator") return "simulator";
    // A key is configured but the last live call failed: be honest in the HUD
    if (isErrorFallback(lastFallbackReason)) return "simulator";
    if (settings.castMode === "live") {
      return byokApiKey || serverKeyConfigured ? "live" : "simulator";
    }
    if (byokApiKey || serverKeyConfigured || lastEngineUsed === "gemini-decision-1") {
      return "live";
    }
    return "simulator";
  }, [settings.castMode, byokApiKey, serverKeyConfigured, lastEngineUsed, lastFallbackReason]);

  const handleJumpZone = useCallback((zoneId: ZoneId) => {
    // The end-of-game victory screen must not stay open over the zone you jump to
    setVictorySummary(null);
    engineRef.current?.jumpToZoneFromMenu(zoneId);
  }, []);

  const handleSelectBattleSlot = useCallback((slot: BattleSlotId | null) => {
    (
      engineRef.current as
        | (GameEngine & { selectBattleSlot?: (s: BattleSlotId | null) => void })
        | null
    )?.selectBattleSlot?.(slot);
  }, []);

  const handleTriggerStage3TestRun = useCallback(() => {
    (
      engineRef.current as
        | (GameEngine & { triggerStage3TestRun?: () => void })
        | null
    )?.triggerStage3TestRun?.();
  }, []);

  const handleOpenShrine = useCallback(() => {
    if (engineRef.current) {
      setFamiliarConfig(engineRef.current.getFamiliarConfig());
    }
    setShrineOpen(true);
  }, []);

  const handleApplyShrine = useCallback(
    (nextConfig: FamiliarSwarmConfig, evalResult: FamiliarEvalResponse) => {
      setFamiliarConfig(nextConfig);
      engineRef.current?.updateFamiliarConfig(nextConfig, evalResult);
      showTransientToast(
        "Shrine",
        evalResult.coachTip,
        evalResult.swarmResonanceReady ? "crit" : "solid"
      );
    },
    [showTransientToast]
  );

  const handleCompleteStoryIntro = useCallback(() => {
    voice.stopLevelMeter();
    engineRef.current?.cancelVoiceCoach();
    setStoryIntroOpen(false);
    if (storyChapter === 1) {
      engineRef.current?.completeStoryIntro();
    }
  }, [voice, storyChapter]);

  const handleEnableMicFromIntro = useCallback(() => {
    engineRef.current?.cancelVoiceCoach();
    void voice.requestAndWarmMic(true);
  }, [voice]);

  const handlePlaySilentFromIntro = useCallback(() => {
    toggleSetting("classroomSilentMode");
    voice.stopLevelMeter();
  }, [toggleSetting, voice]);

  const handleSpeakStoryNarration = useCallback(
    (narrationText: string) => {
      const speak = () => engineRef.current?.speakArchmageLine(narrationText);
      // "Replay voice" is an explicit ask: turn the voice back on if it was off
      if (settings.muteSfx || !settings.voiceCoachEnabled) {
        updateSetting("muteSfx", false);
        updateSetting("voiceCoachEnabled", true);
        window.setTimeout(speak, 80); // after the engine picks up the new settings
      } else speak();
    },
    [settings.muteSfx, settings.voiceCoachEnabled, updateSetting]
  );

  const handleToggleVoiceCoachFromScroll = useCallback(() => {
    if (settings.voiceCoachEnabled) {
      engineRef.current?.cancelVoiceCoach();
    }
    toggleSetting("voiceCoachEnabled");
  }, [settings.voiceCoachEnabled, toggleSetting]);

  const handleSaveAvatar = useCallback((dataUrl: string) => {
    setAvatarDataUrl(dataUrl);
    try {
      window.localStorage.setItem(AVATAR_STORAGE_KEY, dataUrl);
    } catch {
      // Ignore storage quota errors
    }
    showTransientToast("Portrait", "Your Wizard Portrait is now active!", "crit");
  }, [showTransientToast]);

  const handleRemoveAvatar = useCallback(() => {
    setAvatarDataUrl(null);
    try {
      window.localStorage.removeItem(AVATAR_STORAGE_KEY);
    } catch {
      // Ignore storage errors
    }
  }, []);

  const handlePlayAgain = useCallback(() => {
    setVictorySummary(null);
    setZoneReviewPayload(null);
    setDojoIntroSeen(false);
    engineRef.current?.resetGame(false);
  }, []);

  const handleContinueSandbox = useCallback(() => {
    setVictorySummary(null);
    engineRef.current?.resetGame(true);
  }, []);

  const zoneId: ZoneId = hud?.zoneId ?? 1;

  // Open Chapter 2 Chronicle automatically the first time the player enters Zone 2 (Summoning Circle)
  useEffect(() => {
    if (zoneId === 2 && !dojoIntroSeen) {
      setDojoIntroSeen(true);
      setStoryChapter(2);
      setStoryIntroOpen(true);
    }
  }, [zoneId, dojoIntroSeen]);

  const isCastExpanded =
    voice.isListening ||
    voice.isTypingFocused ||
    voice.transcript.trim().length > 0;

  const activeCaption = toastOverride
    ? toastOverride
    : hud?.caption
      ? {
          speaker: hud.caption.speaker,
          text: hud.caption.text,
          tone: mapCaptionTone(hud.caption.tone),
        }
      : {
          speaker: "Archmage",
          text: "Tap/Hold [SPACE] to speak or [ENTER] to type.",
          tone: "neutral" as CaptionTone,
        };

  const dojoTrained = hud?.dojo?.trained ?? hud?.dojoTrained;
  const rawDojo = hud?.dojo as
    | { activeStage?: 0 | 1 | 2 | 3; stagePrompt?: string; active?: boolean }
    | undefined;
  const dojoActiveStage: 0 | 1 | 2 | 3 =
    rawDojo?.activeStage !== undefined
      ? rawDojo.activeStage
      : !dojoTrained?.scout_sprite
        ? 0
        : !dojoTrained?.ward_golem
          ? 1
          : !dojoTrained?.critic_wisp
            ? 2
            : 3;
  const dojoStageInfo = DOJO_STAGE_META[dojoActiveStage];
  const dojoStageInstruction =
    rawDojo?.stagePrompt || dojoStageInfo.fallbackPrompt;

  const showDojoCard =
    !battleActive &&
    !anyModalOpen &&
    !hud?.tutorial?.active &&
    (Boolean(hud?.dojo?.active) || zoneId === 2);

  const handleApplyDojoRecommended = useCallback(() => {
    (
      engineRef.current as unknown as {
        applyDojoRecommended?: (familiarId?: FamiliarId) => void;
      } | null
    )?.applyDojoRecommended?.();
  }, []);

  return (
    <div className="gg-app">
      {/* Full-bleed 60fps HTML5 2D Canvas */}
      <canvas
        ref={canvasRef}
        className="gg-canvas"
        aria-label="Spellweaver magical arena canvas"
      />
      {windowHint && (
        <div className="gg-window-hint" role="status">
          <span>
            {windowHint === "tall"
              ? "This window is taller than it is wide, so the game looks small. Turn your screen sideways or make the window wider."
              : "This window is a bit small. For the best view, maximize the window or make it wider."}
          </span>
          <button type="button" aria-label="Dismiss tip" onClick={dismissWindowHint}>
            ×
          </button>
        </div>
      )}

      {/* Arcane Focus Edge Vignette (exploration only — no bullet-time in tactical battle) */}
      <div
        className={`gg-focus-vignette ${
          !battleActive &&
          (hud?.arcaneFocusActive || voice.isListening || voice.isTypingFocused)
            ? "is-active"
            : ""
        }`}
        aria-hidden="true"
      />

      {/* Single-Row 40px Top HUD Bar + Tactical Battle Header */}
      <HudTopBar
        resolve={hud?.resolve ?? 5}
        maxResolve={hud?.maxResolve ?? 5}
        mana={hud?.mana ?? 100}
        maxMana={hud?.maxMana ?? 100}
        level={hud?.level ?? 1}
        xp={hud?.xp ?? 0}
        xpToNext={hud?.xpToNextLevel ?? 100}
        zoneId={zoneId}
        boss={
          hud?.boss?.active
            ? {
                name: hud.boss.name,
                resolve: hud.boss.resolve,
                maxResolve: hud.boss.maxResolve,
                crownsRemaining: hud.boss.crownsRemaining,
                maxCrowns: hud.boss.totalCrowns,
                tamed: hud.boss.tamed,
                activeWeakness: hud.boss.activeWeakness,
              }
            : null
        }
        battle={battleState}
        engineMode={effectiveEngineMode}
        engineNote={isErrorFallback(lastFallbackReason) ? describeFallback(lastFallbackReason) : undefined}
        muted={settings.muteSfx}
        musicEnabled={settings.musicEnabled}
        voiceEnabled={settings.voiceCoachEnabled}
        avatarDataUrl={avatarDataUrl}
        spiritAnimal={settings.spiritAnimal}
        onOpenAvatarCreator={AVATAR_CREATOR_ENABLED ? () => setAvatarCreatorOpen(true) : undefined}
        onOpenShrine={handleOpenShrine}
        onJumpZone={handleJumpZone}
        onToggleMusic={() => {
          // a muted game shows music as off, so clicking turns it on
          if (settings.muteSfx) {
            updateSetting("muteSfx", false);
            updateSetting("musicEnabled", true);
          } else toggleSetting("musicEnabled");
        }}
        onToggleVoice={() => {
          if (settings.muteSfx) {
            updateSetting("muteSfx", false);
            updateSetting("voiceCoachEnabled", true);
          } else toggleSetting("voiceCoachEnabled");
        }}
        onOpenStoryGuide={() => {
          setStoryChapter(zoneId === 2 ? 2 : 1);
          setStoryIntroOpen(true);
        }}
        onOpenSettings={() => setSettingsOpen(true)}
      />

      {/* Compact Z1 Training Objective Card (exploration only, top: 62px; left: 14px) */}
      {!battleActive && hud?.tutorial?.active && !anyModalOpen && (
        <aside className="gg-panel gg-objective-card" aria-label="Trial Objective">
          <div className="gg-objective-head">
            <BookOpen size={14} aria-hidden="true" />
            <span>{hud.tutorial.title}</span>
          </div>
          <p className="gg-objective-text">{hud.tutorial.instruction}</p>
          <div className="gg-objective-actions">
            {zoneId === 1 && hud.tutorial.step === 1 && (
              <button
                type="button"
                className="gg-quick-chip chip-goal"
                onClick={() => engineRef.current?.triggerHookSparkStrike()}
              >
                <Zap size={13} aria-hidden="true" />
                <span>Strike Spark</span>
              </button>
            )}
            {hud.tutorial.suggestedPrompt && (
              <button
                type="button"
                className="gg-quick-chip chip-context"
                onClick={() => {
                  voice.setTranscript(hud.tutorial.suggestedPrompt || "");
                  voice.focusTextInput();
                }}
              >
                <Sparkles size={12} aria-hidden="true" />
                <span>&ldquo;{hud.tutorial.suggestedPrompt}&rdquo;</span>
              </button>
            )}
          </div>
        </aside>
      )}

      {/* Focused Z2 Circle Objective Card (top: 62px; left: 14px) */}
      {showDojoCard && (
        <aside className="gg-panel gg-objective-card is-dojo" aria-label="Summoning Circle training">
          <div className="gg-objective-head">
            <Sparkles size={14} aria-hidden="true" />
            <span>{dojoStageInfo.title}</span>
          </div>
          <p className="gg-objective-text">{dojoStageInstruction}</p>
          <div className="gg-dojo-checks">
            {DOJO_HELPERS.map((fid) => {
              const meta = FAMILIAR_META_UI[fid];
              const trained = Boolean(dojoTrained?.[fid]);
              const isFocused = dojoStageInfo.activeHelper === fid;
              return (
                <span
                  key={fid}
                  className={`gg-dojo-check ${trained ? "is-done" : ""} ${
                    isFocused ? "is-focused" : ""
                  }`}
                  style={{
                    borderColor: trained
                      ? "#34D399"
                      : isFocused
                        ? "#FBBF24"
                        : `${meta.color}66`,
                  }}
                >
                  <span style={{ color: meta.color }}>{meta.shape}</span>
                  <span>{meta.short}</span>
                  {trained && <Check size={12} color="#34D399" aria-hidden="true" />}
                </span>
              );
            })}
          </div>
        </aside>
      )}

      {/* Interact prompts are drawn on the canvas above the player's wizard; this keeps them
          available to screen readers and keyboard users (E key / Enter on the focused button). */}
      {!battleActive && hud?.interactPrompt && !anyModalOpen && (
        <button
          type="button"
          className="gg-sr-only"
          aria-live="polite"
          onClick={() => engineRef.current?.triggerInteract()}
        >
          {hud.interactPrompt.label} Press E.
        </button>
      )}

      {/* Bottom-Left Familiar Dock: exploration only, hidden when compact or in battle */}
      {!battleActive && hud && hud.familiars.length > 0 && isCastExpanded && zoneId <= 2 && (
        <div className="gg-familiar-dock" aria-label="Familiar Squad Status">
          {hud.familiars.map((fam) => {
            const meta = FAMILIAR_META_UI[fam.id];
            const isMisbehaving = fam.state === "MISBEHAVING";
            return (
              <button
                key={fam.id}
                type="button"
                className={`gg-familiar-chip ${!fam.unlocked ? "is-locked" : ""} ${
                  isMisbehaving ? "is-misbehaving" : ""
                }`}
                onClick={handleOpenShrine}
                title={`${fam.name}: ${fam.statusText} (Click for Shrine)`}
              >
                <span style={{ color: meta.color }}>{meta.shape}</span>
                {meta.icon}
                <span>{meta.short}</span>
                <span className="gg-familiar-state">
                  {fam.unlocked ? fam.statusText : "Locked"}
                </span>
              </button>
            );
          })}
        </div>
      )}

      {/* Bottom Stack: Caption Toast (exploration) + Adaptive Spell Cast Bar */}
      <div
        className={`gg-bottom-stack ${
          battleActive || isCastExpanded ? "" : "is-compact"
        }`}
        style={
          battleActive
            ? { width: "min(860px, calc(100vw - 28px))" }
            : undefined
        }
      >
        {!battleActive && !hud?.narration && (
          <CaptionToast
            visible={settings.captionsAlwaysOn}
            speaker={activeCaption.speaker}
            text={activeCaption.text}
            tone={activeCaption.tone}
          />
        )}

        <SpellCastBar
          inputRef={voice.inputRef}
          transcript={voice.transcript}
          onTranscriptChange={voice.setTranscript}
          zoneId={zoneId}
          isListening={voice.isListening}
          isMicHot={voice.isMicHot}
          listeningMode={voice.listeningMode}
          focusBudgetPct={hud?.focusBudgetPct ?? 100}
          isTypingFocused={voice.isTypingFocused}
          onTypingFocusChange={voice.setIsTypingFocused}
          isSubmitting={voice.isSubmitting}
          speechSupported={voice.speechSupported}
          micStatusMessage={voice.micStatusMessage}
          localAnalysis={voice.localAnalysis}
          shakingHabits={voice.shakingHabits}
          encounter={activeEncounter}
          familiars={hud?.familiars ?? []}
          battle={battleState}
          showQuickCastChips={settings.showQuickCastChips}
          classroomSilentMode={settings.classroomSilentMode}
          onToggleMic={voice.toggleMicButton}
          onFocusType={voice.focusTextInput}
          onOpenShrine={handleOpenShrine}
          onSelectBattleSlot={handleSelectBattleSlot}
          onTriggerTestRun={handleTriggerStage3TestRun}
          onAppendChip={voice.appendChip}
          onSubmit={() => {
            void voice.submitCast(voice.transcript, "text");
            voice.blurTextInput();
          }}
        />
      </div>

      {/* Opt-In After-Zone Plain-English Coaching Prompt & Scroll (hidden during active tactical battle) */}
      <ZoneReviewModal
        payload={battleActive ? null : zoneReviewPayload}
        byokApiKey={byokApiKey}
        voiceCoachEnabled={settings.voiceCoachEnabled}
        onSpeakSummary={handleSpeakStoryNarration}
        onCancelVoice={() => engineRef.current?.cancelVoiceCoach()}
        onDismiss={() => setZoneReviewPayload(null)}
        currentZoneId={hud?.zoneId}
      />

      {/* Medieval Illuminated-Manuscript Chronicle Scroll (Chapter 1 & Chapter 2) */}
      <StoryOnboardingModal
        open={storyIntroOpen}
        chapter={storyChapter}
        micPermission={voice.micPermission}
        micLevel={voice.micLevel}
        speechSupported={voice.speechSupported}
        classroomSilentMode={settings.classroomSilentMode}
        voiceCoachEnabled={settings.voiceCoachEnabled}
        playerElement={settings.playerElement}
        spiritAnimal={settings.spiritAnimal}
        avatarDataUrl={avatarDataUrl}
        onSelectElement={(el) => updateSetting("playerElement", el)}
        onSelectAnimal={(animal) => updateSetting("spiritAnimal", animal)}
        onOpenAvatarCreator={AVATAR_CREATOR_ENABLED ? () => setAvatarCreatorOpen(true) : undefined}
        onEnableMic={handleEnableMicFromIntro}
        onPlaySilent={handlePlaySilentFromIntro}
        onSpeakNarration={handleSpeakStoryNarration}
        onToggleVoiceCoach={handleToggleVoiceCoachFromScroll}
        onComplete={handleCompleteStoryIntro}
      />

      {/* Optional Photo-to-Wizard Avatar Creator Modal */}
      <AvatarCreatorModal
        open={avatarCreatorOpen}
        element={settings.playerElement}
        spiritAnimal={settings.spiritAnimal}
        byokApiKey={byokApiKey}
        currentAvatarUrl={avatarDataUrl}
        onSaveAvatar={handleSaveAvatar}
        onRemoveAvatar={handleRemoveAvatar}
        onClose={() => setAvatarCreatorOpen(false)}
      />

      {/* Single-Screen Summoning Shrine Console */}
      <ShrineModal
        open={shrineOpen}
        onClose={() => setShrineOpen(false)}
        config={familiarConfig}
        byokApiKey={byokApiKey}
        castMode={settings.castMode}
        onApplyConfig={handleApplyShrine}
      />

      {/* Settings & BYOK Modal */}
      <PlaytestBadge />
      <SettingsModal
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        settings={settings}
        byokApiKey={byokApiKey}
        serverKeyConfigured={serverKeyConfigured}
        onToggleSetting={toggleSetting}
        onUpdateCastMode={(mode) => updateSetting("castMode", mode)}
        onSaveByokKey={setByokApiKey}
        onClearByokKey={clearByokApiKey}
      />

      {/* Victory & 4-Habit Mastery Modal */}
      <VictoryModal
        open={Boolean(victorySummary)}
        onPlayAgain={handlePlayAgain}
        onContinueSandbox={handleContinueSandbox}
        level={hud?.level ?? 3}
        totalXp={victorySummary?.totalXp ?? hud?.xp ?? 0}
        criticalCasts={victorySummary?.criticalCasts ?? 0}
        totalCasts={victorySummary?.totalCasts ?? 0}
        playerElement={settings.playerElement}
        spiritAnimal={settings.spiritAnimal}
        avatarDataUrl={avatarDataUrl}
        castHistory={
          (
            victorySummary as
              | (VictorySummary & { castHistory?: ZoneReviewCastEntry[] })
              | null
          )?.castHistory
        }
        habits={{
          clear_goal: Math.round(
            (victorySummary?.habitMastery.clear_goal.avgScore ?? 0.85) * 100
          ),
          context_pointing: Math.round(
            (victorySummary?.habitMastery.context_pointing.avgScore ?? 0.85) * 100
          ),
          constraints_guardrails: Math.round(
            (victorySummary?.habitMastery.constraints_guardrails.avgScore ?? 0.85) * 100
          ),
          verification: Math.round(
            (victorySummary?.habitMastery.verification.avgScore ?? 0.85) * 100
          ),
        }}
      />
    </div>
  );
}
