import {
  Heart,
  Sparkles,
  Settings,
  Music,
  Speech,
  HelpCircle,
  Crown,
  Sliders,
} from "lucide-react";

import type {
  BattleHudState,
  BattlePhase,
  ZoneId,
} from "../game/types";
import type { SpiritAnimal } from "../hooks/useSettings";

const ANIMAL_EMOJI: Record<SpiritAnimal, string> = {
  owl: "🦉",
  fox: "🦊",
  wolf: "🐺",
  dragon: "🐉",
  cat: "🐱",
};

export interface BossHudInfo {
  name: string;
  resolve: number;
  maxResolve: number;
  crownsRemaining: number;
  maxCrowns: number;
  tamed?: boolean;
  activeWeakness?: "Frost" | "Spark" | "Sun" | null;
}

export interface HudTopBarProps {
  resolve: number;
  maxResolve: number;
  mana: number;
  maxMana: number;
  level: number;
  xp: number;
  xpToNext: number;
  zoneId: ZoneId;
  boss: BossHudInfo | null;
  battle?: BattleHudState | null;
  engineMode: "live" | "simulator";
  /** Why live mode fell back to the Simulator (shown in the badge tooltip). */
  engineNote?: string;
  muted: boolean;
  musicEnabled: boolean;
  voiceEnabled: boolean;
  avatarDataUrl?: string | null;
  spiritAnimal?: SpiritAnimal;
  onOpenAvatarCreator?: () => void;
  onOpenShrine?: () => void;
  onJumpZone: (zoneId: ZoneId) => void;
  onToggleMusic: () => void;
  onToggleVoice: () => void;
  onOpenStoryGuide: () => void;
  onOpenSettings: () => void;
}

function getShortBattleTitle(title: string): string {
  const head = title.split(/[—–-]/)[0]?.trim();
  return head || title;
}

function getBattlePhaseMeta(phase: BattlePhase): {
  label: string;
  dotColor: string;
  textColor: string;
  border: string;
} {
  switch (phase) {
    case "PLAYER_COMMAND":
      return {
        label: "Your Turn",
        dotColor: "#3BB27A",
        textColor: "#B9F0D3",
        border: "rgba(59, 178, 122, 0.55)",
      };
    case "SWARM_PREP":
      return {
        label: "Swarm Acting...",
        dotColor: "#4BA3D9",
        textColor: "#CBE8FA",
        border: "rgba(75, 163, 217, 0.55)",
      };
    case "PLAYER_CAST":
      return {
        label: "Casting...",
        dotColor: "#E5A935",
        textColor: "#FBE6A2",
        border: "rgba(229, 169, 53, 0.55)",
      };
    case "ENEMY_TURN":
      return {
        label: "Foe Turn",
        dotColor: "#D96B8A",
        textColor: "#FAD0DC",
        border: "rgba(217, 107, 138, 0.55)",
      };
    case "VICTORY":
      return {
        label: "Victory!",
        dotColor: "#F5C542",
        textColor: "#FEF3C7",
        border: "rgba(245, 197, 66, 0.65)",
      };
    case "REWIND":
      return {
        label: "Rewind",
        dotColor: "#C084FC",
        textColor: "#E9D5FF",
        border: "rgba(192, 132, 252, 0.55)",
      };
    case "INTRO":
    default:
      return {
        label: "Battle Start",
        dotColor: "#C8A252",
        textColor: "#FBE6A2",
        border: "rgba(200, 162, 82, 0.5)",
      };
  }
}

const ZONES: Array<{
  id: ZoneId;
  short: string;
  title: string;
}> = [
  { id: 1, short: "Z1 Trial", title: "Zone 1: Apprentice Trial" },
  { id: 2, short: "Z2 Circle", title: "Zone 2: Summoning Circle" },
  { id: 3, short: "Z3 Arena", title: "Zone 3: Moonlit Arena" },
  { id: 4, short: "Z4 Boss", title: "Zone 4: Hydra Boss Arena" },
];

/** An icon with a diagonal strike-through when that sound is off. */
function SlashedIcon({ off, children }: { off: boolean; children: React.ReactNode }) {
  return (
    <span style={{ position: "relative", display: "inline-flex" }}>
      {children}
      {off && (
        <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true" style={{ position: "absolute", inset: 0 }}>
          <line x1="2" y1="2" x2="14" y2="14" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
        </svg>
      )}
    </span>
  );
}

export function HudTopBar({
  resolve,
  maxResolve,
  mana,
  maxMana,
  level,
  xp,
  xpToNext,
  zoneId,
  boss,
  battle,
  engineMode,
  engineNote,
  muted,
  musicEnabled,
  voiceEnabled,
  avatarDataUrl,
  spiritAnimal = "owl",
  onOpenAvatarCreator,
  onOpenShrine,
  onJumpZone,
  onToggleMusic,
  onToggleVoice,
  onOpenStoryGuide,
  onOpenSettings,
}: HudTopBarProps) {
  const musicOn = musicEnabled && !muted;
  const voiceOn = voiceEnabled && !muted;

  const manaPct = Math.max(0, Math.min(100, (mana / Math.max(1, maxMana)) * 100));
  const xpPct = Math.max(0, Math.min(100, (xp / Math.max(1, xpToNext)) * 100));
  const battleActive = Boolean(battle?.active);
  const phaseMeta = battleActive && battle ? getBattlePhaseMeta(battle.phase) : null;
  const showHeaderShrineBtn =
    battleActive &&
    battle &&
    Boolean(onOpenShrine) &&
    (battle.encounterKind === "z3_swarm_trial" ||
      battle.encounterKind === "z2_dojo_scout" ||
      battle.encounterKind === "z2_dojo_ward" ||
      battle.encounterKind === "z2_dojo_critic");

  return (
    <>
      <header className="gg-hud-top" aria-label="Game Status HUD">
        {/* Left: Optional Wizard Avatar Portrait + Consolidated Single Capsule (♥ 5 | MP 100 | Lv.1) */}
        <div className="gg-hud-left">
          {onOpenAvatarCreator && (
            <button
              type="button"
              className={`gg-hud-avatar-btn ${avatarDataUrl ? "has-avatar" : ""}`}
              onClick={onOpenAvatarCreator}
              title={
                avatarDataUrl
                  ? "Wizard Portrait — click to customize"
                  : "Create Optional Wizard Avatar"
              }
              aria-label="Open Wizard Avatar Creator"
            >
              {avatarDataUrl ? (
                <img
                  src={avatarDataUrl}
                  alt="Your Wizard Portrait"
                  className="gg-hud-avatar-img"
                />
              ) : (
                <span aria-hidden="true">{ANIMAL_EMOJI[spiritAnimal]}</span>
              )}
            </button>
          )}

          <div
            className="gg-panel gg-stat-capsule"
            aria-label={`Resolve ${resolve}/${maxResolve}, Mana ${Math.round(mana)}/${maxMana}, Level ${level}`}
          >
            <span className="gg-cap-seg gg-cap-hearts" title={`Resolve: ${resolve}/${maxResolve}`}>
              <Heart size={15} fill="currentColor" aria-hidden="true" />
              <span>{resolve}</span>
            </span>

            <span className="gg-cap-sep" aria-hidden="true" />

            <span className="gg-cap-seg gg-cap-mana" title={`Mana: ${Math.round(mana)}/${maxMana}`}>
              <span className="gg-cap-label">MP</span>
              <span className="gg-cap-bar">
                <span className="gg-meter-fill is-mana" style={{ width: `${manaPct}%` }} />
              </span>
              <span className="gg-cap-num">{Math.round(mana)}</span>
            </span>

            <span className="gg-cap-sep" aria-hidden="true" />

            <span
              className="gg-cap-seg gg-cap-lv"
              title={`Level ${level} (${Math.round(xpPct)}% XP)`}
            >
              <Sparkles size={13} color="#C084FC" aria-hidden="true" />
              <span>Lv.{level}</span>
              <span className="gg-cap-bar gg-cap-bar-xp">
                <span className="gg-meter-fill is-xp" style={{ width: `${xpPct}%` }} />
              </span>
            </span>
          </div>
        </div>

        {/* Center: 4 Compact Zone Tabs */}
        <div className="gg-hud-center">
          <nav className="gg-panel gg-zone-pill" aria-label="Jump to Zone">
            {ZONES.map((z) => (
              <button
                key={z.id}
                type="button"
                className={`gg-zone-tab ${zoneId === z.id ? "is-active" : ""}`}
                onClick={() => onJumpZone(z.id)}
                title={z.title}
                aria-current={zoneId === z.id ? "page" : undefined}
              >
                {z.short}
              </button>
            ))}
          </nav>
        </div>

        {/* Right: Live/Sim Pill, Music, Mute, ? Story Guide, Settings */}
        <div className="gg-hud-right">
          <button
            type="button"
            className="gg-mode-badge"
            onClick={onOpenSettings}
            title={
              engineNote
                ? `${engineNote} Click for Settings.`
                : engineMode === "live"
                  ? "Live Gemini active — click for Settings"
                  : "Simulator Mode — click to add API key"
            }
          >
            <span
              className={`gg-mode-dot ${engineMode === "live" ? "is-live" : "is-sim"}`}
              aria-hidden="true"
            />
            <span>{engineMode === "live" ? "Live" : engineNote ? "Sim ⚠" : "Sim"}</span>
          </button>

          <button
            type="button"
            className={`gg-icon-btn gg-top-btn ${musicOn ? "is-active" : ""}`}
            onClick={onToggleMusic}
            aria-pressed={musicOn}
            title={musicOn ? "Music on (click to turn off)" : "Music off (click to turn on)"}
            aria-label={musicOn ? "Turn music off" : "Turn music on"}
          >
            <SlashedIcon off={!musicOn}>
              <Music size={16} />
            </SlashedIcon>
          </button>

          <button
            type="button"
            className={`gg-icon-btn gg-top-btn ${voiceOn ? "is-active" : ""}`}
            onClick={onToggleVoice}
            aria-pressed={voiceOn}
            title={voiceOn ? "Wizard voice on (click to turn off)" : "Wizard voice off (click to turn on)"}
            aria-label={voiceOn ? "Turn the wizard's voice off" : "Turn the wizard's voice on"}
          >
            <SlashedIcon off={!voiceOn}>
              <Speech size={16} />
            </SlashedIcon>
          </button>

          <button
            type="button"
            className="gg-icon-btn gg-top-btn"
            onClick={onOpenStoryGuide}
            title="Story & Mic Guide"
            aria-label="Open Story and Mic Guide"
          >
            <HelpCircle size={16} />
          </button>

          <button
            type="button"
            className="gg-icon-btn gg-top-btn"
            onClick={onOpenSettings}
            title="Settings"
            aria-label="Open Settings"
          >
            <Settings size={16} />
          </button>
        </div>
      </header>

      {/* Ultra-Minimal Single-Line Battle Pill (keeps painted sky 85%+ open) */}
      {battleActive && battle && phaseMeta && (
        <div
          role="region"
          aria-label={`Tactical Battle: ${battle.title}`}
          style={{
            position: "fixed",
            top: 54,
            left: "50%",
            transform: "translateX(-50%)",
            zIndex: 23,
            height: 28,
            padding: "4px 14px",
            borderRadius: "var(--radius-pill)",
            background: "rgba(18, 28, 22, 0.78)",
            border: `1px solid ${phaseMeta.border}`,
            backdropFilter: "blur(8px)",
            WebkitBackdropFilter: "blur(8px)",
            boxShadow: "0 4px 14px rgba(10, 16, 12, 0.35)",
            display: "inline-flex",
            alignItems: "center",
            gap: 8,
            fontSize: 12,
            fontWeight: 600,
            color: "var(--text-primary)",
            whiteSpace: "nowrap",
            pointerEvents: "auto",
          }}
        >
          <span
            style={{
              fontFamily: "var(--font-display)",
              fontWeight: 700,
              letterSpacing: "0.02em",
            }}
          >
            {getShortBattleTitle(battle.title)}
          </span>
          <span style={{ color: "var(--text-muted)" }} aria-hidden="true">
            ·
          </span>
          <span style={{ fontFamily: "var(--font-mono)", fontSize: 11.5, color: "var(--text-secondary)" }}>
            Round {battle.round}
          </span>
          <span style={{ color: "var(--text-muted)" }} aria-hidden="true">
            ·
          </span>
          <span
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 5,
              color: phaseMeta.textColor,
              fontWeight: 700,
            }}
          >
            <span
              aria-hidden="true"
              style={{
                width: 6,
                height: 6,
                borderRadius: "50%",
                background: phaseMeta.dotColor,
                boxShadow: `0 0 6px ${phaseMeta.dotColor}`,
              }}
            />
            <span>{phaseMeta.label}</span>
          </span>

          {showHeaderShrineBtn && (
            <>
              <span style={{ color: "var(--text-muted)" }} aria-hidden="true">
                ·
              </span>
              <button
                type="button"
                onClick={onOpenShrine}
                title="Open Summoning Shrine to tweak your familiar swarm"
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 4,
                  height: 20,
                  padding: "0 8px",
                  borderRadius: "var(--radius-pill)",
                  background: "var(--rune-verification-bg)",
                  border: "1px solid var(--rune-verification)",
                  color: "var(--rune-verification-glow)",
                  fontSize: 11,
                  fontWeight: 700,
                  cursor: "pointer",
                  whiteSpace: "nowrap",
                }}
              >
                <Sliders size={11} aria-hidden="true" />
                <span>Swarm</span>
              </button>
            </>
          )}
        </div>
      )}

      {/* Boss Resolve Bar docked cleanly below the 40px top bar (exploration only) */}
      {!battleActive && boss && (
        <div className="gg-panel gg-boss-bar" aria-label={`${boss.name} Resolve`}>
          <div className="gg-boss-header">
            <span className="gg-boss-name">
              {boss.name}
              {boss.activeWeakness && (
                <span className="gg-boss-weakness">{boss.activeWeakness}</span>
              )}
            </span>
            <span className="gg-boss-crowns" title="Crowns remaining">
              {Array.from({ length: boss.maxCrowns }).map((_, idx) => (
                <Crown
                  key={idx}
                  size={14}
                  fill={idx < boss.crownsRemaining ? "#FBBF24" : "none"}
                  color={idx < boss.crownsRemaining ? "#FBBF24" : "#64748B"}
                  aria-hidden="true"
                />
              ))}
              <span className="gg-boss-hp">
                {boss.tamed
                  ? "TAMED"
                  : `${Math.max(0, Math.round(boss.resolve))}/${boss.maxResolve}`}
              </span>
            </span>
          </div>
          <div className="gg-boss-track">
            <div
              className="gg-boss-fill"
              style={{
                width: `${Math.max(
                  0,
                  Math.min(100, (boss.resolve / Math.max(1, boss.maxResolve)) * 100)
                )}%`,
              }}
            />
          </div>
        </div>
      )}
    </>
  );
}
