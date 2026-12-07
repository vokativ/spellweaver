import { useEffect } from "react";
import {
  Mic,
  Keyboard,
  ArrowRight,
  X,
  CheckCircle2,
  AlertCircle,
  Volume2,
  VolumeX,
  Compass,
  Shield,
  Target,
  ScrollText,
  Camera,
} from "lucide-react";
import type { PlayerElement, SpiritAnimal } from "../hooks/useSettings";
import type { MicPermissionState } from "../hooks/useVoiceCaster";

export interface StoryOnboardingModalProps {
  open: boolean;
  chapter: 1 | 2;
  micPermission: MicPermissionState;
  micLevel: number;
  speechSupported: boolean;
  classroomSilentMode: boolean;
  voiceCoachEnabled: boolean;
  playerElement: PlayerElement;
  spiritAnimal: SpiritAnimal;
  avatarDataUrl?: string | null;
  onSelectElement: (element: PlayerElement) => void;
  onSelectAnimal: (animal: SpiritAnimal) => void;
  onOpenAvatarCreator?: () => void;
  onEnableMic: () => void;
  onPlaySilent: () => void;
  onSpeakNarration: (text: string) => void;
  onToggleVoiceCoach: () => void;
  onComplete: () => void;
}

export const CHAPTER_NARRATIONS: Record<1 | 2, string> = {
  1: "Hear the summons, Apprentice. You have been called to the Astral Observatory to become a true Spellweaver — to master the ancient craft of guiding AI with clarity, and one day command a council of arcane helpers. Speak or inscribe your intent using the Four Runes: Goal, Context, Guardrails, and Verification.",
  2: "Well done, Apprentice. A true Spellweaver does not cast alone. Here in the Familiar Dojo await your three arcane helpers: Scout Sprite for Context, Ward Golem for Guardrails, and Critic Wisp for Verification. They are unruly for now — coach them by voice, text, or at the Summoning Shrine.",
};

const FOUR_RUNES_RUBRIC = [
  {
    key: "goal",
    shape: "◆",
    name: "Goal",
    gloss: "Clear intent",
    color: "#B45309",
    icon: <Target size={14} aria-hidden="true" />,
  },
  {
    key: "context",
    shape: "●",
    name: "Context",
    gloss: "Point to target",
    color: "#0369A1",
    icon: <Compass size={14} aria-hidden="true" />,
  },
  {
    key: "guardrails",
    shape: "⬡",
    name: "Guardrails",
    gloss: "Safe limits",
    color: "#9D174D",
    icon: <Shield size={14} aria-hidden="true" />,
  },
  {
    key: "verification",
    shape: "▲",
    name: "Verification",
    gloss: "Check the result",
    color: "#047857",
    icon: <CheckCircle2 size={14} aria-hidden="true" />,
  },
];

const COUNCIL_HELPERS = [
  {
    id: "scout_sprite",
    name: "Scout Sprite",
    rune: "● Context",
    color: "#0369A1",
    desc: "Pinpoints weak spots & arena lore. Currently wandering until you give clear targets.",
    icon: <Compass size={18} aria-hidden="true" />,
  },
  {
    id: "ward_golem",
    name: "Ward Golem",
    rune: "⬡ Guardrails",
    color: "#9D174D",
    desc: "Protects lanterns & enforces safety rules. Currently reckless until you set boundaries.",
    icon: <Shield size={18} aria-hidden="true" />,
  },
  {
    id: "critic_wisp",
    name: "Critic Wisp",
    rune: "▲ Verification",
    color: "#047857",
    desc: "Checks every cast for illusions & flaws. Currently quiet until you ask it to verify.",
    icon: <CheckCircle2 size={18} aria-hidden="true" />,
  },
];

const ELEMENT_OPTIONS: Array<{
  id: PlayerElement;
  emoji: string;
  label: string;
  accent: string;
}> = [
  { id: "fire", emoji: "🔥", label: "Fire", accent: "#B45309" },
  { id: "thunder", emoji: "⚡", label: "Thunder", accent: "#7E22CE" },
  { id: "water", emoji: "💧", label: "Water", accent: "#0369A1" },
  { id: "rock", emoji: "🪨", label: "Rock", accent: "#57534E" },
];

const ANIMAL_OPTIONS: Array<{
  id: SpiritAnimal;
  emoji: string;
  label: string;
}> = [
  { id: "owl", emoji: "🦉", label: "Owl" },
  { id: "fox", emoji: "🦊", label: "Fox" },
  { id: "wolf", emoji: "🐺", label: "Wolf" },
  { id: "dragon", emoji: "🐉", label: "Dragon" },
  { id: "cat", emoji: "🐱", label: "Cat" },
];

function CornerFlourish({ position }: { position: "tl" | "tr" | "bl" | "br" }) {
  return (
    <svg
      className={`gg-scroll-corner gg-scroll-corner-${position}`}
      viewBox="0 0 40 40"
      fill="none"
      aria-hidden="true"
    >
      <path
        d="M3 37V11C3 6.58 6.58 3 11 3H37"
        stroke="currentColor"
        strokeWidth="2.2"
        strokeLinecap="round"
      />
      <path
        d="M9 31V14C9 11.24 11.24 9 14 9H31"
        stroke="currentColor"
        strokeWidth="1.2"
        strokeOpacity="0.7"
      />
      <circle cx="9" cy="9" r="2.5" fill="currentColor" />
      <path
        d="M15 3L18 7L21 3M3 15L7 18L3 21"
        stroke="currentColor"
        strokeWidth="1.2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function StoryOnboardingModal({
  open,
  chapter,
  micPermission,
  micLevel,
  speechSupported,
  classroomSilentMode,
  voiceCoachEnabled,
  playerElement,
  spiritAnimal,
  avatarDataUrl,
  onSelectElement,
  onSelectAnimal,
  onOpenAvatarCreator,
  onEnableMic,
  onPlaySilent,
  onSpeakNarration,
  onToggleVoiceCoach,
  onComplete,
}: StoryOnboardingModalProps) {
  const narrationText = CHAPTER_NARRATIONS[chapter];

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onComplete();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onComplete]);

  if (!open) return null;

  const micGranted = micPermission === "granted";
  const micUnavailable =
    !speechSupported ||
    micPermission === "denied" ||
    micPermission === "unsupported";
  const levelPct = Math.max(4, Math.min(100, Math.round(micLevel * 100)));

  const isChapter1 = chapter === 1;

  return (
    <div
      className="gg-modal-backdrop gg-chronicle-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="gg-story-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onComplete();
      }}
    >
      <div className="gg-chronicle-scroll">
        <CornerFlourish position="tl" />
        <CornerFlourish position="tr" />
        <CornerFlourish position="bl" />
        <CornerFlourish position="br" />

        <div className="gg-chronicle-inner">
          {/* Illuminated Header */}
          <header className="gg-chronicle-header">
            <div className="gg-chronicle-heading-group">
              <span className="gg-chronicle-eyebrow">
                <ScrollText size={13} aria-hidden="true" />
                {isChapter1
                  ? "CHRONICLE I · SPELLWEAVER"
                  : "CHRONICLE II · FAMILIAR DOJO"}
              </span>
              <h2 id="gg-story-title" className="gg-chronicle-title">
                {isChapter1
                  ? "The Summons of the Astral Observatory"
                  : "The Council of Helpers — Familiar Dojo"}
              </h2>
            </div>

            <div className="gg-chronicle-header-actions">
              <button
                type="button"
                className="gg-parchment-btn"
                onClick={() => onSpeakNarration(narrationText)}
                title="Replay Archmage narration"
              >
                <Volume2 size={14} aria-hidden="true" />
                <span>Replay Voice</span>
              </button>
              <button
                type="button"
                className={`gg-parchment-btn gg-parchment-icon-btn ${
                  !voiceCoachEnabled ? "is-muted" : ""
                }`}
                onClick={onToggleVoiceCoach}
                aria-pressed={!voiceCoachEnabled}
                aria-label={
                  voiceCoachEnabled
                    ? "Mute Archmage voice"
                    : "Unmute Archmage voice"
                }
                title={
                  voiceCoachEnabled
                    ? "Mute Archmage voice"
                    : "Unmute Archmage voice"
                }
              >
                {voiceCoachEnabled ? (
                  <Volume2 size={15} aria-hidden="true" />
                ) : (
                  <VolumeX size={15} aria-hidden="true" />
                )}
              </button>
              <button
                type="button"
                className="gg-parchment-btn gg-parchment-icon-btn"
                onClick={onComplete}
                aria-label="Close chronicle scroll"
                title="Close scroll (Esc)"
              >
                <X size={16} aria-hidden="true" />
              </button>
            </div>
          </header>

          {/* Gilded Manuscript Divider */}
          <div className="gg-chronicle-rule" aria-hidden="true">
            <span className="gg-chronicle-rule-line" />
            <span className="gg-chronicle-rule-fleur">✦</span>
            <span className="gg-chronicle-rule-line" />
          </div>

          {isChapter1 ? (
            <>
              {/* Chapter 1 Illuminated Drop-Cap Prose */}
              <p className="gg-chronicle-prose">
                <span className="gg-drop-cap" aria-hidden="true">
                  H
                </span>
                ear the summons, Apprentice. You have been called to the{" "}
                <strong>Astral Observatory</strong> to become a true{" "}
                <strong>Spellweaver</strong> — to master the ancient craft of
                guiding AI with clarity, and one day command a council of arcane
                helpers. Speak or inscribe your intent using the{" "}
                <strong>Four Runes</strong>: Goal, Context, Guardrails, and
                Verification.
              </p>

              {/* Illuminated Four Runes Rubric */}
              <div
                className="gg-chronicle-runes"
                aria-label="The Four Runes of Clarity"
              >
                {FOUR_RUNES_RUBRIC.map((rune) => (
                  <div
                    key={rune.key}
                    className="gg-chronicle-rune-seal"
                    style={{ borderColor: `${rune.color}66` }}
                  >
                    <span
                      className="gg-chronicle-rune-glyph"
                      style={{ color: rune.color }}
                    >
                      {rune.shape}
                    </span>
                    <div className="gg-chronicle-rune-copy">
                      <span
                        className="gg-chronicle-rune-name"
                        style={{ color: rune.color }}
                      >
                        {rune.icon}
                        {rune.name}
                      </span>
                      <span className="gg-chronicle-rune-gloss">
                        {rune.gloss}
                      </span>
                    </div>
                  </div>
                ))}
              </div>

              {/* Compact Medieval Element & Spirit Animal Pickers */}
              <section
                className="gg-affinity-strip"
                aria-label="Choose Element and Spirit Animal"
              >
                <div className="gg-affinity-group">
                  <span className="gg-affinity-label">Element</span>
                  <div className="gg-affinity-badges" role="radiogroup" aria-label="Spell Element">
                    {ELEMENT_OPTIONS.map((opt) => {
                      const active = playerElement === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          role="radio"
                          aria-checked={active}
                          className={`gg-affinity-badge ${active ? "is-selected" : ""}`}
                          style={
                            active
                              ? { borderColor: opt.accent, color: opt.accent }
                              : undefined
                          }
                          onClick={() => onSelectElement(opt.id)}
                        >
                          <span aria-hidden="true">{opt.emoji}</span>
                          <span>{opt.label}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="gg-affinity-group">
                  <span className="gg-affinity-label">Spirit Animal</span>
                  <div className="gg-affinity-badges" role="radiogroup" aria-label="Helper Spirit Animal">
                    {ANIMAL_OPTIONS.map((opt) => {
                      const active = spiritAnimal === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          role="radio"
                          aria-checked={active}
                          className={`gg-affinity-badge ${active ? "is-selected" : ""}`}
                          onClick={() => onSelectAnimal(opt.id)}
                        >
                          <span aria-hidden="true">{opt.emoji}</span>
                          <span>{opt.label}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </section>

              {/* Voice Conduit (Mic Permission & Warm-Up) + Silent Tome Strip */}
              <section
                className="gg-conduit-strip"
                aria-label="Voice Conduit Setup"
              >
                <div className="gg-conduit-actions">
                  <button
                    type="button"
                    className={`gg-conduit-seal-btn ${
                      micGranted ? "is-ready" : ""
                    }`}
                    onClick={onEnableMic}
                    disabled={!speechSupported}
                  >
                    <Mic size={15} aria-hidden="true" />
                    <span>
                      {micGranted
                        ? "Voice Conduit Attuned — Retest"
                        : "Attune Voice Conduit (Enable Mic)"}
                    </span>
                  </button>

                  <button
                    type="button"
                    className={`gg-silent-tome-btn ${
                      classroomSilentMode ? "is-active" : ""
                    }`}
                    onClick={onPlaySilent}
                  >
                    <Keyboard size={15} aria-hidden="true" />
                    <span>
                      {classroomSilentMode
                        ? "Typing only (mic off) ✓"
                        : "Type instead (no mic)"}
                    </span>
                  </button>

                  {onOpenAvatarCreator && (
                    <button
                      type="button"
                      className="gg-avatar-optin-btn"
                      onClick={onOpenAvatarCreator}
                    >
                      {avatarDataUrl ? (
                        <img
                          src={avatarDataUrl}
                          alt=""
                          className="gg-avatar-optin-thumb"
                        />
                      ) : (
                        <Camera size={14} aria-hidden="true" />
                      )}
                      <span>
                        {avatarDataUrl
                          ? "Edit Wizard Avatar"
                          : "Create Wizard Avatar (Optional)"}
                      </span>
                    </button>
                  )}
                </div>

                <div className="gg-conduit-status">
                  {micGranted ? (
                    <>
                      <div className="gg-conduit-ready-label">
                        <CheckCircle2
                          size={15}
                          color="#047857"
                          aria-hidden="true"
                        />
                        <span>● Voice Conduit Ready</span>
                      </div>
                      <div
                        className="gg-conduit-level-track"
                        role="meter"
                        aria-label="Live microphone input level"
                        aria-valuemin={0}
                        aria-valuemax={100}
                        aria-valuenow={levelPct}
                      >
                        <div
                          className="gg-conduit-level-fill"
                          style={{ width: `${levelPct}%` }}
                        />
                      </div>
                    </>
                  ) : micUnavailable ? (
                    <div className="gg-conduit-hint">
                      <AlertCircle
                        size={15}
                        color="#B45309"
                        aria-hidden="true"
                      />
                      <span>
                        Voice conduit unavailable — press{" "}
                        <kbd className="gg-parchment-kbd">ENTER</kbd> to
                        inscribe spells anytime.
                      </span>
                    </div>
                  ) : (
                    <div className="gg-conduit-hint">
                      <span>
                        Attune your microphone now so{" "}
                        <kbd className="gg-parchment-kbd">SPACE</kbd> hears your
                        very first word without clipping.
                      </span>
                    </div>
                  )}
                </div>
              </section>
            </>
          ) : (
            <>
              {/* Chapter 2 Illuminated Drop-Cap Prose */}
              <p className="gg-chronicle-prose">
                <span className="gg-drop-cap" aria-hidden="true">
                  W
                </span>
                ell done, Apprentice. A true <strong>Spellweaver</strong> does
                not cast alone. Here in the <strong>Familiar Dojo</strong> await
                your three arcane helpers — each bound to a Rune of Clarity.
                Unruly for now, they will learn discipline when you coach them
                by voice, by text, or at the <strong>Summoning Shrine</strong>.
              </p>

              {/* Council of Helpers Manuscript Roster */}
              <div
                className="gg-chronicle-council"
                aria-label="Council of Arcane Helpers"
              >
                {COUNCIL_HELPERS.map((helper) => (
                  <div
                    key={helper.id}
                    className="gg-council-entry"
                    style={{ borderColor: `${helper.color}55` }}
                  >
                    <div
                      className="gg-council-emblem"
                      style={{
                        color: helper.color,
                        borderColor: `${helper.color}77`,
                        background: `${helper.color}14`,
                      }}
                    >
                      {helper.icon}
                    </div>
                    <div className="gg-council-copy">
                      <div className="gg-council-head">
                        <strong className="gg-council-name">
                          {helper.name}
                        </strong>
                        <span
                          className="gg-council-rune"
                          style={{ color: helper.color }}
                        >
                          {helper.rune}
                        </span>
                      </div>
                      <p className="gg-council-desc">{helper.desc}</p>
                    </div>
                  </div>
                ))}
              </div>

              <div className="gg-dojo-scroll-note">
                Speak or type coaching commands in the Dojo, or press{" "}
                <kbd className="gg-parchment-kbd">E</kbd> at the Summoning
                Shrine to tune all three helpers at once.
              </div>
            </>
          )}

          {/* Wax-Seal CTA Footer */}
          <footer className="gg-chronicle-footer">
            <span className="gg-chronicle-controls">
              <kbd className="gg-parchment-kbd">WASD</kbd> Move &bull;{" "}
              <kbd className="gg-parchment-kbd">E</kbd> Start / talk &bull;{" "}
              <kbd className="gg-parchment-kbd">SPACE</kbd> Speak &bull;{" "}
              <kbd className="gg-parchment-kbd">ENTER</kbd> Type a spell
            </span>

            <button
              type="button"
              className="gg-wax-seal-cta"
              onClick={onComplete}
            >
              <span>
                {isChapter1 ? "Enter the Trial" : "Begin Helper Training"}
              </span>
              <ArrowRight size={17} aria-hidden="true" />
            </button>
          </footer>
        </div>
      </div>
    </div>
  );
}
