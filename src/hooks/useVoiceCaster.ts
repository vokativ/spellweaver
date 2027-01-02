import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { analyzePromptLocally, evaluatePromptLocally } from "../../shared/promptEvaluator.js";
import type {
  CastResponse,
  EncounterContext,
  HabitKey,
  HabitScore,
  FallbackReason,
  HighlightSpan,
} from "../../shared/types";
import type { CastModePreference } from "./useSettings";
import { describeFallback, isErrorFallback } from "../game/fallbackMessages";

interface SpeechRecognitionEventLike {
  resultIndex: number;
  results: {
    length: number;
    [index: number]: {
      isFinal: boolean;
      0: { transcript: string };
    };
  };
}

interface SpeechRecognitionErrorEventLike {
  error: string;
}

interface SpeechRecognitionLike {
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  lang: string;
  onstart: (() => void) | null;
  onaudiostart: (() => void) | null;
  onresult: ((e: SpeechRecognitionEventLike) => void) | null;
  onerror: ((e: SpeechRecognitionErrorEventLike) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
}

declare global {
  interface Window {
    SpeechRecognition?: new () => SpeechRecognitionLike;
    webkitSpeechRecognition?: new () => SpeechRecognitionLike;
  }
}

export type MicPermissionState = "prompt" | "granted" | "denied" | "unsupported";
export type ListeningMode = "hold" | "toggle" | null;

export interface UseVoiceCasterOptions {
  encounter: EncounterContext;
  byokApiKey: string;
  castMode: CastModePreference;
  enableAiTips: boolean;
  classroomSilentMode?: boolean;
  staticOffline?: boolean;
  serverKeyConfigured?: boolean;
  disabled: boolean; // e.g., when a modal is open
  onFocusChange: (active: boolean) => void;
  onFocusActivity?: () => void;
  onMicHot?: () => void;
  onCastStart?: () => void;
  onCastResult: (response: CastResponse, transcript: string) => void;
  onFallbackNotice?: (reason: string) => void;
  /** Return true to consume the text locally (e.g. "yes" to start a fight) without scoring it. */
  onBeforeCast?: (text: string) => boolean;
}

export interface LocalAnalysis {
  habits: Record<HabitKey, HabitScore>;
  highlights: HighlightSpan[];
  sourceVerified: boolean;
  wordCount: number;
  wordyDrain: boolean;
}

const RELEASE_GRACE_MS = 260;
const TAP_THRESHOLD_MS = 280;

export function useVoiceCaster({
  encounter,
  byokApiKey,
  castMode,
  enableAiTips,
  classroomSilentMode = false,
  staticOffline = false,
  serverKeyConfigured = false,
  disabled,
  onFocusChange,
  onFocusActivity,
  onMicHot,
  onCastStart,
  onCastResult,
  onFallbackNotice,
  onBeforeCast,
}: UseVoiceCasterOptions) {
  const [transcript, setTranscriptState] = useState("");
  const [isListening, setIsListening] = useState(false);
  const [isMicHot, setIsMicHot] = useState(false);
  const [listeningMode, setListeningMode] = useState<ListeningMode>(null);
  const [micPermission, setMicPermission] = useState<MicPermissionState>(() => {
    if (typeof window === "undefined") return "unsupported";
    if (!(window.SpeechRecognition || window.webkitSpeechRecognition)) return "unsupported";
    return "prompt";
  });
  const [micLevel, setMicLevel] = useState(0);
  const [isTypingFocused, setIsTypingFocused] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [micStatusMessage, setMicStatusMessage] = useState<string | null>(null);
  const [shakingHabits, setShakingHabits] = useState<HabitKey[]>([]);

  const inputRef = useRef<HTMLInputElement | null>(null);
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const warmMicStreamRef = useRef<MediaStream | null>(null);
  const levelCtxRef = useRef<AudioContext | null>(null);
  const levelRafRef = useRef<number | null>(null);

  const transcriptRef = useRef("");
  const lastNotifiedFallbackRef = useRef<FallbackReason>(null);
  const committedTranscriptRef = useRef("");
  const wantListeningRef = useRef(false);
  const listeningModeRef = useRef<ListeningMode>(null);
  const spaceDownTsRef = useRef<number>(0);
  const isHoldingSpaceRef = useRef(false);
  const releaseTimerRef = useRef<number | null>(null);
  const shakeTimerRef = useRef<number | null>(null);

  const speechSupported = useMemo(() => {
    if (typeof window === "undefined") return false;
    return Boolean(window.SpeechRecognition || window.webkitSpeechRecognition);
  }, []);

  const setTranscript = useCallback(
    (val: string | ((prev: string) => string)) => {
      setTranscriptState((prev) => {
        const next = typeof val === "function" ? val(prev) : val;
        transcriptRef.current = next;
        if (next !== prev) {
          onFocusActivity?.();
        }
        return next;
      });
    },
    [onFocusActivity]
  );

  // 0ms Tier 1 local Duolingo analysis on every keystroke/interim transcript
  const localAnalysis: LocalAnalysis = useMemo(() => {
    const res = analyzePromptLocally(transcript, encounter);
    return {
      habits: res.habits as Record<HabitKey, HabitScore>,
      highlights: res.highlights as HighlightSpan[],
      sourceVerified: Boolean(res.sourceVerified),
      wordCount: res.wordCount as number,
      wordyDrain: Boolean(res.wordyDrain),
    };
  }, [transcript, encounter]);

  // Keep engine Arcane Focus synced with voice listening or typing focus
  useEffect(() => {
    onFocusChange(!disabled && (isListening || isTypingFocused));
  }, [disabled, isListening, isTypingFocused, onFocusChange]);

  const stopLevelMeter = useCallback(() => {
    if (levelRafRef.current !== null) {
      cancelAnimationFrame(levelRafRef.current);
      levelRafRef.current = null;
    }
    if (levelCtxRef.current) {
      levelCtxRef.current.close().catch(() => {});
      levelCtxRef.current = null;
    }
    setMicLevel(0);
  }, []);

  const releaseWarmMic = useCallback(() => {
    stopLevelMeter();
    if (warmMicStreamRef.current) {
      warmMicStreamRef.current.getTracks().forEach((t) => t.stop());
      warmMicStreamRef.current = null;
    }
  }, [stopLevelMeter]);

  // Release mic if classroom silent mode is toggled on
  useEffect(() => {
    if (classroomSilentMode) {
      releaseWarmMic();
    }
  }, [classroomSilentMode, releaseWarmMic]);

  const startLevelMeter = useCallback(
    (stream: MediaStream) => {
      stopLevelMeter();
      if (typeof window === "undefined") return;
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;

      try {
        const ctx = new AudioCtx();
        const src = ctx.createMediaStreamSource(stream);
        const analyser = ctx.createAnalyser();
        analyser.fftSize = 256;
        src.connect(analyser);
        const data = new Uint8Array(analyser.frequencyBinCount);
        levelCtxRef.current = ctx;

        const tick = () => {
          analyser.getByteTimeDomainData(data);
          let peak = 0;
          for (let i = 0; i < data.length; i++) {
            const dev = Math.abs(data[i] - 128) / 128;
            if (dev > peak) peak = dev;
          }
          setMicLevel(Math.min(1, peak * 2.8));
          levelRafRef.current = requestAnimationFrame(tick);
        };
        levelRafRef.current = requestAnimationFrame(tick);
      } catch {
        // Ignore meter setup failures
      }
    },
    [stopLevelMeter]
  );

  /**
   * Request mic permission and keep a pre-warmed audio track active so
   * SpeechRecognition never clips the first syllable on Spacebar press.
   */
  const requestAndWarmMic = useCallback(
    async (withLevelMeter = false): Promise<boolean> => {
      if (typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia) {
        setMicPermission("unsupported");
        return false;
      }
      try {
        if (!warmMicStreamRef.current || !warmMicStreamRef.current.active) {
          warmMicStreamRef.current = await navigator.mediaDevices.getUserMedia({
            audio: {
              echoCancellation: true,
              noiseSuppression: true,
              autoGainControl: true,
            },
          });
        }
        setMicPermission(speechSupported ? "granted" : "unsupported");
        setMicStatusMessage(null);
        if (withLevelMeter && warmMicStreamRef.current) {
          startLevelMeter(warmMicStreamRef.current);
        }
        return true;
      } catch {
        setMicPermission("denied");
        setMicStatusMessage("Mic blocked — press Enter to type spells.");
        return false;
      }
    },
    [speechSupported, startLevelMeter]
  );

  const triggerShake = useCallback((missingHabits: HabitKey[]) => {
    if (shakeTimerRef.current) window.clearTimeout(shakeTimerRef.current);
    setShakingHabits(missingHabits);
    shakeTimerRef.current = window.setTimeout(() => {
      setShakingHabits([]);
    }, 520);
  }, []);

  const submitCast = useCallback(
    async (rawText: string, inputMethod: "voice" | "text" | "chip") => {
      const cleaned = rawText.trim();
      if (!cleaned || isSubmitting) return;
      if (onBeforeCast?.(cleaned)) {
        committedTranscriptRef.current = "";
        setTranscriptState("");
        transcriptRef.current = "";
        return;
      }

      setIsSubmitting(true);
      onCastStart?.();

      const headers: Record<string, string> = {
        "Content-Type": "application/json",
        "x-cast-mode": castMode,
      };
      if (byokApiKey) {
        headers["x-gemini-api-key"] = byokApiKey;
      }

      let result: CastResponse;
      const stayLocal =
        staticOffline ||
        castMode === "simulator" ||
        (castMode === "auto" && !serverKeyConfigured && !byokApiKey.trim());
      if (stayLocal) {
        result = evaluatePromptLocally(
          cleaned,
          encounter,
          castMode === "simulator" ? "forced_simulator" : "no_api_key"
        ) as CastResponse;
        setIsSubmitting(false);
      } else {
        try {
          const res = await fetch("/api/cast", {
            method: "POST",
            headers,
            body: JSON.stringify({
              transcript: cleaned,
              inputMethod,
              audio: null,
              encounter,
              options: {
                enableAiTips,
                audienceLevel: "all_ages",
              },
            }),
          });
          if (!res.ok) {
            const reason: FallbackReason =
              res.status === 429 ? "rate_limited" : "api_error";
            result = evaluatePromptLocally(cleaned, encounter, reason) as CastResponse;
          } else {
            result = (await res.json()) as CastResponse;
          }
        } catch {
          result = evaluatePromptLocally(
            cleaned,
            encounter,
            castMode === "auto" ? "no_api_key" : "server_unreachable"
          ) as CastResponse;
        } finally {
          setIsSubmitting(false);
        }
      }

      // Notify once per distinct failure reason (not on every cast)
      if (isErrorFallback(result.fallbackReason)) {
        if (lastNotifiedFallbackRef.current !== result.fallbackReason) {
          lastNotifiedFallbackRef.current = result.fallbackReason;
          onFallbackNotice?.(describeFallback(result.fallbackReason));
        }
      } else {
        lastNotifiedFallbackRef.current = null;
      }

      if (result.outcome === "miscast") {
        const missing = (Object.keys(result.habits) as HabitKey[]).filter(
          (k) =>
            !result.habits[k]?.passed &&
            (encounter.requiredHabits.length === 0 ||
              encounter.requiredHabits.includes(k))
        );
        triggerShake(missing.length > 0 ? missing : ["clear_goal"]);
      }

      onCastResult(result, cleaned);
      committedTranscriptRef.current = "";
      setTranscriptState("");
      transcriptRef.current = "";
    },
    [
      isSubmitting,
      onBeforeCast,
      onCastStart,
      castMode,
      byokApiKey,
      encounter,
      enableAiTips,
      staticOffline,
      serverKeyConfigured,
      onFallbackNotice,
      triggerShake,
      onCastResult,
    ]
  );

  const spawnRecognitionSession = useCallback(
    (SpeechCtor: NonNullable<Window["SpeechRecognition"]>) => {
      const rec = SpeechRecognitionCtorAlias(SpeechCtor);
      rec.continuous = true;
      rec.interimResults = true;
      rec.maxAlternatives = 1;
      rec.lang = navigator.language || "en-US";

      let sessionText = "";
      let notifiedHot = false;
      const fireHot = () => {
        if (notifiedHot) return;
        notifiedHot = true;
        setIsMicHot(true);
        setMicPermission("granted");
        onMicHot?.();
      };

      rec.onstart = fireHot;
      rec.onaudiostart = fireHot;

      rec.onresult = (event: SpeechRecognitionEventLike) => {
        fireHot();
        let currentSession = "";
        for (let i = 0; i < event.results.length; i++) {
          currentSession += event.results[i][0].transcript;
        }
        sessionText = currentSession.trimStart();
        const prefix = committedTranscriptRef.current.trim();
        const merged = prefix && sessionText ? `${prefix} ${sessionText}` : prefix || sessionText;
        setTranscript(merged);
      };

      rec.onerror = (event: SpeechRecognitionErrorEventLike) => {
        if (
          event.error === "not-allowed" ||
          event.error === "service-not-allowed" ||
          event.error === "audio-capture"
        ) {
          wantListeningRef.current = false;
          setMicPermission("denied");
          setMicStatusMessage("Mic off — press Enter to type spells.");
          setIsListening(false);
          setIsMicHot(false);
          setListeningMode(null);
          listeningModeRef.current = null;
          recognitionRef.current = null;
        } else if (event.error === "no-speech") {
          // Keep session alive in toggle mode; only warn if user stops with nothing spoken
          if (!wantListeningRef.current) {
            setMicStatusMessage("No voice heard — tap SPACE or press ENTER to type.");
          }
        }
      };

      rec.onend = () => {
        if (sessionText.trim()) {
          const prev = committedTranscriptRef.current.trim();
          committedTranscriptRef.current = prev
            ? `${prev} ${sessionText.trim()}`
            : sessionText.trim();
        }
        recognitionRef.current = null;

        // If user is still holding Space or in toggle-listening mode, seamlessly keep listening
        if (wantListeningRef.current && !disabled) {
          try {
            const nextRec = spawnRecognitionSession(SpeechCtor);
            recognitionRef.current = nextRec;
            nextRec.start();
            return;
          } catch {
            // Fall through to clean stop
          }
        }
        setIsListening(false);
        setIsMicHot(false);
        setListeningMode(null);
        listeningModeRef.current = null;
      };

      return rec;
    },
    [disabled, onMicHot, setTranscript]
  );

  const stopRecognition = useCallback(
    (shouldSubmit: boolean) => {
      wantListeningRef.current = false;
      const rec = recognitionRef.current;
      recognitionRef.current = null;
      if (rec) {
        rec.onend = null;
        rec.onerror = null;
        try {
          rec.stop();
        } catch {
          // Ignore stop errors
        }
      }
      setIsListening(false);
      setIsMicHot(false);
      setListeningMode(null);
      listeningModeRef.current = null;

      if (shouldSubmit) {
        if (releaseTimerRef.current) window.clearTimeout(releaseTimerRef.current);
        releaseTimerRef.current = window.setTimeout(() => {
          const finalTranscript = transcriptRef.current.trim();
          if (finalTranscript) {
            void submitCast(finalTranscript, "voice");
          } else {
            committedTranscriptRef.current = "";
          }
        }, RELEASE_GRACE_MS);
      }
    },
    [submitCast]
  );

  const startVoiceCapture = useCallback(
    async (mode: "hold" | "toggle" = "hold") => {
      if (disabled || wantListeningRef.current) return;

      if (!speechSupported) {
        setMicStatusMessage("Mic unavailable — press Enter to type spells.");
        inputRef.current?.focus();
        setIsTypingFocused(true);
        return;
      }

      const SpeechCtor = window.SpeechRecognition || window.webkitSpeechRecognition;
      if (!SpeechCtor) return;

      // Ensure warm mic stream is primed if possible before SpeechRecognition starts
      if (!warmMicStreamRef.current || !warmMicStreamRef.current.active) {
        await requestAndWarmMic(false);
      }

      try {
        committedTranscriptRef.current = transcriptRef.current.trim();
        wantListeningRef.current = true;
        listeningModeRef.current = mode;
        setListeningMode(mode);
        setMicStatusMessage(null);
        setIsListening(true);
        onFocusActivity?.();

        const rec = spawnRecognitionSession(SpeechCtor);
        recognitionRef.current = rec;
        rec.start();
      } catch {
        wantListeningRef.current = false;
        setMicStatusMessage("Mic off — press Enter to type spells.");
        setIsListening(false);
        setIsMicHot(false);
        setListeningMode(null);
        listeningModeRef.current = null;
      }
    },
    [
      disabled,
      speechSupported,
      requestAndWarmMic,
      onFocusActivity,
      spawnRecognitionSession,
    ]
  );

  const toggleMicButton = useCallback(() => {
    if (wantListeningRef.current || isListening) {
      stopRecognition(true);
    } else {
      void startVoiceCapture("toggle");
    }
  }, [isListening, startVoiceCapture, stopRecognition]);

  const appendChip = useCallback(
    (fragment: string) => {
      setTranscript((prev) => {
        const base = prev.trim();
        const next = base ? `${base} ${fragment}` : fragment;
        committedTranscriptRef.current = next;
        return next;
      });
      inputRef.current?.focus();
      setIsTypingFocused(true);
    },
    [setTranscript]
  );

  const focusTextInput = useCallback(() => {
    inputRef.current?.focus();
    setIsTypingFocused(true);
    onFocusActivity?.();
  }, [onFocusActivity]);

  const blurTextInput = useCallback(() => {
    inputRef.current?.blur();
    setIsTypingFocused(false);
  }, []);

  // Global desktop keyboard bindings: Hybrid Tap/Hold Space = Voice Cast, Enter = Cast / Type
  useEffect(() => {
    if (disabled) {
      if (isListening || wantListeningRef.current) stopRecognition(false);
      return;
    }

    const isEditableElement = (target: EventTarget | null) => {
      if (!(target instanceof HTMLElement)) return false;
      const tag = target.tagName;
      return tag === "INPUT" || tag === "TEXTAREA" || target.isContentEditable;
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.code === "Escape") {
        if (isListening || wantListeningRef.current) {
          e.preventDefault();
          stopRecognition(false);
          committedTranscriptRef.current = "";
          setTranscript("");
        } else if (isTypingFocused) {
          e.preventDefault();
          blurTextInput();
        }
        return;
      }

      if (e.code === "Enter") {
        if (isListening || wantListeningRef.current) {
          e.preventDefault();
          stopRecognition(true);
          return;
        }
        if (document.activeElement === inputRef.current) {
          e.preventDefault();
          if (isSubmitting) return; // still sending the last spell: keep the box focused
          const current = transcriptRef.current.trim();
          if (current) {
            void submitCast(current, "text");
            blurTextInput();
          } else {
            blurTextInput();
          }
        } else if (!isEditableElement(e.target)) {
          e.preventDefault();
          focusTextInput();
        }
        return;
      }

      if (e.code === "Space" && !isEditableElement(e.target)) {
        e.preventDefault();
        if (e.repeat) return;

        // If already in toggle-listening mode, tapping Space again submits the spell!
        if (wantListeningRef.current && listeningModeRef.current === "toggle") {
          stopRecognition(true);
          return;
        }

        if (!isHoldingSpaceRef.current && !wantListeningRef.current) {
          isHoldingSpaceRef.current = true;
          spaceDownTsRef.current = performance.now();
          void startVoiceCapture("hold");
        }
      }
    };

    const handleKeyUp = (e: KeyboardEvent) => {
      if (e.code === "Space" && isHoldingSpaceRef.current) {
        e.preventDefault();
        isHoldingSpaceRef.current = false;
        const heldMs = performance.now() - spaceDownTsRef.current;

        if (heldMs < TAP_THRESHOLD_MS && wantListeningRef.current) {
          // Quick tap -> switch smoothly to hands-free Toggle Listen mode!
          listeningModeRef.current = "toggle";
          setListeningMode("toggle");
        } else {
          // Deliberate hold -> Push-to-Talk release submits with 260ms grace
          stopRecognition(true);
        }
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    window.addEventListener("keyup", handleKeyUp);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      window.removeEventListener("keyup", handleKeyUp);
    };
  }, [
    disabled,
    isListening,
    isTypingFocused,
    isSubmitting,
    startVoiceCapture,
    stopRecognition,
    submitCast,
    focusTextInput,
    blurTextInput,
    setTranscript,
  ]);

  useEffect(() => {
    return () => {
      if (releaseTimerRef.current) window.clearTimeout(releaseTimerRef.current);
      if (shakeTimerRef.current) window.clearTimeout(shakeTimerRef.current);
      if (recognitionRef.current) {
        try {
          recognitionRef.current.abort();
        } catch {
          // Ignore
        }
      }
      releaseWarmMic();
    };
  }, [releaseWarmMic]);

  return {
    inputRef,
    transcript,
    setTranscript,
    isListening,
    isMicHot,
    listeningMode,
    micPermission,
    micLevel,
    isTypingFocused,
    setIsTypingFocused,
    isSubmitting,
    speechSupported,
    micStatusMessage,
    localAnalysis,
    shakingHabits,
    requestAndWarmMic,
    stopLevelMeter,
    toggleMicButton,
    appendChip,
    submitCast,
    focusTextInput,
    blurTextInput,
  };
}

function SpeechRecognitionCtorAlias(
  Ctor: NonNullable<Window["SpeechRecognition"]>
): SpeechRecognitionLike {
  return new Ctor();
}
