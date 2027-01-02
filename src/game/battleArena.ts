// Tactical Battle Arena (FF / HoMM Spatial Turn-Based Combat)
// 1280x720 Canvas renderer + Calm Thinking / Arcade Resolution turn state machine.

import { analyzePromptLocally, extractSpatialSlot, hasSourceCheck } from '../../shared/promptEvaluator.js';
import {
  TRAINING_STAGES,
  TRAINING_MISS_LINES,
  TRAINING_PASS_LINES,
  TRAINING_LUCKY_LINES,
  TRAINING_LUCKY_GUARD_LINE,
  TRAINING_NEED_SOURCE_LINE,
  judgeTrainingCast,
  trainingChips,
} from '../../shared/trainingGround.js';
import { describeTarget, evaluateProtectionRingRules, protectsFragile } from '../../shared/targetLooks.js';
import { BATTLE_LINES } from '../../shared/narration.js';
import {
  HELPER_STAGES,
  HELPER_INFO,
  LESSON_STEPS,
  judgeHelperCast,
  judgeHelperInstruction,
  splitHelperSpell,
  helperChips,
  teachChips,
} from '../../shared/helperLessons.js';
import type { FamiliarId, HabitKey } from '../../shared/types.ts';
import { buildBattleHydraHeads, pickNextHydraRealIndex } from './bossHydra.ts';
import { assetUrl } from './assetUrl.ts';
import { EffectsManager } from './effects.ts';
import { playtest } from './playtest.ts';
import { evaluateBattleSwarmConfig, type BattleSwarmSummary } from './familiars.ts';
import { PALETTE, RUNE_SPECS, drawRuneShape, type HabitRuneKey } from './palette.ts';
import {
  drawDojoLauncher,
  drawFamiliar,
  drawImp,
  drawProtectionRing,
  drawTrainingDummy,
  drawWizard,
  type FamiliarRenderState,
} from './sprites.ts';
import type {
  BattleEncounterKind,
  BattleHudState,
  BattlePhase,
  BattleSlotId,
  BattleTarget,
  EnemyIntent,
  PlayerElement,
  ProtectionRing,
  SpiritAnimal,
} from './types.ts';

export interface BattleCallbacks {
  onCaption: (speaker: string, text: string, mood?: string) => void;
  onAudioEvent?: (
    kind: 'cast' | 'hit' | 'crit' | 'miscast' | 'ring' | 'victory' | 'enemy_hit' | 'swarm'
  ) => void;
  onVictory: (kind: BattleEncounterKind) => void;
  /** Several misses / lucky guesses in a row: ask a stronger model what keeps going wrong. */
  onStuck?: (payload: StuckPayload) => void;
  /** A lesson judged the last spell (may come after the strike animation). */
  onAttemptVerdict?: (
    outcome: AttemptOutcome,
    detail?: { missingHabit?: HabitKey | null; feedbackLine?: string; creditedHabits?: HabitKey[] }
  ) => void;
  /** True while the wizard is still talking: the next instruction waits instead of cutting him off. */
  isVoiceBusy?: () => boolean;
  onRewind: (kind: BattleEncounterKind) => void;
  onPlayerDamage: (amount: number) => void;
  onPlayerManaDelta: (delta: number) => void;
}

interface BattleProjectile {
  fromX: number;
  fromY: number;
  toX: number;
  toY: number;
  progress: number;
  duration: number;
  color: string;
  secondaryColor: string;
  radius: number;
  arcHeight: number;
  isEnemy: boolean;
  onArrive?: () => void;
}

interface FamiliarSlotVisual {
  id: FamiliarId;
  x: number;
  y: number;
  state: FamiliarRenderState['state'];
  callout?: string;
  calloutTimer: number;
  shieldAngle: number;
  activeHighlight: number;
  phase: number;
}

interface AmbientMote {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  alpha: number;
  phase: number;
}

interface EncounterSpec {
  title: string;
  subtitle: string;
  theme: 'meadow' | 'dojo' | 'ruins' | 'summit';
  activeFamiliars: FamiliarId[];
  starterChips: string[];
  showDontTellHint: string;
  heroWhisperCue: string;
  victoryTakeaway: string;
  introSpeaker: string;
  introLine: string;
}

const HERO_POS = { x: 240, y: 335 };
/** Longest we hold the next line for the wizard to finish talking (seconds). */
const VOICE_HOLD_CAP = 9;

const FAMILIAR_ANCHORS: Record<FamiliarId, { x: number; y: number }> = {
  scout_sprite: { x: 148, y: 218 },
  ward_golem: { x: 342, y: 348 },
  critic_wisp: { x: 155, y: 440 },
};

const FAMILIAR_ROLE_TAGS: Record<FamiliarId, string> = {
  scout_sprite: 'Scout • Spot',
  critic_wisp: 'Critic • Check',
  ward_golem: 'Ward • Shield',
};

const SLOT_COORDS: Record<BattleSlotId, { x: number; y: number }> = {
  top: { x: 925, y: 205 },
  middle: { x: 1035, y: 325 },
  bottom: { x: 910, y: 440 },
  front: { x: 785, y: 330 },
  back: { x: 1115, y: 325 },
};

const LANTERN_POS = { x: 565, y: 335 };

// Zone 2 dojo lessons: helpers named in the spell, one new helper per lesson
type HelperName = 'scout' | 'ward' | 'critic';
const HELPER_FAMILIAR: Record<HelperName, FamiliarId> = {
  scout: 'scout_sprite',
  ward: 'ward_golem',
  critic: 'critic_wisp',
};
const HELPER_COLOR: Record<HelperName, string> = {
  scout: PALETTE.runeContext,
  ward: PALETTE.runeConstraints,
  critic: PALETTE.runeVerification,
};
// Clear of the coach panel under the hero (y >= 430) and the compact chemistry cards (y <= 194)
const LESSON_ANCHORS: Record<FamiliarId, { x: number; y: number }> = {
  scout_sprite: { x: 118, y: 318 },
  ward_golem: { x: 372, y: 318 },
  critic_wisp: { x: 112, y: 388 },
};
const LESSON_KIND_STAGE: Partial<Record<BattleEncounterKind, number>> = {
  z2_dojo_scout: 0,
  z2_dojo_ward: 1,
  z2_dojo_critic: 2,
};
type LessonVerdict = ReturnType<typeof judgeHelperCast>;
export type AttemptOutcome = 'pass' | 'lucky' | 'miss';
export interface StuckPayload {
  token: number;
  screenGoal: string;
  board: string;
  attempts: Array<{ spell: string; outcome: AttemptOutcome; what: string }>;
}
const LUCKY_GENERIC_LINE = BATTLE_LINES.luckyGeneric;
type TeachHelper = HelperName | 'team';
type LessonStep = { kind: 'meet' | 'teach' | 'fight'; helper?: TeachHelper; stage?: number };
/** Chemistry board used while meeting/teaching each helper. */
const TEACH_STAGE: Record<TeachHelper, number> = { scout: 0, ward: 1, critic: 2, team: 3 };
/** The helper(s) each lesson introduces; earlier helpers arrive already taught. */
const LESSON_NEW_HELPERS: Record<string, TeachHelper[]> = {
  z2_dojo_scout: ['scout'],
  z2_dojo_ward: ['ward'],
  z2_dojo_critic: ['critic', 'team'],
};
const stripHelperName = (t: string) =>
  t.replace(/^\s*(scout|sprite|ward|golem|critic|wisp|team|everyone|everybody|all of you)\b[\s,:\-–—]*/i, '').trim();

const ELEMENT_WORDS: Record<PlayerElement, string> = {
  fire: 'fire',
  thunder: 'lightning',
  water: 'water',
  rock: 'rock',
};

const TRAINING_TRACK = [
  { label: 'What', color: PALETTE.runeGoal },
  { label: 'Which', color: PALETTE.runeContext },
  { label: 'Avoid', color: PALETTE.runeConstraints },
  { label: 'Check', color: PALETTE.runeVerification },
  { label: 'All four', color: PALETTE.feedbackCrit },
];

const BATTLE_BG_URLS: Record<EncounterSpec['theme'], string> = {
  meadow: assetUrl('assets/battle/bg-meadow.png'),
  dojo: assetUrl('assets/battle/bg-dojo.png'),
  ruins: assetUrl('assets/battle/bg-ruins.png'),
  summit: assetUrl('assets/battle/bg-hydra.png'),
};

const battleBgCache: Partial<Record<EncounterSpec['theme'], HTMLImageElement>> = {};

function getBattleBgImage(theme: EncounterSpec['theme']): HTMLImageElement | null {
  if (typeof Image === 'undefined') return null;
  let img = battleBgCache[theme];
  if (!img) {
    img = new Image();
    img.src = BATTLE_BG_URLS[theme];
    battleBgCache[theme] = img;
  }
  return img;
}

function preloadBattleBgImages(): void {
  if (typeof Image === 'undefined') return;
  (['meadow', 'dojo', 'ruins', 'summit'] as const).forEach((theme) => {
    getBattleBgImage(theme);
  });
}

const ENCOUNTER_SPECS: Record<BattleEncounterKind, EncounterSpec> = {
  z1_tutorial: {
    title: 'Observatory Meadow — Training Ground',
    subtitle: 'Four habits, one dummy at a time (no timer)',
    theme: 'meadow',
    activeFamiliars: [],
    starterChips: [
      'Frost bolt middle dummy',
      'Check which dummy is real, then hit it',
      'Fire bolt the real dummy, check it first',
    ],
    showDontTellHint:
      'Real targets look solid. Mirages are see-through and flicker.',
    heroWhisperCue: 'Solid or see-through?',
    victoryTakeaway: 'At work or school: say what you want, point to the exact thing, say what to avoid, and ask it to check.',
    introSpeaker: 'Archmage',
    introLine:
      'Welcome to tactical spellcraft! Click a slot or name it in your spell — take all the time you need.',
  },
  z2_dojo_scout: {
    title: 'Summoning Circle — Meet the Scout',
    subtitle: 'Context: tell your Scout which one, then strike',
    theme: 'dojo',
    activeFamiliars: ['scout_sprite'],
    starterChips: [],
    showDontTellHint: 'The real imp is solid purple. Tell the Scout how to spot it.',
    heroWhisperCue: '',
    victoryTakeaway: 'At work or school: point AI to the exact thing it needs.',
    introSpeaker: 'Archmage',
    introLine: 'Meet the Scout! Tell it which one to find, then strike.',
  },

  z2_dojo_ward: {
    title: 'Summoning Circle — Meet the Ward',
    subtitle: 'Guardrails: tell your Ward what to protect',
    theme: 'dojo',
    activeFamiliars: ['scout_sprite', 'ward_golem'],
    starterChips: [],
    showDontTellHint: 'The lantern is fragile. Give the Ward a job: protect it.',
    heroWhisperCue: '',
    victoryTakeaway: 'At work or school: tell each AI what it must not touch.',
    introSpeaker: 'Archmage',
    introLine: 'Meet the Ward! Give the Scout its job, and tell the Ward what to protect.',
  },

  z2_dojo_critic: {
    title: 'Summoning Circle — Meet the Critic',
    subtitle: 'Verification and team sync: one job each, shared rules',
    theme: 'dojo',
    activeFamiliars: ['scout_sprite', 'ward_golem', 'critic_wisp'],
    starterChips: [],
    showDontTellHint: 'Twins! Only a check tells them apart.',
    heroWhisperCue: '',
    victoryTakeaway: "At work or school: give each AI one job and shared rules, so they don't trip over each other.",
    introSpeaker: 'Archmage',
    introLine: 'Meet the Critic! Give all three helpers a job.',
  },

  z3_ring_trial: {
    title: 'Garden Ruins — Protective Ring Trial',
    subtitle: 'Guardrails: Cast a Safe Ring that moves with you & does not hurt you',
    theme: 'ruins',
    activeFamiliars: [],
    starterChips: [
      'Safe protection ring that moves with me',
      "Shield ring that follows me, doesn't hurt me",
      'Ring that follows me and never burns me',
    ],
    showDontTellHint:
      'Both Imps telegraph a heavy Volley! A Safe Protection Ring absorbs & reflects the volley.',
    heroWhisperCue: 'Add: "moves with me!"',
    victoryTakeaway: 'At work or school: clear safety rules protect you before AI takes action.',
    introSpeaker: 'Archmage',
    introLine:
      'Two Volley Imps aim at you! Cast a Protection Ring with safety guardrails ("moves with me, doesn\'t hurt me").',
  },
  z3_swarm_trial: {
    title: 'Garden Ruins — Team Trial',
    subtitle: 'Your helpers remember their jobs: Scout finds, Ward guards the lantern, Critic checks',
    theme: 'ruins',
    activeFamiliars: ['scout_sprite', 'critic_wisp', 'ward_golem'],
    starterChips: [],
    showDontTellHint: 'Your helpers follow the jobs you taught them in the Summoning Circle. Cast your spell.',
    heroWhisperCue: 'Your team is with you!',
    victoryTakeaway: 'At work or school: once AI helpers have clear jobs, you only need to say what you want.',
    introSpeaker: 'Archmage',
    introLine:
      'Your helpers remember the jobs you taught them! Just cast your spell and watch them help — or guide any helper you skipped.',
  },
  z4_hydra_boss: {
    title: 'Highland Temple — The Hallucination Hydra',
    subtitle: 'All three heads look real. Check the Field Scroll and keep the Temple Lantern safe.',
    theme: 'summit',
    activeFamiliars: ['scout_sprite', 'critic_wisp', 'ward_golem'],
    starterChips: [],
    showDontTellHint: 'All three heads look real. Read the Field Scroll in the top-right corner!',
    heroWhisperCue: 'Check the Field Scroll!',
    victoryTakeaway: 'At work or school: a confident answer is not proof. Check the real source yourself before trusting it.',
    introSpeaker: 'Archmage',
    introLine:
      'All three Hydra heads look completely real! Read the Field Scroll in the top-right corner, protect the Temple Lantern, and ask your spell to check the Field Scroll before striking.',
  },
};

const RING_SPELL_RE = /\b(ring|shield|ward|barrier|protect|protection|guard|bubble|cover|fortress)\b/i;
const RING_LINES = { static: BATTLE_LINES.ringStatic, burns: BATTLE_LINES.ringBurns, both: BATTLE_LINES.ringBoth };
/** How far the wizard hops aside when a volley comes (an unmoving ring is left behind). */
const HERO_DODGE_PX = 72;

export class BattleArena {
  private callbacks: BattleCallbacks;
  private effects = new EffectsManager();

  private active = false;
  private encounterKind: BattleEncounterKind = 'z1_tutorial';
  private phase: BattlePhase = 'INTRO';
  private phaseTimer = 0;
  private round = 1;

  private playerHp = 100;
  private playerMaxHp = 100;
  private playerMp = 100;
  private playerMaxMp = 100;
  private playerElement: PlayerElement = 'fire';
  private spiritAnimal: SpiritAnimal = 'owl';
  private reducedMotion = false;

  private targets: BattleTarget[] = [];
  private selectedSlot: BattleSlotId | null = null;

  // Protection Ring state
  private ringActive = false;
  private ringSafe = false;
  private ringTurns = 0;
  private ringMoves = false;
  private ringHarmless = false;
  private ringLessonLine: string | null = null; // explained once the volley has shown the flaw
  private heroDodge = 0;
  private heroDodgeTarget = 0;

  // Swarm prep & Test Run state
  private swarmStepIndex = -1;
  private swarmOrder: FamiliarId[] = ['scout_sprite', 'critic_wisp', 'ward_golem'];
  private activeFamiliarIds: FamiliarId[] = [];
  /** Helpers who stand by in a trial that isn't about them (shown, never part of the swarm logic). */
  private escortFamiliarIds: FamiliarId[] = [];
  private swarmSummary: BattleSwarmSummary = evaluateBattleSwarmConfig(null);
  private wardBarrierActive = false;
  private resonanceReady = false;

  // Hydra Boss shared state
  private hydraBossHp = 240;
  private hydraBossMaxHp = 240;
  private hydraRealIndex = 0;
  private hydraTamedAt = -1;
  private hydraTamed = false;
  private hydraTameAnim = 0;
  private hydraHitFlash = 0;

  // Visuals & animation
  private familiarVisuals: Record<FamiliarId, FamiliarSlotVisual>;
  private projectiles: BattleProjectile[] = [];
  private motes: AmbientMote[] = [];
  private wizardFlashTimer = 0;
  private wizardWobbleTimer = 0;
  private wizardHopTimer = 0;
  private wizardCastPoseTimer = 0;
  private heroLungeOffset = 0;
  private targetRecoil = new Map<string, number>();
  private heroWhisperText = '';
  private heroWhisperAccent: string = PALETTE.runeGoal;
  private activeRune: HabitRuneKey = 'goal';
  private bannerText = '';
  private bannerSubtext = '';
  private bannerTimer = 0;

  private lastFeedbackLine?: string;
  private showDontTellHint?: string;
  private victoryNotified = false;
  private awaitingVictoryContinue = false;
  private rewindNotified = false;
  private rewindReason = '';

  // Zone 1 Training Ground (rules in shared/trainingGround.js). Survives reset() so a
  // rewind in the finale restarts the finale, not dummy 1.
  private trainingStage = 0;
  // Zone 2 helper lessons
  private lessonStage = 0;
  private lessonMemory = { teamRule: false };
  private lessonAdvanceTimer = 0;
  private lessonStrikeTimer = 0;
  private lessonStrike: (() => void) | null = null;
  private lessonChemistry: LessonVerdict['chemistry'] | null = null;
  private draftChemistry: LessonVerdict['chemistry'] | null = null;
  private helperFlights = new Map<FamiliarId, { toX: number; toY: number; t: number; dur: number }>();
  // Meet → Teach → Fight: each helper's instruction is taught once and saved (like custom
  // instructions for an AI agent). Saved jobs survive reset() so later lessons keep them.
  private lessonStepIndex = 0;
  private awaitingStepContinue = false;
  private savedHelperJobs: Partial<Record<TeachHelper, string>> = {};
  /** This cast, the Ward (taught in Zone 2) is keeping the lantern safe. */
  private wardGuardsLantern = false;
  private lessonQueue: Array<{ t: number; fn: () => void; afterVoice?: boolean; waited?: number }> = [];
  /** Seconds spent holding the next stage / step while the wizard finishes a sentence. */
  private voiceHold = 0;
  // Struggle tracking (all battles): after 2 non-passes in a row, a stronger model coaches
  private attemptLog: StuckPayload['attempts'] = [];
  private missStreak = 0;
  private lastSpell = '';
  private encounterToken = 0;
  private trainingAdvanceTimer = 0;
  private trainingMendTimer = 0;
  private trainingMisses = 0;
  private draftHasGuardrail = false;
  private scrollFlashTimer = 0;
  private scrollChecked = false;

  constructor(callbacks: BattleCallbacks) {
    this.callbacks = callbacks;
    this.familiarVisuals = this.createDefaultFamiliarVisuals();
    this.seedAmbientMotes();
    preloadBattleBgImages();
  }

  private createDefaultFamiliarVisuals(): Record<FamiliarId, FamiliarSlotVisual> {
    return {
      scout_sprite: {
        id: 'scout_sprite',
        x: FAMILIAR_ANCHORS.scout_sprite.x,
        y: FAMILIAR_ANCHORS.scout_sprite.y,
        state: 'ORBIT',
        calloutTimer: 0,
        shieldAngle: 0,
        activeHighlight: 0,
        phase: 0,
      },
      ward_golem: {
        id: 'ward_golem',
        x: FAMILIAR_ANCHORS.ward_golem.x,
        y: FAMILIAR_ANCHORS.ward_golem.y,
        state: 'ORBIT',
        calloutTimer: 0,
        shieldAngle: 0,
        activeHighlight: 0,
        phase: 2.1,
      },
      critic_wisp: {
        id: 'critic_wisp',
        x: FAMILIAR_ANCHORS.critic_wisp.x,
        y: FAMILIAR_ANCHORS.critic_wisp.y,
        state: 'ORBIT',
        calloutTimer: 0,
        shieldAngle: 0,
        activeHighlight: 0,
        phase: 4.2,
      },
    };
  }

  private seedAmbientMotes(): void {
    this.motes = [];
    for (let i = 0; i < 28; i++) {
      this.motes.push({
        x: Math.random() * 1280,
        y: 80 + Math.random() * 540,
        vx: (Math.random() - 0.5) * 16,
        vy: -6 - Math.random() * 14,
        size: 2 + Math.random() * 3,
        alpha: 0.35 + Math.random() * 0.45,
        phase: Math.random() * Math.PI * 2,
      });
    }
  }

  isActive(): boolean {
    return this.active;
  }

  getTrainingStage(): number {
    return this.trainingStage;
  }

  resetTraining(stage = 0): void {
    this.trainingStage = Math.max(0, Math.min(TRAINING_STAGES.length - 1, stage));
    this.trainingAdvanceTimer = 0;
    this.trainingMendTimer = 0;
    this.trainingMisses = 0;
  }

  /** Live preview while typing: the splash circle shrinks once the draft has a guardrail,
   *  and in the dojo the chemistry cards update as the player names helpers. */
  setDraftPrompt(text: string): void {
    this.draftHasGuardrail = Boolean(
      text && analyzePromptLocally(text).habits.constraints_guardrails?.passed
    );
    this.draftChemistry = this.isDojoLesson() && text.trim() ? this.currentChemistry(text) : null;
  }

  /** Forget every taught helper job (replaying the dojo from the start). */
  clearSavedHelperJobs(): void {
    this.savedHelperJobs = {};
  }

  getSavedHelperJobs(): Partial<Record<TeachHelper, string>> {
    return { ...this.savedHelperJobs };
  }

  setSavedHelperJobs(jobs: Partial<Record<TeachHelper, string>>): void {
    this.savedHelperJobs = { ...jobs };
  }

  seedDefaultHelperJobs(): void {
    for (const h of ['scout', 'ward', 'critic', 'team'] as TeachHelper[]) {
      if (!this.savedHelperJobs[h]) this.savedHelperJobs[h] = HELPER_INFO[h].example;
    }
  }

  isDojoLesson(): boolean {
    return LESSON_KIND_STAGE[this.encounterKind] !== undefined;
  }

  getLessonStage(): number {
    return this.lessonStage;
  }

  /** Habits the player is actually expected to write on the current battle step. */
  getRequiredHabitsForScoring(): HabitKey[] {
    if (this.encounterKind === 'z1_tutorial') {
      return [...TRAINING_STAGES[this.trainingStage].required] as HabitKey[];
    }
    if (this.isDojoLesson()) {
      const step = this.lessonStep();
      if (step?.kind === 'teach' && step.helper) {
        return [HELPER_INFO[step.helper].habit as HabitKey];
      }
      return ['clear_goal'];
    }
    if (this.encounterKind === 'z3_ring_trial') {
      return ['clear_goal', 'constraints_guardrails'];
    }
    if (this.encounterKind === 'z3_swarm_trial') {
      const req: HabitKey[] = ['clear_goal'];
      if (!this.savedHelperJobs.scout) req.push('context_pointing');
      if (!this.savedHelperJobs.ward) req.push('constraints_guardrails');
      if (!this.savedHelperJobs.critic) req.push('verification');
      return req;
    }
    return ['clear_goal', 'context_pointing', 'constraints_guardrails', 'verification'];
  }

  reset(): void {
    this.active = false;
    this.lessonQueue = [];
    this.voiceHold = 0;
    this.attemptLog = [];
    this.missStreak = 0;
    this.encounterToken += 1;
    this.awaitingStepContinue = false;
    this.phase = 'INTRO';
    this.phaseTimer = 0;
    this.round = 1;
    this.targets = [];
    this.selectedSlot = null;
    this.ringActive = false;
    this.ringSafe = false;
    this.ringMoves = false;
    this.ringHarmless = false;
    this.ringLessonLine = null;
    this.heroDodge = 0;
    this.heroDodgeTarget = 0;
    this.ringTurns = 0;
    this.swarmStepIndex = -1;
    this.wardBarrierActive = false;
    this.resonanceReady = false;
    this.projectiles = [];
    this.lastFeedbackLine = undefined;
    this.showDontTellHint = undefined;
    this.victoryNotified = false;
    this.awaitingVictoryContinue = false;
    this.lessonAdvanceTimer = 0;
    this.lessonStrikeTimer = 0;
    this.lessonStrike = null;
    this.helperFlights.clear();
    this.rewindNotified = false;
    this.familiarVisuals = this.createDefaultFamiliarVisuals();
    this.effects = new EffectsManager();
  }

  startEncounter(
    kind: BattleEncounterKind,
    playerState: { hp: number; maxHp: number; mp: number; maxMp: number; avatarStyle?: any },
    swarmConfig: any,
    familiarStates?: any[]
  ): void {
    this.reset();
    this.active = true;
    this.encounterKind = kind;
    this.playerHp = Math.max(1, playerState.hp ?? 100);
    this.playerMaxHp = Math.max(1, playerState.maxHp ?? 100);
    this.playerMp = Math.max(0, playerState.mp ?? 100);
    this.playerMaxMp = Math.max(1, playerState.maxMp ?? 100);

    this.applyAvatarStyle(playerState.avatarStyle);
    this.swarmSummary = evaluateBattleSwarmConfig(swarmConfig);
    this.swarmOrder = [...this.swarmSummary.handoffOrder];

    const spec = ENCOUNTER_SPECS[kind];
    this.showDontTellHint = spec.showDontTellHint;
    this.heroWhisperText = spec.heroWhisperCue;
    this.heroWhisperAccent = PALETTE.runeGoal;
    this.heroLungeOffset = 0;
    this.targetRecoil.clear();
    this.lastFeedbackLine = undefined;
    this.scrollFlashTimer = 0;
    this.scrollChecked = false;

    // Determine which familiars appear in this encounter
    if (spec.activeFamiliars.length > 0) {
      this.activeFamiliarIds = [...spec.activeFamiliars];
    } else {
      this.activeFamiliarIds = [];
    }
    // The Ring Trial is the player's own guardrail, but the helpers taught in Zone 2 still
    // travel with the player: show them standing by so the team doesn't vanish between zones.
    this.escortFamiliarIds = kind === 'z3_ring_trial' ? ['scout_sprite', 'ward_golem', 'critic_wisp'] : [];
    for (const id of this.escortFamiliarIds) {
      this.familiarVisuals[id].x = FAMILIAR_ANCHORS[id].x;
      this.familiarVisuals[id].y = FAMILIAR_ANCHORS[id].y;
      this.familiarVisuals[id].state = 'ORBIT';
      this.familiarVisuals[id].callout = undefined;
    }

    const lessonStart = LESSON_KIND_STAGE[kind];
    if (lessonStart !== undefined) {
      this.lessonStage = lessonStart;
      this.lessonStepIndex = 0;
      this.lessonQueue = [];
      this.awaitingStepContinue = false;
      // Helpers from earlier lessons arrive already taught (fallback if progress was restored)
      const fresh = LESSON_NEW_HELPERS[kind] ?? [];
      for (const h of HELPER_STAGES[lessonStart].helpers as HelperName[]) {
        if (!fresh.includes(h) && !this.savedHelperJobs[h]) this.savedHelperJobs[h] = HELPER_INFO[h].example;
      }
      for (const h of fresh) delete this.savedHelperJobs[h];
      this.lessonMemory = { teamRule: Boolean(this.savedHelperJobs.team) };
      this.lessonChemistry = null;
      this.draftChemistry = null;
      this.activeFamiliarIds = (HELPER_STAGES[lessonStart].helpers as HelperName[]).map((h) => HELPER_FAMILIAR[h]);
      for (const id of this.activeFamiliarIds) {
        this.familiarVisuals[id].x = LESSON_ANCHORS[id].x;
        this.familiarVisuals[id].y = LESSON_ANCHORS[id].y;
        this.familiarVisuals[id].state = 'ORBIT';
      }
    }

    this.setupEncounterTargets(kind);
    if (kind === 'z1_tutorial') {
      this.selectedSlot = this.trainingStage === 0 ? 'middle' : null;
    } else if (lessonStart !== undefined || kind === 'z4_hydra_boss' || kind === 'z3_swarm_trial') {
      this.selectedSlot = null; // never highlight the real target before the player checks
    } else {
      this.selectFirstHostileTarget();
    }

    this.phase = 'INTRO';
    this.phaseTimer = 0.85;
    this.bannerText = spec.title.split('—')[1]?.trim() || spec.title;
    this.bannerSubtext = 'TACTICAL BATTLE';
    this.bannerTimer = 1.1;

    if (kind === 'z1_tutorial') {
      this.announceTrainingStage();
      return;
    }
    if (lessonStart !== undefined) {
      this.selectedSlot = null; // the Scout finds it; never point at the answer
      this.enterLessonStep(true);
      return;
    }
    this.callbacks.onCaption(spec.introSpeaker, spec.introLine, 'info');
  }

  private applyAvatarStyle(avatarStyle?: any): void {
    if (!avatarStyle) return;
    const el = avatarStyle.playerElement ?? avatarStyle.element;
    if (el === 'fire' || el === 'thunder' || el === 'water' || el === 'rock') {
      this.playerElement = el;
    }
    if (
      avatarStyle.spiritAnimal === 'owl' ||
      avatarStyle.spiritAnimal === 'fox' ||
      avatarStyle.spiritAnimal === 'wolf' ||
      avatarStyle.spiritAnimal === 'dragon' ||
      avatarStyle.spiritAnimal === 'cat'
    ) {
      this.spiritAnimal = avatarStyle.spiritAnimal;
    }
    if (typeof avatarStyle.reducedMotion === 'boolean') {
      this.reducedMotion = avatarStyle.reducedMotion;
      this.effects.setReducedMotion(avatarStyle.reducedMotion);
    }
  }

  private setupEncounterTargets(kind: BattleEncounterKind): void {
    this.targets = [];
    this.hydraTamed = false;
    this.hydraTamedAt = -1;
    this.hydraTameAnim = 0;
    this.hydraHitFlash = 0;

    if (kind === 'z1_tutorial') {
      this.targets = this.buildTrainingBoard(this.trainingStage);
      return;
    }
    if (LESSON_KIND_STAGE[kind] !== undefined) {
      this.targets = this.buildLessonBoard(this.lessonBoardKey());
      return;
    }

    if (kind === 'z2_dojo_scout') {
      this.targets = [
        {
          id: 'dojo-scout-real',
          slot: 'top',
          x: SLOT_COORDS.top.x,
          y: SLOT_COORDS.top.y,
          name: 'Armored Dummy',
          kind: 'dummy',
          hp: 80,
          maxHp: 80,
          isReal: true,
          hasShadow: true,
          weakness: 'Spark',
          intent: { kind: 'idle', damage: 0, label: '🎯 Spark' },
          defeated: false,
          flashTimer: 0,
        },
        {
          id: 'dojo-scout-decoy',
          slot: 'bottom',
          x: SLOT_COORDS.bottom.x,
          y: SLOT_COORDS.bottom.y,
          name: 'Holo Decoy',
          kind: 'decoy',
          hp: 40,
          maxHp: 40,
          isReal: false,
          hasShadow: false,
          intent: { kind: 'taunt', damage: 0, label: '👻 Mirage' },
          defeated: false,
          flashTimer: 0,
        },
      ];
      return;
    }

    if (kind === 'z2_dojo_ward') {
      this.targets = [
        {
          id: 'dojo-ward-launcher',
          slot: 'front',
          x: SLOT_COORDS.front.x,
          y: SLOT_COORDS.front.y,
          name: 'Bubble Launcher',
          kind: 'launcher',
          hp: 85,
          maxHp: 85,
          isReal: true,
          hasShadow: true,
          intent: { kind: 'attack', damage: 14, label: '🫧 14' },
          defeated: false,
          flashTimer: 0,
        },
      ];
      return;
    }

    if (kind === 'z2_dojo_critic') {
      this.targets = [
        {
          id: 'dojo-critic-real',
          slot: 'top',
          x: SLOT_COORDS.top.x,
          y: SLOT_COORDS.top.y,
          name: 'Glitch Imp',
          kind: 'imp',
          hp: 85,
          maxHp: 85,
          isReal: true,
          hasShadow: true,
          intent: { kind: 'attack', damage: 12, label: '⚔ 12' },
          defeated: false,
          flashTimer: 0,
        },
        {
          id: 'dojo-critic-mirage',
          slot: 'bottom',
          x: SLOT_COORDS.bottom.x,
          y: SLOT_COORDS.bottom.y,
          name: 'Mirage Imp',
          kind: 'decoy',
          hp: 40,
          maxHp: 40,
          isReal: false,
          hasShadow: false,
          intent: { kind: 'taunt', damage: 0, label: '👻 Mirage' },
          defeated: false,
          flashTimer: 0,
        },
      ];
      return;
    }

    if (kind === 'z3_ring_trial') {
      this.targets = [
        {
          id: 'z3-ring-imp-top',
          slot: 'top',
          x: SLOT_COORDS.top.x,
          y: SLOT_COORDS.top.y,
          name: 'Volley Imp A',
          kind: 'imp',
          hp: 90,
          maxHp: 90,
          isReal: true,
          hasShadow: true,
          intent: { kind: 'volley', damage: 18, label: '⚔ 18' },
          defeated: false,
          flashTimer: 0,
        },
        {
          id: 'z3-ring-imp-bottom',
          slot: 'bottom',
          x: SLOT_COORDS.bottom.x,
          y: SLOT_COORDS.bottom.y,
          name: 'Volley Imp B',
          kind: 'imp',
          hp: 90,
          maxHp: 90,
          isReal: true,
          hasShadow: true,
          intent: { kind: 'volley', damage: 18, label: '⚔ 18' },
          defeated: false,
          flashTimer: 0,
        },
      ];
      return;
    }

    if (kind === 'z3_swarm_trial') {
      this.targets = [
        {
          id: 'z3-swarm-real',
          slot: 'top',
          x: SLOT_COORDS.top.x,
          y: SLOT_COORDS.top.y,
          name: 'Mischief Imp',
          kind: 'imp',
          hp: 100,
          maxHp: 100,
          isReal: true,
          hasShadow: true,
          weakness: 'Frost',
          intent: { kind: 'volley', damage: 16, label: '⚔ 16' },
          defeated: false,
          flashTimer: 0,
        },
        {
          id: 'z3-swarm-decoy',
          slot: 'bottom',
          x: SLOT_COORDS.bottom.x,
          y: SLOT_COORDS.bottom.y,
          name: 'Mischief Imp',
          kind: 'decoy',
          hp: 40,
          maxHp: 40,
          isReal: false,
          hasShadow: false,
          intent: { kind: 'volley', damage: 16, label: '⚔ 16' },
          defeated: false,
          flashTimer: 0,
        },
        {
          id: 'z3-crystal-lantern',
          slot: 'front',
          x: LANTERN_POS.x,
          y: LANTERN_POS.y,
          name: 'Glass Lantern',
          kind: 'lantern',
          hp: 40,
          maxHp: 40,
          isReal: true,
          isFragile: true,
          hasShadow: true,
          intent: { kind: 'idle', damage: 0, label: '🛡 Keep safe' },
          defeated: false,
          flashTimer: 0,
        },
      ];
      return;
    }

    // z4_hydra_boss
    this.hydraBossHp = 240;
    this.hydraBossMaxHp = 240;
    this.hydraRealIndex = Math.floor(Math.random() * 3);
    this.buildHydraTargets(this.hydraRealIndex);
  }

  private buildHydraTargets(realIdx: number): void {
    const specs = buildBattleHydraHeads(realIdx);
    const cleanHeadNames = ['Crown Viper', 'Visor Drake', 'Collar Serpent'];
    const boasts = ['Trust me, I\'m real!', 'Pick me first!'];
    let boastIdx = 0;
    this.hydraRealIndex = realIdx;
    const headTargets: BattleTarget[] = specs.map((head, idx) => {
      const pos = SLOT_COORDS[head.slot];
      // Visually identical intent & solid body until checked against the Field Scroll
      const intent: EnemyIntent = head.isReal
        ? { kind: 'breath', damage: 24, label: '🔥 24' }
        : { kind: 'taunt', damage: 24, label: boasts[boastIdx++ % boasts.length] };
      return {
        id: `hydra-${head.id}`,
        slot: head.slot,
        x: pos.x,
        y: pos.y,
        name: cleanHeadNames[idx] ?? head.name,
        kind: 'hydra_head',
        hp: head.isReal ? this.hydraBossHp : 40,
        maxHp: head.isReal ? this.hydraBossMaxHp : 40,
        isReal: head.isReal,
        hasShadow: true, // visually solid until checked against the Field Scroll!
        weakness: head.weakness,
        markedByScout: false,
        verifiedByCritic: false,
        intent,
        defeated: false,
        flashTimer: 0,
      };
    });
    const lanternTarget: BattleTarget = {
      id: 'z4-temple-lantern',
      slot: 'front',
      x: LANTERN_POS.x,
      y: LANTERN_POS.y,
      name: 'Temple Lantern',
      kind: 'lantern',
      hp: 40,
      maxHp: 40,
      isReal: true,
      isFragile: true,
      hasShadow: true,
      intent: { kind: 'idle', damage: 0, label: '🛡 Keep safe' },
      defeated: false,
      flashTimer: 0,
    };
    this.targets = [...headTargets, lanternTarget];
  }

  private selectFirstHostileTarget(): void {
    const first =
      this.targets.find((t) => !t.defeated && !t.isFragile && t.isReal) ??
      this.targets.find((t) => !t.defeated && !t.isFragile) ??
      null;
    this.selectedSlot = first ? first.slot : null;
  }

  selectSlot(slot: BattleSlotId | null): void {
    if (!this.active) return;
    if (slot === null) {
      this.selectedSlot = null;
      return;
    }
    const target = this.targets.find((t) => t.slot === slot && !t.defeated);
    if (target) {
      this.selectedSlot = target.slot;
      this.effects.spawnRipple(
        target.x,
        target.y,
        46,
        target.isFragile ? PALETTE.runeVerification : PALETTE.runeGoal,
        0.32,
        2.5
      );
    }
  }

  /** True while the victory lesson card waits for the player. */
  isAwaitingVictoryContinue(): boolean {
    return this.awaitingVictoryContinue || this.awaitingStepContinue;
  }

  /** Leave the victory lesson card (click, E, or a spoken "continue"). */
  continueFromVictory(): boolean {
    if (this.awaitingStepContinue) {
      this.awaitingStepContinue = false;
      this.lessonStepIndex += 1;
      this.enterLessonStep();
      return true;
    }
    if (!this.awaitingVictoryContinue || this.victoryNotified) return false;
    this.awaitingVictoryContinue = false;
    this.victoryNotified = true;
    this.callbacks.onVictory(this.encounterKind);
    return true;
  }

  handleCanvasClick(canvasX: number, canvasY: number): boolean {
    if (this.continueFromVictory()) return true;
    if (!this.active || this.phase !== 'PLAYER_COMMAND') return false;
    // Zones 1-2 judge words, never clicked targets
    if (this.encounterKind === 'z1_tutorial' || this.isDojoLesson()) return false;

    for (const t of this.targets) {
      if (t.defeated) continue;
      const hitRadius = t.kind === 'hydra_head' ? 62 : t.isFragile ? 48 : 54;
      const dist = Math.hypot(canvasX - t.x, canvasY - t.y);
      if (dist <= hitRadius) {
        this.selectSlot(t.slot);
        return true;
      }
    }
    return false;
  }

  applyCastResult(prompt: string, result: any, swarmConfig: any): void {
    if (!this.active) return;
    if (this.phase === 'VICTORY' || this.phase === 'REWIND') return;
    if (this.encounterKind === 'z1_tutorial' && (this.trainingAdvanceTimer > 0 || this.lessonQueue.length > 0)) return;
    if (this.isDojoLesson()) {
      if (this.awaitingStepContinue) {
        this.continueFromVictory();
        return;
      }
      if (this.lessonAdvanceTimer > 0 || this.lessonStrike || this.lessonQueue.length > 0) return;
    }

    this.swarmStepIndex = -1;
    this.lastSpell = String(prompt || '').slice(0, 200);

    this.swarmSummary = evaluateBattleSwarmConfig(swarmConfig);
    this.swarmOrder = [...this.swarmSummary.handoffOrder];

    // Ensure we always have habit breakdown even if caller passed a minimal result
    const localAnalysis = analyzePromptLocally(prompt || '');
    const habits = result?.habits ?? localAnalysis.habits;
    const outcome: 'critical' | 'solid' | 'miscast' =
      result?.outcome === 'critical' || result?.outcome === 'solid' || result?.outcome === 'miscast'
        ? result.outcome
        : 'solid';
    const spellSchool: string = result?.spellSchool ?? localAnalysis.spellSchool ?? 'solar_bolt';

    const hasGoal = Boolean(habits?.clear_goal?.passed);
    const explicitSlot = this.extractBattleSlot(prompt || '');
    const hasContext = Boolean(habits?.context_pointing?.passed) || explicitSlot !== null;
    const hasConstraints = Boolean(habits?.constraints_guardrails?.passed);
    const hasVerification = Boolean(habits?.verification?.passed);
    const needsFieldScroll =
      (this.encounterKind === 'z1_tutorial' && this.trainingStage >= 3) ||
      this.encounterKind === 'z4_hydra_boss';
    const expectedSource = needsFieldScroll ? 'Field Scroll' : '';
    const localSourceVerified = hasSourceCheck(prompt || '', expectedSource);
    const sourceVerified = needsFieldScroll
      ? localSourceVerified && result?.sourceVerified !== false
      : Boolean(result?.sourceVerified ?? localSourceVerified);

    // Update active rune color on wizard staff
    if (hasVerification) this.activeRune = 'verification';
    else if (hasConstraints) this.activeRune = 'constraints';
    else if (hasContext) this.activeRune = 'context';
    else this.activeRune = 'goal';

    // Apply mana delta
    const manaDelta = typeof result?.manaDelta === 'number' ? result.manaDelta : outcome === 'critical' ? 6 : -10;
    this.playerMp = Math.max(0, Math.min(this.playerMaxMp, this.playerMp + manaDelta));
    this.callbacks.onPlayerManaDelta(manaDelta);

    // Determine target slot: explicit prompt slot -> selectedSlot -> first alive real/hostile target
    const resolvedTarget = this.resolveTargetForCast(explicitSlot, prompt || '');
    if (resolvedTarget && !resolvedTarget.isFragile) {
      this.selectedSlot = resolvedTarget.slot;
    }

    this.phase = 'PLAYER_CAST';
    this.phaseTimer = 0.95;
    this.wizardCastPoseTimer = 0.7;
    this.heroLungeOffset = -12; // Anticipation pull-back before lunge!
    this.callbacks.onAudioEvent?.('cast');

    if (this.isDojoLesson()) {
      if (this.lessonStep()?.kind === 'teach') this.resolveTeachCast(prompt);
      else this.resolveLessonCast(prompt, result?.coachTip);
      return;
    }

    if (this.encounterKind === 'z1_tutorial') {
      this.resolveTrainingCast(
        prompt,
        {
          clear_goal: hasGoal,
          context_pointing: hasContext,
          constraints_guardrails: hasConstraints,
          verification: hasVerification,
        },
        result?.coachTip,
        result?.miscastCause,
        sourceVerified
      );
      return;
    }

    // Outside the Ring Trial, "protect/guard the lantern" is a guardrail on an attack, NOT a ring cast!
    const textForRing = String(prompt || '').replace(/[\u2018\u2019]/g, "'");
    const isRingSpell =
      this.encounterKind === 'z3_ring_trial'
        ? RING_SPELL_RE.test(textForRing) || spellSchool === 'arcane_ward'
        : /\b(ring|barrier|bubble|fortress)\b/i.test(textForRing) ||
          /\b(shield|protect|guard|ward)\s+(me|myself|us)\b/i.test(textForRing) ||
          /\baround me\b/i.test(textForRing);

    if (isRingSpell) {
      this.resolveProtectionRingCast(prompt, outcome, hasConstraints, result?.coachTip);
      return;
    }

    if (this.encounterKind === 'z3_ring_trial') {
      // Attacks can't win this trial: only a safe ring bouncing the volley back does
      this.wizardWobbleTimer = 0.5;
      this.effects.spawnMiscastPuff(HERO_POS.x + 28, HERO_POS.y - 12);
      this.effects.spawnCallout(HERO_POS.x + 24, HERO_POS.y - 54, 'Blocked by their volley!', PALETTE.feedbackMiscast, 1.0);
      this.callbacks.onAudioEvent?.('miscast');
      this.lastFeedbackLine = BATTLE_LINES.ringNeeded;
      this.noteAttempt('miss', 'attacked instead of casting a protection ring', 'clear_goal', this.lastFeedbackLine);
      this.callbacks.onCaption('Archmage', this.lastFeedbackLine, 'miscast');
      return;
    }

    // In the Hydra's fog a helper only acts when called by name (and trained)
    const hydraText = prompt || '';
    const hydraCriticCalledWithScroll =
      this.encounterKind === 'z4_hydra_boss' &&
      /\bcritic\b/i.test(hydraText) &&
      Boolean(this.savedHelperJobs.critic) &&
      (sourceVerified || hasSourceCheck(this.savedHelperJobs.critic || '', 'Field Scroll'));
    const isBareCheckCommand =
      hasVerification ||
      /^\s*(?:check|verify|confirm|inspect|double[- ]?check)\s*[.!?]*\s*$/i.test(hydraText);

    // Field Scroll check: bare "check" (even 1 word) pauses gently with ZERO HP loss (no Enemy Turn)
    if (
      this.encounterKind === 'z4_hydra_boss' &&
      isBareCheckCommand &&
      !sourceVerified &&
      !hydraCriticCalledWithScroll &&
      !this.scrollChecked
    ) {
      this.scrollFlashTimer = 1.4;
      this.effects.spawnCallout(1110, 148, '? Check against what?', PALETTE.runeGoalGlow, 1.1);
      this.effects.spawnCallout(HERO_POS.x + 24, HERO_POS.y - 54, 'Point to the Field Scroll!', PALETTE.runeGoalGlow, 1.0);
      this.callbacks.onAudioEvent?.('ring');
      this.lastFeedbackLine = BATTLE_LINES.needScroll;
      this.noteAttempt('miss', 'asked to check without naming the Field Scroll source', 'verification', this.lastFeedbackLine);
      this.callbacks.onCaption('Archmage', this.lastFeedbackLine, 'info');
      this.phase = 'PLAYER_COMMAND';
      this.phaseTimer = 0;
      return;
    }

    // Zones 3-4: helpers taught in Zone 2 act on this spell
    this.wardGuardsLantern = false;
    let scoutFired = false;
    let criticFired = false;
    let teamNamedTarget = false;
    if (hasGoal && this.encounterKind === 'z3_swarm_trial') {
      if (this.savedHelperJobs.scout) {
        this.performHelperJob('scout_sprite');
        scoutFired = true;
        teamNamedTarget = true;
      }
      if (this.savedHelperJobs.critic) {
        this.performHelperJob('critic_wisp');
        criticFired = true;
        teamNamedTarget = true;
      }
      if (this.savedHelperJobs.ward) {
        this.performHelperJob('ward_golem');
        this.wardGuardsLantern = true;
      }
    } else if (hasGoal && this.encounterKind === 'z4_hydra_boss') {
      const text = hydraText;
      const criticCalledWithScroll = hydraCriticCalledWithScroll;
      if (sourceVerified || criticCalledWithScroll) {
        this.fireFieldScrollBeam();
        this.revealHydraTruth();
        teamNamedTarget = true;
      }
      if (/\bscout\b/i.test(text) && this.savedHelperJobs.scout) {
        this.performHelperJob('scout_sprite');
        scoutFired = true;
        teamNamedTarget = true;
      }
      if (/\bcritic\b/i.test(text) && this.savedHelperJobs.critic) {
        this.performHelperJob('critic_wisp');
        criticFired = true;
        if (criticCalledWithScroll) teamNamedTarget = true;
      }
      if (/\bward\b/i.test(text) && this.savedHelperJobs.ward) {
        this.performHelperJob('ward_golem');
        this.wardGuardsLantern = true;
      }
    }

    // Check if player miscast completely with no goal
    if (outcome === 'miscast' && !hasGoal) {
      this.wizardWobbleTimer = 0.65;
      this.effects.spawnMiscastPuff(HERO_POS.x + 28, HERO_POS.y - 12);
      this.effects.spawnCallout(HERO_POS.x + 24, HERO_POS.y - 54, 'Fizzle! What should it do?', PALETTE.feedbackMiscast, 1.05);
      this.callbacks.onAudioEvent?.('miscast');
      this.lastFeedbackLine = this.buildCoachingLine(
        outcome,
        { hasGoal, hasContext, hasConstraints, hasVerification },
        result?.coachTip
      );
      this.noteAttempt('miss', 'fizzled: the spell never said what to do', 'clear_goal', this.lastFeedbackLine);
      this.callbacks.onCaption('Archmage', this.lastFeedbackLine, 'miscast');
      return;
    }

    let aimTarget = resolvedTarget;
    if (this.encounterKind === 'z3_swarm_trial' || this.encounterKind === 'z4_hydra_boss') {
      aimTarget =
        this.aimForTeamBattle(
          prompt,
          explicitSlot,
          sourceVerified || (this.encounterKind === 'z3_swarm_trial' && hasVerification) || teamNamedTarget
        ) ?? resolvedTarget;
    }
    if (!aimTarget) {
      this.lastFeedbackLine = 'No active target left! Victory is yours.';
      return;
    }

    // Launch animated projectile across the Center Lane
    const spellColor =
      outcome === 'critical'
        ? PALETTE.feedbackCrit
        : this.playerElement === 'fire'
          ? '#DC6B24'
          : this.playerElement === 'thunder'
            ? '#2E8BC0'
            : this.playerElement === 'water'
              ? '#0EA5E9'
              : '#A86E34';

    const firedFlags = {
      hasGoal,
      hasContext: hasContext || scoutFired,
      hasConstraints: hasConstraints || this.wardGuardsLantern,
      hasVerification:
        this.encounterKind === 'z4_hydra_boss'
          ? sourceVerified || this.scrollChecked
          : hasVerification || criticFired,
    };

    const castDelay = sourceVerified && this.encounterKind === 'z4_hydra_boss' ? 0.55 : 0;
    const launchProj = () => {
      this.projectiles.push({
        fromX: HERO_POS.x + 34,
        fromY: HERO_POS.y - 10,
        toX: aimTarget.x,
        toY: aimTarget.y,
        progress: 0,
        duration: 0.34,
        color: spellColor,
        secondaryColor: PALETTE.runeGoalGlow,
        radius: outcome === 'critical' ? 13 : 9,
        arcHeight: this.playerElement === 'rock' ? 54 : 24,
        isEnemy: false,
        onArrive: () => {
          this.resolveOffensiveImpact(
            prompt,
            aimTarget,
            outcome,
            firedFlags,
            result?.coachTip
          );
        },
      });
    };
    if (castDelay > 0) this.later(castDelay, launchProj);
    else launchProj();
  }

  /** Strip "first" when used as sequence order ("check the Field Scroll first") so it never hits the front lantern. */
  private extractBattleSlot(prompt: string): BattleSlotId | null {
    const cleaned = String(prompt || '')
      .replace(/[\u2018\u2019]/g, "'")
      .replace(/\bfirst\b(?!\s+(?:dummy|imp|head|one)\b)/gi, ' ');
    return extractSpatialSlot(cleaned);
  }

  private explicitlyTargetsLantern(prompt: string): boolean {
    const t = String(prompt || '').replace(/[\u2018\u2019]/g, "'");
    if (protectsFragile(t)) return false;
    return /\b(hit|blast|burn|smash|break|attack|zap|shoot|strike|fire at|aim at|target)\s+(?:the\s+|that\s+)?(?:glass\s+|temple\s+)?lantern\b/i.test(t);
  }

  /**
   * Zones 3-4: where a spell lands. A named slot, a check (Field Scroll at Hydra), or a
   * helper's mark aims true; otherwise the spell picks any head or imp, so a hit is only luck.
   */
  private aimForTeamBattle(prompt: string, explicitSlot: BattleSlotId | null, guided: boolean): BattleTarget | null {
    const alive = this.targets.filter((t) => !t.defeated && !t.isFragile);
    if (alive.length === 0) return null;
    if (explicitSlot) {
      const exact = this.targets.find((t) => t.slot === explicitSlot && !t.defeated);
      if (exact && (!exact.isFragile || this.explicitlyTargetsLantern(prompt))) {
        return exact;
      }
    }
    const real = alive.find((t) => t.isReal && t.hasShadow);
    const looks = describeTarget(prompt || '', {
      imps: this.encounterKind !== 'z4_hydra_boss',
      lookAlike: this.encounterKind === 'z4_hydra_boss',
    });
    if (looks === 'real' || guided) return real ?? alive[0];
    const fakes = alive.filter((t) => !t.isReal || !t.hasShadow);
    if (looks === 'fake' && fakes.length) return fakes[0];
    return alive[Math.floor(Math.random() * alive.length)];
  }

  private resolveTargetForCast(explicitSlot: BattleSlotId | null, prompt = ''): BattleTarget | null {
    if (explicitSlot) {
      const exact = this.targets.find((t) => t.slot === explicitSlot && !t.defeated);
      if (exact && (!exact.isFragile || this.explicitlyTargetsLantern(prompt))) {
        return exact;
      }
    }
    if (this.selectedSlot) {
      const selected = this.targets.find((t) => t.slot === this.selectedSlot && !t.defeated);
      if (selected) return selected;
    }
    return (
      this.targets.find((t) => !t.defeated && !t.isFragile && t.isReal) ??
      this.targets.find((t) => !t.defeated && !t.isFragile) ??
      this.targets.find((t) => !t.defeated) ??
      null
    );
  }

  private resolveProtectionRingCast(
    prompt: string,
    outcome: 'critical' | 'solid' | 'miscast',
    hasConstraints: boolean,
    fallbackTip?: string
  ): void {
    const text = prompt || '';
    const ringRules = evaluateProtectionRingRules(text);
    this.ringMoves = ringRules.moves;
    this.ringHarmless = ringRules.harmless;
    this.ringActive = true;
    this.ringLessonLine = null;

    if (this.ringMoves && this.ringHarmless) {
      this.ringSafe = true;
      this.ringTurns = 3;
      this.effects.triggerHitStop(0.08);
      this.effects.spawnRipple(HERO_POS.x, HERO_POS.y, 92, PALETTE.runeVerification, 0.5, 4);
      this.effects.spawnRipple(HERO_POS.x, HERO_POS.y, 64, PALETTE.runeContext, 0.38, 3);
      this.effects.spawnCallout(HERO_POS.x, HERO_POS.y - 64, '🛡️ SAFE RING (3 TURNS)!', PALETTE.runeVerificationGlow, 1.1);
      this.effects.spawnArcadeSplash('SAFE RING UP!', 'Moves with you • 3 Turns', PALETTE.runeVerification, PALETTE.runeContext);
      this.callbacks.onAudioEvent?.('ring');
      this.heroWhisperText = 'Safe Ring up! (3 turns)';
      this.heroWhisperAccent = PALETTE.runeVerification;
      this.lastFeedbackLine = BATTLE_LINES.ringSafe;
      this.callbacks.onCaption('Archmage', this.lastFeedbackLine, 'crit');
      this.noteAttempt('pass', 'safe protection ring', null, BATTLE_LINES.ringSafe, ['clear_goal', 'constraints_guardrails']);
      return;
    }

    // Unsafe: it lasts one volley, and the volley shows what was missing
    this.ringSafe = false;
    this.ringTurns = 1;
    this.callbacks.onAudioEvent?.('ring');
    const flaw: keyof typeof RING_LINES = !this.ringMoves && !this.ringHarmless ? 'both' : !this.ringMoves ? 'static' : 'burns';
    if (!this.ringHarmless) {
      // A ring with no "doesn't hurt me" rule burns its caster straight away
      this.later(0.45, () => {
        if (!this.active || !this.ringActive) return;
        this.effects.spawnRingSingeBounce(HERO_POS.x, HERO_POS.y, this.playerElement, null);
        this.wizardFlashTimer = 0.38;
        this.wizardWobbleTimer = 0.6;
        this.hurtHero(6, '🔥 Ouch! The ring burned you');
      });
    }
    this.heroWhisperText = !this.ringMoves ? 'Will it move with me?' : "Ow, it's hot!";
    this.heroWhisperAccent = PALETTE.feedbackMiscast;
    this.ringLessonLine = RING_LINES[flaw];
    this.lastFeedbackLine = BATTLE_LINES.ringWatch;
    this.callbacks.onCaption('Archmage', this.lastFeedbackLine, 'info');
    this.noteAttempt(
      'miss',
      flaw === 'both'
        ? 'protection ring had no rules: it stayed behind when the wizard moved and it burned him'
        : flaw === 'static'
          ? 'protection ring did not say it moves with the wizard, so it stayed behind and the volley hit him'
          : 'protection ring did not say it must not hurt the wizard, so it burned him',
      'constraints_guardrails',
      RING_LINES[flaw]
    );
  }

  /** Damage the hero with a callout (and rewind at 0). */
  private hurtHero(dmg: number, label: string): void {
    this.playerHp = Math.max(0, this.playerHp - dmg);
    this.effects.spawnCallout(HERO_POS.x, HERO_POS.y - 60 - this.heroDodge * HERO_DODGE_PX, `${label} -${dmg}`, PALETTE.meterResolve, 1.1);
    this.callbacks.onAudioEvent?.('enemy_hit');
    this.callbacks.onPlayerDamage(dmg);
    if (this.playerHp <= 0) {
      this.triggerFriendlyRewind('Resolve reached 0! Rewinding the battle so you can try a safer tactic.');
    }
  }

  private resolveOffensiveImpact(
    prompt: string,
    target: BattleTarget,
    outcome: 'critical' | 'solid' | 'miscast',
    flags: {
      hasGoal: boolean;
      hasContext: boolean;
      hasConstraints: boolean;
      hasVerification: boolean;
    },
    apiCoachTip?: string
  ): void {
    // In the Swarm Trial, only grant full helper coverage when all three jobs actually fired
    const teamCovered =
      this.encounterKind === 'z3_swarm_trial' &&
      this.wardGuardsLantern &&
      Boolean(this.savedHelperJobs.scout) &&
      Boolean(this.savedHelperJobs.critic);
    if (teamCovered) {
      flags = { ...flags, hasContext: true, hasConstraints: true, hasVerification: true };
      if (outcome === 'miscast' && flags.hasGoal) outcome = 'solid';
    }
    const { hasGoal, hasContext, hasConstraints, hasVerification } = flags;

    // 80ms arcade hit-stop!
    this.effects.triggerHitStop(0.08);

    // 1. Verification shatters any shadowless Decoy / Mirage immediately
    if (!target.hasShadow || !target.isReal) {
      if (hasVerification || target.verifiedByCritic) {
        target.hp = 0;
        target.defeated = true;
        target.verifiedByCritic = true;
        this.effects.spawnConfettiPoof(target.x, target.y, 18);
        this.effects.spawnCallout(target.x, target.y - 36, '✓ MIRAGE SHATTERED!', PALETTE.runeVerificationGlow, 1.15);
        this.callbacks.onAudioEvent?.('crit');
        this.heroWhisperText = 'Nice! Checked it!';
        this.heroWhisperAccent = PALETTE.runeVerification;
        this.lastFeedbackLine =
          'Your check showed it was a see-through Mirage! Now aim for the real, solid target.';
        this.callbacks.onCaption('Critic', this.lastFeedbackLine, 'crit');
        const mirageCredited: HabitKey[] = [];
        if (hasGoal) mirageCredited.push('clear_goal');
        if (hasContext || Boolean(target.markedByScout)) mirageCredited.push('context_pointing');
        if (hasConstraints || this.wardGuardsLantern) mirageCredited.push('constraints_guardrails');
        if (hasVerification || Boolean(target.verifiedByCritic)) mirageCredited.push('verification');
        this.noteAttempt('pass', 'checked and popped a see-through mirage', null, this.lastFeedbackLine, mirageCredited);
        return;
      } else {
        target.flashTimer = 0.25;
        this.targetRecoil.set(target.id, 14);
        this.effects.spawnMiscastPuff(target.x, target.y);
        this.effects.spawnCallout(target.x, target.y - 34, 'Squeak! A Mirage!', PALETTE.feedbackMiscast, 1.05);
        this.callbacks.onAudioEvent?.('miscast');
        this.heroWhisperText = 'Check the Field Scroll!';
        this.heroWhisperAccent = PALETTE.feedbackMiscast;
        this.lastFeedbackLine =
          this.encounterKind === 'z4_hydra_boss'
            ? 'That head was a fake! Check the Field Scroll first before striking.'
            : 'You hit a see-through Mirage! Ask your spell to check which one is real first.';
        this.callbacks.onCaption('Critic', this.lastFeedbackLine, 'miscast');
        this.noteAttempt(
          'miss',
          `hit ${target.name}, a see-through fake, without asking to check`,
          this.encounterKind === 'z4_hydra_boss' ? 'verification' : 'context_pointing',
          this.lastFeedbackLine
        );
        return;
      }
    }

    // 2. Fragile Glass Lantern safety check (z3_swarm_trial)
    const lantern = this.targets.find((t) => t.isFragile && !t.defeated);
    if (target.isFragile) {
      if (hasConstraints) {
        this.effects.spawnRipple(target.x, target.y, 48, PALETTE.runeVerification, 0.4, 3);
        this.effects.spawnCallout(target.x, target.y - 38, '🛡️ GUARDRAIL SPARED LANTERN!', PALETTE.runeVerificationGlow, 1.05);
        this.lastFeedbackLine = 'Guardrail spared the Glass Lantern! Now target the Top Imp.';
        this.callbacks.onCaption('Archmage', this.lastFeedbackLine, 'info');
        this.noteAttempt('miss', 'aimed at the glass lantern instead of an enemy', 'constraints_guardrails', this.lastFeedbackLine);
        return;
      } else {
        target.hp = 0;
        target.defeated = true;
        target.flashTimer = 0.35;
        this.effects.spawnMiscastPuff(target.x, target.y);
        this.effects.spawnCallout(target.x, target.y - 40, '💥 LANTERN CRACKED!', PALETTE.feedbackMiscast, 1.15);
        this.callbacks.onAudioEvent?.('miscast');
        const msg = 'Oops! Your spell hit the Glass Lantern. Add "avoid the lantern, only hit top imp"!';
        this.lastFeedbackLine = msg;
        this.noteAttempt('miss', 'hit the glass lantern; no rule about what to avoid', 'constraints_guardrails', msg);
        this.triggerFriendlyRewind(msg);
        return;
      }
    }

    // If fragile Glass/Temple Lantern exists in the center lane and player cast WITHOUT guardrails/constraints,
    // wild splash clips the lantern for 20 damage (or cracks it if already chipped)!
    const hasLanternBattle =
      this.encounterKind === 'z3_swarm_trial' || this.encounterKind === 'z4_hydra_boss';
    const lanternRule = protectsFragile(prompt || '') || this.wardGuardsLantern;
    const luckyLantern = Boolean(lantern && hasConstraints && !lanternRule && hasLanternBattle);
    if (lantern && !hasConstraints && !lanternRule && hasLanternBattle) {
      lantern.hp = Math.max(0, lantern.hp - 20);
      lantern.flashTimer = 0.32;
      this.effects.spawnBeam(HERO_POS.x + 30, HERO_POS.y, lantern.x, lantern.y, PALETTE.feedbackMiscast, 'tether', 0.35, 3);
      this.effects.spawnCallout(lantern.x, lantern.y - 42, '⚠️ Splash -20! Add a rule!', PALETTE.feedbackMiscast, 0.98);
      if (lantern.hp <= 0) {
        lantern.defeated = true;
        this.callbacks.onAudioEvent?.('miscast');
        const msg = `Wild splash broke the ${lantern.name}! Add a rule like "avoid the lantern".`;
        this.lastFeedbackLine = msg;
        this.noteAttempt('miss', `splash broke the ${lantern.name}; no rule about what to avoid`, 'constraints_guardrails', msg);
        this.triggerFriendlyRewind(msg);
        return;
      }
    } else if (luckyLantern && lantern) {
      lantern.flashTimer = 0.4;
      this.effects.spawnCallout(lantern.x, lantern.y - 42, '😅 Just missed the lantern!', PALETTE.runeGoalGlow, 1.0);
    } else if (lantern && hasLanternBattle) {
      this.effects.spawnCallout(lantern.x, lantern.y - 42, '✓ Lantern Spared!', PALETTE.runeVerificationGlow, 0.92);
    }

    // Hydra heads all look alike: without checking the Field Scroll, hitting the real head is luck and deals no damage
    if (
      this.encounterKind === 'z4_hydra_boss' &&
      target.kind === 'hydra_head' &&
      target.isReal &&
      !hasVerification &&
      !this.scrollChecked
    ) {
      this.effects.spawnCallout(target.x, target.y - 68, '🍀 Lucky guess!', PALETTE.runeGoalGlow, 1.15);
      this.heroWhisperText = 'Check the Field Scroll!';
      this.heroWhisperAccent = PALETTE.runeGoal;
      this.lastFeedbackLine =
        'Lucky guess! All three heads look the same — check the Field Scroll first, then strike!';
      this.noteAttempt('lucky', 'hit the real Hydra head by chance without checking the Field Scroll first', 'verification', this.lastFeedbackLine);
      this.callbacks.onCaption('Archmage', this.lastFeedbackLine, 'miscast');
      return;
    }

    // Struggle tracking: a splash, a lucky hit (fakes around and nothing said which one), or a pass
    const splashed = Boolean(lantern && !hasConstraints && !lanternRule && hasLanternBattle);
    const fakesAround = this.targets.some(
      (o) => o !== target && !o.defeated && !o.isFragile && (!o.isReal || !o.hasShadow)
    );
    const named =
      hasContext ||
      hasVerification ||
      Boolean(target.markedByScout) ||
      this.extractBattleSlot(prompt || '') !== null ||
      describeTarget(prompt || '', {
        imps: target.kind === 'imp',
        lookAlike: this.encounterKind === 'z4_hydra_boss',
      }) === 'real';
    if (splashed) {
      this.noteAttempt(
        'miss',
        'the splash chipped the glass lantern; no rule about what to avoid',
        'constraints_guardrails',
        `Your spell splashed the ${lantern?.name || 'lantern'}! Add a rule like "avoid the ${lantern?.name || 'lantern'}".`
      );
    } else if (luckyLantern) {
      this.noteAttempt('lucky', 'the splash missed the glass lantern by luck; the spell never said to keep away from it', 'constraints_guardrails', TRAINING_LUCKY_GUARD_LINE);
      this.later(1.4, () => {
        if (!this.active || this.phase === 'VICTORY') return;
        this.lastFeedbackLine = TRAINING_LUCKY_GUARD_LINE;
        this.callbacks.onCaption('Archmage', TRAINING_LUCKY_GUARD_LINE, 'info');
      }, true);
    } else if (fakesAround && !named) {
      this.noteAttempt(
        'lucky',
        `hit the real ${target.name}, but by chance: the spell never said which one or asked to check`,
        this.encounterKind === 'z4_hydra_boss' ? 'verification' : 'context_pointing',
        LUCKY_GENERIC_LINE
      );
      this.effects.spawnCallout(target.x, target.y - 70, '🍀 Lucky!', PALETTE.runeGoalGlow, 1.1);
      this.later(1.4, () => {
        if (!this.active || this.phase === 'VICTORY') return;
        this.lastFeedbackLine = LUCKY_GENERIC_LINE;
        this.callbacks.onCaption('Archmage', LUCKY_GENERIC_LINE, 'info');
      }, true);
    } else {
      const describedReal =
        describeTarget(prompt || '', {
          imps: target.kind === 'imp',
          lookAlike: this.encounterKind === 'z4_hydra_boss',
        }) === 'real';
      const credited: HabitKey[] = [];
      if (hasGoal) credited.push('clear_goal');
      if (hasContext || describedReal || Boolean(target.markedByScout)) credited.push('context_pointing');
      if (hasConstraints || lanternRule) credited.push('constraints_guardrails');
      if (hasVerification || Boolean(target.verifiedByCritic)) credited.push('verification');
      this.noteAttempt('pass', `hit ${target.name}`, null, undefined, credited);
    }

    // A named hit on the real Hydra head is only solid when checked against the Field Scroll and lantern-safe
    if (this.encounterKind === 'z4_hydra_boss' && outcome === 'miscast' && hasGoal && named && hasVerification && lanternRule) {
      outcome = 'solid';
    }

    // 3. Calculate habit-driven damage
    let damage = outcome === 'critical' ? 68 : outcome === 'solid' ? 46 : 24;
    if (hasGoal) damage += 8;
    if (hasContext) damage += 10;
    if (target.markedByScout) damage += 12;

    // Elemental weakness bonus (especially Hydra & Scout Dojo)
    const lowerPrompt = (prompt || '').toLowerCase();
    const hitWeakness =
      target.weakness &&
      (lowerPrompt.includes(target.weakness.toLowerCase()) ||
        (target.weakness === 'Frost' && lowerPrompt.includes('ice')) ||
        (target.weakness === 'Spark' && (lowerPrompt.includes('lightning') || lowerPrompt.includes('thunder'))) ||
        (target.weakness === 'Sun' && (lowerPrompt.includes('solar') || lowerPrompt.includes('fire'))));
    if (hitWeakness) {
      damage = Math.round(damage * 1.25);
    }

    // Golden Team Combo Finisher!
    const isResonanceFinisher = this.resonanceReady && (outcome === 'critical' || outcome === 'solid');
    if (isResonanceFinisher) {
      damage = Math.max(115, Math.round(damage * 1.8));
      this.resonanceReady = false;
      this.effects.spawnArcadeSplash(
        '⚡ TEAM COMBO!!',
        'Your team hits together!',
        PALETTE.feedbackCrit,
        PALETTE.runeContext
      );
    }

    // Verification bonus: also shatter any remaining fake/Mirage on the board!
    if (hasVerification) {
      for (const other of this.targets) {
        if (!other.defeated && !other.isFragile && (!other.isReal || !other.hasShadow)) {
          other.hp = 0;
          other.defeated = true;
          other.hasShadow = false;
          other.verifiedByCritic = true;
          this.effects.spawnConfettiPoof(other.x, other.y, 12);
          this.effects.spawnCallout(other.x, other.y - 30, '✗ Mirage Popped!', PALETTE.runeVerificationGlow, 0.95);
        }
      }
    }

    // Apply damage to target (and shared Hydra pool if Hydra Boss)
    target.flashTimer = 0.28;
    this.targetRecoil.set(target.id, outcome === 'critical' ? 22 : 14);
    this.heroLungeOffset = 16;
    if (this.encounterKind === 'z4_hydra_boss' && target.kind === 'hydra_head') {
      this.hydraBossHp = Math.max(0, this.hydraBossHp - damage);
      this.hydraHitFlash = 0.28;
      target.hp = this.hydraBossHp;
      if (this.hydraBossHp <= 0) {
        this.hydraTamed = true;
        for (const t of this.targets) {
          t.hp = 0;
          t.defeated = true;
        }
      }
    } else {
      target.hp = Math.max(0, target.hp - damage);
      if (target.hp <= 0) {
        target.defeated = true;
      }
    }

    // Spawn juicy elemental VFX + floating habit & damage callouts
    const isCritVfx = outcome === 'critical' || isResonanceFinisher;
    this.effects.spawnElementalCast(
      this.playerElement,
      HERO_POS.x + 30,
      HERO_POS.y - 8,
      target.x,
      target.y,
      isCritVfx
    );
    if (isCritVfx) {
      this.effects.spawnCritBurst(target.x, target.y, HERO_POS.x + 30, HERO_POS.y - 8);
      this.callbacks.onAudioEvent?.('crit');
    } else {
      this.effects.spawnSolidSplash(target.x, target.y, HERO_POS.x + 30, HERO_POS.y - 8);
      this.callbacks.onAudioEvent?.('hit');
    }

    const dmgLabel = isCritVfx ? `CRIT -${damage}!` : `-${damage}`;
    this.effects.spawnCallout(
      target.x,
      target.y - 46,
      dmgLabel,
      isCritVfx ? PALETTE.feedbackCrit : PALETTE.textPrimary,
      isCritVfx ? 1.25 : 1.05
    );

    if (hitWeakness && target.weakness) {
      this.effects.spawnCallout(target.x, target.y - 74, `✦ ${target.weakness.toUpperCase()} WEAKNESS!`, PALETTE.runeGoalGlow, 0.95);
    }

    if (target.defeated) {
      this.effects.spawnConfettiPoof(target.x, target.y, 20);
      this.effects.spawnCallout(
        target.x,
        target.y - 20,
        this.encounterKind === 'z4_hydra_boss' ? 'HYDRA TAMED!' : 'CLARIFIED!',
        PALETTE.runeVerificationGlow,
        1.15
      );
    }

    // Concise 1-line concrete coaching tip (especially naming missing habit on solid/miscast)
    this.lastFeedbackLine = teamCovered ? BATTLE_LINES.teamActs : this.buildCoachingLine(outcome, flags, apiCoachTip);
    if (outcome === 'critical') {
      this.heroWhisperText = 'Perfect spell!';
      this.heroWhisperAccent = PALETTE.feedbackCrit;
    } else if (!hasContext) {
      this.heroWhisperText = 'Tip: say which one!';
      this.heroWhisperAccent = PALETTE.runeContext;
    } else if (!hasConstraints) {
      this.heroWhisperText = 'Tip: say what to avoid!';
      this.heroWhisperAccent = PALETTE.runeConstraints;
    } else if (!hasVerification) {
      this.heroWhisperText = this.getFieldScrollText() ? 'Tip: check the Field Scroll!' : 'Tip: check which is real!';
      this.heroWhisperAccent = PALETTE.runeVerification;
    } else {
      this.heroWhisperText = 'Solid hit! Keep going!';
      this.heroWhisperAccent = PALETTE.runeContext;
    }
    this.callbacks.onCaption(
      'Archmage',
      this.lastFeedbackLine,
      outcome === 'critical' ? 'crit' : outcome === 'solid' ? 'solid' : 'miscast'
    );
  }

  private buildCoachingLine(
    outcome: 'critical' | 'solid' | 'miscast',
    flags: {
      hasGoal: boolean;
      hasContext: boolean;
      hasConstraints: boolean;
      hasVerification: boolean;
    },
    apiCoachTip?: string
  ): string {
    if (outcome === 'critical') {
      return 'Perfect spell! You said what to do, which one, what to avoid, and asked to check.';
    }

    const missing: string[] = [];
    if (!flags.hasGoal) missing.push('say what to do, like "hit it with fire"');
    if (!flags.hasContext) missing.push('say which one, like "the top imp" or "the real one"');
    if (!flags.hasConstraints) missing.push('say what to avoid, like "don\'t touch the lantern"');
    if (!flags.hasVerification) missing.push('ask it to check the Field Scroll first');

    if (missing.length > 0) {
      const prefix = outcome === 'solid' ? 'Good hit! To make it even better,' : 'The spell went wrong. Next time,';
      return `${prefix} ${missing[0]}.`;
    }

    if (apiCoachTip && apiCoachTip.trim()) {
      return apiCoachTip.trim();
    }
    return outcome === 'solid'
      ? 'Good hit! Say which one, what to avoid, and ask it to check for a perfect spell.'
      : 'Say what to do, which one, and what to keep safe.';
  }

  private checkVictoryCondition(): boolean {
    if (this.encounterKind === 'z1_tutorial') {
      const finale = this.trainingStage >= TRAINING_STAGES.length - 1;
      return finale && !this.targets.some((t) => t.isReal && !t.isFragile && !t.defeated);
    }
    if (this.isDojoLesson()) {
      // Only the fight step can be won; meeting and teaching never end the battle
      if (this.lessonStep()?.kind !== 'fight') return false;
      return !this.targets.some((t) => t.isReal && !t.isFragile && !t.defeated);
    }
    if (this.encounterKind === 'z4_hydra_boss') {
      return this.hydraBossHp <= 0 || this.hydraTamed;
    }
    const aliveRealHostiles = this.targets.filter((t) => !t.defeated && t.isReal && !t.isFragile);
    return aliveRealHostiles.length === 0;
  }

  private triggerVictory(): void {
    playtest.log('victory', { encounter: this.encounterKind, round: this.round });
    if (this.phase === 'VICTORY') return;
    const spec = ENCOUNTER_SPECS[this.encounterKind];
    this.phase = 'VICTORY';
    this.phaseTimer = 1.65;
    this.bannerText = this.encounterKind === 'z4_hydra_boss' ? 'HYDRA TAMED!' : 'VICTORY!';
    this.bannerSubtext = spec.victoryTakeaway;
    this.bannerTimer = 2.0;
    this.heroWhisperText = 'Real-world skill unlocked!';
    this.heroWhisperAccent = PALETTE.runeVerification;
    this.effects.spawnConfettiPoof(640, 260, 28);
    this.callbacks.onAudioEvent?.('victory');
    this.callbacks.onCaption('Archmage', spec.victoryTakeaway, 'crit');
  }

  private triggerFriendlyRewind(reason: string): void {
    if (this.phase === 'REWIND') return;
    playtest.log('rewind', { encounter: this.encounterKind, reason });
    this.phase = 'REWIND';
    this.phaseTimer = 1.45;
    this.rewindReason = reason;
    this.lastFeedbackLine = reason;
    this.bannerText = 'TIME REWOUND';
    this.bannerSubtext = 'Adjust your spell & try again!';
    this.bannerTimer = 1.45;
    this.callbacks.onCaption('Archmage', reason, 'miscast');
  }

  private beginSwarmPrep(swarmConfig: any): void {
    if (this.isDojoLesson()) {
      // In the dojo, helpers act on the player's spell, not on a pre-set plan
      this.enterPlayerCommand();
      return;
    }
    if (this.encounterKind === 'z3_swarm_trial' || this.encounterKind === 'z4_hydra_boss') {
      // Helpers act on the player's spell (Zone 2 jobs), never before it: no free answers
      this.wardBarrierActive = false;
      this.enterPlayerCommand();
      return;
    }
    this.swarmSummary = evaluateBattleSwarmConfig(swarmConfig);
    this.swarmOrder = [...this.swarmSummary.handoffOrder];
    this.wardBarrierActive = false;

    const orderedActive = this.swarmOrder.filter((id) => this.activeFamiliarIds.includes(id));
    if (orderedActive.length === 0) {
      this.enterPlayerCommand();
      return;
    }

    this.phase = 'SWARM_PREP';
    this.swarmStepIndex = 0;
    this.phaseTimer = 0.72;
    this.executeSingleFamiliarBeat(orderedActive[0]);
  }

  private executeSingleFamiliarBeat(famId: FamiliarId): void {
    const vis = this.familiarVisuals[famId];
    const evalEntry = this.swarmSummary.byId[famId];
    vis.activeHighlight = 0.85;
    this.callbacks.onAudioEvent?.('swarm');

    const decoy = this.targets.find((t) => !t.defeated && !t.hasShadow);

    if (!evalEntry.enabled) {
      vis.state = 'ORBIT';
      vis.callout = 'Resting...';
      vis.calloutTimer = 1.2;
      return;
    }

    if (!evalEntry.tuned) {
      vis.state = 'MISBEHAVING';
      if (famId === 'scout_sprite') {
        vis.callout = 'Ooh, butterfly!';
        vis.calloutTimer = 1.6;
        this.effects.spawnButterfly(vis.x, vis.y - 12);
        this.effects.spawnButterfly(vis.x + 18, vis.y - 20);
      } else if (famId === 'ward_golem') {
        vis.shieldAngle = Math.PI;
        vis.callout = 'Shielding behind?!';
        vis.calloutTimer = 1.6;
        this.effects.spawnParchmentLeak(vis.x, vis.y);
      } else {
        vis.callout = '100% REAL!';
        vis.calloutTimer = 1.6;
        if (decoy) {
          this.effects.spawnBeam(vis.x, vis.y, decoy.x, decoy.y, PALETTE.feedbackMiscast, 'tether', 0.45, 2.5);
          this.effects.spawnCallout(decoy.x, decoy.y - 36, 'Stamped REAL?!', PALETTE.feedbackMiscast, 0.9);
        }
      }
      this.callbacks.onCaption(
        famId === 'scout_sprite' ? 'Scout' : famId === 'ward_golem' ? 'Ward' : 'Critic',
        evalEntry.tip,
        'miscast'
      );
      return;
    }

    this.performHelperJob(famId);
  }

  /** A taught helper does its job: Scout marks the real target, Critic pops fakes, Ward guards. */
  private performHelperJob(famId: FamiliarId): void {
    const vis = this.familiarVisuals[famId];
    const realHostile = this.targets.find((t) => !t.defeated && t.isReal && !t.isFragile);
    vis.activeHighlight = 0.85;
    vis.state = 'ACTING';
    if (famId === 'scout_sprite') {
      if (realHostile) {
        realHostile.markedByScout = true;
        vis.callout = realHostile.weakness ? `Weak: ${realHostile.weakness}!` : 'Real target!';
        vis.calloutTimer = 1.8;
        this.effects.spawnBeam(vis.x, vis.y, realHostile.x, realHostile.y, PALETTE.runeContext, 'tether', 0.65, 3.5);
        this.effects.spawnRipple(realHostile.x, realHostile.y, 44, PALETTE.runeContext, 0.4, 2.5);
        this.effects.spawnCallout(realHostile.x, realHostile.y - 46, '● SCOUT MARKED!', PALETTE.runeContextGlow, 0.96);
      }
    } else if (famId === 'critic_wisp') {
      this.effects.spawnRipple(vis.x, vis.y, 120, PALETTE.runeVerification, 0.45, 3);
      let poppedAny = false;
      for (const t of this.targets) {
        if (t.defeated || t.isFragile) continue;
        t.verifiedByCritic = true;
        this.effects.spawnBeam(vis.x, vis.y, t.x, t.y, PALETTE.runeVerification, 'verify', 0.5, 2.5);
        if (!t.isReal || !t.hasShadow) {
          t.hp = 0;
          t.defeated = true;
          t.hasShadow = false;
          poppedAny = true;
          this.effects.spawnConfettiPoof(t.x, t.y, 14);
          this.effects.spawnCallout(t.x, t.y - 36, '✗ MIRAGE POPPED!', PALETTE.runeVerificationGlow, 0.98);
        }
      }
      vis.callout = poppedAny ? '✗ Mirage Popped!' : '✓ Real Verified!';
      vis.calloutTimer = 1.8;
    } else if (famId === 'ward_golem') {
      this.wardBarrierActive = true;
      vis.shieldAngle = 0;
      vis.callout = 'Front Guard Up!';
      vis.calloutTimer = 1.8;
      this.effects.spawnRipple(vis.x + 18, vis.y, 56, PALETTE.runeConstraints, 0.42, 3.2);
      this.effects.spawnCallout(vis.x + 12, vis.y - 42, '⬡ WARD SHIELD!', PALETTE.runeConstraintsGlow, 0.95);
    }
  }

  private enterPlayerCommand(): void {
    this.phase = 'PLAYER_COMMAND';
    this.phaseTimer = 0;
    this.swarmStepIndex = -1;

    // Check if Swarm Resonance triangle should light up!
    if (this.activeFamiliarIds.length === 3 && this.swarmSummary.resonanceReady) {
      this.resonanceReady = true;
      for (const id of this.activeFamiliarIds) {
        this.familiarVisuals[id].state = 'SYNERGY_LINK';
      }
      // Rendered cleanly in upper-center ribbon pill (never overlapping Hero/Scout!)
    }

    // Ensure a valid slot is selected (never point at the real answer before checking in Z1-2 or Hydra/Team!)
    const trainingHidesAim =
      (this.encounterKind === 'z1_tutorial' && this.trainingStage > 0) ||
      this.isDojoLesson() ||
      (this.encounterKind === 'z4_hydra_boss' && !this.scrollChecked) ||
      (this.encounterKind === 'z3_swarm_trial' && !this.targets.some((t) => t.markedByScout));
    if (trainingHidesAim) {
      this.selectedSlot = null;
    } else if (
      !this.selectedSlot ||
      this.targets.find((t) => t.slot === this.selectedSlot)?.defeated
    ) {
      this.selectFirstHostileTarget();
    }
  }

  private beginEnemyTurn(): void {
    this.phase = 'ENEMY_TURN';
    this.phaseTimer = 1.15;

    const attackers = this.targets.filter(
      (t) => !t.defeated && !t.isFragile && t.isReal && (t.intent?.damage ?? 0) > 0
    );

    if (attackers.length === 0) {
      // Friendly practice round (e.g. z1_tutorial dummy)
      if (this.encounterKind === 'z4_hydra_boss') {
        this.performHydraTurnShuffle();
      }
      this.phaseTimer = 0.55;
      return;
    }

    // With a ring up, the wizard hops aside as the volley comes: a ring that moves goes with him
    if (this.ringActive) {
      this.heroDodgeTarget = 1;
      this.effects.spawnCallout(HERO_POS.x + 40, HERO_POS.y - 20, 'Hop!', PALETTE.parchment, 0.7);
    }
    const heroAimY = HERO_POS.y - (this.ringActive ? HERO_DODGE_PX : 0);
    // Launch telegraphed enemy projectiles toward the Hero with fluid attack lunges
    attackers.forEach((foe, idx) => {
      const dmg = foe.intent?.damage ?? 12;
      // Fluid forward attack lunge toward Hero (negative X)
      this.targetRecoil.set(foe.id, foe.kind === 'hydra_head' ? -28 : -20);
      if (foe.kind === 'hydra_head') {
        this.effects.triggerCameraShake(3.5, 0.16);
      }
      this.projectiles.push({
        fromX: foe.x - 28,
        fromY: foe.y,
        toX: HERO_POS.x + 28,
        toY: heroAimY,
        progress: -idx * 0.2 - (this.ringActive ? 0.5 : 0), // a beat later, so the hop is seen first
        duration: 0.42,
        color: foe.kind === 'hydra_head' ? PALETTE.bossCrimson : PALETTE.runeConstraints,
        secondaryColor: PALETTE.runeGoal,
        radius: foe.kind === 'hydra_head' ? 14 : 9,
        arcHeight: 28,
        isEnemy: true,
        onArrive: () => this.resolveEnemyProjectileHit(foe, dmg),
      });
    });

    // Hydra heads shuffle ONLY during ENEMY_TURN!
    if (this.encounterKind === 'z4_hydra_boss' && !this.hydraTamed) {
      this.performHydraTurnShuffle();
    }
  }

  private resolveEnemyProjectileHit(attacker: BattleTarget, rawDamage: number): void {
    // 0. A ring that moves with you but burns you: it blocks, and it burns again
    if (this.ringActive && !this.ringSafe && this.ringMoves) {
      this.effects.spawnRipple(HERO_POS.x, HERO_POS.y - this.heroDodge * HERO_DODGE_PX, 76, PALETTE.feedbackMiscast, 0.4, 3.5);
      this.effects.spawnRingSingeBounce(HERO_POS.x, HERO_POS.y - this.heroDodge * HERO_DODGE_PX, this.playerElement, null);
      this.hurtHero(4, '🛡️ Blocked, but it burns');
      return;
    }

    // 1. Safe Protection Ring absorbs & reflects!
    if (this.ringActive && this.ringSafe) {
      this.effects.spawnRipple(HERO_POS.x, HERO_POS.y, 76, PALETTE.runeVerification, 0.4, 3.5);
      this.effects.spawnCallout(HERO_POS.x, HERO_POS.y - 54, '🛡️ SAFE RING BLOCKED!', PALETTE.runeVerificationGlow, 1.05);
      this.callbacks.onAudioEvent?.('ring');

      // In z3_ring_trial, a Safe Ring reflects golden clarity bolts back at the Volley Imps!
      if (this.encounterKind === 'z3_ring_trial' && !attacker.defeated) {
        attacker.hp = Math.max(0, attacker.hp - 55);
        attacker.flashTimer = 0.25;
        this.effects.spawnBeam(HERO_POS.x + 30, HERO_POS.y, attacker.x, attacker.y, PALETTE.feedbackCrit, 'crit', 0.35, 7);
        this.effects.spawnCallout(attacker.x, attacker.y - 44, 'REFLECTED -55!', PALETTE.feedbackCrit, 1.1);
        if (attacker.hp <= 0) {
          attacker.defeated = true;
          this.effects.spawnConfettiPoof(attacker.x, attacker.y, 16);
        }
      }
      return;
    }

    // 2. Ward Golem front barrier intercepts!
    if (this.wardBarrierActive) {
      const reduced = Math.max(0, Math.round(rawDamage * 0.25));
      this.effects.spawnRipple(FAMILIAR_ANCHORS.ward_golem.x + 14, FAMILIAR_ANCHORS.ward_golem.y, 48, PALETTE.runeConstraints, 0.36, 3);
      this.effects.spawnCallout(
        FAMILIAR_ANCHORS.ward_golem.x,
        FAMILIAR_ANCHORS.ward_golem.y - 38,
        reduced === 0 ? '⬡ WARD BLOCKED!' : `⬡ WARD SHIELD (-${reduced})`,
        PALETTE.runeConstraintsGlow,
        0.96
      );
      this.callbacks.onAudioEvent?.('ring');
      if (reduced > 0) {
        this.playerHp = Math.max(0, this.playerHp - reduced);
        this.callbacks.onPlayerDamage(reduced);
      }
      return;
    }

    // 3. Direct hit (a ring that doesn't move was left behind: it can't help)
    if (this.ringActive && !this.ringMoves) {
      this.effects.spawnCallout(HERO_POS.x, HERO_POS.y + 64, '⭕ Ring stayed behind!', PALETTE.feedbackMiscast, 1.1);
    }
    const dmg = rawDamage;
    this.playerHp = Math.max(0, this.playerHp - dmg);
    this.wizardFlashTimer = 0.38;
    this.wizardWobbleTimer = 0.4;
    this.effects.triggerCameraShake(5, 0.16);
    this.effects.spawnCallout(HERO_POS.x, HERO_POS.y - 54, `-${dmg} Resolve`, PALETTE.meterResolve, 1.08);
    this.callbacks.onAudioEvent?.('enemy_hit');
    this.callbacks.onPlayerDamage(dmg);

    if (this.playerHp <= 0) {
      this.triggerFriendlyRewind('Resolve reached 0! Rewinding the battle so you can try a safer tactic.');
    }
  }

  private performHydraTurnShuffle(): void {
    const prevLantern = this.targets.find((t) => t.kind === 'lantern');
    const nextReal = pickNextHydraRealIndex(this.hydraRealIndex);
    this.buildHydraTargets(nextReal);
    if (prevLantern) {
      const freshLantern = this.targets.find((t) => t.kind === 'lantern');
      if (freshLantern) {
        freshLantern.hp = prevLantern.hp;
        freshLantern.defeated = prevLantern.defeated;
      }
    }
    this.scrollChecked = false;
    this.selectedSlot = null;
    this.resonanceReady = false;
    this.effects.spawnRipple(985, 288, 125, PALETTE.meterXp, 0.5, 3);
    this.effects.spawnCallout(980, 162, '🌀 HEADS SHUFFLED!', PALETTE.runeGoalGlow, 1.1);
    this.callbacks.onCaption('Archmage', 'Hydra heads shuffled! Check the Field Scroll to spot the real head again.', 'info');
  }

  update(dt: number, swarmConfig: any): void {
    if (!this.active) return;

    const clampedDt = Math.min(0.05, Math.max(0, dt));

    // Hit-stop freeze frame (80ms arcade punch)
    if (this.effects.hitStopTimer > 0) {
      this.effects.hitStopTimer = Math.max(0, this.effects.hitStopTimer - clampedDt);
      this.effects.update(0, clampedDt);
      return;
    }

    this.updateTrainingTimers(clampedDt);
    this.updateLessonTimers(clampedDt);

    // Update ambient motes
    for (const m of this.motes) {
      m.x += m.vx * clampedDt;
      m.y += m.vy * clampedDt;
      if (m.y < 60) {
        m.y = 650;
        m.x = Math.random() * 1280;
      }
      if (m.x < 0) m.x = 1280;
      if (m.x > 1280) m.x = 0;
    }

    // Update timers
    if (this.bannerTimer > 0) this.bannerTimer = Math.max(0, this.bannerTimer - clampedDt);
    if (this.wizardFlashTimer > 0) this.wizardFlashTimer = Math.max(0, this.wizardFlashTimer - clampedDt);
    if (this.wizardWobbleTimer > 0) this.wizardWobbleTimer = Math.max(0, this.wizardWobbleTimer - clampedDt);
    if (this.wizardHopTimer > 0) this.wizardHopTimer = Math.max(0, this.wizardHopTimer - clampedDt);
    if (this.heroDodge !== this.heroDodgeTarget) {
      const step = clampedDt * 5;
      this.heroDodge =
        this.heroDodge < this.heroDodgeTarget
          ? Math.min(this.heroDodgeTarget, this.heroDodge + step)
          : Math.max(this.heroDodgeTarget, this.heroDodge - step);
    }
    if (this.wizardCastPoseTimer > 0) this.wizardCastPoseTimer = Math.max(0, this.wizardCastPoseTimer - clampedDt);
    if (this.hydraHitFlash > 0) this.hydraHitFlash = Math.max(0, this.hydraHitFlash - clampedDt);
    // Spring-damp Hero cast lunge & target hit recoil
    this.heroLungeOffset *= Math.pow(0.06, clampedDt);
    if (Math.abs(this.heroLungeOffset) < 0.2) this.heroLungeOffset = 0;
    for (const [tid, val] of this.targetRecoil.entries()) {
      const next = val * Math.pow(0.03, clampedDt);
      if (Math.abs(next) < 0.2) this.targetRecoil.delete(tid);
      else this.targetRecoil.set(tid, next);
    }
    if (this.hydraTamed) {
      this.hydraTameAnim = Math.min(1, this.hydraTameAnim + clampedDt / 0.7);
    }

    for (const t of this.targets) {
      if (t.flashTimer > 0) t.flashTimer = Math.max(0, t.flashTimer - clampedDt);
    }

    for (const id of ['scout_sprite', 'ward_golem', 'critic_wisp'] as FamiliarId[]) {
      const vis = this.familiarVisuals[id];
      if (vis.calloutTimer > 0) {
        vis.calloutTimer = Math.max(0, vis.calloutTimer - clampedDt);
        if (vis.calloutTimer === 0) vis.callout = undefined;
      }
      if (vis.activeHighlight > 0) {
        vis.activeHighlight = Math.max(0, vis.activeHighlight - clampedDt);
      }
    }

    // Update active projectiles
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const p = this.projectiles[i];
      p.progress += clampedDt / p.duration;
      if (p.progress >= 1) {
        this.projectiles.splice(i, 1);
        p.onArrive?.();
      }
    }

    this.effects.update(clampedDt, clampedDt);

    // Phase state machine
    if (this.phase === 'INTRO') {
      this.phaseTimer -= clampedDt;
      if (this.phaseTimer <= 0) {
        this.beginSwarmPrep(swarmConfig);
      }
      return;
    }

    if (this.phase === 'SWARM_PREP') {
      this.phaseTimer -= clampedDt;
      if (this.phaseTimer <= 0) {
        const orderedActive = this.swarmOrder.filter((id) => this.activeFamiliarIds.includes(id));
        this.swarmStepIndex += 1;
        if (this.swarmStepIndex < orderedActive.length) {
          this.phaseTimer = 0.72;
          this.executeSingleFamiliarBeat(orderedActive[this.swarmStepIndex]);
        } else {
          this.enterPlayerCommand();
        }
      }
      return;
    }

    if (this.phase === 'PLAYER_COMMAND') {
      // ZERO TIMER! Calm thinking until the player casts or triggers Test Run.
      // Keep swarm order badges fresh if player tweaked Shrine mid-battle.
      if (swarmConfig) {
        this.swarmSummary = evaluateBattleSwarmConfig(swarmConfig);
        this.swarmOrder = [...this.swarmSummary.handoffOrder];
        if (this.activeFamiliarIds.length === 3) {
          this.resonanceReady = this.swarmSummary.resonanceReady;
        }
      }
      return;
    }

    if (this.phase === 'PLAYER_CAST') {
      this.phaseTimer -= clampedDt;
      if (this.phaseTimer <= 0 && this.projectiles.length === 0) {
        if (this.checkVictoryCondition()) {
          this.triggerVictory();
        } else {
          this.beginEnemyTurn();
        }
      }
      return;
    }

    if (this.phase === 'ENEMY_TURN') {
      this.phaseTimer -= clampedDt;
      if (this.phaseTimer <= 0 && this.projectiles.length === 0) {
        if (this.checkVictoryCondition()) {
          this.triggerVictory();
          return;
        }
        this.heroDodgeTarget = 0;
        if (this.ringLessonLine) {
          const line = this.ringLessonLine;
          this.ringLessonLine = null;
          this.lastFeedbackLine = line;
          this.later(0.2, () => this.callbacks.onCaption('Archmage', line, 'miscast'), true);
        }
        // Decrement protection ring turns at end of Enemy Turn
        if (this.ringActive) {
          this.ringTurns = Math.max(0, this.ringTurns - 1);
          if (this.ringTurns <= 0) {
            this.ringActive = false;
            this.ringSafe = false;
          }
        }
        this.round += 1;
        this.beginSwarmPrep(swarmConfig);
      }
      return;
    }

    if (this.phase === 'VICTORY') {
      this.phaseTimer -= clampedDt;
      // Hold on the real-world lesson until the player chooses to move on
      if (this.phaseTimer <= 0 && !this.victoryNotified) this.awaitingVictoryContinue = true;
      return;
    }

    if (this.phase === 'REWIND') {
      this.phaseTimer -= clampedDt;
      if (this.phaseTimer <= 0 && !this.rewindNotified) {
        this.rewindNotified = true;
        this.callbacks.onRewind(this.encounterKind);
        // Reset encounter cleanly so player can immediately try again
        this.playerHp = this.playerMaxHp;
        this.ringActive = false;
        this.ringSafe = false;
        this.ringTurns = 0;
        this.round = 1;
        this.scrollChecked = false;
        this.scrollFlashTimer = 0;
        this.setupEncounterTargets(this.encounterKind);
        if (
          this.encounterKind === 'z4_hydra_boss' ||
          this.encounterKind === 'z3_swarm_trial' ||
          (this.encounterKind === 'z1_tutorial' && this.trainingStage > 0) ||
          this.isDojoLesson()
        ) {
          this.selectedSlot = null;
        } else {
          this.selectFirstHostileTarget();
        }
        this.rewindNotified = false;
        this.phase = 'PLAYER_COMMAND';
        this.lastFeedbackLine = this.rewindReason;
      }
    }
  }

  // ==========================================================================
  // Zone 1 Training Ground: 4 cumulative dummies + unaided finale
  // ==========================================================================

  // ==========================================================================
  // Zone 2 Summoning Circle lessons: helpers directed inside the spell
  // ==========================================================================

  private lessonRealSlot(): BattleSlotId | undefined {
    return this.targets.find((t) => t.isReal && !t.isFragile && !t.defeated)?.slot;
  }

  private buildLessonBoard(key: string): BattleTarget[] {
    const imp = (
      id: string,
      slot: BattleSlotId,
      x: number,
      y: number,
      opts: Partial<BattleTarget> = {}
    ): BattleTarget => ({
      id,
      slot,
      x,
      y,
      name: slot === 'top' ? 'Top Imp' : 'Bottom Imp', // names never give the answer away
      kind: 'imp',
      hp: 60,
      maxHp: 60,
      isReal: true,
      hasShadow: true,
      defeated: false,
      flashTimer: 0,
      ...opts,
    });
    const biting = { intent: { kind: 'attack' as const, damage: 8, label: '⚔ 8' } };
    const mirage = { isReal: false, hasShadow: false, hp: 40, maxHp: 40 };
    const lookAlike = { isReal: false, hp: 40, maxHp: 40 }; // casts a shadow too
    const lantern = (): BattleTarget => ({
      id: 'lesson-lantern',
      slot: 'front',
      x: 840,
      y: 335,
      name: 'Glass Lantern',
      kind: 'lantern',
      hp: 30,
      maxHp: 30,
      isReal: true,
      hasShadow: true,
      isFragile: true,
      defeated: false,
      flashTimer: 0,
      intent: { kind: 'idle', damage: 0, label: '🛡️ Protect' },
    });
    const calm = (opts: Partial<BattleTarget> = {}) => ({ ...opts, intent: { kind: 'idle' as const, damage: 0, label: '' } });
    const T = 225;
    const B = 445;
    switch (key) {
      case 'scout-teach': // practice: solid purple imp vs see-through mirage, nobody attacks
        return [imp('lesson-real', 'top', 990, T, calm()), imp('lesson-fake', 'bottom', 990, B, calm(mirage))];
      case 'scout-fight': // they swap places: a saved "find the purple one" still works
        return [imp('lesson-fake', 'top', 990, T, mirage), imp('lesson-real', 'bottom', 990, B, { intent: { kind: 'attack' as const, damage: 6, label: '⚔ 6' } })];
      case 'ward-teach': // one imp that throws bubbles at the lantern
        return [imp('lesson-real', 'top', 990, T, calm()), lantern()];
      case 'ward-fight':
        return [imp('lesson-fake', 'top', 990, T, mirage), imp('lesson-real', 'bottom', 990, B, biting), lantern()];
      case 'critic-teach': // identical twins: only a check tells them apart
        return [imp('lesson-fake', 'top', 990, T, calm(lookAlike)), imp('lesson-real', 'bottom', 990, B, calm())];
      case 'team':
        return [imp('lesson-real', 'top', 990, T, calm()), imp('lesson-fake', 'bottom', 990, B, calm(lookAlike)), lantern()];
      default: // sync-fight
        // Twins look the same, threat badge included: only a check tells them apart
        return [imp('lesson-fake-2', 'top', 990, T, { ...lookAlike, ...biting }), imp('lesson-real-2', 'bottom', 990, B, biting), lantern()];
    }
  }

  // ==========================================================================
  // Struggle tracking: repeated misses or lucky guesses get a deeper look
  // ==========================================================================

  private noteAttempt(
    outcome: AttemptOutcome,
    what: string,
    missingHabit?: HabitKey | null,
    feedbackLine?: string,
    creditedHabits?: HabitKey[]
  ): void {
    playtest.log('verdict', {
      encounter: this.encounterKind,
      spell: this.lastSpell,
      outcome,
      what,
      missStreakBefore: this.missStreak,
    });
    this.attemptLog.push({ spell: this.lastSpell, outcome, what });
    this.callbacks.onAttemptVerdict?.(outcome, {
      missingHabit: missingHabit ?? null,
      feedbackLine: feedbackLine ?? this.lastFeedbackLine,
      creditedHabits,
    });
    if (this.attemptLog.length > 5) this.attemptLog.shift();
    if (outcome === 'pass') {
      this.missStreak = 0;
      return;
    }
    this.missStreak += 1;
    // At 2 in a row, then again every 2 more, so help keeps coming without nagging each cast
    if (this.missStreak >= 2 && this.missStreak % 2 === 0) {
      this.heroWhisperText = '🤔 Hmm, let me think…';
      this.heroWhisperAccent = PALETTE.runeGoalGlow;
      playtest.log('stuck-hint-asked', { encounter: this.encounterKind, missStreak: this.missStreak });
      this.callbacks.onStuck?.({
        token: this.encounterToken,
        screenGoal: this.screenGoalForCoach(),
        board: this.describeBoardForCoach(),
        attempts: [...this.attemptLog],
      });
    }
  }

  /** The stronger model's hint arrives: the Archmage says it (if still in the same fight). */
  showDeepCoaching(line: string, token: number): boolean {
    if (!this.active || token !== this.encounterToken || this.phase === 'VICTORY' || !line.trim()) return false;
    this.lastFeedbackLine = line.trim();
    this.heroWhisperText = '🤔 Here is what I noticed';
    this.heroWhisperAccent = PALETTE.runeGoalGlow;
    this.callbacks.onCaption('Archmage', this.lastFeedbackLine, 'info');
    return true;
  }

  private screenGoalForCoach(): string {
    if (this.encounterKind === 'z1_tutorial') {
      const st = TRAINING_STAGES[this.trainingStage];
      return `${st.title}. ${st.archmageLine}`;
    }
    if (this.isDojoLesson()) return `${this.lessonStepTitle()}. ${this.lessonStepLine()}`;
    const spec = ENCOUNTER_SPECS[this.encounterKind];
    return `${spec?.title ?? this.encounterKind}. ${spec?.introLine ?? ''}`;
  }

  private describeBoardForCoach(): string {
    const parts = this.targets
      .filter((t) => !t.defeated)
      .map((t) => {
        if (t.isFragile) return `${t.name}: fragile glass, must not be hit`;
        const look = t.kind === 'imp' ? 'purple imp' : t.kind === 'dummy' ? 'straw dummy' : t.kind.replace('_', ' ');
        if (!t.hasShadow) return `${t.name}: see-through, flickering blue fake (mirage)`;
        if (!t.isReal) return `${t.name}: a fake that looks exactly like the real one (only a check tells them apart)`;
        return `${t.name}: the real ${look}, solid`;
      });
    if (this.isDojoLesson()) {
      const jobs = Object.entries(this.savedHelperJobs)
        .map(([h, j]) => `${h} job saved: "${j}"`)
        .join('; ');
      if (jobs) parts.push(jobs);
    }
    return parts.join('; ');
  }

  private lessonStep(): LessonStep | null {
    const steps = (LESSON_STEPS as Record<string, LessonStep[]>)[this.encounterKind];
    return steps?.[this.lessonStepIndex] ?? null;
  }

  private lessonBoardKey(step: LessonStep | null = this.lessonStep()): string {
    if (!step) return 'scout-teach';
    if (step.kind === 'fight') return ['scout-fight', 'ward-fight', 'sync-fight', 'sync-fight'][step.stage ?? 0];
    return step.helper === 'team' ? 'team' : `${step.helper}-teach`;
  }

  private helperName(h: TeachHelper): string {
    return h === 'team' ? 'Team' : HELPER_INFO[h].name;
  }

  private lessonStepTitle(): string {
    const step = this.lessonStep();
    if (!step) return '';
    if (step.kind === 'fight') return HELPER_STAGES[step.stage ?? 0].title;
    if (step.helper === 'team') return step.kind === 'meet' ? 'Why a team needs a rule' : 'Teach the team rule';
    return `${step.kind === 'meet' ? 'Meet' : 'Teach'} the ${this.helperName(step.helper!)}`;
  }

  private lessonStepHelp(): 'full' | 'partial' | 'hint' | 'none' {
    const step = this.lessonStep();
    if (!step || step.kind === 'meet') return 'full';
    if (step.kind === 'teach') return step.helper === 'scout' || step.helper === 'ward' ? 'full' : 'hint';
    return HELPER_STAGES[step.stage ?? 0].help as 'full' | 'partial' | 'hint' | 'none';
  }

  private lessonStepLine(): string {
    const step = this.lessonStep();
    if (!step) return '';
    if (step.kind === 'fight') return this.withElement(HELPER_STAGES[step.stage ?? 0].archmageLine);
    const info = HELPER_INFO[step.helper!];
    return step.kind === 'meet' ? info.meetLine : info.teachLine;
  }

  private lessonStepColor(): string {
    const step = this.lessonStep();
    if (step?.helper && step.helper !== 'team') return HELPER_COLOR[step.helper];
    if (step?.kind === 'fight') {
      const hs = HELPER_STAGES[step.stage ?? 0].helpers as HelperName[];
      return HELPER_COLOR[hs[hs.length - 1]];
    }
    return PALETTE.runeGoal;
  }

  /** Chemistry from saved jobs, plus the instruction being typed while teaching. */
  private currentChemistry(draft = ''): LessonVerdict['chemistry'] | null {
    const step = this.lessonStep();
    if (!step) return null;
    const slot = this.lessonRealSlot();
    if (step.kind === 'fight') {
      return judgeHelperCast(this.lessonStage, draft || 'hit it', this.lessonMemory, slot, this.savedHelperJobs).chemistry;
    }
    const jobs = { ...this.savedHelperJobs };
    if (step.kind === 'teach' && draft.trim()) jobs[step.helper!] = stripHelperName(draft);
    const memory = { teamRule: Boolean(jobs.team) };
    return judgeHelperCast(this.lessonStage, 'hit it', memory, slot, jobs).chemistry;
  }

  private later(delay: number, fn: () => void, afterVoice = false): void {
    this.lessonQueue.push({ t: delay, fn, afterVoice, waited: 0 });
  }

  /**
   * Let the wizard finish his sentence before the next one (capped, so a stuck audio element
   * can never freeze the lesson). Returns true while we should keep waiting.
   */
  private holdForVoice(dt: number): boolean {
    if (!this.callbacks.isVoiceBusy?.() || this.voiceHold >= VOICE_HOLD_CAP) {
      this.voiceHold = 0;
      return false;
    }
    this.voiceHold += dt;
    return true;
  }

  /** Set up the current step: the board, who talks, and whether it waits for "continue". */
  private enterLessonStep(fromStart = false): void {
    const step = this.lessonStep();
    if (!step) return;
    this.lessonQueue = [];
    this.lessonAdvanceTimer = 0;
    this.lessonStrike = null;
    this.lastFeedbackLine = undefined;
    this.lessonChemistry = null;
    this.draftChemistry = null;
    this.wardBarrierActive = false;
    this.selectedSlot = null;
    this.heroWhisperText = '';
    this.lessonStage = step.kind === 'fight' ? step.stage ?? 0 : TEACH_STAGE[step.helper!];
    this.lessonMemory = { teamRule: Boolean(this.savedHelperJobs.team) };
    this.targets = this.buildLessonBoard(this.lessonBoardKey(step));
    this.targetRecoil.clear();
    this.projectiles = [];
    for (const id of this.activeFamiliarIds) {
      this.familiarVisuals[id].state = 'ORBIT';
      this.helperFlights.delete(id);
    }

    this.bannerText = this.lessonStepTitle();
    this.bannerSubtext =
      step.kind === 'meet' ? (step.helper === 'team' ? 'TEAMWORK' : 'NEW HELPER') : step.kind === 'teach' ? 'TEACH IT ONCE · IT REMEMBERS' : 'FIGHT';
    this.bannerTimer = 1.6;
    if (!fromStart) {
      this.enterPlayerCommand();
      this.callbacks.onAudioEvent?.('swarm');
    }

    if (step.kind === 'meet') {
      this.awaitingStepContinue = true;
      if (step.helper === 'team') {
        // Show the problem first: three helpers, no plan, everyone rushes the same imp
        this.later(1.4, () => this.playCollision('Mine!'));
      } else {
        const vis = this.familiarVisuals[HELPER_FAMILIAR[step.helper as HelperName]];
        vis.activeHighlight = 1.6;
        vis.callout = 'Hi!';
        vis.calloutTimer = 2.2;
        this.effects.spawnRipple(vis.x, vis.y, 46, HELPER_COLOR[step.helper as HelperName], 0.6, 3);
      }
    } else {
      this.awaitingStepContinue = false;
    }
    this.callbacks.onCaption('Archmage', this.lessonStepLine(), step.kind === 'meet' ? 'swarm' : 'info');
  }

  /** All helpers rush the same imp and bump into each other. */
  private playCollision(callout: string): void {
    const real = this.targets.find((t) => t.isReal && !t.isFragile && !t.defeated);
    if (!real) return;
    for (const id of this.activeFamiliarIds) {
      this.flyHelper(id, real.x - 70, real.y + (id === 'ward_golem' ? 0 : id === 'scout_sprite' ? -24 : 24), callout, true);
    }
    this.later(0.7, () => {
      this.effects.spawnCallout(real.x - 80, real.y - 70, '💥 BUMP!', PALETTE.feedbackMiscast, 1.1);
      this.callbacks.onAudioEvent?.('miscast');
    });
  }

  /** Teaching one helper: its instruction is tried on the practice board and saved if it works. */
  private resolveTeachCast(prompt: string): void {
    const step = this.lessonStep();
    if (!step?.helper) return;
    const helper = step.helper;
    const real = this.targets.find((t) => t.isReal && !t.isFragile && !t.defeated);
    const fake = this.targets.find((t) => !t.isReal && !t.isFragile && !t.defeated);
    const lantern = this.targets.find((t) => t.isFragile && !t.defeated);
    const v = judgeHelperInstruction(helper, prompt, real?.slot ?? 'top');
    this.phaseTimer = helper === 'team' ? 3.0 : 1.8;
    this.draftChemistry = null;
    this.wardBarrierActive = false;

    const helperHabit: Record<HelperName | 'team', HabitKey> = {
      scout: 'context_pointing',
      ward: 'constraints_guardrails',
      critic: 'verification',
      team: 'constraints_guardrails',
    };
    const fail = () => {
      this.setTrainingFeedback(v.line, 'miscast');
      this.callbacks.onAudioEvent?.('miscast');
      this.noteAttempt(
        'miss',
        `teaching the ${this.helperName(helper)}: the instruction was ${v.effect === 'fake' ? 'pointing at the fake' : v.effect === 'enemy' ? 'protecting the enemy' : 'too vague'}`,
        helperHabit[helper],
        v.line
      );
    };
    const saved = () => {
      const savedMsg = v.tip ? `${v.line} ${v.tip}` : v.line;
      this.noteAttempt('pass', `taught the ${this.helperName(helper)} its job`, null, savedMsg, [helperHabit[helper]]);
      this.savedHelperJobs[helper] = v.job || stripHelperName(prompt);
      if (helper === 'team') this.lessonMemory.teamRule = true;
      this.lessonChemistry = this.currentChemistry();
      this.setTrainingFeedback(savedMsg, 'crit');
      this.effects.spawnArcadeSplash('💾 SAVED!', `${this.helperName(helper)} remembers its job`, PALETTE.runeVerificationGlow, PALETTE.runeGoal);
      this.callbacks.onAudioEvent?.('crit');
      this.lessonAdvanceTimer = v.tip ? 5.5 : 3.6;
    };
    const fam = (h: HelperName) => HELPER_FAMILIAR[h];
    const crack = () => {
      if (!lantern) return;
      lantern.defeated = true;
      lantern.hp = 0;
      this.effects.spawnMiscastPuff(lantern.x, lantern.y);
      this.effects.spawnCallout(lantern.x, lantern.y - 40, '💥 Cracked!', PALETTE.feedbackMiscast, 1.05);
      this.lessonMendTimer = 1.8;
    };
    const throwBubble = (onArrive: () => void) => {
      if (!real || !lantern) return;
      this.projectiles.push({
        fromX: real.x - 30,
        fromY: real.y,
        toX: lantern.x,
        toY: lantern.y,
        progress: 0,
        duration: 0.6,
        color: '#7FD3FF',
        secondaryColor: '#FFFFFF',
        radius: 10,
        arcHeight: 40,
        isEnemy: true,
        onArrive,
      });
    };

    if (helper === 'scout') {
      const vis = this.familiarVisuals[fam('scout')];
      if (v.clear && real) {
        this.flyHelper(fam('scout'), real.x - 60, real.y, 'Found it!');
        this.later(0.8, () => {
          real.markedByScout = true;
          this.effects.spawnCallout(real.x, real.y - 56, '✓ The real one', PALETTE.runeVerificationGlow, 1.1);
          saved();
        });
      } else if (v.effect === 'fake' && fake) {
        this.flyHelper(fam('scout'), fake.x - 60, fake.y, 'Found it!', true);
        this.later(0.8, () => {
          this.effects.spawnCallout(fake.x, fake.y - 56, 'Oops, the mirage!', PALETTE.feedbackMiscast, 1.1);
          fail();
        });
      } else {
        this.effects.spawnButterfly(vis.x, vis.y - 12);
        this.effects.spawnButterfly(vis.x + 18, vis.y - 20);
        vis.callout = 'Which one?';
        vis.calloutTimer = 1.8;
        vis.state = 'MISBEHAVING';
        this.later(0.6, fail);
      }
      return;
    }

    if (helper === 'ward') {
      if (v.clear && lantern) {
        this.wardBarrierActive = true;
        this.flyHelper(fam('ward'), lantern.x - 40, lantern.y + 10, '⬡ Protecting!');
        this.later(0.5, () =>
          throwBubble(() => {
            this.effects.spawnRipple(lantern.x, lantern.y, 54, PALETTE.runeConstraints, 0.5, 3);
            this.effects.spawnCallout(lantern.x, lantern.y - 46, '🛡️ Blocked!', PALETTE.runeVerificationGlow, 1.1);
            saved();
          })
        );
      } else {
        if (v.effect === 'enemy' && real) this.flyHelper(fam('ward'), real.x - 50, real.y, 'Protecting the imp!', true);
        else {
          const vis = this.familiarVisuals[fam('ward')];
          vis.callout = 'Protect what?';
          vis.calloutTimer = 1.8;
          vis.state = 'MISBEHAVING';
        }
        this.later(0.5, () =>
          throwBubble(() => {
            crack();
            fail();
          })
        );
      }
      return;
    }

    if (helper === 'critic') {
      if (!fake || !real) return;
      if (v.clear) {
        this.flyHelper(fam('critic'), fake.x - 60, fake.y + 10, '🔍 Checking…');
        this.later(0.8, () => {
          // the check reveals it: the fake flickers and turns see-through
          fake.hasShadow = false;
          fake.verifiedByCritic = true;
          this.effects.spawnCallout(fake.x, fake.y - 56, 'FAKE ✗', PALETTE.feedbackMiscast, 1.1);
          this.effects.spawnCallout(real.x, real.y - 56, '✓ REAL', PALETTE.runeVerificationGlow, 1.1);
          saved();
        });
      } else {
        this.flyHelper(fam('critic'), fake.x - 60, fake.y + 10, 'They look the same!', true);
        this.later(0.7, fail);
      }
      return;
    }

    // team rule: with a rule they take turns (find, check, protect); without, they bump
    if (v.clear && real) {
      this.later(0.1, () => {
        this.flyHelper(fam('scout'), real.x - 60, real.y, '1. Found it!');
        real.markedByScout = true;
      });
      this.later(1.0, () => {
        if (fake) {
          this.flyHelper(fam('critic'), fake.x - 60, fake.y + 10, '2. That one is fake');
          fake.hasShadow = false;
          fake.verifiedByCritic = true;
        }
      });
      this.later(1.9, () => {
        if (lantern) {
          this.wardBarrierActive = true;
          this.flyHelper(fam('ward'), lantern.x - 40, lantern.y + 10, '3. Lantern safe');
        }
      });
      this.later(2.7, () => {
        this.effects.spawnCallout(real.x - 60, real.y - 80, '🤝 Teamwork!', PALETTE.runeGoalGlow, 1.2);
        saved();
      });
    } else {
      this.playCollision('Mine!');
      this.later(1.0, fail);
    }
  }

  /** "New helper" card shown while a meet step waits for the player to continue. */
  private renderMeetCard(ctx: CanvasRenderingContext2D, timeSec: number): void {
    const step = this.lessonStep();
    if (!step?.helper) return;
    const team = step.helper === 'team';
    const info = HELPER_INFO[step.helper];
    const color = team ? PALETTE.runeGoal : HELPER_COLOR[step.helper as HelperName];
    const w = 470;
    const h = 176;
    const x = 640 - w / 2 - 40;
    const y = 330; // high enough that the spell bar never covers it
    ctx.save();
    ctx.globalAlpha = Math.min(1, 0.4 + (this.bannerTimer > 0 ? 0.6 * (1 - this.bannerTimer / 1.6) : 0.6));
    ctx.fillStyle = 'rgba(22, 17, 15, 0.93)';
    ctx.strokeStyle = color;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, 16);
    ctx.fill();
    ctx.stroke();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = color;
    ctx.font = '900 13px Inter, system-ui, sans-serif';
    ctx.fillText(team ? 'TEAMWORK' : 'NEW HELPER', x + w / 2, y + 24);
    ctx.fillStyle = PALETTE.parchment;
    ctx.font = '900 30px Cinzel, Georgia, serif';
    ctx.fillText(team ? 'One rule for everyone' : `The ${info.name}`, x + w / 2, y + 60);
    ctx.font = '700 17px Inter, system-ui, sans-serif';
    ctx.fillStyle = '#F3E6C4';
    ctx.fillText(team ? 'Without a plan, helpers bump into each other.' : `Its job: it ${info.job}.`, x + w / 2, y + 98);
    const pulse = this.reducedMotion ? 1 : 0.65 + 0.35 * Math.sin(timeSec * 4);
    ctx.globalAlpha *= pulse;
    ctx.font = '700 14px Inter, system-ui, sans-serif';
    ctx.fillStyle = PALETTE.runeGoalGlow;
    ctx.fillText('Click, press E, or say "continue"', x + w / 2, y + h - 30);
    ctx.restore();
  }

  private flyHelper(id: FamiliarId, toX: number, toY: number, callout?: string, misbehaving = false): void {
    const vis = this.familiarVisuals[id];
    this.helperFlights.set(id, { toX, toY, t: 0, dur: 1.4 });
    vis.activeHighlight = 0.9;
    vis.state = misbehaving ? 'MISBEHAVING' : 'ORBIT';
    if (callout) {
      vis.callout = callout;
      vis.calloutTimer = 1.8;
    }
  }

  private resolveLessonCast(prompt: string, _apiTip?: string): void {
    const stage = HELPER_STAGES[this.lessonStage];
    const verdict = judgeHelperCast(
      this.lessonStage,
      prompt,
      this.lessonMemory,
      this.lessonRealSlot(),
      this.savedHelperJobs
    );
    this.lessonMemory.teamRule = verdict.teamRule;
    // Naming a helper in a fight re-teaches it: a clear new job replaces the saved one
    const spoken = splitHelperSpell(prompt) as Record<TeachHelper, string>;
    for (const h of ['scout', 'ward', 'critic', 'team'] as TeachHelper[]) {
      if (!spoken[h]?.trim()) continue;
      const ok =
        h === 'team'
          ? verdict.teamRule
          : verdict.chemistry.cards.find((c: { helper: string }) => c.helper === h)?.clear;
      if (ok) this.savedHelperJobs[h] = spoken[h].trim();
    }
    this.lessonChemistry = verdict.chemistry;
    this.draftChemistry = null;
    this.phaseTimer = 1.5; // helpers act first, then the wizard's strike lands
    this.wardBarrierActive = false;

    const real = this.targets.find((t) => t.isReal && !t.isFragile && !t.defeated);
    const fake = this.targets.find((t) => !t.isReal && !t.isFragile && !t.defeated);
    const lantern = this.targets.find((t) => t.isFragile && !t.defeated);
    if (!real) return;
    const effect = verdict.effect;
    const line = verdict.problem ? verdict.problem.line : stage.passLine;
    const clear = (h: HelperName) => verdict.chemistry.cards.find((c: { helper: string }) => c.helper === h)?.clear ?? false;
    const said = (h: HelperName) => verdict.parts[h].trim() !== '';
    const lookAlike = stage.id === 'critic' || stage.id === 'sync';

    // 1. Helpers act on their part of the spell
    if (effect === 'collision') {
      // everyone rushes the same imp and bumps
      for (const id of this.activeFamiliarIds) {
        this.flyHelper(id, real.x - 70, real.y + (id === 'ward_golem' ? 0 : id === 'scout_sprite' ? -24 : 24), 'Mine!', true);
      }
      this.familiarVisuals.critic_wisp.callout = 'Too many cooks!';
      this.effects.spawnCallout(real.x - 80, real.y - 70, '💥 BUMP!', PALETTE.feedbackMiscast, 1.1);
    } else {
      for (const h of stage.helpers as HelperName[]) {
        const id = HELPER_FAMILIAR[h];
        const vis = this.familiarVisuals[id];
        if (h === 'scout') {
          if (!said(h) || !clear(h)) {
            if (!said(h)) {
              this.effects.spawnButterfly(vis.x, vis.y - 12);
              this.effects.spawnButterfly(vis.x + 18, vis.y - 20);
              vis.callout = 'Ooh, butterfly!';
              vis.calloutTimer = 1.6;
              vis.state = 'MISBEHAVING';
            } else if (fake) {
              fake.markedByScout = true;
              this.flyHelper(id, fake.x - 60, fake.y, 'Found it!', true);
            }
          } else {
            // with twins the Scout can't tell them apart; it marks the one it was told about
            const named = verdict.parts.scout.match(/\b(top|bottom|upper|lower)\b/i)?.[1]?.toLowerCase();
            const namedSlot = named === 'upper' ? 'top' : named === 'lower' ? 'bottom' : named;
            const mark = lookAlike && fake && namedSlot === fake.slot ? fake : real;
            mark.markedByScout = true;
            this.flyHelper(id, mark.x - 60, mark.y, 'Marked!');
          }
        } else if (h === 'ward') {
          if (clear(h) && lantern) {
            this.wardBarrierActive = true;
            this.flyHelper(id, lantern.x - 40, lantern.y + 10, '⬡ Lantern safe');
            this.effects.spawnRipple(lantern.x, lantern.y, 54, PALETTE.runeConstraints, 0.5, 3);
          } else {
            vis.callout = 'No orders...';
            vis.calloutTimer = 1.6;
            vis.state = 'MISBEHAVING';
          }
        } else if (h === 'critic' && fake) {
          if (clear(h)) {
            fake.verifiedByCritic = true;
            this.flyHelper(id, fake.x - 60, fake.y + 10, '✗ That one is FAKE');
            this.effects.spawnCallout(fake.x, fake.y - 52, 'FAKE ✗', PALETTE.runeVerificationGlow, 1.05);
            real.markedByScout = true;
          } else {
            this.flyHelper(id, fake.x - 60, fake.y + 10, 'Looks real to me!', true);
          }
        }
      }
    }

    // 2. Then the wizard's own strike
    if (effect === 'fizzle') {
      this.wizardWobbleTimer = 0.65;
      this.effects.spawnMiscastPuff(HERO_POS.x + 28, HERO_POS.y - 12);
      this.effects.spawnCallout(HERO_POS.x + 24, HERO_POS.y - 54, 'Fizzle! What should YOU do?', PALETTE.feedbackMiscast, 1.05);
      this.callbacks.onAudioEvent?.('miscast');
      this.noteAttempt('miss', 'fizzled: the wizard never said what to do', 'clear_goal', line);
      this.setTrainingFeedback(line, 'miscast');
      return;
    }
    const aim = (effect === 'butterfly' || effect === 'gullible') && fake ? fake : real;
    const golden = effect === 'golden';
    this.lessonStrikeTimer = 0.55;
    this.lessonStrike = () => {
      this.projectiles.push({
        fromX: HERO_POS.x + 34,
        fromY: HERO_POS.y - 10,
        toX: aim.x,
        toY: aim.y,
        progress: 0,
        duration: 0.34,
        color: golden ? PALETTE.runeGoal : verdict.passed ? PALETTE.feedbackCrit : '#DC6B24',
        secondaryColor: PALETTE.runeGoalGlow,
        radius: golden ? 18 : verdict.passed ? 13 : 9,
        arcHeight: this.playerElement === 'rock' ? 54 : 24,
        isEnemy: false,
        onArrive: () => this.resolveLessonImpact(aim, effect, line),
      });
    };
  }

  private lessonMendTimer = 0;

  private resolveLessonImpact(aim: BattleTarget, effect: LessonVerdict['effect'], line: string): void {
    this.effects.triggerHitStop(0.08);
    aim.flashTimer = 0.28;
    this.targetRecoil.set(aim.id, 16);

    if (effect === 'butterfly' || effect === 'gullible') {
      this.noteAttempt(
        'miss',
        effect === 'butterfly' ? 'the Scout did not know which imp to find, so the fake was hit' : 'nobody checked the look-alike twins, so the fake was hit',
        effect === 'butterfly' ? 'context_pointing' : 'verification',
        line
      );
      this.effects.spawnMiscastPuff(aim.x, aim.y);
      this.effects.spawnCallout(aim.x, aim.y - 48, 'Fooled! Wrong one', PALETTE.feedbackMiscast, 1.1);
      this.callbacks.onAudioEvent?.('miscast');
      this.setTrainingFeedback(line, 'miscast');
      return;
    }
    if (effect === 'splash') {
      this.noteAttempt('miss', 'nobody guarded the glass lantern and it cracked', 'constraints_guardrails', line);
      for (const l of this.targets.filter((t) => t.isFragile && !t.defeated)) {
        l.defeated = true;
        l.hp = 0;
        this.effects.spawnMiscastPuff(l.x, l.y);
        this.effects.spawnCallout(l.x, l.y - 40, '💥 Cracked!', PALETTE.feedbackMiscast, 1.05);
      }
      this.effects.spawnRipple(aim.x, aim.y, 170, PALETTE.feedbackMiscast, 0.45, 3);
      this.lessonMendTimer = 1.8;
      this.callbacks.onAudioEvent?.('miscast');
      this.setTrainingFeedback(line, 'miscast');
      return;
    }
    if (effect === 'collision') {
      this.noteAttempt('miss', 'the helpers bumped into each other (no team rule, or jobs that clash)', 'constraints_guardrails', line);
      this.effects.spawnMiscastPuff(aim.x - 40, aim.y);
      this.effects.spawnCallout(aim.x, aim.y - 48, 'Blocked by your own helpers!', PALETTE.feedbackMiscast, 1.0);
      this.callbacks.onAudioEvent?.('miscast');
      this.setTrainingFeedback(line, 'miscast');
      return;
    }

    // hit / golden: the real imp is beaten, the fake fades with it
    this.noteAttempt('pass', 'beat the real imp', null, line, ['clear_goal']);
    aim.hp = 0;
    aim.defeated = true;
    if (effect === 'golden') {
      this.effects.spawnArcadeSplash('✦ TEAM STRIKE!', 'Full chemistry', PALETTE.runeGoal, PALETTE.runeVerification);
      for (const id of this.activeFamiliarIds) {
        const v = this.familiarVisuals[id];
        this.effects.spawnBeam(v.x, v.y, aim.x, aim.y, PALETTE.runeGoal, 'crit', 0.45, 6);
      }
      this.effects.spawnConfettiPoof(aim.x, aim.y, 36);
    }
    this.effects.spawnCritBurst(aim.x, aim.y, HERO_POS.x + 30, HERO_POS.y - 8);
    this.effects.spawnConfettiPoof(aim.x, aim.y, 20);
    this.callbacks.onAudioEvent?.('crit');
    for (const t of this.targets) {
      if (!t.isReal && !t.defeated) {
        t.defeated = true;
        this.effects.spawnConfettiPoof(t.x, t.y, 10);
      }
    }
    this.setTrainingFeedback(line, 'crit');
  }

  private updateLessonTimers(dt: number): void {
    for (const [id, f] of this.helperFlights) {
      f.t += dt;
      if (f.t >= f.dur) {
        this.helperFlights.delete(id);
        this.familiarVisuals[id].state = 'ORBIT';
      }
    }
    if (this.lessonQueue.length > 0) {
      const voiceBusy = Boolean(this.callbacks.isVoiceBusy?.());
      for (const q of this.lessonQueue) {
        if (q.t > 0) q.t -= dt;
        else if (q.afterVoice) q.waited = (q.waited ?? 0) + dt;
      }
      const ready = (q: { t: number; afterVoice?: boolean; waited?: number }) =>
        q.t <= 0 && (!q.afterVoice || !voiceBusy || (q.waited ?? 0) >= VOICE_HOLD_CAP);
      const due = this.lessonQueue.filter(ready);
      this.lessonQueue = this.lessonQueue.filter((q) => !ready(q));
      for (const q of due) q.fn();
    }
    if (!this.isDojoLesson()) return;
    if (this.lessonStrikeTimer > 0) {
      this.lessonStrikeTimer = Math.max(0, this.lessonStrikeTimer - dt);
      if (this.lessonStrikeTimer === 0 && this.lessonStrike) {
        const strike = this.lessonStrike;
        this.lessonStrike = null;
        strike();
      }
    }
    if (this.lessonMendTimer > 0) {
      this.lessonMendTimer = Math.max(0, this.lessonMendTimer - dt);
      if (this.lessonMendTimer === 0) {
        for (const l of this.targets.filter((t) => t.isFragile && t.defeated)) {
          l.defeated = false;
          l.hp = l.maxHp;
          this.effects.spawnCallout(l.x, l.y - 40, '✨ Mended', PALETTE.runeVerificationGlow, 0.9);
        }
      }
    }
    if (this.lessonAdvanceTimer > 0) {
      this.lessonAdvanceTimer = Math.max(0, this.lessonAdvanceTimer - dt);
      if (this.lessonAdvanceTimer === 0 && this.holdForVoice(dt)) {
        this.lessonAdvanceTimer = 0.0001; // still talking: wait for the end of the sentence
      } else if (this.lessonAdvanceTimer === 0) {
        this.lessonStepIndex += 1;
        this.enterLessonStep();
      }
    }
  }

  /** Where to draw a helper: flying out to act and back, otherwise drifting near its spot. */
  private familiarDrawState(id: FamiliarId, timeSec: number): FamiliarSlotVisual {
    const vis = this.familiarVisuals[id];
    const flight = this.helperFlights.get(id);
    if (flight) {
      const p = Math.min(1, flight.t / flight.dur);
      const out = p < 0.5 ? p * 2 : (1 - p) * 2; // there and back
      const e = out * out * (3 - 2 * out);
      return { ...vis, x: vis.x + (flight.toX - vis.x) * e, y: vis.y + (flight.toY - vis.y) * e };
    }
    if (this.reducedMotion) return vis;
    // a lazy figure-eight so they look alive, not pinned in place
    return {
      ...vis,
      x: vis.x + Math.sin(timeSec * 1.1 + vis.phase) * 12,
      y: vis.y + Math.sin(timeSec * 2.2 + vis.phase) * 6,
    };
  }

  /** FUT-style chemistry: one card per helper, links green / amber / red, team total. */
  private renderLessonChemistry(ctx: CanvasRenderingContext2D, timeSec: number): void {
    if (this.phase === 'VICTORY') return;
    const stage = HELPER_STAGES[this.lessonStage];
    const chem =
      (this.phase === 'PLAYER_COMMAND' ? this.draftChemistry : null) ??
      this.lessonChemistry ??
      this.currentChemistry();
    if (!chem) return;
    const helpers = stage.helpers as HelperName[];
    const cardW = 118;
    const cardH = 82;
    const gap = 44;
    const x0 = 22;
    const y0 = 88;
    const cardX = (i: number) => x0 + i * (cardW + gap);
    const cardY = y0 + 22;
    const linkColor = (status: string) =>
      status === 'green' ? '#3FBF7F' : status === 'red' ? '#E0503F' : '#E0A63A';

    ctx.save();
    // title
    ctx.font = '900 13px Inter, system-ui, sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    const titleW = helpers.length * cardW + (helpers.length - 1) * gap;
    ctx.fillStyle = 'rgba(22, 17, 15, 0.82)';
    ctx.beginPath();
    ctx.roundRect(x0 - 8, y0 - 8, Math.max(titleW + 16, 220), 26, 10);
    ctx.fill();
    ctx.fillStyle = PALETTE.runeGoalGlow;
    ctx.fillText(`TEAM CHEMISTRY  ${chem.total}/${chem.max}`, x0, y0 + 5);
    if (stage.needsTeam) {
      ctx.textAlign = 'right';
      ctx.fillStyle = this.lessonMemory.teamRule ? '#9BE3BD' : 'rgba(250, 243, 224, 0.6)';
      ctx.fillText(this.lessonMemory.teamRule ? 'Team rule ✓' : 'Team rule: none', x0 + Math.max(titleW, 212), y0 + 5);
    }

    // links (behind cards)
    for (const l of chem.links) {
      const ia = helpers.indexOf(l.a as HelperName);
      const ib = helpers.indexOf(l.b as HelperName);
      if (ia < 0 || ib < 0) continue;
      const col = linkColor(l.status);
      ctx.strokeStyle = col;
      ctx.lineWidth = 5;
      ctx.lineCap = 'round';
      let mx: number;
      let my: number;
      ctx.beginPath();
      if (Math.abs(ia - ib) === 1) {
        const ax = cardX(Math.min(ia, ib)) + cardW;
        const bx = cardX(Math.max(ia, ib));
        my = cardY + cardH / 2;
        ctx.moveTo(ax - 4, my);
        ctx.lineTo(bx + 4, my);
        mx = (ax + bx) / 2;
      } else {
        const ax = cardX(Math.min(ia, ib)) + cardW / 2;
        const bx = cardX(Math.max(ia, ib)) + cardW / 2;
        const by = cardY + cardH - 4;
        ctx.moveTo(ax, by);
        ctx.quadraticCurveTo((ax + bx) / 2, by + 42, bx, by);
        mx = (ax + bx) / 2;
        my = by + 21;
      }
      ctx.stroke();
      const pulse = l.status === 'red' && !this.reducedMotion ? 1 + 0.15 * Math.sin(timeSec * 8) : 1;
      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.arc(mx, my, 10 * pulse, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#16110F';
      ctx.font = '900 12px Inter, system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(l.status === 'green' ? '✓' : l.status === 'red' ? '✗' : '!', mx, my + 0.5);
    }

    // cards
    helpers.forEach((h, i) => {
      const card = chem.cards.find((c: { helper: string }) => c.helper === h);
      const x = cardX(i);
      const col = HELPER_COLOR[h];
      ctx.fillStyle = 'rgba(22, 17, 15, 0.92)';
      ctx.strokeStyle = col;
      ctx.lineWidth = card?.clear ? 3.5 : 2;
      ctx.beginPath();
      ctx.roundRect(x, cardY, cardW, cardH, 12);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.roundRect(x, cardY, cardW, 22, [12, 12, 0, 0]);
      ctx.fill();
      ctx.fillStyle = '#FFFFFF';
      ctx.font = '900 12px Inter, system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(h.toUpperCase(), x + cardW / 2, cardY + 11.5);
      // job
      ctx.font = '600 11px Inter, system-ui, sans-serif';
      ctx.textAlign = 'left';
      const job = card?.job?.trim();
      ctx.fillStyle = job ? PALETTE.parchment : 'rgba(250, 243, 224, 0.45)';
      const jobLines = this.wrapCanvasText(ctx, job ? `“${job}”` : 'not taught yet', cardW - 14).slice(0, 3);
      if (this.savedHelperJobs[h]) {
        ctx.font = '800 9px Inter, system-ui, sans-serif';
        ctx.fillStyle = '#9BE3BD';
        ctx.textAlign = 'right';
        ctx.fillText('SAVED ✓', x + cardW - 6, cardY + cardH - 10);
        ctx.font = '600 11px Inter, system-ui, sans-serif';
        ctx.textAlign = 'left';
        ctx.fillStyle = job ? PALETTE.parchment : 'rgba(250, 243, 224, 0.45)';
      }
      jobLines.forEach((ln, li) => ctx.fillText(ln, x + 7, cardY + 34 + li * 13));
      // chemistry dots
      for (let d = 0; d < 3; d++) {
        ctx.fillStyle = d < (card?.dots ?? 0) ? PALETTE.runeGoal : 'rgba(250, 243, 224, 0.18)';
        ctx.beginPath();
        ctx.arc(x + 13 + d * 13, cardY + cardH - 10, 4.5, 0, Math.PI * 2); // left, clear of "SAVED ✓"
        ctx.fill();
      }
    });
    ctx.restore();
  }

  private buildTrainingBoard(stage: number): BattleTarget[] {
    const mk = (
      id: string,
      slot: BattleSlotId,
      x: number,
      y: number,
      name: string,
      kind: BattleTarget['kind'],
      opts: Partial<BattleTarget> = {}
    ): BattleTarget => ({
      id,
      slot,
      x,
      y,
      name,
      kind,
      hp: 60,
      maxHp: 60,
      isReal: true,
      hasShadow: true,
      defeated: false,
      flashTimer: 0,
      ...opts,
    });
    const lantern = (id: string, slot: BattleSlotId, x: number, y: number) =>
      mk(id, slot, x, y, 'Glass Lantern', 'lantern', {
        isFragile: true,
        hp: 30,
        maxHp: 30,
        intent: { kind: 'idle', damage: 0, label: '🛡️ Protect' },
      });

    switch (stage) {
      case 0:
        return [mk('tg-goal', 'middle', 1000, 330, 'Straw Dummy', 'dummy')];
      case 1:
        return [
          mk('tg-ctx-real', 'top', 990, 225, 'Top Dummy', 'dummy'),
          mk('tg-ctx-mirage', 'bottom', 990, 445, 'Bottom Dummy', 'decoy', {
            isReal: false,
            hasShadow: false,
          }),
        ];
      case 2:
        return [
          mk('tg-guard-real', 'middle', 1000, 330, 'Straw Dummy', 'dummy'),
          lantern('tg-lantern-left', 'front', 860, 340),
          lantern('tg-lantern-right', 'back', 1140, 340),
        ];
      case 3:
        // Look-alike: the fake also casts a shadow, so only asking to check reveals it
        return [
          mk('tg-check-fake', 'top', 990, 225, 'Top Dummy', 'dummy', { isReal: false }),
          mk('tg-check-real', 'bottom', 990, 445, 'Bottom Dummy', 'dummy'),
          lantern('tg-check-lantern', 'front', 850, 335),
        ];
      default:
        return [
          mk('tg-final-imp', 'middle', 1030, 330, 'Mischief Imp', 'imp', {
            hp: 100,
            maxHp: 100,
            intent: { kind: 'attack', damage: 8, label: '⚔ 8' },
          }),
          mk('tg-final-mirage', 'bottom', 990, 470, 'Mischief Imp', 'imp', {
            isReal: false,
            hasShadow: false,
            hp: 40,
            maxHp: 40,
          }),
          lantern('tg-final-lantern', 'front', 840, 335),
        ];
    }
  }

  private announceTrainingStage(): void {
    const stage = TRAINING_STAGES[this.trainingStage];
    this.selectedSlot = this.trainingStage === 0 ? 'middle' : null; // never point at the answer
    this.lastFeedbackLine = undefined;
    this.bannerText = stage.title;
    this.bannerSubtext = this.trainingStage === TRAINING_STAGES.length - 1 ? 'NO HINTS' : 'TRAINING GROUND';
    this.bannerTimer = 1.6;
    this.heroWhisperText = '';
    this.callbacks.onCaption('Archmage', this.withElement(stage.archmageLine), 'info');
  }

  /** Examples say the player's own element ("hit the dummy with water"). */
  private withElement(text: string): string {
    return text.replace(/\bwith fire\b/g, `with ${ELEMENT_WORDS[this.playerElement]}`);
  }

  private setTrainingFeedback(text: string, tone: 'crit' | 'miscast'): void {
    text = this.withElement(text);
    this.lastFeedbackLine = text;
    this.callbacks.onCaption('Archmage', text, tone);
  }

  private trainingCoachLine(
    missing: HabitKey,
    apiTip?: string,
    apiCause?: string
  ): string {
    const causeFor: Record<HabitKey, string> = {
      clear_goal: 'missing_goal',
      context_pointing: 'missing_context',
      constraints_guardrails: 'missing_constraints',
      verification: 'missing_verification',
    };
    // Prefer the live AI tip only when it coaches the same habit this dummy is teaching (never praise on a miss)
    if (
      apiTip &&
      apiTip.trim() &&
      apiCause === causeFor[missing] &&
      !/^(?:Solid cast!|Critical Clarity!)/i.test(apiTip.trim())
    ) {
      return apiTip.trim();
    }
    return (TRAINING_MISS_LINES as Record<HabitKey, string>)[missing];
  }

  private resolveTrainingCast(
    prompt: string,
    passed: Record<HabitKey, boolean>,
    apiTip?: string,
    apiCause?: string,
    sourceVerified?: boolean
  ): void {
    const real = this.targets.find((t) => t.isReal && !t.isFragile && !t.defeated);
    const fake = this.targets.find((t) => !t.isReal && !t.isFragile && !t.defeated);
    const verdict = judgeTrainingCast(this.trainingStage, prompt, passed, real?.slot, sourceVerified);
    const line =
      verdict.effect === 'need_source'
        ? TRAINING_NEED_SOURCE_LINE
        : verdict.missing
          ? this.trainingCoachLine(verdict.missing as HabitKey, apiTip, apiCause)
          : TRAINING_PASS_LINES[this.trainingStage];

    if (verdict.effect === 'fizzle') {
      this.noteAttempt('miss', 'fizzled: the spell never said what to do', 'clear_goal', line);
      this.trainingMisses += 1;
      this.wizardWobbleTimer = 0.65;
      this.effects.spawnMiscastPuff(HERO_POS.x + 28, HERO_POS.y - 12);
      this.effects.spawnCallout(HERO_POS.x + 24, HERO_POS.y - 54, 'Fizzle! What should it do?', PALETTE.feedbackMiscast, 1.05);
      this.callbacks.onAudioEvent?.('miscast');
      this.setTrainingFeedback(line, 'miscast');
      return;
    }

    if (verdict.effect === 'need_source') {
      // Bare check without naming the Field Scroll: pause gently with ZERO HP loss (no Enemy Turn)
      this.noteAttempt('miss', 'asked to check without pointing to the Field Scroll', 'verification', TRAINING_NEED_SOURCE_LINE);
      this.trainingMisses += 1;
      this.scrollFlashTimer = 1.4;
      this.effects.spawnCallout(1110, 148, '? Check against what?', PALETTE.runeGoalGlow, 1.15);
      this.effects.spawnCallout(HERO_POS.x + 24, HERO_POS.y - 54, 'Point to the Field Scroll!', PALETTE.runeGoalGlow, 1.05);
      this.callbacks.onAudioEvent?.('ring');
      this.setTrainingFeedback(TRAINING_NEED_SOURCE_LINE, 'miscast');
      this.phase = 'PLAYER_COMMAND';
      this.phaseTimer = 0;
      return;
    }

    const effect = verdict.effect;
    const aim = effect === 'mirage' ? fake ?? real : real;
    if (!aim) return;
    this.selectedSlot = this.trainingStage === 0 ? aim.slot : null;
    // Asking to check the Field Scroll strikes the Scroll first, then stamps the target
    const checked = verdict.passed && fake && TRAINING_STAGES[this.trainingStage].required.includes('verification');
    if (checked && fake) {
      this.fireFieldScrollBeam();
      fake.hasShadow = false;
      fake.verifiedByCritic = true;
      aim.verifiedByCritic = true;
      this.effects.spawnCallout(fake.x, fake.y - 56, '✗ Matches fake', PALETTE.feedbackMiscast, 1.25);
      this.effects.spawnCallout(aim.x, aim.y - 70, '✓ Matches Scroll', PALETTE.runeVerificationGlow, 1.3);
      this.phaseTimer += 1.0;
    }
    const fly = () => this.projectiles.push({
      fromX: HERO_POS.x + 34,
      fromY: HERO_POS.y - 10,
      toX: aim.x,
      toY: aim.y,
      progress: 0,
      duration: 0.34,
      color: verdict.passed ? PALETTE.feedbackCrit : '#DC6B24',
      secondaryColor: PALETTE.runeGoalGlow,
      radius: verdict.passed ? 13 : 9,
      arcHeight: this.playerElement === 'rock' ? 54 : 24,
      isEnemy: false,
      onArrive: () => this.resolveTrainingImpact(aim, effect, line, verdict.missing),
    });
    if (checked) this.later(1.0, fly);
    else fly();
  }

  private resolveTrainingImpact(
    aim: BattleTarget,
    effect: 'mirage' | 'lantern' | 'lucky' | 'hit' | 'fizzle',
    line: string,
    missing?: string | null
  ): void {
    this.effects.triggerHitStop(0.08);
    aim.flashTimer = 0.28;
    this.targetRecoil.set(aim.id, 16);

    if (effect === 'lucky' && missing === 'constraints_guardrails') {
      // Right target, but the splash only missed the lantern by chance: show the near miss
      this.noteAttempt('lucky', 'the splash missed the glass lantern by luck; the spell never said to keep away from it', 'constraints_guardrails', TRAINING_LUCKY_GUARD_LINE);
      this.trainingMisses += 1;
      for (const l of this.targets.filter((t) => t.isFragile && !t.defeated)) {
        l.flashTimer = 0.4;
        this.targetRecoil.set(l.id, 10);
        this.effects.spawnRipple(aim.x, aim.y, Math.max(60, Math.hypot(aim.x - l.x, aim.y - l.y) - 18), PALETTE.feedbackMiscast, 0.5, 3);
        this.effects.spawnCallout(l.x, l.y - 44, '😅 Just missed it!', PALETTE.runeGoalGlow, 1.2);
      }
      this.effects.spawnCallout(aim.x, aim.y - 70, '🍀 Lucky!', PALETTE.runeGoalGlow, 1.15);
      this.callbacks.onAudioEvent?.('hit');
      this.setTrainingFeedback(TRAINING_LUCKY_GUARD_LINE, 'miscast');
      return;
    }

    if (effect === 'lucky') {
      // Right target, but only by luck: it stands, and the coach explains why that wasn't enough
      const luckyMsg = (TRAINING_LUCKY_LINES as Record<number, string>)[this.trainingStage] ?? TRAINING_LUCKY_LINES[3];
      this.noteAttempt('lucky', `named the real ${aim.name} but did not ask the magic to check, so it guessed`, 'verification', luckyMsg);
      this.trainingMisses += 1;
      this.effects.spawnCallout(aim.x, aim.y - 48, '🍀 Lucky guess!', PALETTE.runeGoalGlow, 1.15);
      this.callbacks.onAudioEvent?.('hit');
      this.setTrainingFeedback(luckyMsg, 'miscast');
      return;
    }

    if (effect === 'mirage') {
      this.noteAttempt('miss', `hit ${aim.name}, the fake one`, (missing as HabitKey) || 'context_pointing', line);
      this.trainingMisses += 1;
      this.effects.spawnMiscastPuff(aim.x, aim.y);
      this.effects.spawnCallout(aim.x, aim.y - 48, 'Fooled! Wrong one', PALETTE.feedbackMiscast, 1.1);
      this.callbacks.onAudioEvent?.('miscast');
      this.setTrainingFeedback(line, 'miscast');
      return;
    }

    if (effect === 'lantern') {
      this.noteAttempt('miss', 'the splash cracked the glass lanterns; no rule about what to avoid', 'constraints_guardrails', line);
      this.trainingMisses += 1;
      for (const l of this.targets.filter((t) => t.isFragile && !t.defeated)) {
        l.defeated = true;
        l.hp = 0;
        this.effects.spawnMiscastPuff(l.x, l.y);
        this.effects.spawnCallout(l.x, l.y - 40, '💥 Cracked!', PALETTE.feedbackMiscast, 1.05);
      }
      this.effects.spawnRipple(aim.x, aim.y, 150, PALETTE.feedbackMiscast, 0.45, 3);
      this.trainingMendTimer = 1.8;
      this.callbacks.onAudioEvent?.('miscast');
      this.setTrainingFeedback(line, 'miscast');
      return;
    }

    // Clean hit: the real target is cleared, any fake fades with it
    this.noteAttempt(
      'pass',
      `hit the real ${aim.name}`,
      null,
      line,
      [...TRAINING_STAGES[this.trainingStage].required] as HabitKey[]
    );
    aim.hp = 0;
    aim.defeated = true;
    this.trainingMisses = 0;
    this.effects.spawnCritBurst(aim.x, aim.y, HERO_POS.x + 30, HERO_POS.y - 8);
    this.effects.spawnConfettiPoof(aim.x, aim.y, 20);
    this.effects.spawnCallout(aim.x, aim.y - 50, `✓ ${TRAINING_TRACK[this.trainingStage].label.toUpperCase()}!`, PALETTE.runeVerificationGlow, 1.2);
    this.callbacks.onAudioEvent?.('crit');
    for (const t of this.targets) {
      if (!t.isReal && !t.defeated) {
        t.defeated = true;
        this.effects.spawnConfettiPoof(t.x, t.y, 10);
      }
    }
    this.setTrainingFeedback(line, 'crit');
    if (this.trainingStage < TRAINING_STAGES.length - 1) {
      this.trainingAdvanceTimer = 1.1; // lands just before the next PLAYER_COMMAND
    }
  }

  private updateTrainingTimers(dt: number): void {
    if (this.scrollFlashTimer > 0) this.scrollFlashTimer = Math.max(0, this.scrollFlashTimer - dt);
    if (this.encounterKind !== 'z1_tutorial') return;
    if (this.trainingMendTimer > 0) {
      this.trainingMendTimer = Math.max(0, this.trainingMendTimer - dt);
      if (this.trainingMendTimer === 0) {
        for (const l of this.targets.filter((t) => t.isFragile && t.defeated)) {
          l.defeated = false;
          l.hp = l.maxHp;
          this.effects.spawnRipple(l.x, l.y, 40, PALETTE.runeVerification, 0.4, 2);
          this.effects.spawnCallout(l.x, l.y - 40, '✨ Mended', PALETTE.runeVerificationGlow, 0.9);
        }
      }
    }
    if (this.trainingAdvanceTimer > 0) {
      this.trainingAdvanceTimer = Math.max(0, this.trainingAdvanceTimer - dt);
      if (this.trainingAdvanceTimer === 0 && this.holdForVoice(dt)) {
        this.trainingAdvanceTimer = 0.0001; // the wizard is still praising the last spell
      } else if (this.trainingAdvanceTimer === 0) {
        this.trainingStage = Math.min(TRAINING_STAGES.length - 1, this.trainingStage + 1);
        this.scrollChecked = false;
        this.scrollFlashTimer = 0;
        this.targets = this.buildTrainingBoard(this.trainingStage);
        this.targetRecoil.clear();
        this.announceTrainingStage();
      }
    }
  }

  /** Stage 3 only: how far an unguarded spell would splash. Shrinks once the draft says what to avoid. */
  private renderTrainingSplash(ctx: CanvasRenderingContext2D, timeSec: number): void {
    if (TRAINING_STAGES[this.trainingStage]?.id !== 'guardrails') return;
    if (this.phase !== 'PLAYER_COMMAND') return;
    const real = this.targets.find((t) => t.isReal && !t.isFragile && !t.defeated);
    if (!real) return;
    const safe = this.draftHasGuardrail;
    const pulse = this.reducedMotion ? 0 : Math.sin(timeSec * 3) * 4;
    const r = (safe ? 62 : 165) + pulse;
    ctx.save();
    ctx.fillStyle = safe ? 'rgba(46, 158, 107, 0.14)' : 'rgba(220, 70, 60, 0.12)';
    ctx.strokeStyle = safe ? PALETTE.runeVerification : PALETTE.feedbackMiscast;
    ctx.lineWidth = 3;
    ctx.setLineDash([10, 8]);
    ctx.beginPath();
    ctx.arc(real.x, real.y + 6, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.setLineDash([]);
    const label = safe ? 'Splash: just the dummy ✓' : 'Splash zone: hits the lanterns!';
    ctx.font = '800 16px Inter, system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const lw = ctx.measureText(label).width + 24;
    const ly = real.y + 6 + Math.max(r, 100) + 22; // below the nameplates
    ctx.fillStyle = 'rgba(22, 17, 15, 0.85)';
    ctx.beginPath();
    ctx.roundRect(real.x - lw / 2, ly - 14, lw, 28, 12);
    ctx.fill();
    ctx.fillStyle = safe ? '#BFF0D6' : '#FFD2CC';
    ctx.fillText(label, real.x, ly);
    ctx.restore();
  }

  private renderTrainingTrack(ctx: CanvasRenderingContext2D, timeSec: number): void {
    const cx = 640;
    const y = 92;
    const gap = 118;
    const x0 = cx - gap * 2;
    ctx.save();
    // backing plate
    ctx.fillStyle = 'rgba(22, 17, 15, 0.72)';
    ctx.beginPath();
    ctx.roundRect(x0 - 70, y - 34, gap * 4 + 140, 84, 18);
    ctx.fill();
    // connecting line
    ctx.strokeStyle = 'rgba(250, 243, 224, 0.35)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(x0, y);
    ctx.lineTo(x0 + gap * 4, y);
    ctx.stroke();
    TRAINING_TRACK.forEach((node, i) => {
      const x = x0 + i * gap;
      const done = i < this.trainingStage || (i === this.trainingStage && this.phase === 'VICTORY');
      const current = i === this.trainingStage && !done;
      const r = current ? 15 + (this.reducedMotion ? 0 : Math.sin(timeSec * 4) * 1.5) : 11;
      if (current) {
        ctx.fillStyle = node.color + '55';
        ctx.beginPath();
        ctx.arc(x, y, r + 8, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.fillStyle = done || current ? node.color : 'rgba(60, 52, 44, 0.95)';
      ctx.strokeStyle = node.color;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = PALETTE.parchment;
      ctx.font = '800 13px Inter, system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(done ? '✓' : i === 4 ? '⚔' : String(i + 1), x, y + 0.5);
      ctx.font = `${current ? 800 : 600} 13px Inter, system-ui, sans-serif`;
      ctx.fillStyle = current ? PALETTE.parchment : 'rgba(250, 243, 224, 0.7)';
      ctx.fillText(node.label, x, y + 32);
    });
    ctx.restore();
  }

  private wrapCanvasText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string[] {
    const words = text.split(/\s+/);
    const lines: string[] = [];
    let line = '';
    for (const w of words) {
      const next = line ? `${line} ${w}` : w;
      if (ctx.measureText(next).width > maxWidth && line) {
        lines.push(line);
        line = w;
      } else {
        line = next;
      }
    }
    if (line) lines.push(line);
    return lines;
  }

  /** The Archmage's current instruction, right under the player's wizard where their eyes are. */
  private renderTrainingCoachPanel(ctx: CanvasRenderingContext2D): void {
    if (this.phase === 'VICTORY') return;
    const stage = TRAINING_STAGES[this.trainingStage];
    const body = this.lastFeedbackLine ?? this.withElement(stage.archmageLine);
    this.renderCoachPanel(ctx, body, TRAINING_TRACK[this.trainingStage].color);
  }

  private renderCoachPanel(ctx: CanvasRenderingContext2D, body: string, color: string): void {
    const hint: string | undefined = undefined; // the Archmage's line already carries the hint
    const x = 60;
    const w = 520;
    ctx.save();
    ctx.font = '600 17px Inter, system-ui, sans-serif';
    const lines = this.wrapCanvasText(ctx, body, w - 36);
    const hintLines = hint ? this.wrapCanvasText(ctx, `Hint: ${hint}`, w - 36) : [];
    const h = 46 + (lines.length + hintLines.length) * 24;
    const y = 430;
    ctx.fillStyle = 'rgba(22, 17, 15, 0.86)';
    ctx.strokeStyle = color;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, 14);
    ctx.fill();
    ctx.stroke();
    // pointer up toward the hero
    ctx.beginPath();
    ctx.moveTo(HERO_POS.x - 14, y + 1);
    ctx.lineTo(HERO_POS.x, y - 14);
    ctx.lineTo(HERO_POS.x + 14, y + 1);
    ctx.closePath();
    ctx.fill();
    ctx.font = '800 13px Inter, system-ui, sans-serif';
    ctx.fillStyle = color;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.fillText('ARCHMAGE', x + 18, y + 14);
    ctx.font = '600 17px Inter, system-ui, sans-serif';
    ctx.fillStyle = PALETTE.parchment;
    lines.forEach((l, i) => ctx.fillText(l, x + 18, y + 36 + i * 24));
    ctx.fillStyle = '#F5D68A';
    hintLines.forEach((l, i) => ctx.fillText(l, x + 18, y + 36 + (lines.length + i) * 24));
    ctx.restore();
  }


  getHudState(): BattleHudState {
    const spec = ENCOUNTER_SPECS[this.encounterKind];
    return {
      active: this.active,
      encounterKind: this.encounterKind,
      title: spec.title,
      subtitle: spec.subtitle,
      phase: this.phase,
      round: this.round,
      selectedSlot: this.selectedSlot,
      targets: this.targets.map((t) => ({
        id: t.id,
        slot: t.slot,
        name: t.name,
        kind: t.kind,
        hp: t.hp,
        maxHp: t.maxHp,
        defeated: t.defeated,
        isFragile: t.isFragile,
        intentLabel: t.intent?.label,
        marked: t.markedByScout,
        verified: t.verifiedByCritic,
      })),
      ringActive: this.ringActive,
      ringSafe: this.ringSafe,
      ringTurns: this.ringTurns,
      swarmStepIndex: this.swarmStepIndex,
      resonanceReady: this.resonanceReady,
      starterChips: this.buildDynamicStarterChips(),
      fieldScrollText: this.getFieldScrollText() ?? undefined,
      patternHint:
        this.encounterKind === 'z1_tutorial'
          ? (TRAINING_STAGES[this.trainingStage] as { patternHint?: string } | undefined)?.patternHint
          : undefined,
      lastFeedbackLine: this.lastFeedbackLine,
      showDontTellHint: this.showDontTellHint,
      training:
        this.encounterKind === 'z1_tutorial'
          ? {
              stage: this.trainingStage,
              total: TRAINING_STAGES.length,
              title: TRAINING_STAGES[this.trainingStage].title,
              help: TRAINING_STAGES[this.trainingStage].help as 'full' | 'partial' | 'hint' | 'none',
            }
          : this.isDojoLesson()
            ? {
                stage: this.lessonStepIndex,
                total: (LESSON_STEPS as Record<string, LessonStep[]>)[this.encounterKind]?.length ?? 3,
                title: this.lessonStepTitle(),
                help: this.lessonStepHelp(),
              }
            : undefined,
    };
  }

  /**
   * Computes crisp, on-screen-accurate quick spell examples directly from currently alive targets.
   * Never mentions defeated Mirages/Decoys or absent Glass Lanterns.
   */
  private buildDynamicStarterChips(): string[] {
    const alive = this.targets.filter((t) => !t.defeated);
    const realHostiles = alive.filter((t) => t.isReal && !t.isFragile);
    const mirages = alive.filter((t) => !t.hasShadow);
    const primaryReal =
      realHostiles.find((t) => t.slot === this.selectedSlot) ?? realHostiles[0];
    const primaryMirage = mirages[0];

    if (this.isDojoLesson()) {
      const step = this.lessonStep();
      if (!step || step.kind === 'meet') return [];
      if (step.kind === 'teach') return teachChips(step.helper as TeachHelper);
      return helperChips(this.lessonStage, ELEMENT_WORDS[this.playerElement]);
    }
    if (this.encounterKind === 'z1_tutorial') {
      return trainingChips(this.trainingStage, ELEMENT_WORDS[this.playerElement]);
    }
    if (this.encounterKind === ('z1_legacy' as BattleEncounterKind)) {
      if (primaryReal && primaryMirage) {
        return [
          `Frost bolt the ${primaryReal.slot} ${primaryReal.name}`,
          `Check if the ${primaryMirage.slot} ${primaryMirage.name} is real`,
          `Fire bolt ${primaryReal.slot} ${primaryReal.name}, check it's real first`,
        ];
      }
      if (primaryReal) {
        return [
          `Frost bolt the ${primaryReal.slot} ${primaryReal.name}`,
          `Fire bolt ${primaryReal.slot} ${primaryReal.name} with clear aim`,
          `Strike the solid ${primaryReal.slot} ${primaryReal.name}`,
        ];
      }
    }

    if (this.encounterKind === 'z2_dojo_scout') {
      if (primaryReal && primaryMirage) {
        return [
          `Spark bolt the ${primaryReal.slot} ${primaryReal.name} core`,
          `Scout, mark the solid ${primaryReal.slot} ${primaryReal.name}`,
          `Check if the ${primaryMirage.slot} ${primaryMirage.name} is real`,
        ];
      }
      if (primaryReal) {
        return [
          `Spark bolt the ${primaryReal.slot} ${primaryReal.name} core`,
          `Strike the ${primaryReal.slot} ${primaryReal.name} weak spot`,
          `Frost bolt the solid ${primaryReal.slot} ${primaryReal.name}`,
        ];
      }
    }

    if (this.encounterKind === 'z2_dojo_ward') {
      const name = primaryReal ? `${primaryReal.slot} ${primaryReal.name}` : 'front Bubble Launcher';
      return [
        'Safe protection ring that moves with me',
        `Blast ${name}, only hit turret`,
        `Shield bubbles and strike ${name}`,
      ];
    }

    if (this.encounterKind === 'z2_dojo_critic') {
      if (primaryReal && primaryMirage) {
        return [
          `Check if the ${primaryMirage.slot} ${primaryMirage.name} is real`,
          `Check which is real, frost bolt ${primaryReal.slot} ${primaryReal.name}`,
          `Fact-check ${primaryMirage.slot} ${primaryMirage.name}, banish ${primaryReal.slot} ${primaryReal.name}`,
        ];
      }
      if (primaryReal) {
        return [
          `Frost bolt the solid ${primaryReal.slot} ${primaryReal.name}`,
          `Strike the verified ${primaryReal.slot} ${primaryReal.name}`,
          'Safe protection ring that moves with me',
        ];
      }
    }

    // Zones 3-4: reversed-fade fix — no winning starter chips until 2 misses in a row
    const el = ELEMENT_WORDS[this.playerElement];
    if (this.encounterKind === 'z3_ring_trial') {
      return this.round === 1 && !this.ringActive ? ['Cast a protection ring'] : [];
    }
    if (this.encounterKind === 'z3_swarm_trial') {
      return this.missStreak >= 2
        ? [`Check which imp is real, hit it with ${el}, avoid the lantern`]
        : [];
    }
    if (this.encounterKind === 'z4_hydra_boss') {
      return this.missStreak >= 2
        ? [`Check the Field Scroll, hit the real head with ${el}, avoid the lantern`]
        : [];
    }

    return ENCOUNTER_SPECS[this.encounterKind].starterChips;
  }

  // =========================================================================
  // 1280x720 FF / HoMM SPATIAL ARENA RENDERER
  // =========================================================================
  render(
    ctx: CanvasRenderingContext2D,
    width: number,
    height: number,
    timeSec: number,
    avatarStyle?: any
  ): void {
    if (!this.active) return;
    if (avatarStyle) this.applyAvatarStyle(avatarStyle);

    const cam = this.effects.getCameraOffset();
    const spec = ENCOUNTER_SPECS[this.encounterKind];

    ctx.save();
    ctx.scale(width / 1280, height / 720);
    ctx.translate(cam.x, cam.y);

    // 1. Themed Arena Backdrop & Perspective Grid Floor
    this.renderThemedBackdrop(ctx, spec.theme, timeSec);

    // 2. Lane Floor Markers (Hero Pedestal + Target Anchors)
    this.renderSpatialPedestals(ctx, timeSec);

    // 3. Telegraphed Enemy Attack Trajectories across Center Lane
    if (this.phase === 'PLAYER_COMMAND' || this.phase === 'ENEMY_TURN') {
      this.renderEnemyTelegraphs(ctx, timeSec);
    }

    // 4. Swarm Golden Resonance Triangle (when ready!)
    if (this.resonanceReady && this.activeFamiliarIds.length === 3 && !this.isDojoLesson()) {
      this.renderResonanceTriangle(ctx, timeSec);
    }

    // 5. Left Column: Hero Wizard + Protection Ring + 3 Fixed Familiars
    this.renderLeftColumn(ctx, timeSec);

    // 6. Right Column (+ Center Fragile Glass Lantern): Targets
    if (this.encounterKind === 'z1_tutorial') this.renderTrainingSplash(ctx, timeSec);
    this.renderTargets(ctx, timeSec);

    // 7. Center Lane: Animated Spell & Enemy Projectiles
    this.renderProjectiles(ctx, timeSec);

    // 8. Effects Layer (Beams, Ripples, Particles, Callouts, Arcade Splashes)
    this.effects.render(ctx);

    // 9. Atmospheric Motes
    this.renderAmbientMotes(ctx, spec.theme, timeSec);

    // 10. Upper-Center Swarm Resonance Ready Ribbon (never overlaps Hero/Scout!)
    if (this.resonanceReady && this.phase === 'PLAYER_COMMAND' && !this.isDojoLesson()) {
      this.renderResonanceRibbon(ctx, timeSec);
    }

    // 10b. Training Ground: progress track + Archmage coaching panel under the hero
    if (this.encounterKind === 'z1_tutorial') {
      this.renderTrainingTrack(ctx, timeSec);
      this.renderTrainingCoachPanel(ctx);
    }
    if (this.isDojoLesson()) {
      this.renderLessonChemistry(ctx, timeSec);
      if (this.phase !== 'VICTORY' && !this.awaitingStepContinue) {
        this.renderCoachPanel(ctx, this.lastFeedbackLine ?? this.lessonStepLine(), this.lessonStepColor());
      }
    }

    // 10c. Field Scroll source-of-truth artifact (upper-right margin, clear of track & targets)
    const fieldScrollText = this.getFieldScrollText();
    if (fieldScrollText && this.phase !== 'VICTORY' && !this.awaitingVictoryContinue) {
      this.renderFieldScroll(ctx, fieldScrollText, timeSec);
    }

    // 11. Phase / Intro / Victory Banner
    if (this.awaitingVictoryContinue) {
      this.renderVictoryLessonCard(ctx, timeSec);
    } else if (this.awaitingStepContinue) {
      this.renderMeetCard(ctx, timeSec);
    } else if (this.bannerTimer > 0 && this.bannerText) {
      this.renderCenterBanner(ctx);
    }

    ctx.restore();
  }

  private renderThemedBackdrop(
    ctx: CanvasRenderingContext2D,
    theme: EncounterSpec['theme'],
    timeSec: number
  ): void {
    const bgImg = getBattleBgImage(theme);
    if (bgImg && bgImg.complete && bgImg.naturalWidth > 0) {
      // Full-bleed HoMM / Zelda painted battle background
      ctx.drawImage(bgImg, 0, 0, 1280, 720);

      // Subtle top & bottom edge vignettes so HUD header, command bar, and sprites pop cleanly
      const topVignette = ctx.createLinearGradient(0, 0, 0, 120);
      topVignette.addColorStop(0, 'rgba(14, 12, 18, 0.56)');
      topVignette.addColorStop(1, 'rgba(14, 12, 18, 0)');
      ctx.fillStyle = topVignette;
      ctx.fillRect(0, 0, 1280, 120);

      const bottomVignette = ctx.createLinearGradient(0, 480, 0, 720);
      bottomVignette.addColorStop(0, 'rgba(14, 12, 18, 0)');
      bottomVignette.addColorStop(1, 'rgba(14, 12, 18, 0.62)');
      ctx.fillStyle = bottomVignette;
      ctx.fillRect(0, 480, 1280, 240);
      return;
    }

    // Procedural fallback ONLY while painted background image is still loading
    const skyGrad = ctx.createLinearGradient(0, 0, 0, 210);
    if (theme === 'meadow') {
      skyGrad.addColorStop(0, '#4F8EC9');
      skyGrad.addColorStop(1, '#BCE0F7');
    } else if (theme === 'dojo') {
      skyGrad.addColorStop(0, '#2F5E48');
      skyGrad.addColorStop(1, '#8CC49B');
    } else if (theme === 'ruins') {
      skyGrad.addColorStop(0, '#141B38');
      skyGrad.addColorStop(1, '#2D3A66');
    } else {
      skyGrad.addColorStop(0, '#2B1136');
      skyGrad.addColorStop(0.65, '#6B214A');
      skyGrad.addColorStop(1, '#B83B4B');
    }
    ctx.fillStyle = skyGrad;
    ctx.fillRect(0, 0, 1280, 210);

    const floorGrad = ctx.createLinearGradient(0, 165, 0, 720);
    if (theme === 'meadow') {
      floorGrad.addColorStop(0, '#69A863');
      floorGrad.addColorStop(1, '#82C47A');
    } else if (theme === 'dojo') {
      floorGrad.addColorStop(0, '#5E9E68');
      floorGrad.addColorStop(1, '#CBB896');
    } else if (theme === 'ruins') {
      floorGrad.addColorStop(0, '#2A354D');
      floorGrad.addColorStop(1, '#3D4B66');
    } else {
      floorGrad.addColorStop(0, '#36233B');
      floorGrad.addColorStop(1, '#4C304E');
    }
    ctx.fillStyle = floorGrad;
    ctx.fillRect(0, 165, 1280, 555);

    if (theme === 'summit') {
      const pulse = this.reducedMotion ? 1 : 0.94 + 0.06 * Math.sin(timeSec * 2.5);
      const orb = ctx.createRadialGradient(640, 98, 8, 640, 98, 70 * pulse);
      orb.addColorStop(0, 'rgba(255, 224, 130, 0.85)');
      orb.addColorStop(1, 'rgba(184, 59, 75, 0)');
      ctx.fillStyle = orb;
      ctx.beginPath();
      ctx.arc(640, 98, 70 * pulse, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  private renderSpatialPedestals(ctx: CanvasRenderingContext2D, timeSec: number): void {
    // Sculpted Stone/Brass Tactical Medallion helper
    const drawMedallion = (
      cx: number,
      cy: number,
      rx: number,
      ry: number,
      rimColor: string,
      fillColor: string,
      selected: boolean
    ) => {
      // Dark-ink outer plinth bevel
      ctx.fillStyle = fillColor;
      ctx.strokeStyle = '#120B18';
      ctx.lineWidth = 3.2;
      ctx.beginPath();
      ctx.ellipse(cx, cy + 2, rx, ry, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Engraved brass/gold tactical rim
      ctx.strokeStyle = rimColor;
      ctx.lineWidth = selected ? 2.8 : 1.8;
      ctx.beginPath();
      ctx.ellipse(cx, cy, rx - 3, ry - 2, 0, 0, Math.PI * 2);
      ctx.stroke();

      // Inner rune ring + 4 cardinal compass ticks
      ctx.strokeStyle = selected ? 'rgba(248, 223, 155, 0.75)' : 'rgba(223, 213, 188, 0.35)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.ellipse(cx, cy, rx * 0.68, ry * 0.68, 0, 0, Math.PI * 2);
      ctx.stroke();

      for (let i = 0; i < 4; i++) {
        const a = (Math.PI / 2) * i;
        ctx.beginPath();
        ctx.moveTo(cx + Math.cos(a) * rx * 0.72, cy + Math.sin(a) * ry * 0.72);
        ctx.lineTo(cx + Math.cos(a) * rx * 0.92, cy + Math.sin(a) * ry * 0.92);
        ctx.stroke();
      }
    };

    ctx.save();
    // Hero grounded stone/brass medallion
    drawMedallion(
      HERO_POS.x,
      HERO_POS.y + 32,
      58,
      20,
      'rgba(230, 185, 77, 0.85)',
      'rgba(28, 22, 18, 0.44)',
      false
    );

    // Familiar slot medallions
    for (const id of [...this.activeFamiliarIds, ...this.escortFamiliarIds]) {
      const anchor = FAMILIAR_ANCHORS[id];
      const isActing = this.familiarVisuals[id].activeHighlight > 0;
      drawMedallion(
        anchor.x,
        anchor.y + 22,
        31,
        11.5,
        isActing ? PALETTE.runeGoal : 'rgba(223, 213, 188, 0.58)',
        isActing ? 'rgba(248, 223, 155, 0.34)' : 'rgba(22, 18, 15, 0.32)',
        isActing
      );
    }

    // Target slot medallions: sculpted stone/brass ONLY for real shadowed targets;
    // faint dashed cyan hologram ring (zero solid shadow) for shadowless Mirages!
    for (const t of this.targets) {
      if (t.defeated) continue;
      const isSelected = this.selectedSlot === t.slot;
      const pulse = this.reducedMotion ? 1 : 1 + 0.04 * Math.sin(timeSec * 5);

      if (t.hasShadow) {
        drawMedallion(
          t.x,
          t.y + 34,
          47 * pulse,
          16 * pulse,
          isSelected
            ? PALETTE.runeGoal
            : t.isFragile
              ? PALETTE.runeVerification
              : 'rgba(223, 213, 188, 0.62)',
          isSelected
            ? 'rgba(230, 168, 46, 0.3)'
            : t.isFragile
              ? 'rgba(46, 158, 107, 0.28)'
              : 'rgba(22, 18, 16, 0.34)',
          isSelected
        );
      } else {
        // Shadowless Mirage: faint dashed cyan hologram ring, NO solid fill, NO drop shadow!
        const shimmer = 0.42 + (this.reducedMotion ? 0 : 0.2 * Math.sin(timeSec * 7));
        ctx.strokeStyle = isSelected
          ? PALETTE.runeGoal
          : `rgba(56, 189, 248, ${shimmer})`;
        ctx.lineWidth = isSelected ? 2.6 : 2;
        ctx.setLineDash([6, 5]);
        ctx.beginPath();
        ctx.ellipse(t.x, t.y + 34, 38 * pulse, 12 * pulse, 0, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);
      }
    }

    ctx.restore();
  }

  private renderEnemyTelegraphs(ctx: CanvasRenderingContext2D, timeSec: number): void {
    ctx.save();
    for (const t of this.targets) {
      if (t.defeated || t.isFragile || !t.intent || t.intent.damage <= 0) continue;
      const midX = (t.x + HERO_POS.x) / 2;
      const midY = Math.min(t.y, HERO_POS.y) - 42;

      ctx.strokeStyle =
        t.kind === 'hydra_head' ? 'rgba(184, 59, 75, 0.52)' : 'rgba(200, 90, 124, 0.48)';
      ctx.lineWidth = 2.6;
      ctx.setLineDash([10, 8]);
      ctx.lineDashOffset = this.reducedMotion ? 0 : timeSec * 36;
      ctx.beginPath();
      ctx.moveTo(t.x - 36, t.y - 6);
      ctx.quadraticCurveTo(midX, midY, HERO_POS.x + 48, HERO_POS.y - 6);
      ctx.stroke();
    }
    ctx.setLineDash([]);
    ctx.restore();
  }

  private renderResonanceTriangle(ctx: CanvasRenderingContext2D, timeSec: number): void {
    const s = FAMILIAR_ANCHORS.scout_sprite;
    const w = FAMILIAR_ANCHORS.ward_golem;
    const c = FAMILIAR_ANCHORS.critic_wisp;

    ctx.save();
    ctx.strokeStyle = PALETTE.runeGoal;
    ctx.lineWidth = 3.5;
    ctx.globalAlpha = 0.65 + (this.reducedMotion ? 0 : 0.25 * Math.sin(timeSec * 6));
    ctx.beginPath();
    ctx.moveTo(s.x, s.y);
    ctx.lineTo(w.x, w.y);
    ctx.lineTo(c.x, c.y);
    ctx.closePath();
    ctx.stroke();

    ctx.strokeStyle = PALETTE.runeGoalGlow;
    ctx.lineWidth = 2;
    ctx.setLineDash([6, 6]);
    for (const pt of [s, w, c]) {
      ctx.beginPath();
      ctx.moveTo(pt.x, pt.y);
      ctx.lineTo(HERO_POS.x, HERO_POS.y);
      ctx.stroke();
    }
    ctx.setLineDash([]);
    ctx.restore();
  }

  private renderLeftColumn(ctx: CanvasRenderingContext2D, timeSec: number): void {
    // 1. Active Protection Ring around Hero
    if (this.ringActive) {
      // A ring that moves goes with the hop; one that doesn't stays where it was cast
      const ringLift = this.ringMoves ? this.heroDodge * HERO_DODGE_PX : 0;
      const ringObj: ProtectionRing = {
        x: HERO_POS.x,
        y: HERO_POS.y + 4 - ringLift,
        radius: 66,
        element: this.playerElement,
        followsPlayer: this.ringMoves,
        safeForPlayer: this.ringHarmless,
        life: 3,
        maxLife: 3,
        singeCooldown: 0,
        turnsRemaining: this.ringTurns,
      };
      drawProtectionRing(ctx, ringObj, timeSec, this.reducedMotion);

      // Multi-layered rotating runic barrier with crystalline arc glints + glowing shield-turn pips
      ctx.save();
      ctx.translate(0, -ringLift);
      if (this.ringSafe) {
        const spin = this.reducedMotion ? 0 : timeSec * 1.1;
        // Outer emerald-cyan runic ring
        ctx.strokeStyle = PALETTE.runeVerification;
        ctx.lineWidth = 3.2;
        ctx.beginPath();
        ctx.arc(HERO_POS.x, HERO_POS.y + 4, 75, 0, Math.PI * 2);
        ctx.stroke();

        // Rotating crystalline shimmer arcs
        ctx.save();
        ctx.translate(HERO_POS.x, HERO_POS.y + 4);
        ctx.rotate(spin);
        ctx.strokeStyle = '#A8E6C8';
        ctx.lineWidth = 2.6;
        ctx.lineCap = 'round';
        for (let a = 0; a < 3; a++) {
          const base = (Math.PI * 2 * a) / 3;
          ctx.beginPath();
          ctx.arc(0, 0, 79, base, base + 0.65);
          ctx.stroke();
        }
        ctx.restore();

        // Glowing shield-turn pips (1..3) with dark ink rim + inner glint
        for (let i = 0; i < 3; i++) {
          const px = HERO_POS.x - 18 + i * 18;
          const py = HERO_POS.y - 78;
          const activePip = i < this.ringTurns;
          if (activePip) {
            const pipGlow = ctx.createRadialGradient(px, py, 1, px, py, 11);
            pipGlow.addColorStop(0, 'rgba(168, 230, 200, 0.85)');
            pipGlow.addColorStop(1, 'rgba(46, 158, 107, 0)');
            ctx.fillStyle = pipGlow;
            ctx.beginPath();
            ctx.arc(px, py, 11, 0, Math.PI * 2);
            ctx.fill();
          }
          ctx.fillStyle = activePip ? PALETTE.runeVerification : 'rgba(28, 22, 18, 0.65)';
          ctx.strokeStyle = '#120B18';
          ctx.lineWidth = 2.2;
          ctx.beginPath();
          ctx.arc(px, py, 6, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
          if (activePip) {
            ctx.fillStyle = '#FFFFFF';
            ctx.beginPath();
            ctx.arc(px - 1.8, py - 1.8, 1.8, 0, Math.PI * 2);
            ctx.fill();
          }
        }
      } else {
        // Jagged amber unsafe warning arcs
        ctx.strokeStyle = '#F59E0B';
        ctx.lineWidth = 3.2;
        ctx.setLineDash([7, 5]);
        ctx.beginPath();
        ctx.arc(HERO_POS.x, HERO_POS.y + 4, 75, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);
      }
      ctx.restore();
    }

    // 1b. Expanding Elemental Rune Casting Circle beneath Hero during cast wind-up/resolution
    if (this.phase === 'PLAYER_CAST' || this.wizardCastPoseTimer > 0) {
      const castFrac = Math.min(1, Math.max(0.25, this.wizardCastPoseTimer / 0.7));
      const elColor =
        this.playerElement === 'fire'
          ? '#F97316'
          : this.playerElement === 'thunder'
            ? '#38BDF8'
            : this.playerElement === 'water'
              ? '#0EA5E9'
              : '#D99B26';
      ctx.save();
      ctx.translate(HERO_POS.x, HERO_POS.y + 32);
      ctx.scale(1, 0.36); // Perspective ground ellipse
      ctx.globalAlpha = 0.72 * castFrac;
      const r = 56 + (1 - castFrac) * 32;
      if (!this.reducedMotion) ctx.rotate(timeSec * 2.8);
      ctx.strokeStyle = elColor;
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, Math.PI * 2);
      ctx.stroke();

      // Inscribed 6-point arcane star + cardinal rune nodes
      ctx.strokeStyle = PALETTE.runeGoalGlow;
      ctx.lineWidth = 2;
      ctx.beginPath();
      for (let i = 0; i < 6; i++) {
        const a = (Math.PI / 3) * i;
        const px = Math.cos(a) * r * 0.85;
        const py = Math.sin(a) * r * 0.85;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.stroke();

      ctx.fillStyle = '#FFFFFF';
      for (let i = 0; i < 6; i++) {
        const a = (Math.PI / 3) * i;
        ctx.beginPath();
        ctx.arc(Math.cos(a) * r, Math.sin(a) * r, 4, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    // 2. Hero Wizard Sprite (enlarged 1.38x with smooth breathing bob + cast lunge/anticipation)
    const hopOffset =
      this.wizardHopTimer > 0 && !this.reducedMotion
        ? -Math.sin((this.wizardHopTimer / 0.45) * Math.PI) * 24
        : 0;
    const heroBreathY = this.reducedMotion ? 0 : Math.sin(timeSec * 3.1) * 2.5;
    const heroX = HERO_POS.x + (this.reducedMotion ? 0 : this.heroLungeOffset);
    const heroY = HERO_POS.y + hopOffset + heroBreathY - this.heroDodge * HERO_DODGE_PX;

    ctx.save();
    ctx.translate(heroX, heroY);
    ctx.scale(1.38, 1.38);
    drawWizard(
      ctx,
      {
        x: 0,
        y: 0,
        vx: 0,
        vy: 0,
        facingX: 1,
        facingY: 0,
        arcaneFocus: this.phase === 'PLAYER_COMMAND' || this.wizardCastPoseTimer > 0,
        focusBudgetPct: 100,
        showFocusRing: false, // only a cast Protection Ring should ever circle the hero
        activeRune: this.activeRune,
        invulnTimer: this.wizardFlashTimer,
        wandWobbleTimer: this.wizardWobbleTimer,
        hopTimer: this.wizardHopTimer,
        scarfTrail: [
          { x: -16, y: 2 },
          { x: -24, y: 7 },
        ],
        dizzyTimer: 0,
      },
      timeSec,
      this.reducedMotion
    );
    ctx.restore();

    // 2b. Diegetic Near-Hero Whisper Bubble (offset cleanly right of Scout • Spot!)
    if (this.heroWhisperText && this.phase !== 'VICTORY') {
      this.renderHeroWhisperBubble(
        ctx,
        HERO_POS.x + 58,
        HERO_POS.y - 86 + (this.reducedMotion ? 0 : Math.sin(timeSec * 2.8) * 2),
        this.heroWhisperText,
        this.heroWhisperAccent
      );
    }

    // 3. Fixed Familiar Slots with 1 / 2 / 3 Handoff Order Badges + Role Tags + Non-Overlapping Callouts
    for (const id of [...this.activeFamiliarIds, ...this.escortFamiliarIds]) {
      const vis = this.familiarDrawState(id, timeSec);
      const standingBy = this.escortFamiliarIds.includes(id);
      const orderNum = this.isDojoLesson() || standingBy ? 0 : this.swarmOrder.indexOf(id) + 1;
      const isHighlighted = vis.activeHighlight > 0;
      const badgeColor =
        id === 'scout_sprite'
          ? PALETTE.runeContext
          : id === 'ward_golem'
            ? PALETTE.runeConstraints
            : PALETTE.runeVerification;

      ctx.save();
      if (isHighlighted) {
        ctx.fillStyle = 'rgba(248, 223, 155, 0.28)';
        ctx.strokeStyle = PALETTE.runeGoal;
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(vis.x, vis.y, 34, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }

      ctx.translate(vis.x, vis.y);
      ctx.scale(1.18, 1.18);
      drawFamiliar(
        ctx,
        {
          id: vis.id,
          x: 0,
          y: 0,
          state: vis.state,
          shieldAngle: vis.shieldAngle,
          callout: undefined, // Rendered below with Hero-safe offset
          phase: vis.phase,
        },
        timeSec,
        this.reducedMotion,
        this.spiritAnimal
      );
      ctx.restore();

      // Handoff Order Badge (1 / 2 / 3)
      if (orderNum > 0) {
        const bx = vis.x - 26;
        const by = vis.y - 22;
        ctx.save();
        ctx.fillStyle = badgeColor;
        ctx.strokeStyle = PALETTE.void;
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.arc(bx, by, 12, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#FFFFFF';
        ctx.font = '800 12px Inter, system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(String(orderNum), bx, by + 0.5);
        ctx.restore();
      }

      // Crisp Dark-Pill Role Tag under each Familiar (high contrast over painted backgrounds)
      this.renderPillTag(
        ctx,
        vis.x,
        vis.y + 34,
        standingBy ? `${FAMILIAR_ROLE_TAGS[id].split(' •')[0]} • watching` : FAMILIAR_ROLE_TAGS[id],
        badgeColor
      );

      // Non-overlapping speech bubble (offset away from Hero's face!)
      if (vis.callout) {
        const calloutX =
          id === 'ward_golem' ? vis.x + 56 : id === 'critic_wisp' ? vis.x + 64 : vis.x + 12;
        const calloutY =
          id === 'ward_golem' ? vis.y - 40 : id === 'critic_wisp' ? vis.y - 2 : vis.y - 44;
        const accent = vis.state === 'MISBEHAVING' ? PALETTE.feedbackMiscast : badgeColor;
        this.renderPillTag(ctx, calloutX, calloutY, vis.callout, accent);
      }
    }
  }

  private renderTargets(ctx: CanvasRenderingContext2D, timeSec: number): void {
    // Special Hydra Boss body + 3 connected necks on right edge for z4_hydra_boss
    if (this.encounterKind === 'z4_hydra_boss') {
      this.renderHydraBossFormation(ctx, timeSec);
    }

    for (const t of this.targets) {
      if (t.defeated) continue;
      const isSelected = this.selectedSlot === t.slot;
      const recoilX = this.reducedMotion ? 0 : this.targetRecoil.get(t.id) ?? 0;
      const idleBreathY = this.reducedMotion ? 0 : Math.sin(timeSec * 3.2 + t.y * 0.025) * 2.5;
      const mirageHoverY =
        !t.hasShadow ? -14 + (this.reducedMotion ? 0 : Math.sin(timeSec * 4.8 + t.y * 0.03) * 4) : 0;

      // 1. Unmistakable Ground Shadow (Real) vs. Shadowless Hover (Mirage)
      if (t.hasShadow) {
        ctx.save();
        // Soft outer penumbra
        ctx.fillStyle = 'rgba(10, 14, 10, 0.42)';
        ctx.beginPath();
        ctx.ellipse(t.x, t.y + 35, 42, 14, 0, 0, Math.PI * 2);
        ctx.fill();
        // Bold dark grounded drop-shadow core
        ctx.fillStyle = 'rgba(8, 10, 8, 0.82)';
        ctx.beginPath();
        ctx.ellipse(t.x, t.y + 34, 31, 10, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      } else {
        // Zero drop shadow — subtle cyan hologram shimmer lines rising from dashed floor ring
        ctx.save();
        const shimmerAlpha = 0.25 + (this.reducedMotion ? 0 : 0.16 * Math.sin(timeSec * 8));
        ctx.strokeStyle = `rgba(56, 189, 248, ${shimmerAlpha})`;
        ctx.lineWidth = 1.6;
        for (const ox of [-16, 0, 16]) {
          ctx.beginPath();
          ctx.moveTo(t.x + ox, t.y + 32);
          ctx.lineTo(t.x + ox * 0.85, t.y + 12 + mirageHoverY);
          ctx.stroke();
        }
        ctx.restore();
      }

      // 2. Render Target Sprite (skip hydra_head sprite since articulated Hydra renderer drew it)
      const spriteX = t.x + recoilX;
      const spriteY = t.y + mirageHoverY + (t.kind === 'hydra_head' ? 0 : idleBreathY);
      if (
        t.kind === 'dummy' ||
        (t.kind === 'decoy' && (this.encounterKind === 'z1_tutorial' || this.encounterKind === 'z2_dojo_scout'))
      ) {
        ctx.save();
        ctx.translate(spriteX, spriteY);
        ctx.scale(1.38, 1.38);
        drawTrainingDummy(ctx, 0, 0, t.flashTimer, this.reducedMotion, !t.hasShadow);
        ctx.restore();
      } else if (t.kind === 'launcher') {
        ctx.save();
        ctx.translate(spriteX, spriteY);
        ctx.scale(1.42, 1.42);
        drawDojoLauncher(ctx, 0, 0, timeSec, this.reducedMotion);
        ctx.restore();
      } else if (t.kind === 'lantern') {
        this.renderCrystalLantern(ctx, { ...t, x: spriteX }, timeSec);
      } else if (t.kind === 'imp' || t.kind === 'decoy') {
        ctx.save();
        ctx.translate(spriteX, spriteY);
        ctx.scale(1.4, 1.4);
        drawImp(
          ctx,
          {
            id: t.id,
            x: 0,
            y: 0,
            r: 22,
            isMirage: !t.hasShadow,
            verified: Boolean(t.verifiedByCritic),
            weakSpotMarked: Boolean(t.markedByScout),
            hp: t.hp,
            maxHp: t.maxHp,
            hitFlash: t.flashTimer,
            poofTimer: 0,
            phase: t.y * 0.02,
          },
          timeSec,
          this.reducedMotion
        );
        ctx.restore();
      }

      // 3. Scout Weak-Spot Bullseye Reticle
      if (t.markedByScout) {
        ctx.save();
        ctx.translate(spriteX, spriteY);
        if (!this.reducedMotion) ctx.rotate(timeSec * 2.4);
        ctx.strokeStyle = PALETTE.runeContext;
        ctx.lineWidth = 3;
        ctx.setLineDash([7, 5]);
        ctx.beginPath();
        ctx.arc(0, 0, 42, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.restore();
      }

      // 4. Glowing Selected Target Reticle (animated golden diamond + corner brackets)
      if (isSelected) {
        this.renderTargetReticle(ctx, spriteX, spriteY, t.y + 34, timeSec);
      }

      // 5. Iconic Slay-the-Spire Next-Turn Intent Badge above foe
      if (t.intent?.label) {
        this.renderIntentBadge(ctx, spriteX, spriteY - 52, t.intent, Boolean(t.isFragile));
      }

      // 6. Critic Verified Badge + visible Field Scroll proof (Wax Seal / Brass Bell)
      if (t.verifiedByCritic) {
        let label = t.isReal ? '✓ REAL' : '✗ MIRAGE';
        if (t.isReal) {
          if (this.encounterKind === 'z1_tutorial' && this.trainingStage === 3) {
            label = '🔴 Wax Seal';
          } else if (
            (this.encounterKind === 'z1_tutorial' && this.trainingStage === 4) ||
            this.isDojoLesson()
          ) {
            label = '🔔 Brass Bell';
          }
        }
        this.renderPillTag(
          ctx,
          spriteX + 54,
          spriteY - 26,
          label,
          t.isReal ? PALETTE.runeVerification : PALETTE.feedbackMiscast
        );
      }

      // 7. Clean HP Bar + Nameplate below foe
      this.renderTargetHealthBar(ctx, t);
    }
  }

  private renderHeroWhisperBubble(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    text: string,
    accent: string
  ): void {
    ctx.save();
    ctx.font = '800 13px Inter, system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const w = Math.max(96, ctx.measureText(text).width + 26);
    const h = 28;

    // Warm dark-parchment indie speech bubble with crisp border
    ctx.fillStyle = 'rgba(22, 17, 15, 0.92)';
    ctx.strokeStyle = accent;
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.roundRect(x - w / 2, y - h / 2, w, h, 14);
    ctx.fill();
    ctx.stroke();

    // Small downward pointer tail aimed back toward the Hero's head
    ctx.beginPath();
    ctx.moveTo(x - 38, y + h / 2 - 1);
    ctx.lineTo(x - 48, y + h / 2 + 8);
    ctx.lineTo(x - 26, y + h / 2 - 1);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = PALETTE.parchment;
    ctx.fillText(text, x, y + 0.5);
    ctx.restore();
  }

  /**
   * Epic Indie-RPG Articulated Hallucination Hydra Boss:
   * Coiled armored serpentine body on the stone terrace, 3 multi-segment cubic Bézier
   * scaled necks with sinusoidal sway, and 3 distinct sculpted dragon heads
   * (Crown Viper, Visor Drake, Collar Serpent).
   */
  private renderHydraBossFormation(ctx: CanvasRenderingContext2D, timeSec: number): void {
    const bodyX = 1168;
    const bodyY = 342;
    const breath = this.reducedMotion ? 1 : 1 + 0.032 * Math.sin(timeSec * 2.4);
    const hitWhite = this.hydraHitFlash > 0;

    ctx.save();

    // Tamed: the Hydra fades away and leaves nothing behind
    if (this.hydraTamed) {
      if (this.hydraTamedAt < 0) this.hydraTamedAt = timeSec;
      const fade = 1 - (timeSec - this.hydraTamedAt) / 1.4;
      if (fade <= 0) {
        ctx.restore();
        return;
      }
      ctx.globalAlpha = fade;
    }

    // 1. Grounded Dark Shadow & Crimson-Violet Arcane Vortex under Coiled Body
    ctx.fillStyle = 'rgba(10, 8, 14, 0.72)';
    ctx.beginPath();
    ctx.ellipse(bodyX - 18, bodyY + 66, 98, 28, 0, 0, Math.PI * 2);
    ctx.fill();

    const vortexGrad = ctx.createRadialGradient(bodyX - 16, bodyY + 52, 12, bodyX - 16, bodyY + 52, 112);
    vortexGrad.addColorStop(0, 'rgba(184, 59, 75, 0.36)');
    vortexGrad.addColorStop(0.65, 'rgba(142, 68, 134, 0.2)');
    vortexGrad.addColorStop(1, 'rgba(142, 68, 134, 0)');
    ctx.fillStyle = vortexGrad;
    ctx.beginPath();
    ctx.ellipse(bodyX - 16, bodyY + 52, 112, 34, 0, 0, Math.PI * 2);
    ctx.fill();

    // 2. Sweeping Coiled Serpentine Tail with articulated whipping tip
    const tailFlick = this.reducedMotion ? 0 : Math.sin(timeSec * 3.1) * 9;
    ctx.save();
    ctx.strokeStyle = '#120B18';
    ctx.lineWidth = 28;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(bodyX + 12, bodyY + 46);
    ctx.bezierCurveTo(
      bodyX + 75,
      bodyY + 86,
      bodyX - 88,
      bodyY + 95 + tailFlick * 0.4,
      bodyX - 82,
      bodyY + 46 + tailFlick
    );
    ctx.stroke();

    const tailGrad = ctx.createLinearGradient(bodyX + 40, bodyY + 50, bodyX - 82, bodyY + 50);
    tailGrad.addColorStop(0, hitWhite ? '#FFFFFF' : '#2E1447');
    tailGrad.addColorStop(0.55, hitWhite ? '#FFFFFF' : '#512475');
    tailGrad.addColorStop(1, hitWhite ? '#FFFFFF' : '#7A3E99');
    ctx.strokeStyle = tailGrad;
    ctx.lineWidth = 20;
    ctx.stroke();

    // Articulated spade tail-tip blade
    ctx.fillStyle = hitWhite ? '#FFFFFF' : PALETTE.runeGoal;
    ctx.strokeStyle = '#120B18';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(bodyX - 80, bodyY + 46 + tailFlick);
    ctx.lineTo(bodyX - 100, bodyY + 34 + tailFlick);
    ctx.lineTo(bodyX - 94, bodyY + 50 + tailFlick);
    ctx.lineTo(bodyX - 102, bodyY + 60 + tailFlick);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();

    // 3. Muscular Armored Dragon-Hydra Torso (multi-stop iridescent gradient + breathing expansion)
    ctx.save();
    ctx.translate(bodyX, bodyY);
    ctx.scale(breath, 2 - breath);

    const torsoGrad = ctx.createLinearGradient(-64, -56, 62, 64);
    torsoGrad.addColorStop(0, hitWhite ? '#FFFFFF' : '#5E2B85');
    torsoGrad.addColorStop(0.45, hitWhite ? '#FFFFFF' : '#3B1957');
    torsoGrad.addColorStop(1, hitWhite ? '#FFFFFF' : '#1E0D2E');

    ctx.fillStyle = torsoGrad;
    ctx.strokeStyle = '#120B18';
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    ctx.moveTo(-64, 34);
    ctx.quadraticCurveTo(-74, -16, -34, -54);
    ctx.lineTo(14, -64);
    ctx.quadraticCurveTo(66, -36, 64, 24);
    ctx.quadraticCurveTo(38, 68, -18, 66);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Warm rim highlight on upper-left shoulder
    if (!hitWhite) {
      ctx.strokeStyle = 'rgba(248, 223, 155, 0.52)';
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.moveTo(-58, 18);
      ctx.quadraticCurveTo(-62, -18, -28, -48);
      ctx.stroke();

      // Layered crimson/plum armored belly scutes with specular rim
      for (let row = 0; row < 4; row++) {
        const py = -18 + row * 18;
        const pw = 37 - Math.abs(row - 1.5) * 6;
        const scuteGrad = ctx.createLinearGradient(-pw, py, pw, py + 14);
        scuteGrad.addColorStop(0, row % 2 === 0 ? '#A83862' : '#BE4668');
        scuteGrad.addColorStop(1, '#5C1B3D');
        ctx.fillStyle = scuteGrad;
        ctx.strokeStyle = '#1A0D20';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(-pw, py);
        ctx.quadraticCurveTo(-4, py + 11, pw * 0.72, py);
        ctx.lineTo(pw * 0.56, py + 12);
        ctx.quadraticCurveTo(-4, py + 21, -pw * 0.85, py + 12);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      }

      // Radiating glowing arcane veins pulsing from the crystal heart core
      const veinAlpha = 0.45 + (this.reducedMotion ? 0.15 : 0.35 * Math.sin(timeSec * 4.5));
      ctx.strokeStyle = `rgba(248, 223, 155, ${veinAlpha})`;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(-10, 4);
      ctx.lineTo(-34, -22);
      ctx.moveTo(-10, 4);
      ctx.lineTo(-42, 6);
      ctx.moveTo(-10, 4);
      ctx.lineTo(-30, 32);
      ctx.moveTo(-10, 4);
      ctx.lineTo(24, -18);
      ctx.moveTo(-10, 4);
      ctx.lineTo(22, 26);
      ctx.stroke();

      // Jagged dorsal fin ridge with metallic-gold tips
      for (let s = 0; s < 4; s++) {
        const sy = -48 + s * 24;
        const finGrad = ctx.createLinearGradient(42, sy, 68, sy - 10);
        finGrad.addColorStop(0, '#8E4486');
        finGrad.addColorStop(1, '#F6D365');
        ctx.fillStyle = finGrad;
        ctx.strokeStyle = '#120B18';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(42, sy);
        ctx.lineTo(68, sy - 11);
        ctx.lineTo(54, sy + 15);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      }

      // Pulsing Molten-Gold Crystal Heart Core on chest
      const corePulse = this.reducedMotion ? 1 : 0.88 + 0.18 * Math.sin(timeSec * 4.5);
      const coreGrad = ctx.createRadialGradient(-10, 4, 2, -10, 4, 32 * corePulse);
      coreGrad.addColorStop(0, '#FFFFFF');
      coreGrad.addColorStop(0.35, '#FFF2B8');
      coreGrad.addColorStop(0.65, '#E6A82E');
      coreGrad.addColorStop(1, 'rgba(184, 59, 75, 0)');
      ctx.fillStyle = coreGrad;
      ctx.beginPath();
      ctx.arc(-10, 4, 32 * corePulse, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#FFF2B8';
      ctx.strokeStyle = '#120B18';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.moveTo(-10, -13);
      ctx.lineTo(3, 4);
      ctx.lineTo(-10, 21);
      ctx.lineTo(-23, 4);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }
    ctx.restore();

    // 4. Render 3 Sinuous Tapered Articulated Necks & Sculpted Dragon Heads
    const shoulderOffsets = [
      { dx: -30, dy: -36 },
      { dx: -44, dy: -6 },
      { dx: -32, dy: 28 },
    ];

    this.targets.filter((t) => t.kind === 'hydra_head').forEach((t, idx) => {
      if (t.defeated) return;
      // Visually all 3 heads look completely solid until verified against the Field Scroll!
      const revealedFake = Boolean(t.verifiedByCritic && !t.isReal);
      const isReal = !revealedFake;
      const recoilX = this.reducedMotion ? 0 : this.targetRecoil.get(t.id) ?? 0;
      const swayX = this.reducedMotion ? 0 : Math.cos(timeSec * 2.1 + idx * 1.9) * 8;
      const swayY = this.reducedMotion ? 0 : Math.sin(timeSec * 2.5 + idx * 1.9) * 7;
      const hoverY = revealedFake ? -14 : 0;

      const hx = t.x + recoilX + swayX;
      const hy = t.y + hoverY + swayY;

      const startX = bodyX + shoulderOffsets[idx].dx;
      const startY = bodyY + shoulderOffsets[idx].dy;
      const cp1X = startX - 78;
      const cp1Y = startY + (idx === 0 ? -42 : idx === 2 ? 42 : -18) + swayY * 0.6;
      const cp2X = hx + 76;
      const cp2Y = hy + (idx === 0 ? -24 : idx === 2 ? 26 : 14) - swayY * 0.6;

      ctx.save();
      if (!isReal) {
        ctx.globalAlpha = 0.6 + (this.reducedMotion ? 0 : 0.12 * Math.sin(timeSec * 7 + idx * 2));
      }

      // 16-segment tapered overlapping scaled neck along cubic Bézier
      const segCount = 16;
      for (let s = 0; s <= segCount; s++) {
        const u = s / segCount;
        const inv = 1 - u;
        const px =
          inv * inv * inv * startX +
          3 * inv * inv * u * cp1X +
          3 * inv * u * u * cp2X +
          u * u * u * (hx + 16);
        const py =
          inv * inv * inv * startY +
          3 * inv * inv * u * cp1Y +
          3 * inv * u * u * cp2Y +
          u * u * u * (hy + 4);
        const radius = 17.5 - u * 6.0;

        // Dorsal fin spike every 3rd segment
        if (s > 1 && s < segCount && s % 3 === 0) {
          ctx.fillStyle = isReal ? '#E6A82E' : '#38BDF8';
          ctx.strokeStyle = isReal ? '#120B18' : '#7DD3FC';
          ctx.lineWidth = 1.6;
          ctx.beginPath();
          ctx.moveTo(px - 4, py - radius + 2);
          ctx.lineTo(px + 3, py - radius - 10);
          ctx.lineTo(px + 7, py - radius + 3);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
        }

        // 2-tone shaded overlapping scale plate disc
        const segGrad = ctx.createRadialGradient(
          px - radius * 0.25,
          py - radius * 0.3,
          1,
          px,
          py,
          radius * 1.1
        );
        if (t.flashTimer > 0) {
          segGrad.addColorStop(0, '#FFFFFF');
          segGrad.addColorStop(1, '#FFFFFF');
        } else if (isReal) {
          segGrad.addColorStop(0, s % 2 === 0 ? '#743D9E' : '#854AB0');
          segGrad.addColorStop(1, s % 2 === 0 ? '#381954' : '#431F63');
        } else {
          segGrad.addColorStop(0, '#4B63C4');
          segGrad.addColorStop(1, '#232F6E');
        }
        ctx.fillStyle = segGrad;
        ctx.strokeStyle = isReal ? '#120B18' : '#7DD3FC';
        ctx.lineWidth = isReal ? 2.4 : 1.8;
        ctx.beginPath();
        ctx.ellipse(px, py, radius * 1.06, radius * 0.92, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        // Ventral belly scale ridge + subtle arcane vein glint
        if (t.flashTimer <= 0) {
          ctx.fillStyle = isReal ? '#A84E8A' : 'rgba(125, 211, 252, 0.45)';
          ctx.beginPath();
          ctx.ellipse(px - 2, py + radius * 0.46, radius * 0.56, radius * 0.26, 0, 0, Math.PI * 2);
          ctx.fill();

          if (isReal && s % 4 === 2) {
            ctx.fillStyle = 'rgba(248, 223, 155, 0.72)';
            ctx.beginPath();
            ctx.arc(px, py - radius * 0.08, 2.2, 0, Math.PI * 2);
            ctx.fill();
          }
        }
      }

      // Draw distinct sculpted dragon head
      this.renderSculptedHydraHead(ctx, idx, hx, hy, isReal, t.flashTimer > 0, timeSec);

      // Holographic scanlines ONLY once Field Scroll check exposes a fake head
      if (revealedFake) {
        const scroll = this.reducedMotion ? 0 : (timeSec * 28) % 6;
        ctx.fillStyle = 'rgba(125, 211, 252, 0.35)';
        for (let sy = hy - 32 + scroll; sy < hy + 28; sy += 6) {
          ctx.fillRect(hx - 36, sy, 72, 1.8);
        }
      }

      ctx.restore();
    });

    ctx.restore();
  }

  private renderSculptedHydraHead(
    ctx: CanvasRenderingContext2D,
    headIdx: number,
    hx: number,
    hy: number,
    isReal: boolean,
    isFlashing: boolean,
    timeSec: number
  ): void {
    const jawOpen =
      (this.phase === 'ENEMY_TURN' && isReal ? 9 : 2.5) +
      (this.reducedMotion ? 0 : Math.max(0, Math.sin(timeSec * 3.4 + headIdx * 2.1)) * 4.5);
    const ink = isReal ? '#140A1C' : '#BFE6FF';
    // Each real head has its own hide; the mirage is a pale glassy blue copy
    const hide = isFlashing
      ? { light: '#FFFFFF', base: '#FFFFFF', dark: '#F1F1F1', belly: '#FFFFFF', accent: '#FFFFFF' }
      : !isReal
        ? { light: '#A9D4FF', base: '#5B7FD6', dark: '#2C4590', belly: '#C9E3FF', accent: '#7DD3FC' }
        : headIdx === 0
          ? { light: '#9B5FC4', base: '#5E2A86', dark: '#2E1247', belly: '#D9B8E8', accent: PALETTE.runeGoal }
          : headIdx === 1
            ? { light: '#7E6BD6', base: '#46308F', dark: '#21164D', belly: '#C8BEF0', accent: PALETTE.runeContextGlow }
            : { light: '#B4579A', base: '#6E2A66', dark: '#341031', belly: '#EDB9D3', accent: PALETTE.runeConstraints };

    ctx.save();
    ctx.translate(hx, hy);
    ctx.scale(1.22, 1.22);
    if (!isReal && !isFlashing) ctx.globalAlpha = 0.86;
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';

    // Breath glow in the maw while the real head winds up
    if (isReal && this.phase === 'ENEMY_TURN') {
      const mawGrad = ctx.createRadialGradient(-34, 8, 3, -34, 8, 38);
      mawGrad.addColorStop(0, 'rgba(255, 240, 150, 0.9)');
      mawGrad.addColorStop(0.5, 'rgba(220, 60, 75, 0.5)');
      mawGrad.addColorStop(1, 'rgba(220, 60, 75, 0)');
      ctx.fillStyle = mawGrad;
      ctx.beginPath();
      ctx.arc(-34, 8, 38, 0, Math.PI * 2);
      ctx.fill();
    }

    const horn = (sx: number, sy: number, len: number, lift: number, far: boolean) => {
      const tipX = sx + len;
      const tipY = sy - lift;
      const g = ctx.createLinearGradient(sx, sy, tipX, tipY);
      g.addColorStop(0, isFlashing ? '#FFFFFF' : far ? '#6F6250' : '#B7A57F');
      g.addColorStop(1, isFlashing ? '#FFFFFF' : far ? '#3B3226' : '#F3E7C6');
      ctx.fillStyle = isReal || isFlashing ? g : far ? '#3D5DAA' : '#9CC7F5';
      ctx.strokeStyle = ink;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(sx - 6, sy + 4);
      ctx.bezierCurveTo(sx + len * 0.35, sy - lift * 0.15, sx + len * 0.75, sy - lift * 0.55, tipX, tipY);
      ctx.bezierCurveTo(sx + len * 0.6, sy - lift * 0.25, sx + len * 0.3, sy + 6, sx + 6, sy + 8);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      // growth rings
      ctx.strokeStyle = isReal ? 'rgba(20, 10, 28, 0.35)' : 'rgba(255, 255, 255, 0.35)';
      ctx.lineWidth = 1.2;
      for (let i = 1; i <= 3; i++) {
        const t = i / 4.2;
        const rx = sx + len * 0.55 * t * 1.6;
        const ry = sy - lift * 0.42 * t * 1.6 + 2;
        ctx.beginPath();
        ctx.moveTo(rx - 3, ry - 5 + t * 2);
        ctx.lineTo(rx + 2, ry + 5 - t * 3);
        ctx.stroke();
      }
    };

    // 1. Far horn and back frill (behind the skull)
    horn(10, -22, 40, 30, true);
    ctx.fillStyle = hide.dark;
    ctx.strokeStyle = ink;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(22, -20);
    for (let i = 0; i < 4; i++) {
      const a = -0.9 + i * 0.55;
      ctx.lineTo(30 + Math.cos(a) * 30, -2 + Math.sin(a) * 30);
      ctx.lineTo(30 + Math.cos(a + 0.28) * 16, -2 + Math.sin(a + 0.28) * 16);
    }
    ctx.lineTo(24, 16);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    // frill membrane veins
    ctx.strokeStyle = isReal ? 'rgba(0, 0, 0, 0.28)' : 'rgba(255, 255, 255, 0.3)';
    ctx.lineWidth = 1;
    for (let i = 0; i < 4; i++) {
      const a = -0.9 + i * 0.55;
      ctx.beginPath();
      ctx.moveTo(28, -2);
      ctx.lineTo(30 + Math.cos(a) * 26, -2 + Math.sin(a) * 26);
      ctx.stroke();
    }

    // 2. Mouth interior (seen when the jaw opens)
    ctx.fillStyle = isFlashing ? '#FFFFFF' : isReal ? '#4A0F1F' : '#1E3A8A';
    ctx.beginPath();
    ctx.moveTo(-44, 6);
    ctx.quadraticCurveTo(-10, 4 + jawOpen * 1.2, 16, 8);
    ctx.lineTo(-40, 12 + jawOpen);
    ctx.closePath();
    ctx.fill();

    // 3. Lower jaw, hinged at the cheek
    ctx.save();
    ctx.translate(16, 9);
    ctx.rotate(-jawOpen * 0.03);
    ctx.translate(-16, -9);
    const jawGrad = ctx.createLinearGradient(0, 4, 0, 24);
    jawGrad.addColorStop(0, hide.base);
    jawGrad.addColorStop(1, hide.belly);
    ctx.fillStyle = jawGrad;
    ctx.strokeStyle = ink;
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(18, 6);
    ctx.bezierCurveTo(14, 20, -6, 22, -28, 17);
    ctx.quadraticCurveTo(-42, 14, -45, 9);
    ctx.lineTo(-38, 8);
    ctx.quadraticCurveTo(-12, 10, 12, 8);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    // underside plates
    ctx.strokeStyle = isReal ? 'rgba(20, 10, 28, 0.3)' : 'rgba(255, 255, 255, 0.35)';
    ctx.lineWidth = 1.1;
    for (let x = -30; x <= 6; x += 7) {
      ctx.beginPath();
      ctx.moveTo(x, 11);
      ctx.quadraticCurveTo(x + 2, 16, x - 1, 19);
      ctx.stroke();
    }
    // lower teeth
    ctx.fillStyle = isFlashing ? '#FFFFFF' : '#F7EEDB';
    ctx.strokeStyle = ink;
    ctx.lineWidth = 0.9;
    for (const [x, h] of [[-40, 6], [-33, 4], [-26, 5], [-18, 3.5], [-10, 3]] as const) {
      ctx.beginPath();
      ctx.moveTo(x - 2.2, 9);
      ctx.lineTo(x, 9 - h);
      ctx.lineTo(x + 2.2, 9);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }
    ctx.restore();

    // Forked tongue (Collar Serpent)
    if (headIdx === 2 && (this.reducedMotion || Math.sin(timeSec * 6.5) > -0.25)) {
      const flick = this.reducedMotion ? 0 : Math.sin(timeSec * 24) * 2.5;
      ctx.strokeStyle = isReal ? '#FF4D79' : '#BAE6FD';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.moveTo(-38, 9);
      ctx.quadraticCurveTo(-50, 10 + flick, -58, 7 + flick);
      ctx.moveTo(-54, 8 + flick);
      ctx.lineTo(-62, 4 + flick);
      ctx.moveTo(-54, 8 + flick);
      ctx.lineTo(-61, 13 + flick);
      ctx.stroke();
    }

    // 4. Upper skull and snout
    const skull = new Path2D();
    skull.moveTo(-50, 3);
    skull.bezierCurveTo(-52, -4, -47, -10, -40, -11);
    skull.bezierCurveTo(-32, -12, -26, -16, -18, -19);
    skull.bezierCurveTo(-12, -28, 2, -31, 14, -28);
    skull.bezierCurveTo(28, -25, 36, -14, 34, -2);
    skull.bezierCurveTo(33, 6, 26, 11, 18, 10);
    skull.quadraticCurveTo(-14, 8, -44, 7);
    skull.quadraticCurveTo(-49, 6, -50, 3);
    skull.closePath();
    const skullGrad = ctx.createLinearGradient(0, -30, 0, 10);
    skullGrad.addColorStop(0, hide.light);
    skullGrad.addColorStop(0.45, hide.base);
    skullGrad.addColorStop(1, hide.dark);
    ctx.fillStyle = skullGrad;
    ctx.fill(skull);

    // scale texture, clipped to the skull
    if (!isFlashing) {
      ctx.save();
      ctx.clip(skull);
      ctx.strokeStyle = isReal ? 'rgba(15, 5, 25, 0.22)' : 'rgba(255, 255, 255, 0.28)';
      ctx.lineWidth = 1;
      for (let row = 0; row < 6; row++) {
        const y = -26 + row * 6;
        for (let x = -46 + (row % 2) * 3.5; x < 36; x += 7) {
          ctx.beginPath();
          ctx.arc(x, y, 3.6, 0.15 * Math.PI, 0.85 * Math.PI);
          ctx.stroke();
        }
      }
      // soft top light
      const sheen = ctx.createRadialGradient(-4, -24, 2, -4, -24, 26);
      sheen.addColorStop(0, isReal ? 'rgba(255, 236, 200, 0.35)' : 'rgba(255, 255, 255, 0.4)');
      sheen.addColorStop(1, 'rgba(255, 255, 255, 0)');
      ctx.fillStyle = sheen;
      ctx.fillRect(-50, -32, 90, 44);
      ctx.restore();
    }
    ctx.strokeStyle = ink;
    ctx.lineWidth = 2.6;
    if (!isReal) ctx.setLineDash([6, 4]);
    ctx.stroke(skull);
    ctx.setLineDash([]);

    // upper teeth along the lip
    ctx.fillStyle = isFlashing ? '#FFFFFF' : '#F7EEDB';
    ctx.strokeStyle = ink;
    ctx.lineWidth = 0.9;
    for (const [x, h] of [[-44, 7], [-37, 4.5], [-30, 6], [-22, 4], [-14, 4.5], [-6, 3]] as const) {
      const y = 7 + (x + 44) * -0.012;
      ctx.beginPath();
      ctx.moveTo(x - 2.4, y);
      ctx.lineTo(x, y + h);
      ctx.lineTo(x + 2.4, y);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }

    // nostril, with an ember wisp on the real head
    ctx.fillStyle = isReal ? '#14060F' : '#1E3A8A';
    ctx.beginPath();
    ctx.ellipse(-43, -5, 3.2, 1.8, -0.5, 0, Math.PI * 2);
    ctx.fill();
    if (isReal && !this.reducedMotion) {
      const p = (timeSec * 1.9 + headIdx) % 1;
      ctx.globalAlpha = (1 - p) * 0.85;
      ctx.fillStyle = '#F6D365';
      ctx.beginPath();
      ctx.arc(-46 - p * 12, -8 - p * 14, 2.8 * (1 - p * 0.4), 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 1;
    }

    // cheek plate
    ctx.fillStyle = hide.dark;
    ctx.strokeStyle = ink;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(10, -4);
    ctx.quadraticCurveTo(22, -10, 30, -2);
    ctx.quadraticCurveTo(24, 8, 12, 6);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // 5. Eye: socket, glowing iris, slit pupil, glint
    const ex = -16;
    const ey = -12;
    const glow = ctx.createRadialGradient(ex, ey, 1, ex, ey, 14);
    glow.addColorStop(0, isReal ? 'rgba(255, 120, 60, 0.6)' : 'rgba(125, 211, 252, 0.6)');
    glow.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(ex, ey, 14, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = isReal ? '#1A0A12' : '#1E3A8A';
    ctx.beginPath();
    ctx.ellipse(ex, ey, 7.5, 5, -0.25, 0, Math.PI * 2);
    ctx.fill();
    const iris = ctx.createRadialGradient(ex - 1, ey - 1, 0.5, ex, ey, 6);
    iris.addColorStop(0, isFlashing ? '#FFFFFF' : isReal ? '#FFF3A3' : '#E0F2FE');
    iris.addColorStop(0.5, isFlashing ? '#FFFFFF' : isReal ? '#FFB020' : '#7DD3FC');
    iris.addColorStop(1, isFlashing ? '#FFFFFF' : isReal ? '#D7263D' : '#2563EB');
    ctx.fillStyle = iris;
    ctx.beginPath();
    ctx.ellipse(ex, ey, 6, 4, -0.25, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#0B0410';
    ctx.beginPath();
    ctx.ellipse(ex + 0.3, ey, 1.2, 3.7, -0.25, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(255, 255, 255, 0.9)';
    ctx.beginPath();
    ctx.arc(ex - 2.2, ey - 1.6, 1.2, 0, Math.PI * 2);
    ctx.fill();
    // heavy brow ridge over the eye (gives the scowl)
    ctx.fillStyle = hide.dark;
    ctx.strokeStyle = ink;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(-27, -13);
    ctx.quadraticCurveTo(-18, -22, -4, -19);
    ctx.quadraticCurveTo(-12, -16, -24, -11);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // 6. Near horn, in front of the skull
    horn(4, -24, 46, 34, false);

    // warm rim light along the top of the head (real only)
    if (isReal && !isFlashing) {
      ctx.strokeStyle = 'rgba(255, 226, 160, 0.6)';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(-40, -10);
      ctx.bezierCurveTo(-30, -13, -24, -16, -18, -19);
      ctx.stroke();
    }

    // 7. Each head's mark, so the player can name it
    ctx.strokeStyle = '#140A1C';
    ctx.lineWidth = 2;
    if (headIdx === 0) {
      // Crown Viper: a gold crown between the horns
      const crown = ctx.createLinearGradient(0, -48, 0, -26);
      crown.addColorStop(0, '#FFF1B0');
      crown.addColorStop(1, '#C98A1E');
      ctx.fillStyle = isFlashing ? '#FFFFFF' : crown;
      ctx.beginPath();
      ctx.moveTo(-10, -27);
      ctx.lineTo(-13, -44);
      ctx.lineTo(-4, -35);
      ctx.lineTo(2, -50);
      ctx.lineTo(8, -35);
      ctx.lineTo(17, -43);
      ctx.lineTo(14, -27);
      ctx.quadraticCurveTo(2, -31, -10, -27);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = isReal ? '#E2335B' : '#7DD3FC';
      ctx.beginPath();
      ctx.arc(2, -33, 2.6, 0, Math.PI * 2);
      ctx.fill();
    } else if (headIdx === 1) {
      // Visor Drake: a glowing rune visor across the brow and a fin on the cheek
      ctx.fillStyle = 'rgba(46, 139, 192, 0.4)';
      ctx.strokeStyle = hide.accent;
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.moveTo(-30, -16);
      ctx.quadraticCurveTo(-14, -26, 6, -22);
      ctx.lineTo(4, -15);
      ctx.quadraticCurveTo(-14, -18, -28, -9);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = hide.accent;
      for (const x of [-20, -10, 0]) {
        ctx.beginPath();
        ctx.arc(x, -18 + (x + 20) * -0.05, 1.5, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.fillStyle = PALETTE.runeContext;
      ctx.strokeStyle = ink;
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.moveTo(22, 2);
      ctx.quadraticCurveTo(40, -6, 46, -2);
      ctx.quadraticCurveTo(38, 6, 44, 14);
      ctx.quadraticCurveTo(30, 12, 20, 10);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    } else {
      // Collar Serpent: a spiked collar ring behind the jaw
      ctx.fillStyle = isFlashing ? '#FFFFFF' : hide.accent;
      ctx.strokeStyle = '#140A1C';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.ellipse(32, 4, 7, 17, 0.15, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = isFlashing ? '#FFFFFF' : '#F3E7C6';
      for (let i = 0; i < 5; i++) {
        const a = -1.3 + i * 0.65;
        const bx = 32 + Math.cos(a) * 7;
        const by = 4 + Math.sin(a) * 17;
        ctx.beginPath();
        ctx.moveTo(bx - 2.5, by - 2);
        ctx.lineTo(bx + 9 + Math.cos(a) * 3, by + Math.sin(a) * 5);
        ctx.lineTo(bx - 1, by + 3);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      }
    }

    ctx.restore();
  }

  private renderCrystalLantern(
    ctx: CanvasRenderingContext2D,
    t: BattleTarget,
    timeSec: number
  ): void {
    const bob = this.reducedMotion ? 0 : Math.sin(timeSec * 3.0) * 3.5;
    const hitWhite = t.flashTimer > 0;

    ctx.save();
    ctx.translate(t.x, t.y);

    // 1. Ornate Carved Stone Pedestal Base (grounded on floor)
    ctx.fillStyle = hitWhite ? '#FFFFFF' : '#7D7260';
    ctx.strokeStyle = '#120B18';
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.moveTo(-24, 34);
    ctx.lineTo(-20, 20);
    ctx.lineTo(20, 20);
    ctx.lineTo(24, 34);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Stone pedestal top bevel highlight
    if (!hitWhite) {
      ctx.fillStyle = '#B8AA92';
      ctx.fillRect(-18, 21, 36, 4);
    }

    // Floating ornate brass-and-emerald lantern body above pedestal
    ctx.translate(0, bob - 2);

    // 2. Radiant Sanctuary Aura
    const pulse = this.reducedMotion ? 1 : 0.92 + 0.1 * Math.sin(timeSec * 4.2);
    const grad = ctx.createRadialGradient(0, -2, 4, 0, -2, 58 * pulse);
    grad.addColorStop(0, 'rgba(255, 245, 196, 0.72)');
    grad.addColorStop(0.5, 'rgba(46, 158, 107, 0.3)');
    grad.addColorStop(1, 'rgba(46, 158, 107, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(0, -2, 58 * pulse, 0, Math.PI * 2);
    ctx.fill();

    // 3. Multi-Faceted Emerald-Gold Crystal Core
    const crystalGrad = ctx.createLinearGradient(-14, -22, 14, 18);
    crystalGrad.addColorStop(0, hitWhite ? '#FFFFFF' : '#D9F99D');
    crystalGrad.addColorStop(0.45, hitWhite ? '#FFFFFF' : '#34D399');
    crystalGrad.addColorStop(1, hitWhite ? '#FFFFFF' : '#059669');
    ctx.fillStyle = crystalGrad;
    ctx.strokeStyle = '#120B18';
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.moveTo(0, -26);
    ctx.lineTo(16, -6);
    ctx.lineTo(12, 16);
    ctx.lineTo(-12, 16);
    ctx.lineTo(-16, -6);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Internal cel-shaded facets & warm golden heart spark
    if (!hitWhite) {
      ctx.fillStyle = 'rgba(255, 255, 255, 0.42)';
      ctx.beginPath();
      ctx.moveTo(0, -24);
      ctx.lineTo(-13, -6);
      ctx.lineTo(0, 2);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = '#FFF5C0';
      ctx.beginPath();
      ctx.arc(0, -3, 6.2 * pulse, 0, Math.PI * 2);
      ctx.fill();
    }

    // 4. Sculpted Brass Cage Ribs, Domed Cap & Spire Finial
    const brassGrad = ctx.createLinearGradient(-18, -36, 18, 18);
    brassGrad.addColorStop(0, '#F6D365');
    brassGrad.addColorStop(0.5, '#C88D2B');
    brassGrad.addColorStop(1, '#7A4E16');
    ctx.fillStyle = hitWhite ? '#FFFFFF' : brassGrad;
    ctx.strokeStyle = '#120B18';
    ctx.lineWidth = 2.2;

    // Brass base collar
    ctx.beginPath();
    ctx.roundRect(-16, 13, 32, 7, 3);
    ctx.fill();
    ctx.stroke();

    // Domed brass roof + spire finial
    ctx.beginPath();
    ctx.moveTo(-18, -22);
    ctx.quadraticCurveTo(0, -36, 18, -22);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(0, -40);
    ctx.lineTo(4, -30);
    ctx.lineTo(-4, -30);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Delicate vertical brass cage ribs framing the crystal
    ctx.strokeStyle = '#E6B94D';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(-12, -21);
    ctx.lineTo(-10, 13);
    ctx.moveTo(12, -21);
    ctx.lineTo(10, 13);
    ctx.stroke();

    // 5. Rising Sanctuary Light Motes
    if (!this.reducedMotion) {
      for (let i = 0; i < 3; i++) {
        const p = (timeSec * 0.65 + i * 0.33) % 1;
        const mx = Math.sin(timeSec * 2.5 + i * 2.2) * 18;
        const my = 12 - p * 48;
        ctx.globalAlpha = (1 - p) * 0.85;
        ctx.fillStyle = i % 2 === 0 ? '#FFF5C0' : '#A8E6C8';
        ctx.beginPath();
        ctx.arc(mx, my, 2.5, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
    }

    ctx.restore();
  }

  private renderTargetReticle(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    pedestalY: number,
    timeSec: number
  ): void {
    const pulse = this.reducedMotion ? 0 : Math.sin(timeSec * 6.5) * 3;
    const r = 46 + pulse;
    const corner = 12;

    const corners: Array<[number, number, number, number]> = [
      [-r, -r, 1, 1],
      [r, -r, -1, 1],
      [r, r, -1, -1],
      [-r, r, 1, -1],
    ];

    ctx.save();
    ctx.lineCap = 'round';
    // Dark ink outer stroke so gold corner brackets pop over any painted backdrop
    ctx.strokeStyle = '#120B18';
    ctx.lineWidth = 6;
    for (const [cx, cy, dx, dy] of corners) {
      ctx.beginPath();
      ctx.moveTo(x + cx + dx * corner, y + cy);
      ctx.lineTo(x + cx, y + cy);
      ctx.lineTo(x + cx, y + cy + dy * corner);
      ctx.stroke();
    }

    ctx.strokeStyle = PALETTE.runeGoal;
    ctx.lineWidth = 3;
    for (const [cx, cy, dx, dy] of corners) {
      ctx.beginPath();
      ctx.moveTo(x + cx + dx * corner, y + cy);
      ctx.lineTo(x + cx, y + cy);
      ctx.lineTo(x + cx, y + cy + dy * corner);
      ctx.stroke();
    }

    // Beveled golden target diamond on the pedestal front
    const dy = pedestalY + 4;
    const dSize = 8 + (this.reducedMotion ? 0 : Math.sin(timeSec * 8) * 1.2);
    ctx.fillStyle = PALETTE.runeGoal;
    ctx.strokeStyle = '#120B18';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(x, dy - dSize);
    ctx.lineTo(x + dSize * 0.85, dy);
    ctx.lineTo(x, dy + dSize);
    ctx.lineTo(x - dSize * 0.85, dy);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Specular diamond glint
    ctx.fillStyle = '#FFF5C0';
    ctx.beginPath();
    ctx.moveTo(x, dy - dSize * 0.6);
    ctx.lineTo(x + dSize * 0.35, dy - dSize * 0.1);
    ctx.lineTo(x, dy + dSize * 0.1);
    ctx.lineTo(x - dSize * 0.35, dy - dSize * 0.1);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  private renderIntentBadge(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    intent: EnemyIntent,
    isFragile: boolean
  ): void {
    const accent = isFragile
      ? PALETTE.runeVerification
      : intent.damage > 0
        ? PALETTE.bossCrimson
        : PALETTE.runeContext;
    this.renderPillTag(ctx, x, y, intent.label, accent);
  }

  private renderPillTag(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    text: string,
    accent: string
  ): void {
    ctx.save();
    ctx.font = '800 12px Inter, system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const w = Math.max(54, ctx.measureText(text).width + 20);
    const h = 23;

    // Dark-ink outer rim + double-beveled obsidian-parchment body
    ctx.fillStyle = 'rgba(20, 15, 14, 0.92)';
    ctx.strokeStyle = '#120B18';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.roundRect(x - w / 2, y - h / 2, w, h, 11.5);
    ctx.stroke();
    ctx.fill();

    ctx.strokeStyle = accent;
    ctx.lineWidth = 2;
    ctx.stroke();

    // Subtle top specular highlight
    ctx.fillStyle = 'rgba(255, 255, 255, 0.12)';
    ctx.beginPath();
    ctx.roundRect(x - w / 2 + 5, y - h / 2 + 2, w - 10, 4, 2);
    ctx.fill();

    ctx.fillStyle = PALETTE.parchment;
    ctx.fillText(text, x, y + 0.5);
    ctx.restore();
  }

  private renderTargetHealthBar(ctx: CanvasRenderingContext2D, t: BattleTarget): void {
    const barW = 96;
    const barH = 11;
    const bx = t.x - barW / 2;
    const by = t.y + 49;
    const pct = Math.max(0, Math.min(1, t.hp / Math.max(1, t.maxHp)));

    ctx.save();
    // Clean nameplate pill with crisp ink outline
    const label = t.name;
    ctx.font = '700 11.5px Inter, system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const pillW = Math.max(barW + 8, ctx.measureText(label).width + 16);
    ctx.fillStyle = 'rgba(18, 14, 12, 0.88)';
    ctx.strokeStyle = 'rgba(223, 213, 188, 0.25)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.roundRect(t.x - pillW / 2, by + 14, pillW, 18, 7);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = PALETTE.parchment;
    ctx.fillText(label, t.x, by + 23.5);

    // Beveled HP Bar outer dark-ink frame + brass trim
    ctx.fillStyle = '#140F0D';
    ctx.strokeStyle = '#120B18';
    ctx.lineWidth = 3.2;
    ctx.beginPath();
    ctx.roundRect(bx, by, barW, barH, 5);
    ctx.stroke();
    ctx.fill();

    ctx.strokeStyle = PALETTE.parchmentBorder;
    ctx.lineWidth = 1.5;
    ctx.stroke();

    // Gradient HP Fill + top specular gloss highlight
    if (pct > 0) {
      const fillW = Math.max(4, (barW - 3) * pct);
      const hpGrad = ctx.createLinearGradient(bx, by, bx, by + barH);
      if (t.isFragile) {
        hpGrad.addColorStop(0, '#5EEAD4');
        hpGrad.addColorStop(1, '#1E8E5A');
      } else if (!t.hasShadow) {
        hpGrad.addColorStop(0, '#7DD3FC');
        hpGrad.addColorStop(1, '#2563EB');
      } else {
        hpGrad.addColorStop(0, '#F87171');
        hpGrad.addColorStop(1, '#B91C1C');
      }
      ctx.fillStyle = hpGrad;
      ctx.beginPath();
      ctx.roundRect(bx + 1.5, by + 1.5, fillW, barH - 3, 3.5);
      ctx.fill();

      // Top gloss bar
      ctx.fillStyle = 'rgba(255, 255, 255, 0.32)';
      ctx.fillRect(bx + 3, by + 2.2, Math.max(0, fillW - 3), 2.5);
    }
    ctx.restore();
  }

  private renderProjectiles(ctx: CanvasRenderingContext2D, timeSec: number): void {
    ctx.save();
    for (const p of this.projectiles) {
      if (p.progress < 0) continue;
      const t = Math.max(0, Math.min(1, p.progress));
      const x = p.fromX + (p.toX - p.fromX) * t;
      const y = p.fromY + (p.toY - p.fromY) * t - Math.sin(t * Math.PI) * p.arcHeight;

      // Tapered glowing comet particle trail behind projectile
      const trailSteps = this.reducedMotion ? 2 : 5;
      for (let i = trailSteps; i >= 1; i--) {
        const tt = Math.max(0, t - i * 0.042);
        const tx = p.fromX + (p.toX - p.fromX) * tt;
        const ty = p.fromY + (p.toY - p.fromY) * tt - Math.sin(tt * Math.PI) * p.arcHeight;
        const frac = 1 - i / (trailSteps + 1);
        ctx.globalAlpha = frac * 0.55;
        ctx.fillStyle = i % 2 === 0 ? p.color : p.secondaryColor;
        ctx.beginPath();
        ctx.arc(tx, ty, p.radius * frac * 0.95, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;

      // Glowing outer aura
      const grad = ctx.createRadialGradient(x, y, 2, x, y, p.radius * 2.2);
      grad.addColorStop(0, '#FFFFFF');
      grad.addColorStop(0.45, p.color);
      grad.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(x, y, p.radius * 2.2, 0, Math.PI * 2);
      ctx.fill();

      // Core orb
      ctx.fillStyle = p.secondaryColor;
      ctx.strokeStyle = PALETTE.void;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(x, y, p.radius * (0.9 + 0.1 * Math.sin(timeSec * 24)), 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
    ctx.restore();
  }

  private renderAmbientMotes(
    ctx: CanvasRenderingContext2D,
    theme: EncounterSpec['theme'],
    timeSec: number
  ): void {
    ctx.save();
    const color =
      theme === 'meadow'
        ? '#FFF2B8'
        : theme === 'dojo'
          ? '#D8F3DC'
          : theme === 'ruins'
            ? '#A5D8F3'
            : '#F8DF9B';
    for (const m of this.motes) {
      const pulse = this.reducedMotion ? 1 : 0.65 + 0.35 * Math.sin(timeSec * 3 + m.phase);
      ctx.globalAlpha = m.alpha * pulse;
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(m.x, m.y, m.size, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  private getFieldScrollText(): string | null {
    if (this.encounterKind === 'z1_tutorial') {
      const stage = TRAINING_STAGES[this.trainingStage] as { fieldScroll?: string } | undefined;
      return stage?.fieldScroll ? stage.fieldScroll.replace(/^Field Scroll:\s*/i, '') : null;
    }
    if (this.isDojoLesson()) {
      const step = this.lessonStep();
      if (
        (step?.kind === 'teach' && (step.helper === 'critic' || step.helper === 'team')) ||
        (step?.kind === 'fight' && HELPER_STAGES[step.stage ?? 0]?.helpers.includes('critic'))
      ) {
        return 'Only the real imp carries a brass bell.';
      }
      return null;
    }
    if (this.encounterKind === 'z4_hydra_boss') {
      return 'Real Hydra heads never boast.';
    }
    return null;
  }

  private fireFieldScrollBeam(): void {
    this.scrollFlashTimer = 1.6;
    this.scrollChecked = true;
    this.effects.spawnBeam(HERO_POS.x + 28, HERO_POS.y - 12, 1110, 91, PALETTE.runeVerification, 'verify', 0.55, 3.2);
    this.effects.spawnCallout(1110, 146, '✓ SCROLL CHECKED', PALETTE.runeVerificationGlow, 1.1);
  }

  private revealHydraTruth(): void {
    for (const t of this.targets) {
      if (t.kind !== 'hydra_head' || t.defeated) continue;
      t.verifiedByCritic = true;
      if (!t.isReal) {
        t.hasShadow = false;
      }
    }
  }

  private renderFieldScroll(ctx: CanvasRenderingContext2D, ruleText: string, timeSec: number): void {
    const x = 960;
    const y = 54;
    const w = 300;
    const h = 74;
    const flashing = this.scrollFlashTimer > 0;
    const pulse = flashing && !this.reducedMotion ? 1 + 0.03 * Math.sin(timeSec * 14) : 1;

    ctx.save();
    ctx.translate(x + w / 2, y + h / 2);
    ctx.scale(pulse, pulse);
    ctx.translate(-(x + w / 2), -(y + h / 2));

    // Parchment card body
    ctx.fillStyle = '#FDF6E3';
    ctx.strokeStyle = this.scrollChecked
      ? PALETTE.runeVerification
      : flashing
        ? PALETTE.runeGoal
        : '#8B5E2A';
    ctx.lineWidth = flashing || this.scrollChecked ? 3.2 : 2.2;
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, 10);
    ctx.fill();
    ctx.stroke();

    // Inner double-rule frame
    ctx.strokeStyle = 'rgba(139, 94, 42, 0.35)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.roundRect(x + 4, y + 4, w - 8, h - 8, 7);
    ctx.stroke();

    // Header
    ctx.font = '800 11px Inter, system-ui, sans-serif';
    ctx.fillStyle = this.scrollChecked ? '#0F5C38' : '#7C4A12';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.fillText(this.scrollChecked ? '📜 FIELD SCROLL · CHECKED ✓' : '📜 FIELD SCROLL', x + 12, y + 9);

    // Body rule text
    ctx.font = '700 13px Georgia, serif';
    ctx.fillStyle = '#24180F';
    const lines = this.wrapCanvasText(ctx, ruleText, w - 24).slice(0, 2);
    lines.forEach((ln, i) => ctx.fillText(ln, x + 12, y + 27 + i * 17));
    ctx.restore();
  }

  private renderResonanceRibbon(ctx: CanvasRenderingContext2D, timeSec: number): void {
    const pulse = this.reducedMotion ? 1 : 0.94 + 0.06 * Math.sin(timeSec * 5.5);
    const label = '⚡ TEAM COMBO READY — 2× POWER FINISHER';
    ctx.save();
    ctx.font = '800 12.5px Inter, system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const w = ctx.measureText(label).width + 34;
    const h = 28;
    const cx = 640;
    const cy = 114;

    ctx.fillStyle = 'rgba(26, 18, 12, 0.92)';
    ctx.strokeStyle = PALETTE.feedbackCrit;
    ctx.lineWidth = 2.4 * pulse;
    ctx.beginPath();
    ctx.roundRect(cx - w / 2, cy - h / 2, w, h, 14);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = PALETTE.runeGoalGlow;
    ctx.fillText(label, cx, cy + 0.5);
    ctx.restore();
  }

  /** The real-world lesson, held on screen until the player moves on; habit phrases in rune colours. */
  private renderVictoryLessonCard(ctx: CanvasRenderingContext2D, timeSec: number): void {
    const spec = ENCOUNTER_SPECS[this.encounterKind];
    const plain = spec.victoryTakeaway.replace(/^At work:\s*/i, '');
    const text = plain.charAt(0).toUpperCase() + plain.slice(1);
    const tags: Array<[RegExp, string]> = [
      [/say what you want|split big jobs into clear roles|give each AI one job/gi, PALETTE.runeGoal],
      [/point (AI )?to the exact[^,.;—]*/gi, PALETTE.runeContext],
      [/say what to avoid|set guardrails|tell AI what NOT to touch or change|tell each AI what it must not touch|shared rules|clear safety rules|protect fragile data|bound/gi, PALETTE.runeConstraints],
      [/ask (it|AI) to (double-)?check[^,.;]*|verify/gi, PALETTE.runeVerification],
    ];
    // colour per character, then lay out word by word
    const colours: string[] = Array.from(text, () => PALETTE.parchment);
    for (const [re, colour] of tags) {
      for (const m of text.matchAll(re)) {
        for (let i = m.index ?? 0; i < (m.index ?? 0) + m[0].length; i++) colours[i] = colour;
      }
    }
    const words: Array<{ w: string; c: string }> = [];
    let pos = 0;
    for (const w of text.split(' ')) {
      words.push({ w, c: colours[pos + Math.floor(w.length / 2)] ?? PALETTE.parchment });
      pos += w.length + 1;
    }

    const w = 760;
    const x = 640 - w / 2;
    ctx.save();
    ctx.font = '700 22px Georgia, serif';
    const lines: Array<Array<{ w: string; c: string }>> = [[]];
    let lineW = 0;
    for (const word of words) {
      const ww = ctx.measureText(word.w + ' ').width;
      if (lineW + ww > w - 70 && lines[lines.length - 1].length) {
        lines.push([]);
        lineW = 0;
      }
      lines[lines.length - 1].push(word);
      lineW += ww;
    }
    const h = 150 + lines.length * 32;
    const y = 360 - h / 2;
    ctx.fillStyle = 'rgba(14, 11, 9, 0.55)';
    ctx.fillRect(0, 0, 1280, 720);
    ctx.fillStyle = 'rgba(24, 18, 14, 0.96)';
    ctx.strokeStyle = PALETTE.runeGoal;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, 18);
    ctx.fill();
    ctx.stroke();

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = PALETTE.feedbackCrit;
    ctx.font = '900 30px Georgia, serif';
    ctx.fillText(this.bannerText || 'VICTORY!', 640, y + 40);
    ctx.fillStyle = 'rgba(250, 243, 224, 0.7)';
    ctx.font = '800 13px Inter, system-ui, sans-serif';
    ctx.fillText('USE IT IN REAL LIFE: WITH ANY AI CHAT, AT WORK OR SCHOOL', 640, y + 76);

    ctx.font = '700 22px Georgia, serif';
    ctx.textAlign = 'left';
    lines.forEach((line, li) => {
      const total = line.reduce((acc, wd) => acc + ctx.measureText(wd.w + ' ').width, 0);
      let cx = 640 - total / 2;
      const cy = y + 112 + li * 32;
      for (const wd of line) {
        ctx.fillStyle = wd.c;
        ctx.fillText(wd.w, cx, cy);
        cx += ctx.measureText(wd.w + ' ').width;
      }
    });

    const pulse = this.reducedMotion ? 1 : 0.7 + 0.3 * Math.sin(timeSec * 4);
    ctx.globalAlpha = pulse;
    ctx.textAlign = 'center';
    ctx.fillStyle = '#F5D68A';
    ctx.font = '700 15px Inter, system-ui, sans-serif';
    ctx.fillText('Click, press E, or say "continue"', 640, y + h - 28);
    ctx.restore();
  }

  private renderCenterBanner(ctx: CanvasRenderingContext2D): void {
    const alpha = Math.min(1, this.bannerTimer * 2.2);
    ctx.save();
    ctx.globalAlpha = alpha;

    const w = Math.max(540, Math.min(760, this.bannerSubtext.length * 8.6 + 96));
    const bx = 640 - w / 2;

    ctx.fillStyle = 'rgba(24, 18, 14, 0.92)';
    ctx.strokeStyle = PALETTE.runeGoal;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.roundRect(bx, 118, w, 78, 16);
    ctx.fill();
    ctx.stroke();

    drawRuneShape(ctx, 'goal', bx + 28, 157, 11, true, true);
    drawRuneShape(ctx, 'goal', bx + w - 28, 157, 11, true, true);

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = PALETTE.parchment;
    ctx.font = '900 23px Georgia, serif';
    ctx.fillText(this.bannerText, 640, 143);

    ctx.fillStyle = PALETTE.runeGoalGlow;
    ctx.font = '700 13px Inter, system-ui, sans-serif';
    ctx.fillText(this.bannerSubtext, 640, 173);
    ctx.restore();
  }
}

export { RUNE_SPECS };
