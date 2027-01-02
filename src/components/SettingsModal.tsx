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
  RotateCcw,
} from "lucide-react";
import { PlaytestPanel } from "./PlaytestPanel";
import type {
  AppSettings,
  AudienceMode,
  CastModePreference,
  ToggleableSettingKey,
} from "../hooks/useSettings";

export interface SettingsModalProps {
  open: boolean;
  onClose: () => void;
  settings: AppSettings;
  byokApiKey: string;
  serverKeyConfigured: boolean;
  staticOffline?: boolean;
  onToggleSetting: (key: ToggleableSettingKey) => void;
  onUpdateCastMode: (mode: CastModePreference) => void;
  onUpdateAudienceMode: (mode: AudienceMode) => void;
  onResetProgress: () => void;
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
  staticOffline = false,
  onToggleSetting,
  onUpdateCastMode,
  onUpdateAudienceMode,
  onResetProgress,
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
    if (staticOffline) {
      setTestResult({
        status: "fallback",
        message: "This hosted page is Offline Mode only (no server). Run Spellweaver locally or self-host to use a Gemini key.",
      });
      return;
    }
    if (settings.castMode === "simulator") {
      setTestResult({
        status: "fallback",
        message: "Switch from Always Offline to Auto or Live AI Only to test a key.",
      });
      return;
    }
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
              Settings
            </h2>
            <p className="gg-modal-subtitle">
              Sound, reading comfort, example style, and teacher options.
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
        <section className="gg-section-card" aria-label="Classroom and reading settings">
          <h3 className="gg-section-title">
            <School size={18} color="#38BDF8" />
            Classroom &amp; Reading
          </h3>

          <div className="gg-toggle-row">
            <div className="gg-toggle-info">
              <span className="gg-toggle-label">Examples for</span>
              <span className="gg-toggle-desc">
                Swaps real-world examples after each stage and on the final badge. (Same game, same rules.)
              </span>
            </div>
            <div className="gg-segmented" role="radiogroup" aria-label="Examples for">
              {(
                [
                  { id: "school", label: "School" },
                  { id: "work", label: "Work" },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  role="radio"
                  aria-checked={settings.audienceMode === opt.id}
                  className={`gg-segmented-btn ${settings.audienceMode === opt.id ? "is-active" : ""}`}
                  onClick={() => onUpdateAudienceMode(opt.id)}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <div className="gg-toggle-row">
            <div className="gg-toggle-info">
              <span className="gg-toggle-label">Quiet Classroom Mode</span>
              <span className="gg-toggle-desc">
                Turns off microphone listening so students type every spell calmly.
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
                Less Motion
              </span>
              <span className="gg-toggle-desc">
                Turns off screen shake and pulsing animations while keeping highlights easy to read.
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
                Mute All Sound
              </span>
              <span className="gg-toggle-desc">
                Turns off music, sound effects, and voice hints.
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
                Background Music
              </span>
              <span className="gg-toggle-desc">
                Calm music that gets quieter while you think and write.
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
                Read Hints Aloud
              </span>
              <span className="gg-toggle-desc">
                Reads story lines and coaching hints out loud (pauses when you use the mic).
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
                Always Show Captions
              </span>
              <span className="gg-toggle-desc">
                Keeps the written hint box on screen at all times.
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
              <span className="gg-toggle-label">Reset Progress (Shared Computer)</span>
              <span className="gg-toggle-desc">
                Clears saved stages, helper lessons, and any class link code on this browser.
              </span>
            </div>
            <button
              type="button"
              className="gg-btn gg-btn-danger"
              onClick={onResetProgress}
            >
              <RotateCcw size={15} />
              Reset Progress
            </button>
          </div>
        </section>

        {/* Collapsed Teacher & Developer Options */}
        <details className="gg-section-card" style={{ padding: "12px 14px" }}>
          <summary
            style={{
              cursor: "pointer",
              fontWeight: 700,
              fontSize: 15,
              color: "#FBBF24",
              display: "flex",
              alignItems: "center",
              gap: 8,
            }}
          >
            <KeyRound size={17} color="#FBBF24" />
            Teacher &amp; Developer Options (Optional Live AI Key &amp; Playtest Log)
          </summary>

          <div style={{ display: "flex", flexDirection: "column", gap: 12, marginTop: 12 }}>
            {staticOffline ? (
              <div
                style={{
                  padding: "10px 12px",
                  borderRadius: 8,
                  border: "1px solid rgba(251, 191, 36, 0.45)",
                  background: "rgba(251, 191, 36, 0.1)",
                  fontSize: 13.5,
                  lineHeight: 1.48,
                  color: "#FEF3C7",
                }}
              >
                This hosted page runs in <strong>Offline Mode only</strong> &mdash; there is no
                backend server here, so Gemini API keys can&rsquo;t be used on this site. Typed
                spells stay on your device. For Live AI Mode in adult workshops (18+), run
                Spellweaver locally or host the server using the{" "}
                <a
                  href="../setup-guide.html"
                  target="_blank"
                  rel="noopener noreferrer"
                  style={{ color: "#FDE68A", textDecoration: "underline" }}
                >
                  Setup Guide
                </a>
                .
              </div>
            ) : (
              <>
                <p className="gg-toggle-desc" style={{ margin: 0 }}>
                  Spellweaver works in Offline Mode without any API key. For adult workshops or
                  teacher-run demos (18+), you can add a Gemini key here. Saved only in this
                  browser.
                  {serverKeyConfigured ? " (A server key is already set.)" : ""}
                </p>

                <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                  <label htmlFor="gg-byok-input" className="gg-toggle-label" style={{ fontSize: 14 }}>
                    Optional Gemini API Key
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
                      Clear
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
                      How Spells Are Checked
                    </span>
                    <div className="gg-segmented" role="radiogroup" aria-label="How spells are checked">
                      {(
                        [
                          { id: "auto", label: "Auto" },
                          { id: "simulator", label: "Always Offline" },
                          { id: "live", label: "Live AI Only" },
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
                      Live AI Hints
                    </span>
                    <span className="gg-toggle-desc">
                      Writes a custom 1-sentence hint when Live AI is active (turn off for instant built-in hints).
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
              </>
            )}

            <PlaytestPanel />
          </div>
        </details>

        <div style={{ display: "flex", justifyContent: "flex-end" }}>
          <button type="button" className="gg-btn gg-btn-primary" onClick={onClose}>
            Done
          </button>
        </div>
      </div>
    </div>
  );
}
