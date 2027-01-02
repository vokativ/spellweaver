import { useState } from "react";
import {
  Heart,
  Settings,
  Music,
  Speech,
  HelpCircle,
  Crown,
  ChevronDown,
  Map,
} from "lucide-react";

import type {
  BattleHudState,
  BattlePhase,
  ZoneId,
} from "../game/types";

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
  zoneId: ZoneId;
  boss: BossHudInfo | null;
  battle?: BattleHudState | null;
  engineMode: "live" | "simulator";
  /** True when running from static hosting with no /api server */
  staticOffline?: boolean;
  /** Why live mode fell back to offline mode (shown in the badge tooltip). */
  engineNote?: string;
  muted: boolean;
  musicEnabled: boolean;
  voiceEnabled: boolean;
  avatarDataUrl?: string | null;
  onOpenAvatarCreator?: () => void;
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
        label: "Helpers Acting...",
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
  { id: 1, short: "Stage 1", title: "Stage 1: Training Ground" },
  { id: 2, short: "Stage 2", title: "Stage 2: Summoning Circle" },
  { id: 3, short: "Stage 3", title: "Stage 3: Garden Ruins" },
  { id: 4, short: "Stage 4", title: "Stage 4: Hydra Boss" },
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
  zoneId,
  boss,
  battle,
  engineMode,
  staticOffline = false,
  engineNote,
  muted,
  musicEnabled,
  voiceEnabled,
  avatarDataUrl,
  onOpenAvatarCreator,
  onJumpZone,
  onToggleMusic,
  onToggleVoice,
  onOpenStoryGuide,
  onOpenSettings,
}: HudTopBarProps) {
  const [teacherMenuOpen, setTeacherMenuOpen] = useState(false);
  const musicOn = musicEnabled && !muted;
  const voiceOn = voiceEnabled && !muted;

  const battleActive = Boolean(battle?.active);
  const phaseMeta = battleActive && battle ? getBattlePhaseMeta(battle.phase) : null;
  const badgeLabel =
    engineMode === "live"
      ? "Live AI"
      : staticOffline
        ? "Offline"
        : engineNote
          ? "Offline !"
          : "Offline";

  return (
    <>
      <header className="gg-hud-top" aria-label="Game Status HUD">
        {/* Left: Clean Hearts + Stage Progress (no unused MP / Lv.1) */}
        <div className="gg-hud-left">
          {onOpenAvatarCreator && avatarDataUrl && (
            <button
              type="button"
              className="gg-hud-avatar-btn has-avatar"
              onClick={onOpenAvatarCreator}
              title="Wizard Portrait — click to customize"
              aria-label="Open Wizard Avatar Creator"
            >
              <img
                src={avatarDataUrl}
                alt="Your Wizard Portrait"
                className="gg-hud-avatar-img"
              />
            </button>
          )}

          <div
            className="gg-panel gg-stat-capsule"
            aria-label={`Hearts ${resolve}/${maxResolve}, Stage ${zoneId} of 4`}
          >
            <span className="gg-cap-seg gg-cap-hearts" title={`Hearts: ${resolve}/${maxResolve}`}>
              <Heart size={15} fill="currentColor" aria-hidden="true" />
              <span>{resolve}</span>
            </span>

            <span className="gg-cap-sep" aria-hidden="true" />

            <span className="gg-cap-seg" title={`Stage ${zoneId} of 4`}>
              <span className="gg-cap-num">Stage {zoneId}/4</span>
            </span>
          </div>
        </div>

        {/* Center: Discreet Teacher Zone Jump Popover */}
        <div className="gg-hud-center" style={{ position: "relative" }}>
          <button
            type="button"
            className="gg-panel gg-zone-pill"
            onClick={() => setTeacherMenuOpen((o) => !o)}
            aria-expanded={teacherMenuOpen}
            aria-haspopup="menu"
            title="Teacher menu: jump directly to any stage"
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 6,
              padding: "4px 12px",
              color: "var(--text-secondary)",
              fontSize: 12,
              fontWeight: 700,
              cursor: "pointer",
            }}
          >
            <Map size={13} aria-hidden="true" />
            <span>Teacher</span>
            <ChevronDown size={13} aria-hidden="true" />
          </button>

          {teacherMenuOpen && (
            <div
              role="menu"
              aria-label="Jump to stage"
              className="gg-panel"
              style={{
                position: "absolute",
                top: "calc(100% + 6px)",
                left: "50%",
                transform: "translateX(-50%)",
                display: "flex",
                flexDirection: "column",
                gap: 4,
                padding: 8,
                minWidth: 210,
                zIndex: 50,
              }}
            >
              {ZONES.map((z) => (
                <button
                  key={z.id}
                  type="button"
                  role="menuitem"
                  className={`gg-zone-tab ${zoneId === z.id ? "is-active" : ""}`}
                  style={{ width: "100%", textAlign: "left", justifyContent: "flex-start" }}
                  onClick={() => {
                    setTeacherMenuOpen(false);
                    onJumpZone(z.id);
                  }}
                >
                  {z.title}
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Right: Offline / Live AI Pill, Music, Voice, Guide, Settings */}
        <div className="gg-hud-right">
          <button
            type="button"
            className="gg-mode-badge"
            onClick={onOpenSettings}
            title={
              engineNote
                ? `${engineNote} Click for Settings.`
                : engineMode === "live"
                  ? "Live AI active — click for Settings"
                  : staticOffline
                    ? "Offline practice mode — works without any API key"
                    : "Offline practice mode — click for Settings"
            }
          >
            <span
              className={`gg-mode-dot ${engineMode === "live" ? "is-live" : "is-sim"}`}
              aria-hidden="true"
            />
            <span>{badgeLabel}</span>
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
