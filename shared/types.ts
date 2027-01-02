/**
 * Shared TypeScript interfaces for Spellweaver frontend & API contracts.
 */

export type HabitKey =
  | "clear_goal"
  | "context_pointing"
  | "constraints_guardrails"
  | "verification";

export type SpellOutcome = "critical" | "solid" | "miscast";

export type SpellSchool =
  | "solar_bolt"
  | "arcane_ward"
  | "truth_pulse"
  | "swarm_command"
  | "vague_fizzle";

export type MiscastCause =
  | "none"
  | "missing_goal"
  | "missing_context"
  | "missing_constraints"
  | "missing_verification";

export type CastEngine = "gemini-decision-1" | "simulator";

export type VerificationKind =
  | "source_grounded_check"
  | "bare_check"
  | "none_or_refused";

export type FallbackReason =
  | null
  | "no_api_key"
  | "forced_simulator"
  | "api_timeout"
  | "api_error"
  | "invalid_api_key"
  | "model_unavailable"
  | "quota_exceeded"
  | "rate_limited"
  | "server_unreachable";

export type FamiliarId = "scout_sprite" | "ward_golem" | "critic_wisp";

export type FamiliarRole = "scout" | "ward" | "critic";

export type FamiliarTrigger = "boost" | "misfire" | "idle";

export type FamiliarMisbehavior =
  | "none"
  | "butterfly_distraction"
  | "wild_guessing"
  | "wrong_way_shield"
  | "gullible_stamp"
  | "too_many_cooks";

export type PresetId =
  | "storybook_starter"
  | "cautious_shield"
  | "myth_buster"
  | "hydra_triad"
  | "chaos_demo"
  | null;

export interface HighlightSpan {
  habit: HabitKey;
  text: string;
  start: number;
  end: number;
}

export interface HabitScore {
  probability: number;
  passed: boolean;
}

export interface EncounterContext {
  zoneId: string;
  lessonId?: string;
  targetName: string;
  targetWeakSpot: string;
  hazards: string[];
  activeFamiliars: FamiliarId[];
  requiredHabits: HabitKey[];
  habitWeights?: Partial<Record<HabitKey, number>>;
  /** false: this battle never shows AI tips (its own lesson lines coach), so don't write any */
  aiTips?: boolean;
  /** Optional on-screen Field Scroll / source-of-truth rule for grounded verification */
  sourceArtifact?: string;
}

export interface CastRequest {
  transcript: string;
  inputMethod: "voice" | "text" | "chip";
  audio?: {
    base64: string;
    mimeType: string;
  } | null;
  encounter: EncounterContext;
  options?: {
    enableAiTips?: boolean;
    audienceLevel?: "all_ages" | "primary" | "adult";
  };
}

export interface CastResponse {
  engine: CastEngine;
  latencyMs: number;
  fallbackReason: FallbackReason;
  outcome: SpellOutcome;
  spellPower: number;
  damageMultiplier: number;
  manaDelta: number;
  xpReward: number;
  wordyDrain: boolean;
  spellSchool: SpellSchool;
  miscastCause: MiscastCause;
  spawnHallucinationImp: boolean;
  sourceVerified?: boolean;
  verificationKind?: VerificationKind;
  habits: Record<HabitKey, HabitScore>;
  highlights: HighlightSpan[];
  familiarTriggers: Record<FamiliarId, FamiliarTrigger>;
  coachTip: string;
  usage: {
    inputTokens: number;
    outputTokens: number;
  };
}

export interface HealthResponse {
  ok: boolean;
  serverKeyConfigured: boolean;
  defaultMode: "live" | "simulator";
  models: {
    decisions: string;
    tips: string;
  };
}

export interface FamiliarConstraints {
  maxManaPerAction: number;
  reserveManaPct: number;
  leashRadiusPx: number;
  neverTarget: Array<"decor" | "butterflies" | "decoys" | "allies">;
}

export interface FamiliarVerification {
  checkBeforeActing: boolean;
  requireEvidence: "none" | "aura_match" | "shadow_check" | "critic_ping";
}

export interface FamiliarConfig {
  id: FamiliarId;
  enabled: boolean;
  role: FamiliarRole;
  goal: string;
  contextRule: string;
  constraints: FamiliarConstraints;
  verification: FamiliarVerification;
  freeformPrompt: string;
}

export interface SwarmRules {
  handoffOrder: FamiliarId[];
  sharedBlackboard: boolean;
  preventDuplicateTargets: boolean;
}

export interface FamiliarSwarmConfig {
  mode: "guided" | "freeform";
  presetId: PresetId;
  displayName?: string;
  description?: string;
  familiars: FamiliarConfig[];
  swarm: SwarmRules;
}

export interface FamiliarEvalItem {
  clearGoal: number;
  contextPointing: number;
  constraints: number;
  verification: number;
  swarmSync: number;
  overall: number;
  misbehavior: FamiliarMisbehavior;
  tip: string;
}

export interface FamiliarEvalResponse {
  engine: CastEngine;
  latencyMs: number;
  fallbackReason: FallbackReason;
  familiars: Record<FamiliarId, FamiliarEvalItem>;
  swarmScore: number;
  swarmResonanceReady: boolean;
  coachTip: string;
}
