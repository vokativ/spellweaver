import { useCallback, useEffect, useState } from "react";
import {
  Trophy,
  Sparkles,
  Target,
  Compass,
  Shield,
  CheckCircle2,
  RotateCcw,
  Compass as SandboxIcon,
  Download,
  Gamepad2,
  Briefcase,
} from "lucide-react";
import { HONEST_AI_REMINDER, VICTORY_CHEATSHEET } from "../../shared/examples.js";
import {
  HABIT_FEEDBACK_META,
  MISTAKE_REVIEW_LINES,
  PASSING_HABIT_PCT,
  buildMistakeReviewQueue,
  evaluateMistakeFix,
  evaluatePassingGrade,
} from "../../shared/mistakeReview.js";
import { evaluatePromptLocally } from "../../shared/promptEvaluator.js";
import type { HabitKey } from "../../shared/types";
import type { MistakeRecord } from "../game/types";
import type { AudienceMode, PlayerElement } from "../hooks/useSettings";
import type { ZoneReviewCastEntry } from "./ZoneReviewModal";

export interface HabitMasteryStats {
  clear_goal: number; // 0..100
  context_pointing: number; // 0..100
  constraints_guardrails: number; // 0..100
  verification: number; // 0..100
}

export interface VictoryModalProps {
  open: boolean;
  onPlayAgain: () => void;
  onContinueSandbox: () => void;
  level: number;
  totalXp: number;
  criticalCasts: number;
  totalCasts: number;
  habits: HabitMasteryStats;
  playerElement?: PlayerElement;
  audienceMode?: AudienceMode;
  avatarDataUrl?: string | null;
  castHistory?: ZoneReviewCastEntry[];
  mistakes?: MistakeRecord[];
  resolvedReviewHabits?: HabitKey[];
  fixedMistakesCount?: number;
  reviewCleared?: boolean;
  onRecordMistakeFix?: (
    mistakeId: string,
    habit: HabitKey,
    allCleared: boolean
  ) => void;
  onSpeakCoachLine?: (text: string) => void;
}

const ELEMENT_META: Record<
  PlayerElement,
  { emoji: string; label: string; color: string }
> = {
  fire: { emoji: "🔥", label: "Fire", color: "#F59E0B" },
  thunder: { emoji: "⚡", label: "Lightning", color: "#C084FC" },
  water: { emoji: "💧", label: "Water", color: "#38BDF8" },
  rock: { emoji: "🪨", label: "Rock", color: "#D6D3D1" },
};

function countPassedHabits(habits: Record<HabitKey, number>): number {
  const keys: HabitKey[] = [
    "clear_goal",
    "context_pointing",
    "constraints_guardrails",
    "verification",
  ];
  return keys.filter((k) => (habits[k] ?? 0) >= 0.5).length;
}

function computeGrowthHighlight(
  castHistory: ZoneReviewCastEntry[] | undefined,
  avg: number,
  criticalCasts: number,
  fixedMistakesCount = 0
): string {
  const fixNote =
    fixedMistakesCount > 0
      ? ` Fixed ${fixedMistakesCount} ${fixedMistakesCount === 1 ? "mistake" : "mistakes"} in review.`
      : "";
  if (castHistory && castHistory.length >= 2) {
    const split = Math.max(1, Math.floor(castHistory.length / 2));
    const early = castHistory.slice(0, split);
    const late = castHistory.slice(split);
    const earlyAvg =
      early.reduce((sum, c) => sum + countPassedHabits(c.habits), 0) /
      early.length;
    const lateAvg =
      late.reduce((sum, c) => sum + countPassedHabits(c.habits), 0) /
      late.length;
    const eRounded = Math.max(1, Math.round(earlyAvg * 10) / 10);
    const lRounded = Math.max(1, Math.round(lateAvg * 10) / 10);
    if (lateAvg > earlyAvg + 0.3) {
      return `Growth: Your prompts rose from ${eRounded}/4 clear habits early on to ${lRounded}/4 in the final battles.${fixNote}`;
    }
    if (lateAvg >= 3.2) {
      return `Growth: You stayed sharp at ${lRounded}/4 clear habits all the way through the Hydra.${fixNote}`;
    }
  }
  if (criticalCasts >= 3) {
    return `Growth: You landed ${criticalCasts} Critical Clarity casts with ${avg}% overall mastery.${fixNote}`;
  }
  return `Practice note: You finished with ${avg}% habits practised across ${criticalCasts} strong casts.${fixNote}`;
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = src;
  });
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function wrapCanvasText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string[] {
  const words = text.split(/\s+/);
  const lines: string[] = [];
  let line = "";
  for (const word of words) {
    const test = line ? `${line} ${word}` : word;
    if (ctx.measureText(test).width > maxWidth && line) {
      lines.push(line);
      line = word;
    } else {
      line = test;
    }
  }
  if (line) lines.push(line);
  return lines;
}

export function VictoryModal({
  open,
  onPlayAgain,
  onContinueSandbox,
  criticalCasts,
  totalCasts,
  habits,
  playerElement = "fire",
  audienceMode = "school",
  avatarDataUrl = null,
  castHistory,
  mistakes = [],
  resolvedReviewHabits = [],
  fixedMistakesCount = 0,
  reviewCleared = false,
  onRecordMistakeFix,
  onSpeakCoachLine,
}: VictoryModalProps) {
  const [downloading, setDownloading] = useState(false);
  const [reviewMode, setReviewMode] = useState(false);
  const [reviewIdx, setReviewIdx] = useState(0);
  const [fixText, setFixText] = useState("");
  const [fixFeedback, setFixFeedback] = useState<null | {
    passed: boolean;
    feedback: string;
  }>(null);
  const [completedIds, setCompletedIds] = useState<string[]>([]);
  const [snapshotQueue, setSnapshotQueue] = useState<MistakeRecord[]>([]);

  useEffect(() => {
    if (!open) {
      setReviewMode(false);
      setReviewIdx(0);
      setFixText("");
      setFixFeedback(null);
      setCompletedIds([]);
      setSnapshotQueue([]);
    }
  }, [open]);

  const avg = Math.round(
    (habits.clear_goal +
      habits.context_pointing +
      habits.constraints_guardrails +
      habits.verification) /
      4
  );
  const preGrade = evaluatePassingGrade(habits, resolvedReviewHabits, false);
  const liveQueue = buildMistakeReviewQueue(
    mistakes,
    preGrade.weakHabits,
    playerElement,
    habits
  ) as MistakeRecord[];
  const allReviewItemsCleared =
    snapshotQueue.length > 0 &&
    snapshotQueue.every((it) => completedIds.includes(it.id));
  const effectiveReviewCleared =
    Boolean(reviewCleared) || allReviewItemsCleared;
  const grade = evaluatePassingGrade(
    habits,
    resolvedReviewHabits,
    effectiveReviewCleared
  );
  const rank = { title: grade.rankTitle, blurb: grade.rankBlurb };
  const elMeta = ELEMENT_META[playerElement];
  const cheatsheet = VICTORY_CHEATSHEET[audienceMode] ?? VICTORY_CHEATSHEET.school;
  const growthHighlight = computeGrowthHighlight(
    castHistory,
    avg,
    criticalCasts,
    fixedMistakesCount
  );

  const startMistakeReview = useCallback(() => {
    const q = liveQueue.length > 0 ? liveQueue : [];
    if (q.length === 0) return;
    setSnapshotQueue(q);
    setCompletedIds([]);
    setReviewIdx(0);
    setFixText("");
    setFixFeedback(null);
    setReviewMode(true);
    onSpeakCoachLine?.(MISTAKE_REVIEW_LINES.intro);
  }, [liveQueue, onSpeakCoachLine]);

  const currentReviewItem = snapshotQueue[reviewIdx] ?? null;

  const handleCheckFix = useCallback(() => {
    if (!currentReviewItem) return;
    const verdict = evaluateMistakeFix(currentReviewItem, fixText);
    setFixFeedback({ passed: verdict.passed, feedback: verdict.feedback });
    if (verdict.passed) {
      const nextDone = completedIds.includes(currentReviewItem.id)
        ? completedIds
        : [...completedIds, currentReviewItem.id];
      setCompletedIds(nextDone);
      const isAllCleared = snapshotQueue.every((it) => nextDone.includes(it.id));
      onRecordMistakeFix?.(
        currentReviewItem.id,
        currentReviewItem.missingHabit,
        isAllCleared
      );
      onSpeakCoachLine?.(MISTAKE_REVIEW_LINES.fixed);
    } else {
      onSpeakCoachLine?.(MISTAKE_REVIEW_LINES.stillMissing);
    }
  }, [
    currentReviewItem,
    fixText,
    completedIds,
    snapshotQueue,
    onRecordMistakeFix,
    onSpeakCoachLine,
  ]);

  const handleAdvanceReview = useCallback(() => {
    if (reviewIdx + 1 < snapshotQueue.length) {
      setReviewIdx((i) => i + 1);
      setFixText("");
      setFixFeedback(null);
    } else {
      const nextResolved = Array.from(
        new Set([
          ...resolvedReviewHabits,
          ...snapshotQueue
            .filter((it) => completedIds.includes(it.id))
            .map((it) => it.missingHabit),
        ])
      );
      const finalGrade = evaluatePassingGrade(habits, nextResolved, true);
      setReviewMode(false);
      setFixFeedback(null);
      setFixText("");
      onSpeakCoachLine?.(
        finalGrade.passed
          ? MISTAKE_REVIEW_LINES.allCleared
          : MISTAKE_REVIEW_LINES.fixed
      );
    }
  }, [
    reviewIdx,
    snapshotQueue,
    completedIds,
    resolvedReviewHabits,
    habits,
    onSpeakCoachLine,
  ]);

  const handleDownloadBadge = useCallback(async () => {
    setDownloading(true);
    try {
      const W = 900;
      const H = 520;
      const canvas = document.createElement("canvas");
      canvas.width = W;
      canvas.height = H;
      const ctx = canvas.getContext("2d");
      if (!ctx) return;

      // Deep medieval-astral backdrop
      const bg = ctx.createLinearGradient(0, 0, W, H);
      bg.addColorStop(0, "#121633");
      bg.addColorStop(0.5, "#1D1942");
      bg.addColorStop(1, "#12152E");
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, W, H);

      // Subtle starlight radial aura behind avatar
      const aura = ctx.createRadialGradient(170, 210, 15, 170, 210, 180);
      aura.addColorStop(0, "rgba(251, 191, 36, 0.28)");
      aura.addColorStop(1, "rgba(251, 191, 36, 0)");
      ctx.fillStyle = aura;
      ctx.fillRect(0, 0, 380, 420);

      // Double gold-leaf royal border
      ctx.strokeStyle = "#D4A23E";
      ctx.lineWidth = 4;
      drawRoundedRect(ctx, 18, 18, W - 36, H - 36, 18);
      ctx.stroke();

      ctx.strokeStyle = "rgba(254, 240, 138, 0.45)";
      ctx.lineWidth = 1.5;
      drawRoundedRect(ctx, 28, 28, W - 56, H - 56, 13);
      ctx.stroke();

      // Header Eyebrow
      ctx.fillStyle = "#FDE68A";
      ctx.font = "700 14px Georgia, serif";
      ctx.fillText("✦  SPELLWEAVER  ·  FOUR HABITS PRACTICE BADGE  ✦", 52, 64);

      // Circular Portrait or Element Crest (left column)
      const cx = 165;
      const cy = 205;
      const r = 82;

      ctx.save();
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.closePath();
      ctx.fillStyle = "#26214D";
      ctx.fill();
      ctx.clip();

      if (avatarDataUrl) {
        try {
          const img = await loadImage(avatarDataUrl);
          ctx.drawImage(img, cx - r, cy - r, r * 2, r * 2);
        } catch {
          ctx.font = "68px sans-serif";
          ctx.textAlign = "center";
          ctx.textBaseline = "middle";
          ctx.fillText(elMeta.emoji, cx, cy + 4);
        }
      } else {
        ctx.font = "72px sans-serif";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(elMeta.emoji, cx, cy + 4);
      }
      ctx.restore();

      // Gold portrait ring
      ctx.strokeStyle = "#FBBF24";
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(cx, cy, r + 2, 0, Math.PI * 2);
      ctx.stroke();

      // Element pill under crest
      ctx.textAlign = "center";
      ctx.textBaseline = "alphabetic";
      ctx.fillStyle = "#E2E8F0";
      ctx.font = "700 15px Inter, sans-serif";
      ctx.fillText(`${elMeta.emoji} ${elMeta.label} Caster`, cx, 322);

      ctx.fillStyle = "#CBD5E1";
      ctx.font = "600 13px monospace";
      ctx.fillText(`${Math.max(1, totalCasts)} Spells · ${criticalCasts} Strong`, cx, 348);

      // Right column: Rank Title + 4-Habit Practice Bars
      ctx.textAlign = "left";
      ctx.fillStyle = "#FEF08A";
      ctx.font = "700 30px Georgia, serif";
      ctx.fillText(rank.title, 300, 122);

      ctx.fillStyle = "#CBD5E1";
      ctx.font = "600 14px Inter, sans-serif";
      ctx.fillText(
        `Habits Practised in This Run: ${avg}%  (${Math.max(1, totalCasts)} Spells Cast)`,
        300,
        152
      );

      const bars = [
        { label: "◆ WHAT — say what to do", pct: Math.round(habits.clear_goal), color: "#FBBF24" },
        { label: "● WHICH — say which one", pct: Math.round(habits.context_pointing), color: "#38BDF8" },
        { label: "⬡ AVOID — say what to keep safe", pct: Math.round(habits.constraints_guardrails), color: "#F472B6" },
        { label: "▲ SCROLL — check the real source", pct: Math.round(habits.verification), color: "#34D399" },
      ];

      let barY = 192;
      for (const bar of bars) {
        ctx.fillStyle = "#F8FAFC";
        ctx.font = "700 14px Inter, sans-serif";
        ctx.fillText(bar.label, 300, barY);

        ctx.textAlign = "right";
        ctx.fillStyle = bar.color;
        ctx.font = "700 14px monospace";
        ctx.fillText(`${bar.pct}%`, 846, barY);
        ctx.textAlign = "left";

        // Track
        ctx.fillStyle = "rgba(15, 20, 41, 0.9)";
        drawRoundedRect(ctx, 300, barY + 8, 546, 14, 7);
        ctx.fill();

        // Fill
        const fillW = Math.max(16, Math.round((Math.min(100, bar.pct) / 100) * 546));
        ctx.fillStyle = bar.color;
        drawRoundedRect(ctx, 300, barY + 8, fillW, 14, 7);
        ctx.fill();

        barY += 46;
      }

      // Growth Highlight Banner at Bottom
      ctx.fillStyle = "rgba(251, 191, 36, 0.12)";
      ctx.strokeStyle = "rgba(251, 191, 36, 0.55)";
      ctx.lineWidth = 1.5;
      drawRoundedRect(ctx, 50, 392, W - 100, 78, 12);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = "#FEF3C7";
      ctx.font = "600 15px Georgia, serif";
      const lines = wrapCanvasText(ctx, growthHighlight, W - 144).slice(0, 2);
      lines.forEach((line, idx) => {
        ctx.fillText(line, 72, 424 + idx * 24);
      });

      const link = document.createElement("a");
      link.download = "spellweaver-badge.png";
      link.href = canvas.toDataURL("image/png");
      link.click();
    } finally {
      setDownloading(false);
    }
  }, [
    avatarDataUrl,
    elMeta,
    criticalCasts,
    rank.title,
    avg,
    totalCasts,
    habits,
    growthHighlight,
  ]);

  if (!open) return null;

  const habitRows = [
    {
      key: "clear_goal" as HabitKey,
      label: "◆ WHAT — say what to do",
      pct: Math.round(habits.clear_goal),
      color: "#FBBF24",
      icon: <Target size={16} color="#FBBF24" />,
    },
    {
      key: "context_pointing" as HabitKey,
      label: "● WHICH — say which one",
      pct: Math.round(habits.context_pointing),
      color: "#38BDF8",
      icon: <Compass size={16} color="#38BDF8" />,
    },
    {
      key: "constraints_guardrails" as HabitKey,
      label: "⬡ AVOID — say what to keep safe",
      pct: Math.round(habits.constraints_guardrails),
      color: "#F472B6",
      icon: <Shield size={16} color="#F472B6" />,
    },
    {
      key: "verification" as HabitKey,
      label: "▲ SCROLL — check the real source",
      pct: Math.round(habits.verification),
      color: "#34D399",
      icon: <CheckCircle2 size={16} color="#34D399" />,
    },
  ];

  // Duolingo-style interactive "Fix Your Mistakes" follow-up round
  if (reviewMode && currentReviewItem) {
    const meta = (HABIT_FEEDBACK_META as Record<
      HabitKey,
      { shape: string; shortLabel: string; missingTitle: string }
    >)[currentReviewItem.missingHabit];
    const liveEval = evaluatePromptLocally(
      fixText,
      currentReviewItem.encounterContext
    );
    const liveGemSpecs: Array<{
      key: HabitKey;
      shape: string;
      label: string;
      color: string;
    }> = [
      { key: "clear_goal", shape: "◆", label: "What", color: "#E5A935" },
      { key: "context_pointing", shape: "●", label: "Which", color: "#4BA3D9" },
      { key: "constraints_guardrails", shape: "⬡", label: "Avoid", color: "#D96B8A" },
      { key: "verification", shape: "▲", label: "Scroll", color: "#3BB27A" },
    ];
    const isLastItem = reviewIdx + 1 >= snapshotQueue.length;

    return (
      <div
        className="gg-modal-backdrop"
        role="dialog"
        aria-modal="true"
        aria-labelledby="gg-mistake-review-title"
      >
        <div
          className="gg-modal gg-modal-wide"
          style={{ maxHeight: "92vh", overflowY: "auto", gap: 14 }}
        >
          {/* Progress header */}
          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            <div
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                gap: 8,
              }}
            >
              <span
                style={{
                  fontSize: 12,
                  fontWeight: 800,
                  textTransform: "uppercase",
                  letterSpacing: "0.05em",
                  color: "#FBBF24",
                }}
              >
                Mistake Review &middot; Fix {reviewIdx + 1} of {snapshotQueue.length}
              </span>
              <button
                type="button"
                className="gg-btn gg-btn-sm"
                onClick={() => setReviewMode(false)}
              >
                Back to Summary
              </button>
            </div>
            <div
              style={{
                display: "grid",
                gridTemplateColumns: `repeat(${snapshotQueue.length}, 1fr)`,
                gap: 6,
              }}
              aria-label="Review progress"
            >
              {snapshotQueue.map((item, i) => {
                const done = completedIds.includes(item.id);
                const active = i === reviewIdx;
                return (
                  <div
                    key={item.id}
                    style={{
                      height: 8,
                      borderRadius: 9999,
                      background: done
                        ? "#34D399"
                        : active
                          ? "#FBBF24"
                          : "rgba(255,255,255,0.16)",
                      transition: "background 160ms ease",
                    }}
                  />
                );
              })}
            </div>
          </div>

          <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
            <span
              style={{
                fontSize: 12,
                color: "var(--text-muted)",
                fontWeight: 700,
              }}
            >
              {currentReviewItem.encounterTitle}
            </span>
            <h2
              id="gg-mistake-review-title"
              className="gg-modal-title"
              style={{ fontSize: 22, textAlign: "left" }}
            >
              Mend this spell to lock in {meta.shape} {meta.shortLabel}
            </h2>
          </div>

          {/* What you tried */}
          <div
            style={{
              padding: "10px 13px",
              borderRadius: 10,
              background: "rgba(185, 28, 28, 0.18)",
              border: "1.5px solid rgba(248, 113, 113, 0.45)",
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 10,
              flexWrap: "wrap",
            }}
          >
            <div>
              <div
                style={{
                  fontSize: 11,
                  fontWeight: 800,
                  textTransform: "uppercase",
                  letterSpacing: "0.04em",
                  color: "#FCA5A5",
                }}
              >
                What you tried
              </div>
              <div
                style={{
                  fontSize: 14.5,
                  fontWeight: 600,
                  color: "#FEF2F2",
                  marginTop: 2,
                }}
              >
                &ldquo;{currentReviewItem.prompt}&rdquo;
              </div>
            </div>
            <button
              type="button"
              className="gg-btn gg-btn-sm"
              onClick={() => {
                setFixText(currentReviewItem.prompt);
                setFixFeedback(null);
              }}
            >
              Load into box to edit
            </button>
          </div>

          {/* What went wrong + clue */}
          <div
            style={{
              padding: "10px 13px",
              borderRadius: 10,
              background: "rgba(251, 191, 36, 0.10)",
              border: "1.5px solid rgba(251, 191, 36, 0.45)",
              display: "flex",
              flexDirection: "column",
              gap: 4,
              fontSize: 13.5,
              lineHeight: 1.45,
              color: "#FEF3C7",
            }}
          >
            <div>
              <strong>What went wrong ({meta.shape} {meta.missingTitle}):</strong>{" "}
              {currentReviewItem.whatWentWrong}
            </div>
            <div style={{ color: "#FDE68A" }}>
              <strong>Clue:</strong> {currentReviewItem.fixHint}
            </div>
          </div>

          {/* Live habit gems + input */}
          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
              {liveGemSpecs.map((g) => {
                const passed =
                  g.key === "verification" && currentReviewItem.requiresSource
                    ? Boolean(liveEval.sourceVerified)
                    : Boolean(liveEval.habits[g.key]?.passed);
                const isTarget = g.key === currentReviewItem.missingHabit;
                return (
                  <span
                    key={g.key}
                    style={{
                      display: "inline-flex",
                      alignItems: "center",
                      gap: 5,
                      height: 24,
                      padding: "0 9px",
                      borderRadius: 9999,
                      fontSize: 12,
                      fontWeight: 700,
                      background: passed ? `${g.color}33` : "rgba(15, 23, 42, 0.75)",
                      color: passed ? "#F8FAFC" : g.color,
                      border: passed
                        ? `1.5px solid ${g.color}`
                        : isTarget
                          ? "1.5px solid #FBBF24"
                          : "1px solid rgba(255,255,255,0.16)",
                    }}
                  >
                    <span>{g.shape}</span>
                    <span>{g.label}</span>
                    {passed && <span>✓</span>}
                  </span>
                );
              })}
            </div>

            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              <input
                type="text"
                value={fixText}
                onChange={(e) => {
                  setFixText(e.target.value);
                  if (fixFeedback && !fixFeedback.passed) setFixFeedback(null);
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    if (fixFeedback?.passed) handleAdvanceReview();
                    else handleCheckFix();
                  }
                }}
                placeholder={`Rewrite your spell with ${meta.shortLabel}...`}
                aria-label="Revised spell"
                style={{
                  flex: 1,
                  minWidth: 220,
                  padding: "11px 13px",
                  borderRadius: 10,
                  border: "1.5px solid rgba(255,255,255,0.22)",
                  background: "rgba(15, 23, 42, 0.85)",
                  color: "#F8FAFC",
                  fontSize: 14.5,
                }}
              />
              {!fixFeedback?.passed && (
                <button
                  type="button"
                  className="gg-btn gg-btn-primary"
                  onClick={handleCheckFix}
                >
                  Check Fix
                </button>
              )}
            </div>
          </div>

          {/* Duolingo-style bottom feedback drawer */}
          {fixFeedback && (
            <div
              role="status"
              aria-live="polite"
              style={{
                padding: "12px 15px",
                borderRadius: 12,
                background: fixFeedback.passed
                  ? "rgba(6, 78, 59, 0.55)"
                  : "rgba(127, 29, 29, 0.45)",
                border: fixFeedback.passed
                  ? "1.5px solid #34D399"
                  : "1.5px solid #FB923C",
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                gap: 12,
                flexWrap: "wrap",
              }}
            >
              <div style={{ display: "flex", flexDirection: "column", gap: 3, flex: 1 }}>
                <strong
                  style={{
                    color: fixFeedback.passed ? "#6EE7B7" : "#FDBA74",
                    fontSize: 14,
                  }}
                >
                  {fixFeedback.passed ? "✓ Fixed!" : "Not quite yet"}
                </strong>
                <span style={{ color: "#F8FAFC", fontSize: 13.5 }}>
                  {fixFeedback.feedback}
                </span>
              </div>
              {fixFeedback.passed ? (
                <button
                  type="button"
                  className="gg-btn gg-btn-primary"
                  onClick={handleAdvanceReview}
                >
                  {isLastItem
                    ? grade.passed
                      ? "Claim Passing Badge →"
                      : "Continue Review →"
                    : "Next Mistake →"}
                </button>
              ) : (
                <button
                  type="button"
                  className="gg-btn"
                  onClick={handleCheckFix}
                >
                  Try Fix Again
                </button>
              )}
            </div>
          )}
        </div>
      </div>
    );
  }

  return (
    <div
      className="gg-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="gg-victory-title"
    >
      <div
        className="gg-modal gg-modal-wide"
        style={{ maxHeight: "92vh", overflowY: "auto" }}
      >
        <div
          style={{
            textAlign: "center",
            display: "flex",
            flexDirection: "column",
            gap: 8,
          }}
        >
          <div
            style={{
              display: "inline-flex",
              alignItems: "center",
              justifyContent: "center",
              gap: 8,
              margin: "0 auto",
              padding: "6px 14px",
              borderRadius: 9999,
              background: grade.passed
                ? "rgba(251, 191, 36, 0.16)"
                : "rgba(245, 158, 11, 0.18)",
              border: grade.passed
                ? "1.5px solid #FBBF24"
                : "1.5px solid #F59E0B",
              color: grade.passed ? "#FEF08A" : "#FDE68A",
              fontSize: 13,
              fontWeight: 700,
              letterSpacing: "0.05em",
              textTransform: "uppercase",
            }}
          >
            <Trophy size={16} />
            {grade.passed
              ? grade.passedViaReview
                ? "Passed via Mistake Review!"
                : "Hydra Tamed & Passed!"
              : "Almost There — Quick Mistake Review Needed"}
          </div>

          <h2
            id="gg-victory-title"
            className="gg-modal-title"
            style={{ fontSize: 28 }}
          >
            {rank.title}
          </h2>
          <p
            className="gg-modal-subtitle"
            style={{ maxWidth: 560, margin: "0 auto" }}
          >
            {rank.blurb}
          </p>
        </div>

        {/* Honest AI Reminder */}
        <div
          style={{
            padding: "10px 14px",
            borderRadius: 10,
            background: "rgba(52, 211, 153, 0.10)",
            border: "1px solid rgba(52, 211, 153, 0.45)",
            color: "#D1FAE5",
            fontSize: 13.5,
            lineHeight: 1.45,
            textAlign: "center",
          }}
        >
          <strong>Remember:</strong> {HONEST_AI_REMINDER}
        </div>

        {/* Practice Badge Preview Card */}
        <section
          className="gg-badge-preview-card"
          aria-label="Four Habits Practice Badge Preview"
        >
          <div className="gg-badge-preview-crest">
            {avatarDataUrl ? (
              <img
                src={avatarDataUrl}
                alt="Your Wizard Portrait"
                className="gg-badge-preview-img"
              />
            ) : (
              <span className="gg-badge-preview-emoji" aria-hidden="true">
                {elMeta.emoji}
              </span>
            )}
          </div>
          <div className="gg-badge-preview-info">
            <div className="gg-badge-preview-meta">
              <span className="gg-badge-pill">
                {elMeta.emoji} {elMeta.label} Caster
              </span>
              <span className="gg-badge-pill">
                {avg}% Habits Practised
              </span>
              <span className="gg-badge-pill">
                {audienceMode === "work" ? "Work Examples" : "School Examples"}
              </span>
            </div>
            <p className="gg-badge-growth-text">{growthHighlight}</p>
          </div>
        </section>

        {/* Summary Stats */}
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(2, 1fr)",
            gap: 10,
          }}
        >
          <div
            className="gg-section-card"
            style={{ alignItems: "center", textAlign: "center" }}
          >
            <span
              style={{
                fontSize: 12,
                color: "var(--text-muted)",
                fontWeight: 700,
              }}
            >
              STRONG SPELLS
            </span>
            <span
              style={{
                fontFamily: "var(--font-mono)",
                fontSize: 22,
                fontWeight: 700,
                color: "var(--rune-verification)",
              }}
            >
              {criticalCasts}
            </span>
            <span style={{ fontSize: 12, color: "var(--text-secondary)" }}>
              of {Math.max(1, totalCasts)} spells cast
            </span>
          </div>

          <div
            className="gg-section-card"
            style={{ alignItems: "center", textAlign: "center" }}
          >
            <span
              style={{
                fontSize: 12,
                color: "var(--text-muted)",
                fontWeight: 700,
              }}
            >
              HABITS PRACTISED
            </span>
            <span
              style={{
                fontFamily: "var(--font-mono)",
                fontSize: 22,
                fontWeight: 700,
                color: "var(--rune-context)",
              }}
            >
              {avg}%
            </span>
            <span style={{ fontSize: 12, color: "var(--text-secondary)" }}>
              Only scored where asked
            </span>
          </div>
        </div>

        {/* Habits Practised Breakdown */}
        <section
          className="gg-section-card"
          aria-label="Habits Practised in This Run"
        >
          <h3 className="gg-section-title">
            <Sparkles size={17} color="#FBBF24" />
            Habits Practised in This Run
          </h3>
          {habitRows.map((row) => {
            const fixedInReview = resolvedReviewHabits.includes(row.key);
            const needsFix = row.pct < PASSING_HABIT_PCT && !fixedInReview;
            return (
              <div key={row.key} className="gg-habit-meter">
                <div className="gg-habit-meter-head">
                  <span
                    style={{ display: "inline-flex", alignItems: "center", gap: 7, flexWrap: "wrap" }}
                  >
                    {row.icon}
                    <span>{row.label}</span>
                    {fixedInReview && (
                      <span
                        style={{
                          fontSize: 10.5,
                          fontWeight: 800,
                          padding: "1px 6px",
                          borderRadius: 9999,
                          background: "rgba(52, 211, 153, 0.2)",
                          color: "#6EE7B7",
                          border: "1px solid rgba(52, 211, 153, 0.55)",
                        }}
                      >
                        ✓ Fixed in review
                      </span>
                    )}
                    {needsFix && (
                      <span
                        style={{
                          fontSize: 10.5,
                          fontWeight: 800,
                          padding: "1px 6px",
                          borderRadius: 9999,
                          background: "rgba(245, 158, 11, 0.22)",
                          color: "#FDE68A",
                          border: "1px solid rgba(245, 158, 11, 0.65)",
                        }}
                      >
                        Needs fix
                      </span>
                    )}
                  </span>
                  <span
                    style={{ fontFamily: "var(--font-mono)", color: row.color }}
                  >
                    {row.pct}%
                  </span>
                </div>
                <div className="gg-habit-bar-track">
                  <div
                    className="gg-habit-bar-fill"
                    style={{
                      width: `${Math.min(100, Math.max(4, row.pct))}%`,
                      background: row.color,
                    }}
                  />
                </div>
              </div>
            );
          })}
        </section>

        {/* Real-World Transfer Cheatsheet (In the Game vs At Work / School) */}
        <section
          className="gg-section-card"
          aria-label="In the Game versus At Work or School AI Cheatsheet"
          style={{ gap: 10 }}
        >
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 8,
              flexWrap: "wrap",
            }}
          >
            <h3 className="gg-section-title" style={{ margin: 0 }}>
              <Briefcase size={16} color="#34D399" aria-hidden="true" />
              Take It With You: In the Game &rarr; {audienceMode === "work" ? "At Work" : "At School"}
            </h3>
            <span
              style={{
                fontSize: 11.5,
                fontWeight: 700,
                color: "var(--text-muted)",
                letterSpacing: "0.03em",
              }}
            >
              Gemini &middot; Copilot &middot; ChatGPT &middot; Claude
            </span>
          </div>

          <div
            style={{
              display: "grid",
              gridTemplateColumns: "minmax(0, 1fr) minmax(0, 1.35fr)",
              gap: 8,
              fontSize: 11.5,
              fontWeight: 800,
              textTransform: "uppercase",
              letterSpacing: "0.04em",
              color: "var(--text-muted)",
              padding: "0 10px",
            }}
          >
            <span style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>
              <Gamepad2 size={13} color="#FBBF24" aria-hidden="true" />
              In the Game
            </span>
            <span style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>
              <Briefcase size={13} color="#34D399" aria-hidden="true" />
              {audienceMode === "work" ? "At Work" : "At School"}
            </span>
          </div>

          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            {cheatsheet.map((row) => (
              <div
                key={row.stage}
                style={{
                  display: "flex",
                  flexDirection: "column",
                  gap: 6,
                  padding: "9px 11px",
                  borderRadius: 8,
                  background: "rgba(15, 23, 42, 0.58)",
                  border: "1px solid rgba(255, 255, 255, 0.1)",
                  borderLeft: `3.5px solid ${row.accent}`,
                }}
              >
                <span
                  style={{
                    fontSize: 11.5,
                    fontWeight: 800,
                    color: row.accent,
                    letterSpacing: "0.03em",
                    textTransform: "uppercase",
                  }}
                >
                  {row.stage}
                </span>
                <div
                  style={{
                    display: "grid",
                    gridTemplateColumns: "minmax(0, 1fr) minmax(0, 1.35fr)",
                    gap: 10,
                    alignItems: "start",
                  }}
                >
                  <p
                    style={{
                      margin: 0,
                      fontSize: 12.5,
                      lineHeight: 1.4,
                      color: "#CBD5E1",
                    }}
                  >
                    {row.inGame}
                  </p>
                  <p
                    style={{
                      margin: 0,
                      fontSize: 12.5,
                      lineHeight: 1.4,
                      fontWeight: 600,
                      color: "#F8FAFC",
                    }}
                  >
                    {row.realWorld}
                  </p>
                </div>
              </div>
            ))}
          </div>
        </section>

        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 10,
            flexWrap: "wrap",
          }}
        >
          <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
              {!grade.passed && liveQueue.length > 0 && (
                <button
                  type="button"
                  className="gg-btn gg-btn-primary"
                  onClick={startMistakeReview}
                >
                  Fix My Mistakes ({liveQueue.length} quick{" "}
                  {liveQueue.length === 1 ? "fix" : "fixes"})
                </button>
              )}
              <button
                type="button"
                className="gg-btn gg-badge-download-btn"
                onClick={() => void handleDownloadBadge()}
                disabled={downloading || !grade.passed}
                title={
                  grade.passed
                    ? "Save your PNG Practice Badge"
                    : "Complete the quick mistake review to unlock your Passing Badge"
                }
                style={!grade.passed ? { opacity: 0.55, cursor: "not-allowed" } : undefined}
              >
                <Download size={16} aria-hidden="true" />
                <span>
                  {downloading
                    ? "Saving Badge..."
                    : "Download Practice Badge (PNG)"}
                </span>
              </button>
              {grade.passed && mistakes.some((m) => !m.resolved) && liveQueue.length > 0 && (
                <button
                  type="button"
                  className="gg-btn"
                  onClick={startMistakeReview}
                >
                  Review My Mistakes
                </button>
              )}
            </div>
            {!grade.passed && (
              <span style={{ fontSize: 12, color: "#FDE68A" }}>
                Complete the quick mistake review to unlock your Passing Badge
              </span>
            )}
          </div>

          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <button
              type="button"
              className="gg-btn"
              onClick={onContinueSandbox}
            >
              <SandboxIcon size={16} />
              Explore Sandbox
            </button>
            <button
              type="button"
              className="gg-btn gg-btn-primary"
              onClick={onPlayAgain}
            >
              <RotateCcw size={16} />
              Play Again
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
