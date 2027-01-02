import { useEffect } from "react";
import { CHAPTER_NARRATION_LINES } from "../../shared/narration.js";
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
import type { AudienceMode, PlayerElement } from "../hooks/useSettings";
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
  audienceMode: AudienceMode;
  avatarDataUrl?: string | null;
  onSelectElement: (element: PlayerElement) => void;
  onSelectAudience: (mode: AudienceMode) => void;
  onOpenAvatarCreator?: () => void;
  onEnableMic: () => void;
  onPlaySilent: () => void;
  onSpeakNarration: (text: string) => void;
  onToggleVoiceCoach: () => void;
  onComplete: () => void;
}

export const CHAPTER_NARRATIONS = CHAPTER_NARRATION_LINES as Record<1 | 2, string>;

const FOUR_RUNES_RUBRIC = [
  {
    key: "goal",
    shape: "◆",
    name: "What",
    gloss: "Say what to do",
    color: "#B45309",
    icon: <Target size={14} aria-hidden="true" />,
  },
  {
    key: "context",
    shape: "●",
    name: "Which",
    gloss: "Say which one",
    color: "#0369A1",
    icon: <Compass size={14} aria-hidden="true" />,
  },
  {
    key: "guardrails",
    shape: "⬡",
    name: "Avoid",
    gloss: "Say what to keep safe",
    color: "#9D174D",
    icon: <Shield size={14} aria-hidden="true" />,
  },
  {
    key: "verification",
    shape: "▲",
    name: "Scroll",
    gloss: "Check the real source",
    color: "#047857",
    icon: <CheckCircle2 size={14} aria-hidden="true" />,
  },
];

const COUNCIL_HELPERS = [
  {
    id: "scout_sprite",
    name: "Scout",
    rune: "● Which",
    color: "#0369A1",
    desc: "Finds the right target. Teach it how to spot the real one.",
    icon: <Compass size={18} aria-hidden="true" />,
  },
  {
    id: "ward_golem",
    name: "Ward",
    rune: "⬡ Avoid",
    color: "#9D174D",
    desc: "Protects what matters. Teach it what to keep safe.",
    icon: <Shield size={18} aria-hidden="true" />,
  },
  {
    id: "critic_wisp",
    name: "Critic",
    rune: "▲ Scroll",
    color: "#047857",
    desc: "Checks the Field Scroll before you strike so fakes are caught.",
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
  { id: "thunder", emoji: "⚡", label: "Lightning", accent: "#7E22CE" },
  { id: "water", emoji: "💧", label: "Water", accent: "#0369A1" },
  { id: "rock", emoji: "🪨", label: "Rock", accent: "#57534E" },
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
  audienceMode,
  avatarDataUrl,
  onSelectElement,
  onSelectAudience,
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
                  ? "STAGE 1 · SPELLWEAVER"
                  : "STAGE 2 · SUMMONING CIRCLE"}
              </span>
              <h2 id="gg-story-title" className="gg-chronicle-title">
                {isChapter1
                  ? "Welcome to Spellweaver"
                  : "Meet Your Three Helpers"}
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
                ere you practice giving clear instructions to AI by playing a calm wizard
                adventure. Write or speak your spell using <strong>four simple habits</strong>:
                say what to do, say which one, say what to keep safe, and check the{" "}
                <strong>Field Scroll</strong>.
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

              {/* Spell Color + School/Work Examples Switch (Spirit Animal removed) */}
              <section
                className="gg-affinity-strip"
                aria-label="Choose spell color and example style"
              >
                <div className="gg-affinity-group">
                  <span className="gg-affinity-label">Your spell color</span>
                  <div className="gg-affinity-badges" role="radiogroup" aria-label="Spell color">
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
                  <span className="gg-affinity-label">Examples for</span>
                  <div className="gg-affinity-badges" role="radiogroup" aria-label="Example style">
                    {(
                      [
                        { id: "school", label: "School" },
                        { id: "work", label: "Work" },
                      ] as const
                    ).map((opt) => {
                      const active = audienceMode === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          role="radio"
                          aria-checked={active}
                          className={`gg-affinity-badge ${active ? "is-selected" : ""}`}
                          onClick={() => onSelectAudience(opt.id)}
                        >
                          <span>{opt.label}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </section>

              {/* Plain-English Microphone / Typing Choice */}
              <section
                className="gg-conduit-strip"
                aria-label="How do you want to cast spells?"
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
                        ? "Microphone Ready — Test Again"
                        : "Turn on Microphone"}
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
                        ? "Type Instead ✓"
                        : "Type Instead (No Mic)"}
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
                          ? "Edit Portrait"
                          : "Add Portrait (Optional)"}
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
                        <span>● Microphone Ready</span>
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
                        Microphone unavailable — press{" "}
                        <kbd className="gg-parchment-kbd">ENTER</kbd> to type your
                        spells anytime.
                      </span>
                    </div>
                  ) : (
                    <div className="gg-conduit-hint">
                      <span>
                        Turn on your mic to speak spells with{" "}
                        <kbd className="gg-parchment-kbd">SPACE</kbd> (voice uses
                        your browser&rsquo;s speech service).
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
                not cast alone. Here in the <strong>Summoning Circle</strong> await
                three helpers, and you will meet them one at a time. Teach each
                one its job <strong>once</strong>, and it remembers, then teach
                them to work as a <strong>team</strong>.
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
                Teach a helper by telling it its job, like:{" "}
                <em>&ldquo;Find the solid purple imp.&rdquo;</em> In fights it
                does that job by itself.
              </div>
            </>
          )}

          {/* Wax-Seal CTA Footer */}
          <footer className="gg-chronicle-footer">
            <span className="gg-chronicle-controls">
              {isChapter1 && (
                <>
                  <kbd className="gg-parchment-kbd">WASD</kbd> Move &bull;{" "}
                  <kbd className="gg-parchment-kbd">E</kbd> Start / talk &bull;{" "}
                </>
              )}
              <kbd className="gg-parchment-kbd">SPACE</kbd> Speak &bull;{" "}
              <kbd className="gg-parchment-kbd">ENTER</kbd> Type a spell
            </span>

            <button
              type="button"
              className="gg-wax-seal-cta"
              onClick={onComplete}
            >
              <span>
                {isChapter1 ? "Start Playing" : "Meet the Helpers"}
              </span>
              <ArrowRight size={17} aria-hidden="true" />
            </button>
          </footer>
        </div>
      </div>
    </div>
  );
}
