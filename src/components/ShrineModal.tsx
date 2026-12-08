import { useEffect, useMemo, useState } from "react";
import {
  X,
  Compass,
  Shield,
  CheckCircle2,
  Sparkles,
  Wand2,
  Sliders,
  ArrowRight,
  Loader2,
  ArrowLeftRight,
} from "lucide-react";
import { PRESET_FAMILIAR_CONFIGS } from "../../shared/constants.js";
import { evaluateFamiliarSwarmLocally } from "../../shared/promptEvaluator.js";
import type {
  FamiliarConfig,
  FamiliarEvalResponse,
  FamiliarId,
  FamiliarMisbehavior,
  FamiliarSwarmConfig,
  PresetId,
} from "../../shared/types";
import type { CastModePreference } from "../hooks/useSettings";

export interface ShrineModalProps {
  open: boolean;
  onClose: () => void;
  config: FamiliarSwarmConfig;
  byokApiKey: string;
  castMode: CastModePreference;
  onApplyConfig: (
    nextConfig: FamiliarSwarmConfig,
    evalResult: FamiliarEvalResponse
  ) => void;
}

const PRESET_ORDER: Array<{
  id: Exclude<PresetId, null>;
  label: string;
  isChaos?: boolean;
}> = [
  { id: "storybook_starter", label: "Starter Trio" },
  { id: "cautious_shield", label: "Cozy Shield" },
  { id: "myth_buster", label: "Fact-Check" },
  { id: "hydra_triad", label: "Boss Triad" },
  { id: "chaos_demo", label: "⚡ Chaos Demo", isChaos: true },
];

const FAMILIAR_DISPLAY: Record<
  FamiliarId,
  { name: string; short: string; color: string; shape: string; icon: React.ReactNode }
> = {
  scout_sprite: {
    name: "Scout Sprite",
    short: "Scout",
    color: "#38BDF8",
    shape: "●",
    icon: <Compass size={15} color="#38BDF8" aria-hidden="true" />,
  },
  ward_golem: {
    name: "Ward Golem",
    short: "Ward",
    color: "#F472B6",
    shape: "⬡",
    icon: <Shield size={15} color="#F472B6" aria-hidden="true" />,
  },
  critic_wisp: {
    name: "Critic Wisp",
    short: "Critic",
    color: "#34D399",
    shape: "▲",
    icon: <CheckCircle2 size={15} color="#34D399" aria-hidden="true" />,
  },
};

function getBehaviorBadge(
  id: FamiliarId,
  misbehavior?: FamiliarMisbehavior
): { text: string; isBad: boolean } {
  if (misbehavior === "too_many_cooks") {
    return { text: "💥 Colliding in Swarm!", isBad: true };
  }
  if (id === "scout_sprite") {
    if (misbehavior === "butterfly_distraction") {
      return { text: "🦋 Chasing Butterflies!", isBad: true };
    }
    if (misbehavior === "wild_guessing") {
      return { text: "🎲 Wild Guessing!", isBad: true };
    }
    return { text: "🎯 Marks Real Core", isBad: false };
  }
  if (id === "ward_golem") {
    if (misbehavior === "wrong_way_shield") {
      return { text: "🔄 Shield Backwards!", isBad: true };
    }
    return { text: "🛡️ Blocks Front Orbs", isBad: false };
  }
  // critic_wisp
  if (misbehavior === "gullible_stamp") {
    return { text: "🤡 Stamps Fake Decoys!", isBad: true };
  }
  return { text: "🔍 Pops Mirages", isBad: false };
}

function cloneConfig(cfg: FamiliarSwarmConfig): FamiliarSwarmConfig {
  return JSON.parse(JSON.stringify(cfg)) as FamiliarSwarmConfig;
}

export function ShrineModal({
  open,
  onClose,
  config,
  byokApiKey,
  castMode,
  onApplyConfig,
}: ShrineModalProps) {
  const [draft, setDraft] = useState<FamiliarSwarmConfig>(() => cloneConfig(config));
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    if (open) {
      setDraft(cloneConfig(config));
    }
  }, [open, config]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  const liveEval: FamiliarEvalResponse = useMemo(() => {
    return evaluateFamiliarSwarmLocally(draft) as FamiliarEvalResponse;
  }, [draft]);

  if (!open) return null;

  const selectPreset = (presetId: Exclude<PresetId, null>) => {
    const preset = (
      PRESET_FAMILIAR_CONFIGS as Record<string, FamiliarSwarmConfig>
    )[presetId];
    if (!preset) return;
    setDraft(cloneConfig(preset));
  };

  const updateFamiliar = (
    id: FamiliarId,
    updater: (f: FamiliarConfig) => FamiliarConfig
  ) => {
    setDraft((prev) => ({
      ...prev,
      presetId: null,
      familiars: prev.familiars.map((f) => (f.id === id ? updater(f) : f)),
    }));
  };

  const toggleSharedMemory = () => {
    setDraft((prev) => {
      const next = !(prev.swarm.sharedBlackboard && prev.swarm.preventDuplicateTargets);
      return {
        ...prev,
        presetId: null,
        swarm: {
          ...prev.swarm,
          sharedBlackboard: next,
          preventDuplicateTargets: next,
        },
      };
    });
  };

  const swapRelayOrder = () => {
    setDraft((prev) => {
      const isScoutFirst = prev.swarm.handoffOrder[0] === "scout_sprite";
      const nextOrder: FamiliarId[] = isScoutFirst
        ? ["critic_wisp", "scout_sprite", "ward_golem"]
        : ["scout_sprite", "critic_wisp", "ward_golem"];
      return {
        ...prev,
        presetId: null,
        swarm: { ...prev.swarm, handoffOrder: nextOrder },
      };
    });
  };

  const handleApply = async () => {
    setIsSaving(true);
    let evalRes: FamiliarEvalResponse = liveEval;

    if (draft.mode === "freeform" && castMode !== "simulator") {
      try {
        const headers: Record<string, string> = {
          "Content-Type": "application/json",
          "x-cast-mode": castMode,
        };
        if (byokApiKey) headers["x-gemini-api-key"] = byokApiKey;
        const res = await fetch("/api/familiar-eval", {
          method: "POST",
          headers,
          body: JSON.stringify({ config: draft }),
        });
        if (res.ok) {
          evalRes = (await res.json()) as FamiliarEvalResponse;
        }
      } catch {
        // Keep local liveEval fallback
      }
    }

    setIsSaving(false);
    onApplyConfig(draft, evalRes);
    onClose();
  };

  const sharedMemoryOn =
    draft.swarm.sharedBlackboard && draft.swarm.preventDuplicateTargets;
  const swarmPct = Math.round(liveEval.swarmScore * 100);

  return (
    <div
      className="gg-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="gg-shrine-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="gg-shrine-console">
        {/* Compact Header (38px) */}
        <header className="gg-shrine-header">
          <div className="gg-shrine-header-left">
            <h2 id="gg-shrine-title" className="gg-shrine-title">
              Summoning Shrine
            </h2>

            <div className="gg-segmented gg-segmented-sm" role="tablist" aria-label="Shrine Mode">
              <button
                type="button"
                role="tab"
                aria-selected={draft.mode === "guided"}
                className={`gg-segmented-btn ${draft.mode === "guided" ? "is-active" : ""}`}
                onClick={() => setDraft((p) => ({ ...p, mode: "guided" }))}
              >
                <Sliders size={13} aria-hidden="true" />
                <span>Guided</span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={draft.mode === "freeform"}
                className={`gg-segmented-btn ${draft.mode === "freeform" ? "is-active" : ""}`}
                onClick={() => setDraft((p) => ({ ...p, mode: "freeform" }))}
              >
                <Wand2 size={13} aria-hidden="true" />
                <span>Freeform</span>
              </button>
            </div>
          </div>

          <div className="gg-shrine-header-right">
            <span
              className={`gg-swarm-sync-pill ${
                liveEval.swarmResonanceReady ? "is-ready" : ""
              }`}
            >
              <Sparkles size={13} aria-hidden="true" />
              <span>
                {liveEval.swarmResonanceReady
                  ? `Swarm Sync ${swarmPct}%`
                  : `Sync ${swarmPct}%`}
              </span>
            </span>

            <button
              type="button"
              className="gg-icon-btn gg-icon-btn-sm"
              onClick={onClose}
              aria-label="Close Summoning Shrine"
            >
              <X size={17} />
            </button>
          </div>
        </header>

        {/* 1-Row Preset Strip (42px) */}
        <div className="gg-preset-strip" role="group" aria-label="Starter Squads">
          {PRESET_ORDER.map((preset) => {
            const selected = draft.presetId === preset.id;
            return (
              <button
                key={preset.id}
                type="button"
                className={`gg-preset-pill ${selected ? "is-selected" : ""} ${
                  preset.isChaos ? "is-chaos" : ""
                }`}
                onClick={() => selectPreset(preset.id)}
              >
                {preset.label}
              </button>
            );
          })}
        </div>

        {/* 3-Column Familiar Grid */}
        <div className="gg-shrine-grid">
          {draft.familiars.map((fam) => {
            const meta = FAMILIAR_DISPLAY[fam.id];
            const evalItem = liveEval.familiars[fam.id];
            const overallPct = Math.round((evalItem?.overall ?? 0) * 100);
            const behavior = getBehaviorBadge(fam.id, evalItem?.misbehavior);
            const guardrailsOn =
              fam.constraints.neverTarget.length > 0 &&
              fam.constraints.reserveManaPct >= 10;

            return (
              <div
                key={fam.id}
                className={`gg-shrine-card ${behavior.isBad ? "is-warning" : ""}`}
              >
                {/* Card Header: Icon/Name + % */}
                <div className="gg-shrine-card-head">
                  <span className="gg-shrine-fam-name" style={{ color: meta.color }}>
                    <span>{meta.shape}</span>
                    {meta.icon}
                    <span>{meta.name}</span>
                  </span>
                  <span
                    className="gg-shrine-fam-pct"
                    style={{ color: overallPct >= 70 ? "#34D399" : "#FBBF24" }}
                  >
                    {overallPct}%
                  </span>
                </div>

                {/* Live Behavior Preview Badge */}
                <div
                  className={`gg-behavior-badge ${
                    behavior.isBad ? "is-bad" : "is-good"
                  }`}
                >
                  {behavior.text}
                </div>

                {draft.mode === "guided" ? (
                  <div className="gg-shrine-fields">
                    <label className="gg-shrine-field">
                      <span>◆ Goal</span>
                      <input
                        type="text"
                        className="gg-shrine-input"
                        value={fam.goal}
                        onChange={(e) =>
                          updateFamiliar(fam.id, (f) => ({ ...f, goal: e.target.value }))
                        }
                        placeholder="Target goal..."
                      />
                    </label>

                    <label className="gg-shrine-field">
                      <span>● Clue</span>
                      <input
                        type="text"
                        className="gg-shrine-input"
                        value={fam.contextRule}
                        onChange={(e) =>
                          updateFamiliar(fam.id, (f) => ({
                            ...f,
                            contextRule: e.target.value,
                          }))
                        }
                        placeholder="Clue, like: solid, not see-through..."
                      />
                    </label>

                    <div className="gg-shrine-toggles">
                      <button
                        type="button"
                        className={`gg-shrine-chip chip-constraints ${
                          guardrailsOn ? "is-on" : ""
                        }`}
                        onClick={() =>
                          updateFamiliar(fam.id, (f) => ({
                            ...f,
                            constraints: {
                              ...f.constraints,
                              reserveManaPct: guardrailsOn ? 0 : 20,
                              maxManaPerAction: guardrailsOn ? 12 : 5,
                              neverTarget: guardrailsOn
                                ? []
                                : ["decor", "butterflies", "allies"],
                            },
                          }))
                        }
                      >
                        ⬡ Guardrails: {guardrailsOn ? "Safe" : "Off"}
                      </button>

                      <button
                        type="button"
                        className={`gg-shrine-chip chip-verification ${
                          fam.verification.checkBeforeActing ? "is-on" : ""
                        }`}
                        onClick={() =>
                          updateFamiliar(fam.id, (f) => ({
                            ...f,
                            verification: {
                              checkBeforeActing: !f.verification.checkBeforeActing,
                              requireEvidence: !f.verification.checkBeforeActing
                                ? "shadow_check"
                                : "none",
                            },
                          }))
                        }
                      >
                        ▲ Verify: {fam.verification.checkBeforeActing ? "On" : "Off"}
                      </button>
                    </div>
                  </div>
                ) : (
                  <label className="gg-shrine-field gg-shrine-field-grow">
                    <span>Prompt Rule</span>
                    <textarea
                      className="gg-shrine-textarea"
                      value={fam.freeformPrompt}
                      onChange={(e) =>
                        updateFamiliar(fam.id, (f) => ({
                          ...f,
                          freeformPrompt: e.target.value,
                        }))
                      }
                      placeholder="Goal, clue, guardrail & check..."
                    />
                  </label>
                )}

                {/* 1-Line Short Tip */}
                {evalItem && (
                  <div
                    className={`gg-shrine-tip ${behavior.isBad ? "is-bad" : ""}`}
                    title={evalItem.tip}
                  >
                    {evalItem.tip}
                  </div>
                )}
              </div>
            );
          })}
        </div>

        {/* Compact Footer (42px) */}
        <footer className="gg-shrine-footer">
          <div className="gg-shrine-relay">
            <div className="gg-relay-chain" aria-label="Handoff Relay Order">
              {draft.swarm.handoffOrder.map((fid, idx) => (
                <span key={fid} className="gg-relay-step">
                  <span
                    className="gg-relay-node"
                    style={{
                      borderColor: FAMILIAR_DISPLAY[fid].color,
                      color: FAMILIAR_DISPLAY[fid].color,
                    }}
                  >
                    {FAMILIAR_DISPLAY[fid].shape} {FAMILIAR_DISPLAY[fid].short}
                  </span>
                  {idx < draft.swarm.handoffOrder.length - 1 && (
                    <ArrowRight size={13} color="#94A3B8" aria-hidden="true" />
                  )}
                </span>
              ))}
            </div>

            <button
              type="button"
              className="gg-shrine-chip"
              onClick={swapRelayOrder}
              title="Swap lead helper"
            >
              <ArrowLeftRight size={12} aria-hidden="true" />
              <span>Swap</span>
            </button>

            <button
              type="button"
              className={`gg-shrine-chip gg-memory-chip ${
                sharedMemoryOn ? "is-on" : ""
              }`}
              onClick={toggleSharedMemory}
              aria-pressed={sharedMemoryOn}
              title="Share targets & prevent duplicate collisions"
            >
              <span>{sharedMemoryOn ? "✓" : "○"} Shared Memory</span>
            </button>
          </div>

          <div className="gg-shrine-actions">
            <button
              type="button"
              className="gg-btn gg-btn-sm"
              onClick={onClose}
            >
              Cancel
            </button>
            <button
              type="button"
              className="gg-btn gg-btn-primary gg-btn-sm"
              onClick={handleApply}
              disabled={isSaving}
            >
              {isSaving ? (
                <Loader2 size={14} className="gg-spin" />
              ) : (
                <Sparkles size={14} />
              )}
              <span>Apply Squad</span>
            </button>
          </div>
        </footer>
      </div>
    </div>
  );
}
