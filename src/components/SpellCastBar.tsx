import type { RefObject } from "react";
import {
  Mic,
  MicOff,
  Send,
  Target,
  Compass,
  Shield,
  CheckCircle2,
  Sparkles,
  Loader2,
  Keyboard,
  Play,
  AlertTriangle,
  Crosshair,
} from "lucide-react";
import { humanizeLabel } from "../../shared/promptEvaluator.js";
import type {
  EncounterContext,
  FamiliarId,
  HabitKey,
  HighlightSpan,
} from "../../shared/types";
import type {
  BattleHudState,
  BattleSlotId,
  FamiliarHudState,
  ZoneId,
} from "../game/types";
import type { ListeningMode, LocalAnalysis } from "../hooks/useVoiceCaster";

export interface SpellCastBarProps {
  inputRef: RefObject<HTMLInputElement | null>;
  transcript: string;
  onTranscriptChange: (val: string) => void;
  zoneId: ZoneId;
  isListening: boolean;
  isMicHot: boolean;
  listeningMode: ListeningMode;
  focusBudgetPct: number;
  isTypingFocused: boolean;
  onTypingFocusChange: (focused: boolean) => void;
  isSubmitting: boolean;
  speechSupported: boolean;
  micStatusMessage: string | null;
  localAnalysis: LocalAnalysis;
  shakingHabits: HabitKey[];
  encounter: EncounterContext;
  familiars: FamiliarHudState[];
  battle?: BattleHudState | null;
  showQuickCastChips: boolean;
  classroomSilentMode: boolean;
  onToggleMic: () => void;
  onFocusType: () => void;
  onOpenShrine: () => void;
  onSelectBattleSlot?: (slot: BattleSlotId | null) => void;
  onTriggerTestRun?: () => void;
  onAppendChip: (fragment: string) => void;
  onSubmit: () => void;
}

const SLOT_LABELS: Record<BattleSlotId, string> = {
  top: "Top",
  middle: "Middle",
  bottom: "Bottom",
  front: "Front",
  back: "Back",
};

const RUNE_SPEC: Array<{
  key: HabitKey;
  shape: string;
  label: string;
  shortTip: string;
  color: string;
  className: string;
  renderIcon: () => React.ReactNode;
}> = [
  {
    key: "clear_goal",
    shape: "◆",
    label: "GOAL",
    shortTip: "Goal",
    color: "#E5A935",
    className: "rune-goal",
    renderIcon: () => <Target size={13} aria-hidden="true" />,
  },
  {
    key: "context_pointing",
    shape: "●",
    label: "CONTEXT",
    shortTip: "Context",
    color: "#4BA3D9",
    className: "rune-context",
    renderIcon: () => <Compass size={13} aria-hidden="true" />,
  },
  {
    key: "constraints_guardrails",
    shape: "⬡",
    label: "RULES",
    shortTip: "Rules",
    color: "#D96B8A",
    className: "rune-constraints",
    renderIcon: () => <Shield size={13} aria-hidden="true" />,
  },
  {
    key: "verification",
    shape: "▲",
    label: "CHECK",
    shortTip: "Check",
    color: "#3BB27A",
    className: "rune-verification",
    renderIcon: () => <CheckCircle2 size={13} aria-hidden="true" />,
  },
];

const CARD_ACCENTS = [
  { shape: "◆", color: "#E5A935", bg: "rgba(229, 169, 53, 0.12)", border: "rgba(229, 169, 53, 0.45)" },
  { shape: "●", color: "#4BA3D9", bg: "rgba(75, 163, 217, 0.12)", border: "rgba(75, 163, 217, 0.45)" },
  { shape: "▲", color: "#3BB27A", bg: "rgba(59, 178, 122, 0.12)", border: "rgba(59, 178, 122, 0.45)" },
];

const FAMILIAR_BADGE_META: Record<
  FamiliarId,
  { shape: string; color: string; short: string }
> = {
  scout_sprite: { shape: "●", color: "#38BDF8", short: "Scout" },
  ward_golem: { shape: "⬡", color: "#F472B6", short: "Ward" },
  critic_wisp: { shape: "▲", color: "#34D399", short: "Critic" },
};

function habitToHighlightClass(habit: HabitKey): string {
  switch (habit) {
    case "clear_goal":
      return "gg-hl gg-hl-goal";
    case "context_pointing":
      return "gg-hl gg-hl-context";
    case "constraints_guardrails":
      return "gg-hl gg-hl-constraints";
    case "verification":
      return "gg-hl gg-hl-verification";
  }
}

function renderHighlightedTranscript(text: string, spans: HighlightSpan[]) {
  if (!text) return null;
  if (!spans.length) return <span>{text}</span>;

  const sorted = [...spans].sort((a, b) => a.start - b.start);
  const parts: React.ReactNode[] = [];
  let cursor = 0;

  for (let i = 0; i < sorted.length; i++) {
    const s = sorted[i];
    if (s.start < cursor || s.start >= text.length) continue;
    if (s.start > cursor) {
      parts.push(<span key={`t-${i}`}>{text.slice(cursor, s.start)}</span>);
    }
    const end = Math.min(text.length, s.end);
    parts.push(
      <mark key={`h-${i}`} className={habitToHighlightClass(s.habit)}>
        {text.slice(s.start, end)}
      </mark>
    );
    cursor = end;
  }

  if (cursor < text.length) {
    parts.push(<span key="tail">{text.slice(cursor)}</span>);
  }

  return parts;
}

function trimWords(text: string, maxWords: number): string {
  const words = humanizeLabel(text).split(/\s+/).filter(Boolean);
  return words.slice(0, maxWords).join(" ");
}

function getShortEnemyName(encounter: EncounterContext): string {
  const raw = (encounter.targetName || "").toLowerCase();
  if (raw.includes("hydra")) return "Hydra";
  if (raw.includes("decoy") || raw.includes("illusion") || raw.includes("mirage")) {
    return "Decoy";
  }
  if (raw.includes("dummy") || raw.includes("target") || raw.includes("spark")) {
    return "Dummy";
  }
  if (raw.includes("imp") || raw.includes("wraith") || raw.includes("glitch")) {
    return "Imp";
  }
  return "Imp";
}

function getQuickChipsForEncounter(encounter: EncounterContext) {
  const enemy = getShortEnemyName(encounter);
  const weakSpot = trimWords(encounter.targetWeakSpot || "glowing core", 3);
  const hazard = trimWords(encounter.hazards?.[0] || "lanterns", 2);

  return [
    {
      habit: "clear_goal" as HabitKey,
      chipClass: "chip-goal",
      shape: "◆",
      text: humanizeLabel(`Cast bolt at ${enemy}`),
    },
    {
      habit: "context_pointing" as HabitKey,
      chipClass: "chip-context",
      shape: "●",
      text: humanizeLabel(`at ${weakSpot}`),
    },
    {
      habit: "constraints_guardrails" as HabitKey,
      chipClass: "chip-constraints",
      shape: "⬡",
      text: humanizeLabel(`avoid ${hazard}`),
    },
    {
      habit: "verification" as HabitKey,
      chipClass: "chip-verification",
      shape: "▲",
      text: humanizeLabel(
        enemy === "Decoy" ? "verify Decoy" : enemy === "Hydra" ? "verify Hydra" : "check which is real"
      ),
    },
  ];
}

export function SpellCastBar({
  inputRef,
  transcript,
  onTranscriptChange,
  zoneId: _zoneId,
  isListening,
  isMicHot,
  listeningMode,
  focusBudgetPct,
  isTypingFocused,
  onTypingFocusChange,
  isSubmitting,
  speechSupported,
  micStatusMessage,
  localAnalysis,
  shakingHabits,
  encounter,
  familiars,
  battle,
  showQuickCastChips,
  classroomSilentMode,
  onToggleMic,
  onFocusType,
  onOpenShrine,
  onSelectBattleSlot,
  onTriggerTestRun,
  onAppendChip,
  onSubmit,
}: SpellCastBarProps) {
  const isBattleActive = Boolean(battle?.active);
  const isExpanded =
    isBattleActive ||
    isListening ||
    isTypingFocused ||
    transcript.trim().length > 0;

  const quickChips = getQuickChipsForEncounter(encounter);
  const litCount = RUNE_SPEC.filter(
    (r) => localAnalysis.habits[r.key]?.passed
  ).length;

  const normalizedFocusPct = Math.max(
    0,
    Math.min(
      100,
      focusBudgetPct <= 1 ? Math.round(focusBudgetPct * 100) : Math.round(focusBudgetPct)
    )
  );

  // ============================================================================
  // Slay-the-Spire Minimalist Tactical Command Dock (2 crisp rows, ~120px tall)
  // ============================================================================
  if (isBattleActive && battle) {
    const isPlayerCommand = battle.phase === "PLAYER_COMMAND";
    const isResolving = !isPlayerCommand;
    const aliveTargets = battle.targets.filter((t) => !t.defeated);
    const activeSlotLabel = battle.selectedSlot
      ? SLOT_LABELS[battle.selectedSlot] ?? battle.selectedSlot
      : null;

    const handleCycleTarget = () => {
      if (isResolving || !onSelectBattleSlot || aliveTargets.length === 0) return;
      const idx = aliveTargets.findIndex((t) => t.slot === battle.selectedSlot);
      const next = aliveTargets[(idx + 1) % aliveTargets.length];
      onSelectBattleSlot(next.slot);
    };

    const handleQuickCardClick = (cardText: string) => {
      if (isResolving) return;
      onTranscriptChange(cardText);
      onFocusType();
    };

    const quickCards = battle.starterChips.slice(0, 3);

    return (
      <section
        className={`gg-cast-bar ${isListening ? "is-listening" : ""} ${
          isTypingFocused ? "is-typing" : ""
        }`}
        aria-label="Tactical Spell Command Dock"
        style={{
          padding: "10px 14px",
          gap: 8,
          background: "rgba(18, 28, 22, 0.88)",
          opacity: isResolving ? 0.56 : 1,
          transition: "opacity 180ms ease, border-color 150ms ease, box-shadow 150ms ease",
          borderColor: battle.resonanceReady
            ? "#F5C542"
            : isPlayerCommand
              ? "rgba(200, 162, 82, 0.72)"
              : "var(--hud-border)",
          boxShadow: battle.resonanceReady
            ? "0 0 20px rgba(245, 197, 66, 0.30), var(--shadow-hud)"
            : "0 10px 28px rgba(10, 16, 12, 0.48)",
        }}
      >
        {/* Row 1: Quick Spell Cards (+ Glowing Emerald Test Swarm button in Stage 3) */}
        {(quickCards.length > 0 || battle.canTestRun) && (
          <div
            style={{
              display: "flex",
              alignItems: "stretch",
              gap: 8,
              pointerEvents: isResolving ? "none" : "auto",
            }}
          >
            {quickCards.map((card, idx) => {
              const accent = CARD_ACCENTS[idx % CARD_ACCENTS.length];
              const isSelectedCard = transcript.trim() === card.trim();
              return (
                <button
                  key={`${idx}-${card}`}
                  type="button"
                  disabled={isResolving}
                  onClick={() => handleQuickCardClick(card)}
                  title="Click to load spell — then press Cast or tweak"
                  style={{
                    flex: 1,
                    minWidth: 0,
                    display: "flex",
                    alignItems: "center",
                    gap: 7,
                    padding: "5px 9px",
                    borderRadius: "var(--radius-sm)",
                    background: isSelectedCard ? accent.bg : "rgba(26, 39, 30, 0.85)",
                    border: `1px solid ${isSelectedCard ? accent.color : accent.border}`,
                    borderTop: `2.5px solid ${accent.color}`,
                    color: "var(--text-primary)",
                    fontSize: 12,
                    fontWeight: 600,
                    lineHeight: 1.25,
                    textAlign: "left",
                    whiteSpace: "normal",
                    cursor: isResolving ? "default" : "pointer",
                    boxShadow: isSelectedCard
                      ? `0 0 10px ${accent.border}`
                      : "0 2px 6px rgba(0, 0, 0, 0.25)",
                    transition: "background 120ms ease, border-color 120ms ease, transform 120ms ease",
                  }}
                >
                  <span
                    aria-hidden="true"
                    style={{
                      color: accent.color,
                      fontSize: 12,
                      flexShrink: 0,
                    }}
                  >
                    {accent.shape}
                  </span>
                  <span
                    style={{
                      whiteSpace: "normal",
                      overflowWrap: "break-word",
                      lineHeight: 1.25,
                    }}
                  >
                    {card}
                  </span>
                </button>
              );
            })}

            {battle.canTestRun && (
              <button
                type="button"
                disabled={isResolving || battle.testRunActive}
                onClick={() => onTriggerTestRun?.()}
                title="Test your Protection Ring & Familiar Swarm against a wave"
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  justifyContent: "center",
                  gap: 6,
                  padding: "0 14px",
                  borderRadius: "var(--radius-sm)",
                  background:
                    "linear-gradient(135deg, rgba(59, 178, 122, 0.34), rgba(16, 185, 129, 0.22))",
                  border: "1.5px solid #34D399",
                  color: "#D1FAE5",
                  fontSize: 12.5,
                  fontWeight: 800,
                  whiteSpace: "nowrap",
                  flexShrink: 0,
                  cursor: isResolving || battle.testRunActive ? "not-allowed" : "pointer",
                  opacity: isResolving || battle.testRunActive ? 0.55 : 1,
                  boxShadow: "0 0 14px rgba(52, 211, 153, 0.35)",
                }}
              >
                <Play size={13} fill="currentColor" aria-hidden="true" />
                <span>{battle.testRunActive ? "Testing..." : "Test Swarm"}</span>
              </button>
            )}
          </div>
        )}

        {/* Row 2: Single Cast Row (Mic + Input + 4 Habit Gems + Target Pill + Safe Ring + Golden Cast) */}
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: 8,
            pointerEvents: isResolving ? "none" : "auto",
          }}
        >
          <button
            type="button"
            className={`gg-mic-btn ${isListening ? "is-listening" : ""} ${
              isMicHot ? "is-hot" : ""
            }`}
            style={{ width: 38, height: 38, minWidth: 38, flexShrink: 0 }}
            onClick={onToggleMic}
            disabled={isResolving}
            aria-pressed={isListening}
            aria-label={isListening ? "Stop and cast spell" : "Speak spell"}
            title={
              speechSupported
                ? "Tap or Hold [SPACE] to speak"
                : "Voice unavailable — type your spell"
            }
          >
            {speechSupported ? <Mic size={18} /> : <MicOff size={16} />}
          </button>

          <input
            ref={inputRef}
            type="text"
            className="gg-cast-input"
            style={{ flex: 1, minWidth: 0, height: 38 }}
            value={transcript}
            disabled={isResolving}
            onChange={(e) => onTranscriptChange(e.target.value)}
            onFocus={() => onTypingFocusChange(true)}
            onBlur={() => onTypingFocusChange(false)}
            placeholder={
              isResolving
                ? "Resolving turn..."
                : isListening
                  ? isMicHot
                    ? "Listening... speak your spell"
                    : "Warming mic..."
                  : classroomSilentMode
                    ? "Type your spell..."
                    : "Speak [Space] or type your spell..."
            }
            aria-label="Tactical spell incantation input"
            autoComplete="off"
          />

          {/* 4 Compact Habit Gem Indicators (light up live as you type) */}
          <div
            role="list"
            aria-label="4 AI Habit Gems"
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 4,
              flexShrink: 0,
            }}
          >
            {RUNE_SPEC.map((rune) => {
              const passed = Boolean(localAnalysis.habits[rune.key]?.passed);
              const required = encounter.requiredHabits.includes(rune.key);
              const shaking = shakingHabits.includes(rune.key);
              return (
                <span
                  key={rune.key}
                  role="listitem"
                  title={rune.shortTip}
                  className={shaking ? "is-shaking" : undefined}
                  style={{
                    width: 24,
                    height: 24,
                    borderRadius: "50%",
                    display: "inline-flex",
                    alignItems: "center",
                    justifyContent: "center",
                    fontSize: 12,
                    fontWeight: 800,
                    background: passed ? rune.color : "rgba(20, 30, 22, 0.82)",
                    color: passed ? "#0F172A" : rune.color,
                    border: passed
                      ? `1.5px solid ${rune.color}`
                      : required
                        ? "1.5px solid rgba(245, 197, 66, 0.78)"
                        : "1px solid rgba(255, 255, 255, 0.16)",
                    boxShadow: passed
                      ? `0 0 10px ${rune.color}99`
                      : required
                        ? "0 0 6px rgba(245, 197, 66, 0.30)"
                        : "none",
                    opacity: passed ? 1 : required ? 0.92 : 0.45,
                    transition: "all 140ms ease",
                  }}
                >
                  {rune.shape}
                </span>
              );
            })}
          </div>

          {/* Active Target Micro-Pill (click any foe on screen, or click pill to cycle) */}
          <button
            type="button"
            disabled={isResolving || aliveTargets.length === 0}
            onClick={handleCycleTarget}
            title="Active target — click any foe on screen or click here to cycle"
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 4,
              height: 30,
              padding: "0 9px",
              borderRadius: "var(--radius-pill)",
              background: activeSlotLabel
                ? "rgba(229, 169, 53, 0.18)"
                : "rgba(20, 30, 22, 0.75)",
              border: activeSlotLabel
                ? "1px solid rgba(245, 197, 66, 0.75)"
                : "1px solid var(--hud-border)",
              color: activeSlotLabel ? "#FEF3C7" : "var(--text-secondary)",
              fontSize: 11.5,
              fontWeight: 700,
              whiteSpace: "nowrap",
              flexShrink: 0,
              cursor: isResolving || aliveTargets.length === 0 ? "default" : "pointer",
            }}
          >
            <Crosshair size={12} aria-hidden="true" />
            <span>{activeSlotLabel ?? "Aim"}</span>
          </button>

          {/* Safe Ring Micro-Icon (shown only when active) */}
          {battle.ringActive && (
            <span
              title={
                battle.ringSafe
                  ? `Safe Protection Ring: ${battle.ringTurns} turn(s) left`
                  : `Unsafe Ring: ${battle.ringTurns} turn(s) left`
              }
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: 4,
                height: 30,
                padding: "0 8px",
                borderRadius: "var(--radius-pill)",
                fontFamily: "var(--font-mono)",
                fontSize: 11.5,
                fontWeight: 800,
                background: battle.ringSafe
                  ? "rgba(59, 178, 122, 0.22)"
                  : "rgba(217, 107, 138, 0.24)",
                border: battle.ringSafe
                  ? "1px solid #3BB27A"
                  : "1px solid #D96B8A",
                color: battle.ringSafe ? "#B9F0D3" : "#FAD0DC",
                whiteSpace: "nowrap",
                flexShrink: 0,
              }}
            >
              {battle.ringSafe ? (
                <Shield size={12} aria-hidden="true" />
              ) : (
                <AlertTriangle size={12} aria-hidden="true" />
              )}
              <span>{battle.ringTurns}</span>
            </span>
          )}

          {/* Golden Cast Button */}
          <button
            type="button"
            className="gg-cast-submit-btn"
            onClick={onSubmit}
            disabled={isResolving || isSubmitting || !transcript.trim()}
            style={{
              height: 38,
              padding: "0 16px",
              flexShrink: 0,
              background:
                !isResolving && transcript.trim()
                  ? "linear-gradient(135deg, #E5A935, #C8841D)"
                  : undefined,
              color: !isResolving && transcript.trim() ? "#1C1917" : undefined,
              borderColor:
                !isResolving && transcript.trim() ? "#FBE6A2" : undefined,
              fontWeight: 800,
            }}
          >
            {isSubmitting ? <Loader2 size={15} className="gg-spin" /> : <Send size={15} />}
            <span>Cast</span>
          </button>
        </div>
      </section>
    );
  }

  // Compact Idle Mode (default across all 4 zones when not actively casting)
  if (!isExpanded) {
    return (
      <section
        className="gg-cast-compact"
        aria-label="Compact Spell Bar"
        onClick={(e) => {
          if (e.target === e.currentTarget) {
            onFocusType();
          }
        }}
      >
        <button
          type="button"
          className="gg-compact-mic-btn"
          onClick={onToggleMic}
          title={
            speechSupported
              ? "Tap or Hold SPACE to speak a spell"
              : "Press ENTER to type a spell"
          }
        >
          {speechSupported ? <Mic size={16} aria-hidden="true" /> : <MicOff size={16} aria-hidden="true" />}
          <span>Tap/Hold</span>
          <kbd className="gg-kbd">SPACE</kbd>
        </button>

        {/* 4 Mini Rune Gems */}
        <div
          className="gg-mini-runes"
          aria-label="4 Habit Runes"
          onClick={onFocusType}
          style={{ cursor: "pointer" }}
        >
          {RUNE_SPEC.map((rune) => {
            const passed = Boolean(localAnalysis.habits[rune.key]?.passed);
            const required = encounter.requiredHabits.includes(rune.key);
            return (
              <span
                key={rune.key}
                className={`gg-mini-rune ${rune.className} ${passed ? "is-lit" : ""} ${
                  required ? "is-required" : ""
                }`}
                title={rune.label}
              >
                {rune.shape}
              </span>
            );
          })}
        </div>

        {/* Inline Clickable Familiar Mini-Badges */}
        {familiars.length > 0 && (
          <div className="gg-mini-familiars" aria-label="Helper Squad">
            {familiars.map((fam) => {
              const meta = FAMILIAR_BADGE_META[fam.id];
              const isMisbehaving = fam.state === "MISBEHAVING";
              return (
                <button
                  key={fam.id}
                  type="button"
                  className={`gg-mini-fam-btn ${!fam.unlocked ? "is-locked" : ""} ${
                    isMisbehaving ? "is-misbehaving" : ""
                  }`}
                  onClick={onOpenShrine}
                  title={`${fam.name}: ${fam.unlocked ? fam.statusText : "Locked"} (Click for Shrine)`}
                  style={{ borderColor: isMisbehaving ? "#E879F9" : `${meta.color}66` }}
                >
                  <span style={{ color: meta.color }}>{meta.shape}</span>
                  <span>{meta.short}</span>
                </button>
              );
            })}
          </div>
        )}

        <button
          type="button"
          className="gg-compact-type-btn"
          onClick={onFocusType}
          title="Press ENTER to type a spell"
        >
          <Keyboard size={15} aria-hidden="true" />
          <kbd className="gg-kbd">ENTER</kbd>
        </button>

        {/* Keep hidden focusable input mounted so Enter/focusTextInput works seamlessly */}
        <input
          ref={inputRef}
          type="text"
          className="gg-sr-input"
          value={transcript}
          onChange={(e) => onTranscriptChange(e.target.value)}
          onFocus={() => onTypingFocusChange(true)}
          onBlur={() => onTypingFocusChange(false)}
          aria-label="Spell incantation input"
          tabIndex={-1}
        />
      </section>
    );
  }

  // Expanded Learn / Active-Cast Mode
  const modeHint = isListening
    ? listeningMode === "toggle"
      ? "Tap SPACE to Cast"
      : "Release SPACE to Cast"
    : null;

  return (
    <section
      className={`gg-cast-bar ${isListening ? "is-listening" : ""} ${
        isTypingFocused ? "is-typing" : ""
      }`}
      aria-label="Spell Cast Bar"
    >
      {/* Thin Arcane Focus Time Bar */}
      <div
        className="gg-focus-budget-track"
        title={`Focus Time: ${normalizedFocusPct}%`}
        aria-hidden="true"
      >
        <div
          className={`gg-focus-budget-fill ${normalizedFocusPct < 25 ? "is-low" : ""}`}
          style={{ width: `${normalizedFocusPct}%` }}
        />
      </div>

      {/* Row 1: 4-Rune Pills + Live Hot-Mic Pulse & Word Count */}
      <div className="gg-rune-row">
        <div className="gg-rune-pills" role="list" aria-label="4 AI Habit Runes">
          {RUNE_SPEC.map((rune) => {
            const passed = Boolean(localAnalysis.habits[rune.key]?.passed);
            const required = encounter.requiredHabits.includes(rune.key);
            const shaking = shakingHabits.includes(rune.key);
            return (
              <div
                key={rune.key}
                role="listitem"
                className={`gg-rune-pill ${rune.className} ${
                  passed ? "is-lit" : ""
                } ${required ? "is-required" : ""} ${
                  shaking ? "is-shaking" : ""
                }`}
                title={`${rune.label}${required ? " (Required)" : ""}`}
              >
                <span className="gg-rune-shape" aria-hidden="true">
                  {rune.shape}
                </span>
                {rune.renderIcon()}
                <span>{rune.label}</span>
              </div>
            );
          })}
        </div>

        <div className="gg-rune-meta">
          {isListening && (
            <span className={`gg-hot-mic-pill ${isMicHot ? "is-hot" : ""}`}>
              <span className="gg-hot-dot" aria-hidden="true" />
              <span>{isMicHot ? "SPEAK NOW" : "Warming..."}</span>
              {modeHint && <span className="gg-mode-hint">· {modeHint}</span>}
            </span>
          )}
          {!isListening && litCount >= 3 && (
            <span className="gg-surge-pill">
              <Sparkles size={13} aria-hidden="true" />
              <span>Crit Ready</span>
            </span>
          )}
          <span
            className={`gg-word-count ${localAnalysis.wordyDrain ? "is-wordy" : ""}`}
            title="Over 35 words costs +8 MP"
          >
            {localAnalysis.wordCount}w{localAnalysis.wordyDrain ? " +8MP" : ""}
          </span>
        </div>
      </div>

      {/* Row 2: Mic Button + Live Highlight Preview & Input + Cast Button */}
      <div className="gg-cast-input-row">
        <button
          type="button"
          className={`gg-mic-btn ${isListening ? "is-listening" : ""} ${
            isMicHot ? "is-hot" : ""
          }`}
          onClick={onToggleMic}
          aria-pressed={isListening}
          aria-label={isListening ? "Stop and cast spell" : "Speak spell"}
          title={
            speechSupported
              ? "Tap or Hold SPACE to speak"
              : "Voice unavailable — press ENTER to type"
          }
        >
          {speechSupported ? <Mic size={20} /> : <MicOff size={18} />}
        </button>

        <div className="gg-cast-field-wrap">
          {transcript.trim().length > 0 && (
            <div className="gg-live-highlights" aria-hidden="true">
              {renderHighlightedTranscript(transcript, localAnalysis.highlights)}
            </div>
          )}
          <input
            ref={inputRef}
            type="text"
            className="gg-cast-input"
            value={transcript}
            onChange={(e) => onTranscriptChange(e.target.value)}
            onFocus={() => onTypingFocusChange(true)}
            onBlur={() => onTypingFocusChange(false)}
            placeholder={
              isListening
                ? isMicHot
                  ? "Say what, which one, what to avoid & check..."
                  : "Warming mic..."
                : classroomSilentMode
                  ? "Silent Mode: press ENTER to type..."
                  : "Tap/Hold [SPACE] to speak, or [ENTER] to type..."
            }
            aria-label="Spell incantation input"
            autoComplete="off"
          />
        </div>

        <button
          type="button"
          className="gg-cast-submit-btn"
          onClick={onSubmit}
          disabled={isSubmitting || !transcript.trim()}
        >
          {isSubmitting ? <Loader2 size={16} className="gg-spin" /> : <Send size={16} />}
          <span>Cast</span>
        </button>
      </div>

      {/* Row 3: Concise Quick-Cast Chips (zero underscores) */}
      {showQuickCastChips && (
        <div className="gg-quick-chips" aria-label="Quick-Cast chips">
          {quickChips.map((chip) => (
            <button
              key={chip.habit}
              type="button"
              className={`gg-quick-chip ${chip.chipClass}`}
              onClick={() => onAppendChip(chip.text)}
            >
              <span aria-hidden="true">{chip.shape}</span>
              <span>{chip.text}</span>
            </button>
          ))}
        </div>
      )}

      {/* Row 4: Concise Controls & Mic Status */}
      <div className="gg-cast-footer">
        <span>
          <kbd className="gg-kbd">WASD</kbd> Move &bull;{" "}
          <kbd className="gg-kbd">E</kbd> Interact &bull;{" "}
          <kbd className="gg-kbd">SPACE</kbd> Speak &bull;{" "}
          <kbd className="gg-kbd">ENTER</kbd> Type
        </span>
        {micStatusMessage && (
          <span className="gg-mic-notice">{micStatusMessage}</span>
        )}
      </div>
    </section>
  );
}
