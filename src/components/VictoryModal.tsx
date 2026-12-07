import { useCallback, useState } from "react";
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
import type { HabitKey } from "../../shared/types";
import type { PlayerElement, SpiritAnimal } from "../hooks/useSettings";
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
  spiritAnimal?: SpiritAnimal;
  avatarDataUrl?: string | null;
  castHistory?: ZoneReviewCastEntry[];
}

const ELEMENT_META: Record<
  PlayerElement,
  { emoji: string; label: string; color: string }
> = {
  fire: { emoji: "🔥", label: "Fire", color: "#F59E0B" },
  thunder: { emoji: "⚡", label: "Thunder", color: "#C084FC" },
  water: { emoji: "💧", label: "Water", color: "#38BDF8" },
  rock: { emoji: "🪨", label: "Rock", color: "#D6D3D1" },
};

const ANIMAL_META: Record<SpiritAnimal, { emoji: string; label: string }> = {
  owl: { emoji: "🦉", label: "Owl" },
  fox: { emoji: "🦊", label: "Fox" },
  wolf: { emoji: "🐺", label: "Wolf" },
  dragon: { emoji: "🐉", label: "Dragon" },
  cat: { emoji: "🐱", label: "Cat" },
};

const REAL_WORLD_CHEATSHEET = [
  {
    stage: "Stage 1 · ◆ Goal & Context",
    accent: "#FBBF24",
    inGame: '"Fire bolt the real dummy, check it first."',
    realWorld:
      '"Summarize Q3 sales from this PDF in 3 bullets. Quote exact page numbers."',
  },
  {
    stage: "Stage 2 · ● Role Delegation",
    accent: "#38BDF8",
    inGame: "Scout spots → Ward shields → Critic checks.",
    realWorld:
      '"Step 1: Extract facts. Step 2: Flag risks. Step 3: Draft the client reply."',
  },
  {
    stage: "Stage 3 · ⬡ Safety Guardrails",
    accent: "#F472B6",
    inGame: '"Strike only top imp. Avoid the Crystal Lantern."',
    realWorld:
      '"Edit this email for clarity. Do not change prices, dates, or policy terms."',
  },
  {
    stage: "Stage 4 · ▲ Verification",
    accent: "#34D399",
    inGame: '"Check ground shadows. Strike only the real Hydra head."',
    realWorld:
      '"Cite the exact source for each claim. Mark any guess as [UNVERIFIED]."',
  },
] as const;

function getRank(
  avg: number,
  criticalCasts: number
): { title: string; blurb: string } {
  if (avg >= 85 || criticalCasts >= 6) {
    return {
      title: "Grand Archmage of Clarity",
      blurb:
        "Clear goals, grounded context, firm guardrails, and sharp checks—you mastered all four AI habits.",
    };
  }
  if (avg >= 65) {
    return {
      title: "Keeper of the Starlight Grimoire",
      blurb:
        "You led your Familiar team, tamed the Hydra, and turned vague spells into clear instructions.",
    };
  }
  return {
    title: "Brave Apprentice Spellcrafter",
    blurb:
      "You tamed the Hydra through steady practice. Keep using all four habits in every AI chat.",
  };
}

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
  criticalCasts: number
): string {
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
      return `Growth: Your prompts rose from ${eRounded}/4 clear habits early on to ${lRounded}/4 in the final battles.`;
    }
    if (lateAvg >= 3.2) {
      return `Growth: You stayed sharp at ${lRounded}/4 clear habits all the way through the Hydra.`;
    }
  }
  if (criticalCasts >= 3) {
    return `Growth: You landed ${criticalCasts} Critical Clarity casts with ${avg}% overall mastery.`;
  }
  return `Growth: You tamed the Hydra with ${avg}% 4-Habit Mastery and synced your Familiar team.`;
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
  level,
  totalXp,
  criticalCasts,
  totalCasts,
  habits,
  playerElement = "fire",
  spiritAnimal = "owl",
  avatarDataUrl = null,
  castHistory,
}: VictoryModalProps) {
  const [downloading, setDownloading] = useState(false);

  const avg = Math.round(
    (habits.clear_goal +
      habits.context_pointing +
      habits.constraints_guardrails +
      habits.verification) /
      4
  );
  const rank = getRank(avg, criticalCasts);
  const elMeta = ELEMENT_META[playerElement];
  const animalMeta = ANIMAL_META[spiritAnimal];
  const growthHighlight = computeGrowthHighlight(
    castHistory,
    avg,
    criticalCasts
  );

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
      ctx.fillText("✦  SPELLWEAVER  ·  AI MASTERY BADGE  ✦", 52, 64);

      // Circular Wizard Avatar or Spirit Animal Crest (left column)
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
          ctx.fillText(animalMeta.emoji, cx, cy + 4);
        }
      } else {
        ctx.font = "72px sans-serif";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(animalMeta.emoji, cx, cy + 4);
      }
      ctx.restore();

      // Gold portrait ring
      ctx.strokeStyle = "#FBBF24";
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(cx, cy, r + 2, 0, Math.PI * 2);
      ctx.stroke();

      // Element + Spirit Animal pill under avatar
      ctx.textAlign = "center";
      ctx.textBaseline = "alphabetic";
      ctx.fillStyle = "#E2E8F0";
      ctx.font = "700 15px Inter, sans-serif";
      ctx.fillText(
        `${elMeta.emoji} ${elMeta.label}  ·  ${animalMeta.emoji} ${animalMeta.label}`,
        cx,
        322
      );

      ctx.fillStyle = "#CBD5E1";
      ctx.font = "600 13px monospace";
      ctx.fillText(
        `Lv.${level} · ${totalXp} XP · ${criticalCasts} Crits`,
        cx,
        348
      );

      // Right column: Rank Title + 4-Habit Mastery Bars
      ctx.textAlign = "left";
      ctx.fillStyle = "#FEF08A";
      ctx.font = "700 30px Georgia, serif";
      ctx.fillText(rank.title, 300, 122);

      ctx.fillStyle = "#CBD5E1";
      ctx.font = "600 14px Inter, sans-serif";
      ctx.fillText(
        `Overall 4-Habit Mastery: ${avg}%  (${Math.max(1, totalCasts)} Spells Cast)`,
        300,
        152
      );

      const bars = [
        { label: "◆ GOAL — Clear Intent", pct: Math.round(habits.clear_goal), color: "#FBBF24" },
        { label: "● CONTEXT — Grounded Clues", pct: Math.round(habits.context_pointing), color: "#38BDF8" },
        { label: "⬡ RULES — Guardrails", pct: Math.round(habits.constraints_guardrails), color: "#F472B6" },
        { label: "▲ CHECK — Verification", pct: Math.round(habits.verification), color: "#34D399" },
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
    animalMeta,
    elMeta,
    level,
    totalXp,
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
      key: "clear_goal",
      label: "◆ GOAL — Clear Action & Intent",
      pct: Math.round(habits.clear_goal),
      color: "#FBBF24",
      icon: <Target size={16} color="#FBBF24" />,
    },
    {
      key: "context_pointing",
      label: "● CONTEXT — Grounded Scene Clues",
      pct: Math.round(habits.context_pointing),
      color: "#38BDF8",
      icon: <Compass size={16} color="#38BDF8" />,
    },
    {
      key: "constraints_guardrails",
      label: "⬡ RULES — Constraints & Guardrails",
      pct: Math.round(habits.constraints_guardrails),
      color: "#F472B6",
      icon: <Shield size={16} color="#F472B6" />,
    },
    {
      key: "verification",
      label: "▲ CHECK — Verification & Fact-Checking",
      pct: Math.round(habits.verification),
      color: "#34D399",
      icon: <CheckCircle2 size={16} color="#34D399" />,
    },
  ];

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
              background: "rgba(251, 191, 36, 0.16)",
              border: "1.5px solid #FBBF24",
              color: "#FEF08A",
              fontSize: 13,
              fontWeight: 700,
              letterSpacing: "0.05em",
              textTransform: "uppercase",
            }}
          >
            <Trophy size={16} />
            Hydra Tamed &amp; Fact-Checked!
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

        {/* Mastery Badge Preview Card */}
        <section
          className="gg-badge-preview-card"
          aria-label="Wizard Mastery Badge Preview"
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
                {animalMeta.emoji}
              </span>
            )}
          </div>
          <div className="gg-badge-preview-info">
            <div className="gg-badge-preview-meta">
              <span className="gg-badge-pill">
                {elMeta.emoji} {elMeta.label} Mage
              </span>
              <span className="gg-badge-pill">
                {animalMeta.emoji} {animalMeta.label} Council
              </span>
              <span className="gg-badge-pill">
                Lv.{level} &middot; {avg}% Mastery
              </span>
            </div>
            <p className="gg-badge-growth-text">{growthHighlight}</p>
          </div>
        </section>

        {/* Summary Stats */}
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(3, 1fr)",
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
              WIZARD RANK
            </span>
            <span
              style={{
                fontFamily: "var(--font-mono)",
                fontSize: 22,
                fontWeight: 700,
                color: "var(--rune-goal-glow)",
              }}
            >
              Lv.{level}
            </span>
            <span style={{ fontSize: 12, color: "var(--text-secondary)" }}>
              {totalXp} Mastery XP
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
              CRITICAL CLARITY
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
              HABIT MASTERY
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
              4-Habit Average
            </span>
          </div>
        </div>

        {/* 4-Habit Mastery Breakdown */}
        <section
          className="gg-section-card"
          aria-label="4-Habit Mastery Breakdown"
        >
          <h3 className="gg-section-title">
            <Sparkles size={17} color="#FBBF24" />
            4-Habit Mastery Summary
          </h3>
          {habitRows.map((row) => (
            <div key={row.key} className="gg-habit-meter">
              <div className="gg-habit-meter-head">
                <span
                  style={{ display: "inline-flex", alignItems: "center", gap: 7 }}
                >
                  {row.icon}
                  <span>{row.label}</span>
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
          ))}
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
              Take It With You: In the Game &rarr; At Work / School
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
              At Work / School
            </span>
          </div>

          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            {REAL_WORLD_CHEATSHEET.map((row) => (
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
          <button
            type="button"
            className="gg-btn gg-badge-download-btn"
            onClick={() => void handleDownloadBadge()}
            disabled={downloading}
          >
            <Download size={16} aria-hidden="true" />
            <span>
              {downloading
                ? "Forging Badge..."
                : "Download My Wizard Badge (PNG)"}
            </span>
          </button>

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
