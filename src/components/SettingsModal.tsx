import { useState } from "react";
import { describeFallback } from "../game/fallbackMessages";
import {
  X,
  KeyRound,
  ShieldCheck,
  Sparkles,
  VolumeX,
  Music,
  MessageSquare,
  Eye,
  Subtitles,
  School,
  CheckCircle2,
  AlertCircle,
  Loader2,
  Trash2,
} from "lucide-react";
import { PlaytestPanel } from "./PlaytestPanel";
import type {
  AppSettings,
  CastModePreference,
  ToggleableSettingKey,
} from "../hooks/useSettings";

export interface SettingsModalProps {
  open: boolean;
  onClose: () => void;
  settings: AppSettings;
  byokApiKey: string;
  serverKeyConfigured: boolean;
  onToggleSetting: (key: ToggleableSettingKey) => void;
  onUpdateCastMode: (mode: CastModePreference) => void;
  onSaveByokKey: (key: string) => void;
  onClearByokKey: () => void;
}

interface TestResult {
  status: "idle" | "testing" | "ok" | "fallback" | "error";
  message: string;
}

export function SettingsModal({
  open,
  onClose,
  settings,
  byokApiKey,
  serverKeyConfigured,
  onToggleSetting,
  onUpdateCastMode,
  onSaveByokKey,
  onClearByokKey,
}: SettingsModalProps) {
  const [draftKey, setDraftKey] = useState(byokApiKey);
  const [showKey, setShowKey] = useState(false);
  const [testResult, setTestResult] = useState<TestResult>({
    status: "idle",
    message: "",
  });

  if (!open) return null;

  const handleSaveKey = () => {
    onSaveByokKey(draftKey);
    setTestResult({
      status: "ok",
      message: draftKey.trim()
        ? "Saved locally in this browser (never logged on the server)."
        : "Key cleared.",
    });
  };

  const handleClearKey = () => {
    setDraftKey("");
    onClearByokKey();
    setTestResult({
      status: "idle",
      message: "Local API key removed.",
    });
  };

  const handleTestKey = async () => {
    const keyToTest = draftKey.trim() || byokApiKey;
    if (draftKey.trim() !== byokApiKey) {
      onSaveByokKey(draftKey);
    }
    setTestResult({ status: "testing", message: "Testing Gemini Decisions API..." });
    try {
      const headers: Record<string, string> = {
        "Content-Type": "application/json",
        "x-cast-mode": "live",
      };
      if (keyToTest) {
        headers["x-gemini-api-key"] = keyToTest;
      }
      const res = await fetch("/api/cast", {
        method: "POST",
        headers,
        body: JSON.stringify({
          transcript:
            "Cast a frost bolt at the Training Dummy bullseye, avoid the lanterns, and verify the hit.",
          inputMethod: "text",
          encounter: {
            zoneId: "zone1_observatory",
            lessonId: "settings_probe",
            targetName: "Training Dummy",
            targetWeakSpot: "painted bullseye",
            hazards: ["observatory lanterns"],
            activeFamiliars: ["scout_sprite"],
            requiredHabits: ["clear_goal", "context_pointing"],
          },
          options: {
            enableAiTips: false,
            audienceLevel: "all_ages",
          },
        }),
      });
      if (!res.ok) {
        setTestResult({
          status: "error",
          message:
            res.status === 429
              ? describeFallback("rate_limited")
              : `Server returned HTTP ${res.status}. Simulator Mode remains ready.`,
        });
        return;
      }
      const data = await res.json();
      if (data.engine === "gemini-decision-1") {
        setTestResult({
          status: "ok",
          message: `Connected! gemini-decision-1 responded in ${data.latencyMs ?? "?"}ms (0 output tokens).`,
        });
      } else {
        setTestResult({
          status: "fallback",
          message: `Fell back to Simulator Mode: ${describeFallback(data.fallbackReason || "no_api_key")}`,
        });
      }
    } catch {
      setTestResult({
        status: "error",
        message: "Could not reach /api/cast. Make sure the local server is running.",
      });
    }
  };

  return (
    <div
      className="gg-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="gg-settings-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="gg-modal">
        <div className="gg-modal-header">
          <div>
            <h2 id="gg-settings-title" className="gg-modal-title">
              Grimoire Settings
            </h2>
            <p className="gg-modal-subtitle">
              Classroom accessibility controls &amp; optional Bring-Your-Own Gemini API key.
            </p>
          </div>
          <button
            type="button"
            className="gg-icon-btn"
            onClick={onClose}
            aria-label="Close settings"
          >
            <X size={20} />
          </button>
        </div>

        {/* Classroom & Accessibility Section */}
        <section className="gg-section-card" aria-label="Classroom and accessibility settings">
          <h3 className="gg-section-title">
            <School size={18} color="#38BDF8" />
            Classroom &amp; Accessibility
          </h3>

          <div className="gg-toggle-row">
            <div className="gg-toggle-info">
              <span className="gg-toggle-label">Classroom Silent Mode</span>
              <span className="gg-toggle-desc">
                Fully pauses enemies (0.0x) while typing spells and highlights Quick-Cast chips — ideal for shared classrooms without mics.
              </span>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={settings.classroomSilentMode}
              className={`gg-switch ${settings.classroomSilentMode ? "is-on" : ""}`}
              onClick={() => onToggleSetting("classroomSilentMode")}
            />
          </div>

          <div className="gg-toggle-row">
            <div className="gg-toggle-info">
              <span className="gg-toggle-label">
                <Eye size={14} style={{ verticalAlign: "-2px", marginRight: 6 }} />
                Reduced Motion
              </span>
              <span className="gg-toggle-desc">
                Disables camera shake and pulsing animations while keeping high-contrast Rune highlights crisp.
              </span>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={settings.reducedMotion}
              className={`gg-switch ${settings.reducedMotion ? "is-on" : ""}`}
              onClick={() => onToggleSetting("reducedMotion")}
            />
          </div>

          <div className="gg-toggle-row">
            <div className="gg-toggle-info">
              <span className="gg-toggle-label">
                <VolumeX size={14} style={{ verticalAlign: "-2px", marginRight: 6 }} />
                Mute All Audio
              </span>
              <span className="gg-toggle-desc">
                Silences music, SFX, and voice hints. Visual rings stay active.
              </span>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={settings.muteSfx}
              className={`gg-switch ${settings.muteSfx ? "is-on" : ""}`}
              onClick={() => onToggleSetting("muteSfx")}
            />
          </div>

          <div className="gg-toggle-row">
            <div className="gg-toggle-info">
              <span className="gg-toggle-label">
                <Music size={14} style={{ verticalAlign: "-2px", marginRight: 6 }} />
                Adaptive Background Music
              </span>
              <span className="gg-toggle-desc">
                Dynamic medieval woodland soundtrack that ducks gently during Bullet Time.
              </span>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={settings.musicEnabled}
              className={`gg-switch ${settings.musicEnabled ? "is-on" : ""}`}
              onClick={() => onToggleSetting("musicEnabled")}
            />
          </div>

          <div className="gg-toggle-row">
            <div className="gg-toggle-info">
              <span className="gg-toggle-label">
                <MessageSquare size={14} style={{ verticalAlign: "-2px", marginRight: 6 }} />
                Archmage Voice Hints
              </span>
              <span className="gg-toggle-desc">
                Spoken Archmage wizard narration &amp; coaching tips (turn off to opt out of Gemini TTS voice; auto-pauses when mic opens).
              </span>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={settings.voiceCoachEnabled}
              className={`gg-switch ${settings.voiceCoachEnabled ? "is-on" : ""}`}
              onClick={() => onToggleSetting("voiceCoachEnabled")}
            />
          </div>

          <div className="gg-toggle-row">
            <div className="gg-toggle-info">
              <span className="gg-toggle-label">
                <Subtitles size={14} style={{ verticalAlign: "-2px", marginRight: 6 }} />
                Captions Always On
              </span>
              <span className="gg-toggle-desc">
                Shows the multi-line Archmage &amp; Familiar coaching strip above the spell bar at all times.
              </span>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={settings.captionsAlwaysOn}
              className={`gg-switch ${settings.captionsAlwaysOn ? "is-on" : ""}`}
              onClick={() => onToggleSetting("captionsAlwaysOn")}
            />
          </div>

          <div className="gg-toggle-row">
            <div className="gg-toggle-info">
              <span className="gg-toggle-label">Show Quick-Cast Builder Chips</span>
              <span className="gg-toggle-desc">
                Displays 1-click starter phrase chips below the spell bar for younger learners or fast keyboard play.
              </span>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={settings.showQuickCastChips}
              className={`gg-switch ${settings.showQuickCastChips ? "is-on" : ""}`}
              onClick={() => onToggleSetting("showQuickCastChips")}
            />
          </div>
        </section>

        {/* Advanced Settings (BYOK) */}
        <section className="gg-section-card" aria-label="Advanced Settings BYOK">
          <h3 className="gg-section-title">
            <KeyRound size={18} color="#FBBF24" />
            Advanced Settings — Gemini API (BYOK)
          </h3>

          <p className="gg-toggle-desc" style={{ margin: 0 }}>
            Works out of the box in instant <strong>Simulator Mode</strong> with zero API key. To
            score spells live with <code>gemini-decision-1</code> (0 output tokens), paste your own
            Gemini API key below. Stored only in your browser&apos;s <code>localStorage</code> and
            never logged by the server.
            {serverKeyConfigured ? " (A server key is also configured.)" : ""}
          </p>

          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            <label htmlFor="gg-byok-input" className="gg-toggle-label" style={{ fontSize: 14 }}>
              GEMINI_API_KEY
            </label>
            <div className="gg-input-group">
              <input
                id="gg-byok-input"
                type={showKey ? "text" : "password"}
                className="gg-text-input"
                placeholder="AIza..."
                value={draftKey}
                onChange={(e) => setDraftKey(e.target.value)}
                autoComplete="off"
                spellCheck={false}
              />
              <button
                type="button"
                className="gg-btn"
                onClick={() => setShowKey((s) => !s)}
              >
                {showKey ? "Hide" : "Show"}
              </button>
              <button
                type="button"
                className="gg-btn gg-btn-primary"
                onClick={handleSaveKey}
              >
                Save Key
              </button>
              <button
                type="button"
                className="gg-btn gg-btn-danger"
                onClick={handleClearKey}
                disabled={!draftKey && !byokApiKey}
                title="Clear saved key"
              >
                <Trash2 size={15} />
                Clear Key
              </button>
            </div>
          </div>

          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 12,
              flexWrap: "wrap",
            }}
          >
            <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
              <span className="gg-toggle-label" style={{ fontSize: 14 }}>
                Spell Evaluation Mode
              </span>
              <div className="gg-segmented" role="radiogroup" aria-label="Spell evaluation mode">
                {(
                  [
                    { id: "auto", label: "Auto (Live Gemini)" },
                    { id: "simulator", label: "Force Simulator (Opt-Out)" },
                    { id: "live", label: "Live Gemini Only" },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    role="radio"
                    aria-checked={settings.castMode === opt.id}
                    className={`gg-segmented-btn ${settings.castMode === opt.id ? "is-active" : ""}`}
                    onClick={() => onUpdateCastMode(opt.id)}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            <button
              type="button"
              className="gg-btn"
              onClick={handleTestKey}
              disabled={testResult.status === "testing"}
            >
              {testResult.status === "testing" ? (
                <Loader2 size={16} className="gg-spin" />
              ) : (
                <ShieldCheck size={16} color="#34D399" />
              )}
              Test Key
            </button>
          </div>

          {testResult.message && (
            <div
              style={{
                display: "flex",
                alignItems: "center",
                gap: 8,
                padding: "9px 12px",
                borderRadius: 8,
                fontSize: 13,
                background:
                  testResult.status === "ok"
                    ? "rgba(52, 211, 153, 0.14)"
                    : testResult.status === "error"
                      ? "rgba(251, 113, 133, 0.14)"
                      : "rgba(56, 189, 248, 0.14)",
                border: `1px solid ${
                  testResult.status === "ok"
                    ? "#34D399"
                    : testResult.status === "error"
                      ? "#FB7185"
                      : "#38BDF8"
                }`,
              }}
              role="status"
            >
              {testResult.status === "ok" ? (
                <CheckCircle2 size={16} color="#34D399" />
              ) : (
                <AlertCircle size={16} color="#FBBF24" />
              )}
              <span>{testResult.message}</span>
            </div>
          )}

          <div className="gg-toggle-row">
            <div className="gg-toggle-info">
              <span className="gg-toggle-label">
                <Sparkles size={14} style={{ verticalAlign: "-2px", marginRight: 6 }} />
                AI Coaching Tips (Gemini)
              </span>
              <span className="gg-toggle-desc">
                Generates warm 1–2 sentence wizard coaching tips on miscast &amp; solid spells (turn off to opt out and use instant built-in templates).
              </span>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={settings.enableAiTips}
              className={`gg-switch ${settings.enableAiTips ? "is-on" : ""}`}
              onClick={() => onToggleSetting("enableAiTips")}
            />
          </div>
        </section>

        <PlaytestPanel />

        <div style={{ display: "flex", justifyContent: "flex-end" }}>
          <button type="button" className="gg-btn gg-btn-primary" onClick={onClose}>
            Done
          </button>
        </div>
      </div>
    </div>
  );
}
