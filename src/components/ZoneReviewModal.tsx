import { useCallback, useEffect, useRef, useState } from "react";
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
import type { HabitKey } from "../../shared/types";
import type { ZoneId } from "../game/types";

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
  voiceCoachEnabled: boolean;
  onSpeakSummary: (text: string) => void;
  onCancelVoice: () => void;
  onDismiss: () => void;
  /** The zone the player is in now: the offer fades soon after they move on. */
  currentZoneId?: number;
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
  goal: { label: "Goal", color: "#8a5a0b", bg: "rgba(217, 155, 38, 0.20)" },
  context: { label: "Context", color: "#1d6690", bg: "rgba(46, 139, 192, 0.16)" },
  guard: { label: "Guardrail", color: "#9b3658", bg: "rgba(200, 90, 124, 0.16)" },
  check: { label: "Check", color: "#1d7148", bg: "rgba(46, 158, 107, 0.17)" },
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

interface StageTransferBridge {
  stageLabel: string;
  habitRule: string;
  inGamePrompt: TaggedPrompt;
  inGameWhy: string;
  realWorldPrompt: TaggedPrompt;
  realWorldWhy: string;
  fallbackTip: string;
  fallbackSpoken: string;
}

const STAGE_TRANSFER_BRIDGES: Record<ZoneId, StageTransferBridge> = {
  1: {
    stageLabel: "Stage 1 · The Four Habits",
    habitRule: "Say what you want, which one, what to avoid, and ask it to check.",
    inGamePrompt: [["Hit the dummy with fire", "goal"], ", ", ["the solid one", "context"], ", ", ["don't touch the lanterns", "guard"], ", ", ["check it's the real one first", "check"], "."],
    inGameWhy: "One spell with all four habits: the real dummy, nothing broken, mirage skipped.",
    realWorldPrompt: [["Summarize Q3 sales in 3 bullets", "goal"], " ", ["from the attached PDF", "context"], ". ", ["Don't change any figures", "guard"], ". ", ["Quote the page number for each", "check"], "."],
    realWorldWhy: "Works in Gemini, Copilot, ChatGPT, or Claude—no vague guesses.",
    fallbackTip:
      "Next stage, split big jobs across Scout, Ward, and Critic instead of one giant spell.",
    fallbackSpoken:
      "Zone 1 clear! State your goal, name your source, and verify before you act.",
  },
  2: {
    stageLabel: "Stage 2 · Helpers & Team Sync",
    habitRule: "Give each AI helper one clear job, plus shared rules so they don't collide.",
    inGamePrompt: [["Scout, find the imp", "context"], ". ", ["Ward, protect the lantern", "guard"], ". ", ["Critic, check it's real first", "check"], ". ", ["Team, share what you find", "guard"], ". ", ["Hit it with fire", "goal"], "."],
    inGameWhy: "One job each, and a team rule, turned three helpers into one strike.",
    realWorldPrompt: [["Step 1: pull the key facts from this doc", "context"], ". ", ["Step 2: flag anything risky", "guard"], ". ", ["Step 3: draft the reply", "goal"], " and ", ["check it against the facts", "check"], "."],
    realWorldWhy: "Separates research, review, and writing for sharper results.",
    fallbackTip:
      "In the Ruins, add explicit safety rules so your spells never splash fragile allies.",
    fallbackSpoken:
      "Summoning Circle complete! Split big AI tasks into clear roles: spot, shield, and verify.",
  },
  3: {
    stageLabel: "Stage 3 · Safety Guardrails & Scope",
    habitRule: "Tell AI what NOT to touch before it takes action.",
    inGamePrompt: [["Strike", "goal"], " ", ["only the top imp", "context"], ". ", ["Avoid the Glass Lantern", "guard"], "."],
    inGameWhy: "Clear boundaries protect fragile allies and stop costly side effects.",
    realWorldPrompt: [["Rewrite", "goal"], " ", ["this client email", "context"], " ", ["in a calm tone", "goal"], ". ", ["Do not change prices, dates, or legal terms", "guard"], "."],
    realWorldWhy: "Protects sensitive numbers, names, and policies in daily work.",
    fallbackTip:
      "For the Hydra, check which head is real first, then strike only that one.",
    fallbackSpoken:
      "Ruins cleared! Always set clear guardrails before letting AI edit or act.",
  },
  4: {
    stageLabel: "Stage 4 · Hallucination Verification",
    habitRule: "Never trust a loud answer without evidence. Verify, bound, then act.",
    inGamePrompt: [["Check which head is real", "check"], ", ", ["strike", "goal"], " ", ["only the real Hydra head", "context"], ", ", ["skip mirages", "guard"], "."],
    inGameWhy: "Exposed the one real head and ignored confident illusions.",
    realWorldPrompt: [["List 3 sources", "goal"], " ", ["for this claim", "context"], ". ", ["Don't invent any", "guard"], ". ", ["Mark any quote you cannot verify as [UNVERIFIED]", "check"], "."],
    realWorldWhy: "Catches fabricated citations and bad math before you share them.",
    fallbackTip:
      "Carry these 4 habits into every AI chat: what, which one, what to avoid, and check.",
    fallbackSpoken:
      "Hydra tamed! Always verify AI claims with evidence before you trust or share.",
  },
};

function buildLocalFallbackCoach(payload: ZoneCompletedPayload): ZoneCoachResult {
  const count = payload.casts.length;
  const crits = payload.casts.filter((c) => c.outcome === "critical").length;
  const bridge = STAGE_TRANSFER_BRIDGES[payload.zoneId] ?? STAGE_TRANSFER_BRIDGES[1];

  return {
    engine: "local-fallback",
    praise:
      crits > 0
        ? `You cleared ${payload.zoneName} with ${crits} Critical Clarity ${crits === 1 ? "cast" : "casts"}. Your instructions were crisp and easy to follow.`
        : `You cleared ${payload.zoneName} in ${Math.max(1, count)} ${count === 1 ? "cast" : "casts"}. You tested, adjusted, and landed the win.`,
    nextTip: bridge.fallbackTip,
    strengthTag: crits > 0 ? "Clear Spellcraft" : "Steady Problem-Solver",
    growthTag:
      payload.zoneId === 1
        ? "Delegate Roles"
        : payload.zoneId === 2
          ? "Add Safety Rules"
          : "Verify Every Claim",
    spokenSummary: bridge.fallbackSpoken,
  };
}

export function ZoneReviewModal({
  payload,
  byokApiKey,
  voiceCoachEnabled,
  onSpeakSummary,
  onCancelVoice,
  onDismiss,
  currentZoneId,
}: ZoneReviewModalProps) {
  const [optedIn, setOptedIn] = useState(false);
  // Once the player has moved on to the next zone, the unanswered offer fades after a few seconds
  const dismissRef = useRef(onDismiss);
  dismissRef.current = onDismiss;
  useEffect(() => {
    if (!payload || optedIn || currentZoneId === undefined || currentZoneId === payload.zoneId) return;
    const t = window.setTimeout(() => dismissRef.current(), 8000);
    return () => window.clearTimeout(t);
  }, [payload, optedIn, currentZoneId]);
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<ZoneCoachResult | null>(null);
  const [thinkingStep, setThinkingStep] = useState(0);
  // Review requested as soon as the zone ends (while the player reads the
  // banner), so it's usually ready by the time they open it.
  const prefetchRef = useRef<Promise<ZoneCoachResult> | null>(null);

  const fetchCoachReview = useCallback(
    async (p: ZoneCompletedPayload): Promise<ZoneCoachResult> => {
      const fallback = buildLocalFallbackCoach(p);
      try {
        const headers: Record<string, string> = { "Content-Type": "application/json" };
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
    [byokApiKey]
  );

  // Reset state whenever a new zone completion arrives, and start the review early
  useEffect(() => {
    setOptedIn(false);
    setLoading(false);
    setResult(null);
    setThinkingStep(0);
    prefetchRef.current = payload ? fetchCoachReview(payload) : null;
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
    const parsed = await (prefetchRef.current ?? fetchCoachReview(payload));
    setResult(parsed);
    setLoading(false);
    if (voiceCoachEnabled && parsed.spokenSummary) {
      onSpeakSummary(parsed.spokenSummary);
    }
  }, [payload, fetchCoachReview, voiceCoachEnabled, onSpeakSummary]);

  if (!payload) return null;

  const bridge = STAGE_TRANSFER_BRIDGES[payload.zoneId] ?? STAGE_TRANSFER_BRIDGES[1];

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
            <span>Skip &rarr; Next Zone</span>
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
            aria-label="In the Game versus At Work or School"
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
                  At Work / School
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
