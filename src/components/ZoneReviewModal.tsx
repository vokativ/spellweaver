import { useCallback, useEffect, useState } from "react";
import {
  Sparkles,
  Volume2,
  ArrowRight,
  X,
  CheckCircle2,
  TrendingUp,
  Loader2,
  ScrollText,
  Gamepad2,
  Briefcase,
} from "lucide-react";
import { STAGE_TRANSFER_BRIDGES } from "../../shared/examples.js";
import { HABIT_FEEDBACK_META } from "../../shared/mistakeReview.js";
import type { HabitKey } from "../../shared/types";
import type { AudienceMode, CastModePreference } from "../hooks/useSettings";
import type { MistakeRecord, ZoneId } from "../game/types";

export interface ZoneReviewCastEntry {
  zoneId: ZoneId;
  transcript: string;
  outcome: string;
  spellSchool?: string;
  habits: Record<HabitKey, number>;
  timestamp?: number;
}

export interface ZoneCompletedPayload {
  zoneId: ZoneId;
  zoneName: string;
  casts: ZoneReviewCastEntry[];
  mistakes?: MistakeRecord[];
}

export interface ZoneCoachResult {
  engine: string;
  praise: string;
  nextTip: string;
  strengthTag: string;
  growthTag: string;
  spokenSummary: string;
}

export interface ZoneReviewModalProps {
  payload: ZoneCompletedPayload | null;
  byokApiKey: string;
  castMode: CastModePreference;
  audienceMode: AudienceMode;
  staticOffline?: boolean;
  voiceCoachEnabled: boolean;
  onSpeakSummary: (text: string) => void;
  onCancelVoice: () => void;
  onDismiss: () => void;
}

const ARCHMAGE_THINKING_LINES = [
  "The Archmage is reading your spells…",
  "Comparing your first spell with your last…",
  "Weighing your four habits…",
  "Choosing one thing for you to practise next…",
];

type HabitTag = "goal" | "context" | "guard" | "check";
/** A prompt split into parts, each tagged with the habit it shows (untagged = glue words). */
type TaggedPrompt = Array<string | [string, HabitTag]>;

const HABIT_STYLE: Record<HabitTag, { label: string; color: string; bg: string }> = {
  goal: { label: "What", color: "#8a5a0b", bg: "rgba(217, 155, 38, 0.20)" },
  context: { label: "Which", color: "#1d6690", bg: "rgba(46, 139, 192, 0.16)" },
  guard: { label: "Avoid", color: "#9b3658", bg: "rgba(200, 90, 124, 0.16)" },
  check: { label: "Scroll", color: "#1d7148", bg: "rgba(46, 158, 107, 0.17)" },
};

function HabitPrompt({ parts }: { parts: TaggedPrompt }) {
  return (
    <>
      &ldquo;
      {parts.map((part, i) => {
        const [text, tag] = typeof part === "string" ? [part, undefined] : part;
        return tag ? (
          <span
            key={i}
            title={HABIT_STYLE[tag].label}
            style={{
              color: HABIT_STYLE[tag].color,
              background: HABIT_STYLE[tag].bg,
              borderBottom: `2px solid ${HABIT_STYLE[tag].color}`,
              borderRadius: 3,
              padding: "0 2px",
            }}
          >
            {text}
          </span>
        ) : (
          <span key={i}>{text}</span>
        );
      })}
      &rdquo;
    </>
  );
}

function HabitLegend() {
  return (
    <div style={{ display: "flex", gap: 10, flexWrap: "wrap", fontSize: 11.5, fontWeight: 800 }}>
      {(Object.keys(HABIT_STYLE) as HabitTag[]).map((k) => (
        <span key={k} style={{ display: "inline-flex", alignItems: "center", gap: 5, color: HABIT_STYLE[k].color }}>
          <span
            aria-hidden="true"
            style={{ width: 10, height: 10, borderRadius: 3, background: HABIT_STYLE[k].color, display: "inline-block" }}
          />
          {HABIT_STYLE[k].label}
        </span>
      ))}
    </div>
  );
}

function buildLocalFallbackCoach(
  payload: ZoneCompletedPayload,
  audienceMode: AudienceMode
): ZoneCoachResult {
  const count = payload.casts.length;
  const crits = payload.casts.filter((c) => c.outcome === "critical").length;
  const bridges = STAGE_TRANSFER_BRIDGES[audienceMode] ?? STAGE_TRANSFER_BRIDGES.school;
  const bridge = bridges[payload.zoneId] ?? bridges[1];

  return {
    engine: "local-fallback",
    praise:
      crits > 0
        ? `You cleared ${payload.zoneName} with ${crits} standout ${crits === 1 ? "spell" : "spells"}. Your instructions were clear and easy to follow.`
        : `You cleared ${payload.zoneName} in ${Math.max(1, count)} ${count === 1 ? "try" : "tries"}. You tested, adjusted, and finished the stage.`,
    nextTip: bridge.fallbackTip,
    strengthTag: crits > 0 ? "Clear Instructions" : "Steady Problem-Solver",
    growthTag:
      payload.zoneId === 1
        ? "Give Clear Roles"
        : payload.zoneId === 2
          ? "Add Safety Rules"
          : "Check the Source",
    spokenSummary: bridge.fallbackSpoken,
  };
}

export function ZoneReviewModal({
  payload,
  byokApiKey,
  castMode,
  audienceMode,
  staticOffline = false,
  voiceCoachEnabled,
  onSpeakSummary,
  onCancelVoice,
  onDismiss,
}: ZoneReviewModalProps) {
  const [optedIn, setOptedIn] = useState(false);
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<ZoneCoachResult | null>(null);
  const [thinkingStep, setThinkingStep] = useState(0);

  const fetchCoachReview = useCallback(
    async (p: ZoneCompletedPayload): Promise<ZoneCoachResult> => {
      const fallback = buildLocalFallbackCoach(p, audienceMode);
      // Privacy fix: never call /api/zone-coach in Offline / Forced Simulator mode
      if (castMode === "simulator" || staticOffline) {
        return fallback;
      }
      try {
        const headers: Record<string, string> = {
          "Content-Type": "application/json",
          "x-cast-mode": castMode,
        };
        if (byokApiKey.trim()) headers["x-gemini-api-key"] = byokApiKey.trim();
        const res = await fetch("/api/zone-coach", {
          method: "POST",
          headers,
          body: JSON.stringify({ zoneId: p.zoneId, zoneName: p.zoneName, castHistory: p.casts }),
        });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data = (await res.json()) as Partial<ZoneCoachResult>;
        return {
          engine: data.engine || fallback.engine,
          praise: data.praise || fallback.praise,
          nextTip: data.nextTip || fallback.nextTip,
          strengthTag: data.strengthTag || fallback.strengthTag,
          growthTag: data.growthTag || fallback.growthTag,
          spokenSummary: data.spokenSummary || fallback.spokenSummary,
        };
      } catch {
        return fallback;
      }
    },
    [audienceMode, byokApiKey, castMode, staticOffline]
  );

  // Reset state whenever a new zone completion arrives (no automatic network prefetch)
  useEffect(() => {
    setOptedIn(false);
    setLoading(false);
    setResult(null);
    setThinkingStep(0);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [payload?.zoneId, payload?.zoneName]);

  // "The Archmage is thinking" — advance the narration while the review loads
  useEffect(() => {
    if (!loading) return;
    const id = window.setInterval(() => setThinkingStep((s) => s + 1), 1600);
    return () => window.clearInterval(id);
  }, [loading]);

  const handleClose = useCallback(() => {
    onCancelVoice();
    onDismiss();
  }, [onCancelVoice, onDismiss]);

  useEffect(() => {
    if (!payload || !optedIn) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        handleClose();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [payload, optedIn, handleClose]);

  const handleOptIn = useCallback(async () => {
    if (!payload) return;
    setOptedIn(true);
    setLoading(true);
    const parsed = await fetchCoachReview(payload);
    setResult(parsed);
    setLoading(false);
    if (voiceCoachEnabled && parsed.spokenSummary) {
      onSpeakSummary(parsed.spokenSummary);
    }
  }, [payload, fetchCoachReview, voiceCoachEnabled, onSpeakSummary]);

  if (!payload) return null;

  const bridges = STAGE_TRANSFER_BRIDGES[audienceMode] ?? STAGE_TRANSFER_BRIDGES.school;
  const bridge = bridges[payload.zoneId] ?? bridges[1];

  // Phase A: Non-blocking top-center opt-in prompt
  if (!optedIn) {
    return (
      <aside
        className="gg-zone-review-banner"
        role="region"
        aria-label="Zone Complete Coaching Offer"
      >
        <div className="gg-zone-review-banner-copy">
          <Sparkles size={16} color="#FBBF24" aria-hidden="true" />
          <span>
            <strong>{payload.zoneName} Complete!</strong> See how this habit works
            in Gemini, Copilot, ChatGPT, or Claude?
          </span>
        </div>
        <div className="gg-zone-review-banner-actions">
          <button
            type="button"
            className="gg-btn gg-btn-primary gg-btn-sm"
            onClick={() => void handleOptIn()}
          >
            <Sparkles size={14} aria-hidden="true" />
            <span>View Real-World Tip</span>
          </button>
          <button
            type="button"
            className="gg-btn gg-btn-sm"
            onClick={handleClose}
          >
            <span>Close</span>
          </button>
        </div>
      </aside>
    );
  }

  // Phase B: Plain-English Archmage Review & Real-World Transfer Scroll
  return (
    <div
      className="gg-modal-backdrop gg-chronicle-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="gg-zone-coach-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) handleClose();
      }}
    >
      <div className="gg-chronicle-scroll gg-zone-review-scroll">
        <div className="gg-chronicle-inner">
          <header className="gg-chronicle-header">
            <div className="gg-chronicle-heading-group">
              <span className="gg-chronicle-eyebrow">
                <ScrollText size={13} aria-hidden="true" />
                {bridge.stageLabel.toUpperCase()}
              </span>
              <h2 id="gg-zone-coach-title" className="gg-chronicle-title">
                From Game Habit to Real-World AI
              </h2>
            </div>

            <div className="gg-chronicle-header-actions">
              {result?.spokenSummary && (
                <button
                  type="button"
                  className="gg-parchment-btn"
                  onClick={() => onSpeakSummary(result.spokenSummary)}
                  title="Hear Archmage summary"
                >
                  <Volume2 size={14} aria-hidden="true" />
                  <span>Replay</span>
                </button>
              )}
              <button
                type="button"
                className="gg-parchment-btn gg-parchment-icon-btn"
                onClick={handleClose}
                aria-label="Close coaching note"
              >
                <X size={16} aria-hidden="true" />
              </button>
            </div>
          </header>

          <div className="gg-chronicle-rule" aria-hidden="true">
            <span className="gg-chronicle-rule-line" />
            <span className="gg-chronicle-rule-fleur">✦</span>
            <span className="gg-chronicle-rule-line" />
          </div>

          {/* 2-Column In-Game vs Real-World Transfer Bridge */}
          <section
            aria-label={audienceMode === "work" ? "In the Game versus At Work" : "In the Game versus At School"}
            style={{
              display: "flex",
              flexDirection: "column",
              gap: 8,
              padding: "12px 14px",
              borderRadius: 6,
              border: "1.5px solid rgba(143, 96, 25, 0.55)",
              background: "rgba(255, 251, 238, 0.85)",
            }}
          >
            <div
              style={{
                display: "flex",
                alignItems: "baseline",
                justifyContent: "space-between",
                gap: 8,
                flexWrap: "wrap",
              }}
            >
              <strong
                style={{
                  fontFamily: "var(--font-display)",
                  fontSize: 13.5,
                  color: "#1c1108",
                  letterSpacing: "0.02em",
                }}
              >
                Core Rule: {bridge.habitRule}
              </strong>
              <span
                style={{
                  fontSize: 11.5,
                  fontWeight: 700,
                  color: "#7c2d12",
                  textTransform: "uppercase",
                  letterSpacing: "0.04em",
                }}
              >
                Gemini &middot; Copilot &middot; ChatGPT &middot; Claude
              </span>
            </div>
            <HabitLegend />

            <div
              style={{
                display: "grid",
                gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))",
                gap: 10,
              }}
            >
              <div
                style={{
                  padding: "10px 12px",
                  borderRadius: 5,
                  background: "rgba(245, 235, 210, 0.72)",
                  border: "1px solid rgba(143, 96, 25, 0.35)",
                  borderLeft: "3.5px solid #b45309",
                  display: "flex",
                  flexDirection: "column",
                  gap: 4,
                }}
              >
                <span
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: 6,
                    fontSize: 11.5,
                    fontWeight: 800,
                    textTransform: "uppercase",
                    letterSpacing: "0.04em",
                    color: "#7c2d12",
                  }}
                >
                  <Gamepad2 size={13} aria-hidden="true" />
                  In the Game
                </span>
                <p
                  style={{
                    margin: 0,
                    fontFamily: "Georgia, 'Times New Roman', serif",
                    fontSize: 13.5,
                    fontWeight: 700,
                    lineHeight: 1.4,
                    color: "#1c1108",
                  }}
                >
                  <HabitPrompt parts={bridge.inGamePrompt} />
                </p>
                <p
                  style={{
                    margin: 0,
                    fontSize: 12.5,
                    lineHeight: 1.4,
                    color: "#4a3219",
                  }}
                >
                  {bridge.inGameWhy}
                </p>
              </div>

              <div
                style={{
                  padding: "10px 12px",
                  borderRadius: 5,
                  background: "rgba(236, 253, 245, 0.85)",
                  border: "1px solid rgba(4, 120, 87, 0.35)",
                  borderLeft: "3.5px solid #047857",
                  display: "flex",
                  flexDirection: "column",
                  gap: 4,
                }}
              >
                <span
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: 6,
                    fontSize: 11.5,
                    fontWeight: 800,
                    textTransform: "uppercase",
                    letterSpacing: "0.04em",
                    color: "#065f46",
                  }}
                >
                  <Briefcase size={13} aria-hidden="true" />
                  {audienceMode === "work" ? "At Work" : "At School"}
                </span>
                <p
                  style={{
                    margin: 0,
                    fontFamily: "Georgia, 'Times New Roman', serif",
                    fontSize: 13.5,
                    fontWeight: 700,
                    lineHeight: 1.4,
                    color: "#064e3b",
                  }}
                >
                  <HabitPrompt parts={bridge.realWorldPrompt} />
                </p>
                <p
                  style={{
                    margin: 0,
                    fontSize: 12.5,
                    lineHeight: 1.4,
                    color: "#1e3a2f",
                  }}
                >
                  {bridge.realWorldWhy}
                </p>
              </div>
            </div>
          </section>

          {loading || !result ? (
            <div className="gg-zone-coach-loading" role="status" aria-live="polite">
              <Loader2 size={22} className="gg-spin" aria-hidden="true" />
              <span key={thinkingStep} className="gg-zone-coach-thinking">
                {ARCHMAGE_THINKING_LINES[thinkingStep % ARCHMAGE_THINKING_LINES.length]}
              </span>
            </div>
          ) : (
            <>
              <div className="gg-zone-coach-tags">
                <span className="gg-coach-tag is-strength">
                  <CheckCircle2 size={14} aria-hidden="true" />
                  <span>Strength: {result.strengthTag}</span>
                </span>
                <span className="gg-coach-tag is-growth">
                  <TrendingUp size={14} aria-hidden="true" />
                  <span>Next Step: {result.growthTag}</span>
                </span>
              </div>

              <div className="gg-zone-coach-cards">
                <section className="gg-coach-note-box is-praise">
                  <h3 className="gg-coach-note-heading">What Worked</h3>
                  <p className="gg-coach-note-body">{result.praise}</p>
                </section>

                <section className="gg-coach-note-box is-tip">
                  <h3 className="gg-coach-note-heading">Try Next</h3>
                  <p className="gg-coach-note-body">{result.nextTip}</p>
                </section>
              </div>
            </>
          )}

          {payload.mistakes && payload.mistakes.length > 0 && (
            <section
              aria-label="Mistake Spotlight"
              style={{
                padding: "10px 13px",
                borderRadius: 6,
                border: "1.5px solid rgba(180, 83, 9, 0.45)",
                background: "rgba(255, 247, 237, 0.9)",
                display: "flex",
                flexDirection: "column",
                gap: 6,
              }}
            >
              <strong
                style={{
                  fontSize: 12,
                  fontWeight: 800,
                  textTransform: "uppercase",
                  letterSpacing: "0.04em",
                  color: "#9a3412",
                }}
              >
                Mistake Spotlight
              </strong>
              {payload.mistakes
                .filter((m, idx, arr) => arr.findIndex((x) => x.missingHabit === m.missingHabit) === idx)
                .slice(0, 2)
                .map((m) => {
                  const meta = (HABIT_FEEDBACK_META as Record<
                    HabitKey,
                    { shape: string; missingTitle: string }
                  >)[m.missingHabit];
                  return (
                    <div
                      key={m.id}
                      style={{
                        fontSize: 12.5,
                        lineHeight: 1.4,
                        color: "#431407",
                        padding: "6px 8px",
                        borderRadius: 4,
                        background: "rgba(254, 215, 170, 0.35)",
                      }}
                    >
                      <div>
                        <strong>You tried:</strong> &ldquo;{m.prompt}&rdquo; &rarr;{" "}
                        <strong style={{ color: "#9a3412" }}>
                          {meta.shape} {meta.missingTitle}
                        </strong>
                      </div>
                      <div>
                        <strong>Fix:</strong> {m.fixHint}
                      </div>
                    </div>
                  );
                })}
            </section>
          )}

          <footer className="gg-chronicle-footer">
            <span className="gg-chronicle-controls">
              {payload.casts.length}{" "}
              {payload.casts.length === 1 ? "spell" : "spells"} reviewed
            </span>
            <button
              type="button"
              className="gg-wax-seal-cta"
              onClick={handleClose}
            >
              <span>Continue Adventure</span>
              <ArrowRight size={16} aria-hidden="true" />
            </button>
          </footer>
        </div>
      </div>
    </div>
  );
}
