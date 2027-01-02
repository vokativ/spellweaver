// Internal Canvas entity/world types & React HUD Snapshot contract
// Shared between src/game/* and React UI (src/App.tsx, src/components/*).

import type {
  CastResponse,
  EncounterContext,
  FamiliarEvalResponse,
  FamiliarId,
  FamiliarMisbehavior,
  FamiliarSwarmConfig,
  HabitKey,
  SpellOutcome,
} from '../../shared/types.ts';

export type ZoneId = 1 | 2 | 3 | 4;

export type GameMode =
  | 'exploration'
  | 'battle_transition_in'
  | 'battle'
  | 'battle_transition_out';

export type BattlePhase =
  | 'INTRO'
  | 'SWARM_PREP'
  | 'PLAYER_COMMAND'
  | 'PLAYER_CAST'
  | 'ENEMY_TURN'
  | 'VICTORY'
  | 'REWIND';

export type BattleSlotId = 'top' | 'middle' | 'bottom' | 'front' | 'back';

export type BattleEncounterKind =
  | 'z1_tutorial'
  | 'z2_dojo_scout'
  | 'z2_dojo_ward'
  | 'z2_dojo_critic'
  | 'z3_ring_trial'
  | 'z3_swarm_trial'
  | 'z4_hydra_boss';

export interface EnemyIntent {
  kind: 'attack' | 'volley' | 'breath' | 'shuffle' | 'taunt' | 'idle';
  damage: number;
  label: string;
  targetSlot?: string;
}

export interface BattleTarget {
  id: string;
  slot: BattleSlotId;
  x: number;
  y: number;
  name: string;
  kind: 'dummy' | 'imp' | 'decoy' | 'hydra_head' | 'lantern' | 'launcher';
  hp: number;
  maxHp: number;
  isReal: boolean;
  isFragile?: boolean;
  hasShadow: boolean;
  weakness?: string;
  markedByScout?: boolean;
  verifiedByCritic?: boolean;
  intent?: EnemyIntent;
  defeated: boolean;
  flashTimer: number;
}

export interface BattleHudState {
  active: boolean;
  encounterKind: BattleEncounterKind;
  title: string;
  subtitle: string;
  phase: BattlePhase;
  round: number;
  selectedSlot: BattleSlotId | null;
  targets: Array<{
    id: string;
    slot: BattleSlotId;
    name: string;
    kind: string;
    hp: number;
    maxHp: number;
    defeated: boolean;
    isFragile?: boolean;
    intentLabel?: string;
    marked?: boolean;
    verified?: boolean;
  }>;
  ringActive: boolean;
  ringSafe: boolean;
  ringTurns: number;
  swarmStepIndex: number;
  resonanceReady: boolean;
  starterChips: string[];
  fieldScrollText?: string;
  patternHint?: string;
  lastFeedbackLine?: string;
  showDontTellHint?: string;
  /** Zone 1 Training Ground progress (absent in other encounters) */
  training?: {
    stage: number;
    total: number;
    title: string;
    help: 'full' | 'partial' | 'hint' | 'none';
  };
}

export type PlayerElement = 'fire' | 'thunder' | 'water' | 'rock';

export type SpiritAnimal = 'owl' | 'fox' | 'wolf' | 'dragon' | 'cat';

export type FamiliarEntityState =
  | 'ORBIT'
  | 'SEEK_TARGET'
  | 'ACTING'
  | 'SYNERGY_LINK'
  | 'MISBEHAVING'
  | 'COOLDOWN';

export interface ClassroomSettings {
  classroomSilentMode: boolean;
  reducedMotion: boolean;
  muted: boolean;
  musicEnabled: boolean;
  voiceCoachEnabled: boolean;
  captionsAlwaysOn: boolean;
  playerElement?: PlayerElement;
  spiritAnimal?: SpiritAnimal;
}

export interface FamiliarHudState {
  id: FamiliarId;
  name: string;
  unlocked: boolean;
  enabled: boolean;
  state: FamiliarEntityState;
  misbehavior: FamiliarMisbehavior;
  statusText: string;
}

export interface BossHudState {
  active: boolean;
  name: string;
  resolve: number;
  maxResolve: number;
  crownsRemaining: number;
  totalCrowns: number;
  phase: 1 | 2 | 3;
  tamed: boolean;
  swarmResonanceActive: boolean;
  activeWeakness: 'Frost' | 'Spark' | 'Sun' | null;
}

export interface InteractPrompt {
  label: string;
  kind: 'archway_next' | 'archway_prev' | 'archmage' | 'battle';
}

export interface HabitMasteryEntry {
  count: number;
  totalScore: number;
  avgScore: number;
}

export type HabitMasteryStats = Record<HabitKey, HabitMasteryEntry>;

export interface ProtectionRing {
  x: number;
  y: number;
  radius: number;
  element: PlayerElement;
  followsPlayer: boolean;
  safeForPlayer: boolean;
  life: number;
  maxLife: number;
  singeCooldown: number;
  turnsRemaining?: number;
}

export interface CastHistoryEntry {
  zoneId: ZoneId;
  transcript: string;
  outcome: SpellOutcome;
  spellSchool: string;
  habits: Record<HabitKey, number>;
  timestamp: number;
}

export interface MistakeRecord {
  id: string;
  zoneId: ZoneId;
  encounterKind: BattleEncounterKind;
  encounterTitle: string;
  prompt: string;
  missingHabit: HabitKey;
  whatWentWrong: string;
  fixHint: string;
  encounterContext: EncounterContext;
  requiresSource: boolean;
  checkLantern?: boolean;
  resolved: boolean;
  timestamp: number;
}

export interface VictorySummary {
  rank: string;
  totalXp: number;
  totalCasts: number;
  criticalCasts: number;
  solidCasts: number;
  miscasts: number;
  tamedImps: number;
  hydraTamed: boolean;
  habitMastery: HabitMasteryStats;
  castHistory: CastHistoryEntry[];
  mistakes?: MistakeRecord[];
  resolvedReviewHabits?: HabitKey[];
  fixedMistakesCount?: number;
  reviewCleared?: boolean;
}

export interface CaptionMessage {
  id: number;
  speaker: 'Archmage' | 'Scout' | 'Ward' | 'Critic' | 'Grimoire';
  text: string;
  tone: 'info' | 'crit' | 'solid' | 'miscast' | 'swarm';
}

export interface HudSnapshot {
  resolve: number;
  maxResolve: number;
  mana: number;
  maxMana: number;
  xp: number;
  level: number;
  levelTitle: string;
  xpToNextLevel: number;
  zoneId: ZoneId;
  zoneName: string;
  zoneSubtitle: string;
  arcaneFocusActive: boolean;
  focusBudgetPct: number;
  comboStreak: number;
  storyIntroSeen: boolean;
  familiars: FamiliarHudState[];
  swarmResonanceReady: boolean;
  boss: BossHudState;
  caption: CaptionMessage | null;
  interactPrompt: InteractPrompt | null;
  /** Zone 1 four-habit narration currently playing (null when not narrating) */
  narration: { habit: HabitKey | null; text: string } | null;
  encounter: EncounterContext;
  shrineOpen: boolean;
  victoryOpen: boolean;
  victorySummary: VictorySummary | null;
  sandboxMode: boolean;
  lastCastOutcome: SpellOutcome | null;
  lastMissingHabits: HabitKey[];
  lastBattleMistake?: MistakeRecord | null;
  mode?: GameMode;
  battle?: BattleHudState | null;
}

export interface GameEngineCallbacks {
  onHudUpdate: (snapshot: HudSnapshot) => void;
  onOpenShrine?: () => void;
  onVictory?: (summary: VictorySummary) => void;
  onTriggerStoryIntro?: () => void;
  onZoneCompleted?: (payload: {
    zoneId: ZoneId;
    zoneName: string;
    casts: CastHistoryEntry[];
    mistakes?: MistakeRecord[];
  }) => void;
}

export interface EnemyEntity {
  id: string;
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  hp: number;
  maxHp: number;
  isMirage: boolean;
  verified: boolean;
  weakSpotMarked: boolean;
  weakSpotTimer: number;
  hitFlash: number;
  poofTimer: number;
  attackCooldown: number;
  phase: number;
  callout?: string;
  calloutTimer: number;
  fromMiscast?: boolean;
  /** Zone 3 roaming pack member: its angle around the pack's centre (radians) */
  packSlot?: number;
}

export interface HazardProjectile {
  id: string;
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  color: string;
  kind: 'mud_bubble' | 'speech_ring' | 'confetti_puff';
  life: number;
  bounced?: boolean;
  harmless?: boolean;
}

export interface SwarmBlackboard {
  markedEnemyId: string | null;
  verifiedEnemyIds: Set<string>;
  poppedMirageIds: Set<string>;
  hydraRealHeadId: 'tall_tale' | 'mirage' | 'ramble' | null;
  hydraWeakness: 'Frost' | 'Spark' | 'Sun' | null;
  hydraVerified: boolean;
  wardShieldingBreath: boolean;
  resonanceActive: boolean;
  resonanceTimer: number;
}

export interface IGameEngine {
  start(): void;
  destroy(): void;
  getSnapshot(): HudSnapshot;
  setArcaneFocus(active: boolean, activeHabits?: HabitKey[]): void;
  notifyFocusActivity(): void;
  completeStoryIntro(): void;
  playMicReadyCue(): void;
  cancelVoiceCoach(): void;
  speakArchmageLine(text: string): void;
  applyCastResult(result: CastResponse, transcript: string): void;
  updateFamiliarConfig(config: FamiliarSwarmConfig, evalResponse?: FamiliarEvalResponse | null): void;
  getFamiliarConfig(): FamiliarSwarmConfig;
  jumpToZone(zoneId: ZoneId): void;
  jumpToZoneFromMenu(zoneId: ZoneId): void;
  setClassroomSettings(settings: Partial<ClassroomSettings>): void;
  setOfflineMode?(mode: 'auto' | 'simulator' | 'live', staticOffline: boolean, serverKeyConfigured: boolean): void;
  setStaticOffline?(offline: boolean): void;
  setShrineOpen(open: boolean): void;
  setPaused(paused: boolean): void;
  pingFamiliar(index: 1 | 2 | 3): void;
  resetGame(sandbox?: boolean): void;
  clearProgress?(): void;
  recordMistakeReviewFix?(
    mistakeId: string,
    habit: HabitKey,
    allCleared?: boolean
  ): VictorySummary | null;
  triggerInteract(): void;
}
