// Spellweaver — Main 60fps HTML5 2D Canvas GameEngine
// Owns simulation, physics, input, Zone 1 Hook/Tutorial, Zone 2 Summoning Circle,
// Zone 3 Courtyard Waves, Zone 4 Hallucination Hydra, Generous Dynamic Bullet Time,
// Live Rune Lock Juice, Japanese Arcade Splashes, and throttled (~10Hz) HudSnapshot emission.

import {
  HABIT_KEYS,
  IMPACT_MULTIPLIERS,
  MANA_RULES,
  PRESET_FAMILIAR_CONFIGS,
  SLOW_MO_SCALES,
  XP_REWARDS,
} from '../../shared/constants.js';
import { ZONE1_NARRATION_LINES } from '../../shared/narration.js';
import { fetchStuckCoaching } from './stuckCoach';
import { playtest } from './playtest.ts';
import {
  detectDojoFamiliarCoaching,
  isRecommendedExplainRequest,
} from '../../shared/promptEvaluator.js';
import type {
  CastResponse,
  EncounterContext,
  FamiliarEvalResponse,
  FamiliarId,
  FamiliarSwarmConfig,
  HabitKey,
  SpellOutcome,
} from '../../shared/types.ts';
import { BattleArena } from './battleArena.ts';
import { trainingEncounterContext } from '../../shared/trainingGround.js';
import { helperEncounterContext } from '../../shared/helperLessons.js';
import { HallucinationHydra } from './bossHydra.ts';
import { EffectsManager } from './effects.ts';
import { FamiliarSystem } from './familiars.ts';
import { PALETTE, type HabitRuneKey } from './palette.ts';
import { SoundEffects } from './sfx.ts';
import { ScreenTransition } from './transitions.ts';
import {
  drawArchmage,
  drawDojoLauncher,
  drawFamiliar,
  drawFracturedSpark,
  drawHydra,
  drawImp,
  drawProtectionRing,
  drawTrainingDummy,
  drawWizard,
  type WizardRenderState,
} from './sprites.ts';
import type {
  BattleEncounterKind,
  BattleSlotId,
  CaptionMessage,
  CastHistoryEntry,
  ClassroomSettings,
  EnemyEntity,
  GameEngineCallbacks,
  GameMode,
  HabitMasteryStats,
  HazardProjectile,
  HudSnapshot,
  IGameEngine,
  InteractPrompt,
  PlayerElement,
  ProtectionRing,
  TutorialHint,
  VictorySummary,
  ZoneId,
} from './types.ts';
import {
  WORLD_HEIGHT,
  WORLD_WIDTH,
  ZONE_LAYOUTS,
  renderWorld,
  resolveWorldCollisions,
} from './world.ts';

const LEVEL_THRESHOLDS = [
  { level: 1, xp: 0, title: 'Apprentice' },
  { level: 2, xp: 100, title: 'Rune Weaver' },
  { level: 3, xp: 250, title: 'Swarm Keeper' },
  { level: 4, xp: 450, title: 'Grand Promptmancer' },
];

function wrapText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string[] {
  const lines: string[] = [];
  let line = '';
  for (const word of text.split(/\s+/)) {
    const next = line ? `${line} ${word}` : word;
    if (ctx.measureText(next).width > maxWidth && line) {
      lines.push(line);
      line = word;
    } else {
      line = next;
    }
  }
  if (line) lines.push(line);
  return lines;
}

const CONFIRM_RE = /^(yes|yeah|yep|yup|ok|okay|sure|ready|go|let'?s go|let'?s do it|fight|start|begin)\b/i;

type NarrationLine = { habit: HabitKey | null; text: string };
/** The loop the Zone 3 imp pack patrols (an ellipse through the east half of the ruins). */
const ZONE3_PATROL = { cx: 780, cy: 360, rx: 220, ry: 140 };
const ZONE1_NARRATION = ZONE1_NARRATION_LINES as NarrationLine[];

export class GameEngine implements IGameEngine {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private callbacks: GameEngineCallbacks;

  private rafId: number | null = null;
  private lastFrameTs = 0;
  private elapsedTime = 0;
  private hudEmitAccum = 0;

  // Subsystems
  private mode: GameMode = 'exploration';
  private transition = new ScreenTransition();
  private battleArena: BattleArena;
  private completedEncounters = new Set<BattleEncounterKind>();
  private encounterTriggerCooldown = 0;
  private effects = new EffectsManager();
  private sfx = new SoundEffects();
  private familiars: FamiliarSystem;
  private hydra = new HallucinationHydra();

  // Settings & modal state
  private settings: ClassroomSettings = {
    classroomSilentMode: false,
    reducedMotion: false,
    muted: false,
    musicEnabled: true,
    voiceCoachEnabled: true,
    captionsAlwaysOn: true,
    playerElement: 'fire',
    spiritAnimal: 'owl',
  };
  private shrineOpen = false;
  private paused = false;
  private victoryOpen = false;
  private victorySummary: VictorySummary | null = null;
  private sandboxMode = false;

  // Zone & wave progression
  private zoneId: ZoneId = 1;
  private tutorialStep = 7; // Legacy steps (bypassed by the Training Ground): 0: Hook Ring, 1: Strike Spark, 2: Goal+Context, 3: Vague Miscast, 4: Guardrail Imp, 5: Protection Ring, 6: Shadow Check, 7: Done
  private storyIntroSeen = false;
  // Zone 1 four-habit narration (voice + text together), then "walk to the training ground"
  private narrationIndex = -1;
  private narrationTimer = 0;
  private narrationQuiet = 0; // seconds since the wizard stopped talking
  private zone1NarrationDone = false;
  // Zone 2 has no walking: on arrival the next helper lesson starts after this short beat
  // (long enough for the Chapter 2 scroll to open and pause the game first)
  private zone2LessonDelay = -1;
  private narrationLines: NarrationLine[] = ZONE1_NARRATION;
  // Clickable fight-confirm bubble above the wizard (world coords)
  private promptBubbleRect: { x: number; y: number; w: number; h: number } | null = null;
  private sparkShattered = true;
  private holoTwinAlive = false;
  private zone1ArchUnlocked = false;
  private dojoTrained: Record<FamiliarId, boolean> = {
    scout_sprite: false,
    ward_golem: false,
    critic_wisp: false,
  };
  private activeDojoStage: 0 | 1 | 2 | 3 = 0;
  private dojoBubbleTimer = 1.6;
  private dojoHoloRespawnTimer = 0;
  private zone2ArchUnlocked = false;
  private zone3Wave = 0; // 0 = not started, 1 = Wave 1, 2 = Wave 2, 3 = Cleared
  // Zone 3 imps roam the ruins as one pack; bumping into it starts the next trial
  // The last battle cast as counted in the stats, until its lesson verdict (if any) arrives
  private statsCast: { outcome: 'critical' | 'solid' | 'miscast'; historyIndex: number } | null = null;
  private zone3Pack: { x: number; y: number; patrol: number; spin: number } | null = null;
  private zone3ArchUnlocked = false;
  private dummyHitWobble = 0;

  // Player state
  private player: WizardRenderState = {
    x: 250,
    y: 380,
    vx: 0,
    vy: 0,
    facingX: 1,
    facingY: 0,
    arcaneFocus: false,
    activeRune: 'goal',
    invulnTimer: 0,
    wandWobbleTimer: 0,
    hopTimer: 0,
    scarfTrail: [
      { x: 242, y: 382 },
      { x: 234, y: 384 },
    ],
    dizzyTimer: 0,
    focusBudgetPct: 1,
  };
  private hopCooldown = 0;
  private hopDirX = 1;
  private hopDirY = 0;

  // RPG stats
  private resolve = 100;
  private readonly maxResolve = 100;
  private mana = 100;
  private readonly maxMana = MANA_RULES.MAX_MANA;
  private xp = 0;
  private comboStreak = 0;
  private focusBudget = SLOW_MO_SCALES.COMBAT_FOCUS_BUDGET_SEC;
  private focusActivityAge = 99;
  private prevLitHabits = new Set<HabitKey>();
  private timeScale = 1;

  // Entities
  private enemies: EnemyEntity[] = [];
  private hazards: HazardProjectile[] = [];
  private protectionRing: ProtectionRing | null = null;

  // Feedback & telemetry
  private captionSeq = 0;
  private caption: CaptionMessage | null = null;
  private lastCastOutcome: SpellOutcome | null = null;
  private lastMissingHabits: HabitKey[] = [];
  private totalCasts = 0;
  private criticalCasts = 0;
  private solidCasts = 0;
  private miscasts = 0;
  private tamedImps = 0;
  private habitMastery: HabitMasteryStats = this.createEmptyMastery();
  private castHistory: CastHistoryEntry[] = [];
  private completedZones = new Set<ZoneId>();

  // Keyboard & gesture state
  private keys = new Set<string>();
  private boundKeyDown: (e: KeyboardEvent) => void;
  private boundKeyUp: (e: KeyboardEvent) => void;
  private boundPointerDown: () => void;
  private boundCanvasPointerDown: (e: PointerEvent) => void;
  private boundBlur: () => void;

  constructor(canvas: HTMLCanvasElement, callbacks: GameEngineCallbacks) {
    this.canvas = canvas;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Could not initialize 2D Canvas context');
    }
    this.ctx = ctx;
    this.callbacks = callbacks;

    // Ensure logical resolution
    this.canvas.width = WORLD_WIDTH;
    this.canvas.height = WORLD_HEIGHT;

    const z1 = ZONE_LAYOUTS[1];
    this.player.x = z1.spawn.x;
    this.player.y = z1.spawn.y;
    this.familiars = new FamiliarSystem(this.player.x, this.player.y);
    this.battleArena = new BattleArena({
      onCaption: (speaker, text, mood) => {
        const validSpeakers: CaptionMessage['speaker'][] = [
          'Archmage',
          'Scout',
          'Ward',
          'Critic',
          'Grimoire',
        ];
        const mappedSpeaker = validSpeakers.includes(speaker as CaptionMessage['speaker'])
          ? (speaker as CaptionMessage['speaker'])
          : 'Archmage';
        const validTones: CaptionMessage['tone'][] = ['info', 'crit', 'solid', 'miscast', 'swarm'];
        const mappedTone = validTones.includes(mood as CaptionMessage['tone'])
          ? (mood as CaptionMessage['tone'])
          : 'info';
        this.pushCaption(mappedSpeaker, text, mappedTone);
        // Coaching in fights is spoken too (the player's eyes are on the board, not the caption)
        if (mappedSpeaker === 'Archmage' || mappedSpeaker === 'Critic') {
          // Instructions, hints and helper intros finish before the next line starts
          this.sfx.speakHint(text, true, mappedTone === 'info' || mappedTone === 'swarm');
        }
        this.emitHudSnapshot();
      },
      onAudioEvent: (kind) => this.handleBattleAudioEvent(kind),
      onVictory: (kind) => this.handleBattleVictory(kind),
      onAttemptVerdict: (outcome) => this.correctCastStats(outcome),
      onStuck: (payload) => {
        void fetchStuckCoaching(payload, this.zoneId).then((line) => {
          // Let the wizard finish the current sentence first (up to ~6s), then give the deeper hint
          const deliver = (tries: number) => {
            if (!line || this.mode !== 'battle') return;
            if (this.sfx.isVoiceBusy() && tries < 30) {
              window.setTimeout(() => deliver(tries + 1), 200);
              return;
            }
            if (this.battleArena.showDeepCoaching(line, payload.token)) this.emitHudSnapshot();
          };
          deliver(0);
        });
      },
      isVoiceBusy: () => this.sfx.isVoiceBusy(),
      onRewind: (kind) => this.handleBattleRewind(kind),
      onPlayerDamage: (amount) => {
        this.resolve = Math.max(0, this.resolve - amount);
        this.emitHudSnapshot();
      },
      onPlayerManaDelta: (delta) => {
        this.mana = Math.max(0, Math.min(this.maxMana, this.mana + delta));
        this.emitHudSnapshot();
      },
    });

    this.boundKeyDown = this.handleKeyDown.bind(this);
    this.boundKeyUp = this.handleKeyUp.bind(this);
    this.boundPointerDown = () => {
      this.sfx.unlockFromGesture();
      this.sfx.setMusicZone(this.zoneId, this.player.arcaneFocus);
    };
    this.boundCanvasPointerDown = this.handleCanvasPointerDown.bind(this);
    this.boundBlur = () => this.keys.clear();

    this.pushCaption(
      'Archmage',
      'Welcome, apprentice! Use WASD or the arrow keys to walk.',
      'info'
    );
  }

  private createEmptyMastery(): HabitMasteryStats {
    return {
      clear_goal: { count: 0, totalScore: 0, avgScore: 0 },
      context_pointing: { count: 0, totalScore: 0, avgScore: 0 },
      constraints_guardrails: { count: 0, totalScore: 0, avgScore: 0 },
      verification: { count: 0, totalScore: 0, avgScore: 0 },
    };
  }

  start(): void {
    if (this.rafId !== null) return;
    window.addEventListener('keydown', this.boundKeyDown);
    window.addEventListener('keyup', this.boundKeyUp);
    window.addEventListener('pointerdown', this.boundPointerDown);
    this.canvas.addEventListener('pointerdown', this.boundCanvasPointerDown);
    window.addEventListener('blur', this.boundBlur);
    this.lastFrameTs = performance.now();
    this.emitHudSnapshot();
    const tick = (now: number) => {
      const realDt = Math.min(0.05, Math.max(0.001, (now - this.lastFrameTs) / 1000));
      this.lastFrameTs = now;
      this.update(realDt);
      this.render();
      this.rafId = requestAnimationFrame(tick);
    };
    this.rafId = requestAnimationFrame(tick);
  }

  destroy(): void {
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    window.removeEventListener('keydown', this.boundKeyDown);
    window.removeEventListener('keyup', this.boundKeyUp);
    window.removeEventListener('pointerdown', this.boundPointerDown);
    this.canvas.removeEventListener('pointerdown', this.boundCanvasPointerDown);
    window.removeEventListener('blur', this.boundBlur);
    this.sfx.destroy();
  }

  private getAvatarStyle(): {
    playerElement: PlayerElement;
    spiritAnimal: string;
    reducedMotion: boolean;
  } {
    return {
      playerElement: this.settings.playerElement ?? 'fire',
      spiritAnimal: this.settings.spiritAnimal ?? 'owl',
      reducedMotion: this.settings.reducedMotion,
    };
  }

  private handleBattleAudioEvent(
    kind: 'cast' | 'hit' | 'crit' | 'miscast' | 'ring' | 'victory' | 'enemy_hit' | 'swarm'
  ): void {
    switch (kind) {
      case 'cast':
      case 'hit':
        this.sfx.playSolid();
        break;
      case 'crit':
        this.sfx.playCrit();
        break;
      case 'miscast':
        this.sfx.playMiscast();
        break;
      case 'ring':
        this.sfx.playShieldBlock();
        break;
      case 'victory':
        this.sfx.playVictory();
        break;
      case 'enemy_hit':
        this.sfx.playResolveBump();
        break;
      case 'swarm':
        this.sfx.playHelperTrained();
        break;
    }
  }

  public startBattleEncounter(kind: BattleEncounterKind): void {
    if (
      this.transition.active ||
      this.mode === 'battle_transition_in' ||
      this.mode === 'battle_transition_out'
    ) {
      return;
    }

    this.keys.clear();
    this.player.arcaneFocus = false;
    this.prevLitHabits.clear();
    this.mode = 'battle_transition_in';
    this.sfx.unlockFromGesture();
    this.sfx.playShrine();
    this.emitHudSnapshot();

    this.transition.start(
      () => this.enterArena(kind),
      () => {
        this.emitHudSnapshot();
      }
    );
  }

  private enterArena(kind: BattleEncounterKind): void {
    this.mode = 'battle';
    this.enemies = [];
    this.hazards = [];
    this.protectionRing = null;
    this.battleArena.startEncounter(
      kind,
      {
        hp: this.resolve,
        maxHp: this.maxResolve,
        mp: Math.round(this.mana),
        maxMp: this.maxMana,
        avatarStyle: this.getAvatarStyle(),
      },
      this.familiars.config,
      this.familiars.getHudStates()
    );
    this.emitHudSnapshot();
  }

  /** Battle straight into the next battle (the dojo lessons run back to back, no walking). */
  private chainBattleEncounter(kind: BattleEncounterKind, between?: () => void): void {
    if (this.transition.active) return;
    this.keys.clear();
    this.player.arcaneFocus = false;
    this.mode = 'battle_transition_in';
    this.emitHudSnapshot();
    this.transition.start(
      () => {
        this.battleArena.reset();
        between?.();
        this.enterArena(kind);
      },
      () => this.emitHudSnapshot()
    );
  }

  /** Zone 2 has no walking: the next helper lesson simply begins. */
  private startNextDojoLesson(): void {
    if (this.zoneId !== 2 || this.mode !== 'exploration') return;
    const next = this.getNextDojoEncounterKind();
    if (next) this.startBattleEncounter(next);
  }

  public selectBattleSlot(slot: BattleSlotId | null): void {
    this.battleArena.selectSlot(slot);
    this.emitHudSnapshot();
  }

  public triggerStage3TestRun(): void {
    this.battleArena.triggerTestRun(this.familiars.config);
    this.emitHudSnapshot();
  }

  public exitBattleToExploration(onArrived?: () => void): void {
    if (this.mode === 'battle_transition_out') return;
    if (this.mode === 'exploration' && !this.battleArena.isActive()) {
      onArrived?.();
      return;
    }

    this.keys.clear();
    this.player.arcaneFocus = false;
    this.mode = 'battle_transition_out';
    this.emitHudSnapshot();

    this.transition.start(
      () => {
        this.battleArena.reset();
        this.mode = 'exploration';
        this.encounterTriggerCooldown = 2.5;
        this.enemies = [];
        this.hazards = [];
        if (this.zoneId === 2) {
          this.spawnDojoProps();
        }
        this.emitHudSnapshot();
        onArrived?.();
      },
      () => {
        this.emitHudSnapshot();
      }
    );
  }

  private handleBattleVictory(kind: BattleEncounterKind): void {
    this.completedEncounters.add(kind);
    this.resolve = this.maxResolve;
    this.mana = this.maxMana;
    this.sfx.playVictory();

    if (kind === 'z1_tutorial') {
      this.zone1ArchUnlocked = true;
      this.tutorialStep = 7;
      this.sparkShattered = true;
      this.holoTwinAlive = false;
      this.xp += 60;
      this.tamedImps += 1;
      this.exitBattleToExploration(() => {
        this.effects.spawnArcadeSplash(
          'ZONE 1 COMPLETE!',
          'Zone 2 Summoning Circle Unlocked!',
          PALETTE.runeVerification,
          PALETTE.runeGoal
        );
        this.pushCaption(
          'Archmage',
          'You practised all four habits! Step through the glowing East Archway to the Summoning Circle!',
          'crit'
        );
        this.sfx.speakHint('Trial complete! Step east into the Summoning Circle!', true);
        this.fireZoneCompleted(1);
        this.emitHudSnapshot();
      });
      return;
    }

    if (kind === 'z2_dojo_scout' || kind === 'z2_dojo_ward' || kind === 'z2_dojo_critic') {
      const famId: FamiliarId =
        kind === 'z2_dojo_scout'
          ? 'scout_sprite'
          : kind === 'z2_dojo_ward'
            ? 'ward_golem'
            : 'critic_wisp';
      const nextLesson: BattleEncounterKind | null =
        kind === 'z2_dojo_scout' ? 'z2_dojo_ward' : kind === 'z2_dojo_ward' ? 'z2_dojo_critic' : null;
      if (nextLesson && !this.completedEncounters.has(nextLesson)) {
        this.chainBattleEncounter(nextLesson, () => {
          this.trainDojoFamiliar(famId, true);
          this.syncDojoFollowers();
        });
        return;
      }
      // The whole team is taught: on to the Garden Ruins
      this.exitBattleToExploration(() => {
        this.trainDojoFamiliar(famId, true);
        this.syncDojoFollowers();
        this.jumpToZone(3);
        this.emitHudSnapshot();
      });
      return;
    }

    if (kind === 'z3_ring_trial') {
      this.zone3Wave = Math.max(this.zone3Wave, 2);
      this.xp += 45;
      this.tamedImps += 2;
      this.exitBattleToExploration(() => {
        this.player.x = Math.min(this.player.x, 660);
        this.spawnZone3Pack();
        this.effects.spawnArcadeSplash(
          '🛡️ RING TRIAL CLEARED!',
          'Next: catch the new imp pack for the Swarm Trial',
          PALETTE.runeConstraints,
          PALETTE.runeVerification
        );
        this.pushCaption(
          'Archmage',
          'Ring Trial cleared! A new pack is roaming the ruins, and some are fakes. Bump into them for the Swarm Trial.',
          'swarm'
        );
        this.emitHudSnapshot();
      });
      return;
    }

    if (kind === 'z3_swarm_trial') {
      this.zone3Wave = 3;
      this.zone3ArchUnlocked = true;
      this.xp += 60;
      this.tamedImps += 3;
      this.exitBattleToExploration(() => {
        this.enemies = [];
        this.effects.spawnArcadeSplash(
          'COURTYARD CLEARED!!',
          'Zone 4 Boss Gate Unlocked!',
          PALETTE.runeVerification,
          PALETTE.feedbackCrit
        );
        this.pushCaption(
          'Archmage',
          'Swarm Trial mastered! Step through the East Archway to challenge the Hallucination Hydra!',
          'crit'
        );
        this.fireZoneCompleted(3);
        this.emitHudSnapshot();
      });
      return;
    }

    if (kind === 'z4_hydra_boss') {
      this.xp = Math.max(this.xp + 120, 450);
      this.hydra.hp = 0; // the map bar shows the tamed Hydra
      this.exitBattleToExploration(() => {
        this.pushCaption(
          'Archmage',
          'Incredible! The Hydra is tamed and curled up sleeping on its star pillow!',
          'crit'
        );
        this.triggerVictory();
      });
    }
  }

  /**
   * Lessons judge a spell by the lesson's goal, not the general four-habit score: "hit it with
   * fire" is exactly right once the helpers know their jobs. Re-count the last cast to match.
   */
  private correctCastStats(verdict: 'pass' | 'lucky' | 'miss'): void {
    const cast = this.statsCast;
    if (!cast) return;
    this.statsCast = null;
    const should: 'critical' | 'solid' | 'miscast' =
      verdict === 'pass' ? (cast.outcome === 'critical' ? 'critical' : 'solid') : 'miscast';
    if (should === cast.outcome) return;
    const bump = (o: 'critical' | 'solid' | 'miscast', by: number) => {
      if (o === 'critical') this.criticalCasts += by;
      else if (o === 'solid') this.solidCasts += by;
      else this.miscasts += by;
    };
    bump(cast.outcome, -1);
    bump(should, 1);
    const entry = this.castHistory[cast.historyIndex];
    if (entry) entry.outcome = should;
    this.emitHudSnapshot();
  }

  private handleBattleRewind(_kind: BattleEncounterKind): void {
    this.resolve = this.maxResolve;
    this.mana = this.maxMana;
    this.sfx.playShrine();
    this.pushCaption(
      'Archmage',
      'Time Rewind! Your Resolve and Mana are restored — try again with a clearer spell!',
      'info'
    );
    this.emitHudSnapshot();
  }

  private handleCanvasPointerDown(e: PointerEvent): void {
    this.sfx.unlockFromGesture();
    this.sfx.setMusicZone(this.zoneId, this.player.arcaneFocus);
    if (this.shrineOpen || this.paused || this.victoryOpen) return;
    const rect = this.canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    // The canvas is letterboxed (object-fit: contain): map through the drawn area, not the box
    const scale = Math.min(rect.width / WORLD_WIDTH, rect.height / WORLD_HEIGHT);
    const offX = (rect.width - WORLD_WIDTH * scale) / 2;
    const offY = (rect.height - WORLD_HEIGHT * scale) / 2;
    const canvasX = (e.clientX - rect.left - offX) / scale;
    const canvasY = (e.clientY - rect.top - offY) / scale;
    if (canvasX < 0 || canvasY < 0 || canvasX > WORLD_WIDTH || canvasY > WORLD_HEIGHT) return;
    if (this.mode === 'exploration') {
      if (this.isNarrating()) {
        this.advanceNarration();
        return;
      }
      const r = this.promptBubbleRect;
      if (r && canvasX >= r.x && canvasX <= r.x + r.w && canvasY >= r.y && canvasY <= r.y + r.h) {
        this.triggerInteract();
      }
      return;
    }
    if (this.mode !== 'battle') return;
    if (this.battleArena.handleCanvasClick(canvasX, canvasY)) {
      this.emitHudSnapshot();
    }
  }

  setClassroomSettings(settings: Partial<ClassroomSettings>): void {
    this.settings = { ...this.settings, ...settings };
    this.effects.setReducedMotion(this.settings.reducedMotion);
    this.sfx.setMuted(this.settings.muted);
    this.sfx.setMusicEnabled(this.settings.musicEnabled);
    // Keyboard-only (classroom) mode is about the mic and pacing, not sound: music and
    // voice have their own toggles, so it must not silence them behind the player's back.
    this.sfx.setVoiceCoachOptions(this.settings.voiceCoachEnabled, false);
    this.emitHudSnapshot();
  }

  setShrineOpen(open: boolean): void {
    this.shrineOpen = open;
    if (open) {
      this.keys.clear();
      this.sfx.playShrine();
      // Entering Shrine unlocks all 3 Familiars so player can configure them
      this.familiars.unlockAll();
      this.resolve = this.maxResolve;
    }
    this.emitHudSnapshot();
  }

  setPaused(paused: boolean): void {
    this.paused = paused;
    if (paused) this.keys.clear();
    this.emitHudSnapshot();
  }

  notifyFocusActivity(): void {
    this.focusActivityAge = 0;
  }

  playMicReadyCue(): void {
    this.sfx.unlockFromGesture();
    this.sfx.playMicReady();
  }

  cancelVoiceCoach(): void {
    this.sfx.cancelVoiceCoach();
  }

  speakArchmageLine(text: string): void {
    this.sfx.unlockFromGesture();
    this.sfx.speakHint(text, true);
  }

  completeStoryIntro(): void {
    this.storyIntroSeen = true;
    this.sparkShattered = true;
    if (this.zoneId === 1 && !this.zone1NarrationDone && !this.completedEncounters.has('z1_tutorial')) {
      this.startZone1Narration();
    }
    this.emitHudSnapshot();
  }

  private startZone1Narration(): void {
    this.narrationLines = ZONE1_NARRATION;
    this.narrationIndex = -1;
    this.advanceNarration();
  }

  /** Enter / click skips to the next line. */
  advanceNarration(): void {
    this.narrationIndex += 1;
    const raw = this.narrationLines[this.narrationIndex];
    const line = raw && { ...raw, text: this.withPlayerElement(raw.text) };
    if (!line) {
      this.narrationIndex = -1;
      this.zone1NarrationDone = true;
      this.emitHudSnapshot();
      return;
    }
    this.narrationTimer = Math.max(2.4, line.text.length * 0.068 + 1.1);
    this.narrationQuiet = 0;
    this.pushCaption('Archmage', line.text, 'info');
    this.sfx.unlockFromGesture();
    this.sfx.speakHint(line.text, true);
    this.emitHudSnapshot();
  }

  private withPlayerElement(text: string): string {
    const word = { fire: 'fire', thunder: 'lightning', water: 'water', rock: 'rock' }[this.settings.playerElement ?? 'fire'];
    return text.replace(/\bwith fire\b/g, `with ${word}`);
  }

  isNarrating(): boolean {
    return this.narrationIndex >= 0;
  }

  /** "yes" (typed or spoken) while a fight prompt is showing starts the fight. Returns true if consumed. */
  tryConfirmEncounter(text: string): boolean {
    const handled = this.tryConfirmEncounterInner(text);
    if (handled) playtest.log('local-command', { text, note: 'handled in the game, no API call' });
    return handled;
  }

  private tryConfirmEncounterInner(text: string): boolean {
    if (this.mode === 'battle' && this.battleArena.isAwaitingVictoryContinue()) {
      // While the lesson card waits, any spell or "continue" just moves on (no API call)
      return this.battleArena.continueFromVictory();
    }
    if (this.mode !== 'exploration') return false;
    if (this.computeInteractPrompt()?.kind !== 'battle') return false;
    if (!CONFIRM_RE.test(text.trim())) return false;
    return this.tryTriggerNearbyBattleInteract();
  }

  setDraftPrompt(text: string): void {
    this.battleArena.setDraftPrompt(text);
  }

  triggerHookSparkStrike(): void {
    if (this.zoneId !== 1 || this.sparkShattered || this.tutorialStep > 1) return;
    const layout = ZONE_LAYOUTS[1];
    const spark = layout.sparkPos ?? { x: 640, y: 355 };
    this.sparkShattered = true;
    this.sfx.unlockFromGesture();
    this.sfx.playCrit();
    this.effects.spawnCritBurst(spark.x, spark.y, this.player.x, this.player.y - 8);
    this.effects.spawnArcadeSplash(
      '⚡ SPARK SEALED!',
      'The Grimoire Awakens!',
      PALETTE.feedbackCrit,
      PALETTE.runeContext
    );
    this.xp += 25;

    if (!this.storyIntroSeen) {
      this.pushCaption(
        'Archmage',
        'Fractured Spark sealed! Warm up your mic and begin the Apprentice Trial!',
        'crit'
      );
      this.callbacks.onTriggerStoryIntro?.();
    } else {
      this.tutorialStep = 2;
      this.pushCaption(
        'Archmage',
        "Spark sealed! Now cast a frost bolt at the dummy's glowing bullseye!",
        'crit'
      );
    }
    this.emitHudSnapshot();
  }

  setArcaneFocus(active: boolean, activeHabits?: HabitKey[]): void {
    if (active && !this.player.arcaneFocus) {
      this.focusActivityAge = 0;
    }
    this.player.arcaneFocus = active;
    this.sfx.setMusicZone(this.zoneId, active);

    if (!active) {
      this.prevLitHabits.clear();
      this.player.activeRune = 'goal';
    } else if (activeHabits && activeHabits.length > 0) {
      const runeMeta: Record<HabitKey, { idx: 0 | 1 | 2 | 3; label: string; color: string }> = {
        clear_goal: { idx: 0, label: '◆ GOAL!', color: PALETTE.runeGoalGlow },
        context_pointing: { idx: 1, label: '● CONTEXT!', color: PALETTE.runeContextGlow },
        constraints_guardrails: { idx: 2, label: '⬡ RULE!', color: PALETTE.runeConstraintsGlow },
        verification: { idx: 3, label: '▲ CHECK!', color: PALETTE.runeVerificationGlow },
      };

      let stackOffset = 0;
      for (const h of activeHabits) {
        if (!this.prevLitHabits.has(h)) {
          const meta = runeMeta[h];
          this.sfx.playRuneLock(meta.idx);
          this.effects.spawnCallout(
            this.player.x,
            this.player.y - 46 - stackOffset * 18,
            meta.label,
            meta.color,
            0.94
          );
          stackOffset += 1;
        }
      }
      this.prevLitHabits = new Set(activeHabits);
      const last = activeHabits[activeHabits.length - 1];
      this.player.activeRune = this.habitToRune(last);
    }
    this.emitHudSnapshot();
  }

  private habitToRune(habit: HabitKey): HabitRuneKey {
    if (habit === 'context_pointing') return 'context';
    if (habit === 'constraints_guardrails') return 'constraints';
    if (habit === 'verification') return 'verification';
    return 'goal';
  }

  private resolveCastElement(transcript: string): PlayerElement {
    const lower = (transcript || '').toLowerCase();
    if (/\b(fire|flame|blaze|burn|ember|solar|inferno)\b/.test(lower)) return 'fire';
    if (/\b(thunder|lightning|spark|volt|shock|storm|electric)\b/.test(lower)) return 'thunder';
    if (/\b(water|aqua|splash|wave|bubble|frost|ice|freeze|hydro|rain)\b/.test(lower)) return 'water';
    if (/\b(rock|stone|boulder|earth|quake|terra|crystal)\b/.test(lower)) return 'rock';
    return this.settings.playerElement ?? 'fire';
  }

  /**
   * In the dojo, only the helpers met so far follow the wizard: the Scout after the recall,
   * the Ward after the Scout lesson, the Critic after the Ward lesson.
   */
  private syncDojoFollowers(announce = false): void {
    if (this.zoneId !== 2) return;
    const all = this.isAllDojoTrained();
    const follows: Record<FamiliarId, boolean> = {
      // a helper follows you only after you've met and taught it
      scout_sprite: all || this.dojoTrained.scout_sprite,
      ward_golem: all || this.dojoTrained.ward_golem,
      critic_wisp: all || this.dojoTrained.critic_wisp,
    };
    for (const id of ['scout_sprite', 'ward_golem', 'critic_wisp'] as FamiliarId[]) {
      const joining = follows[id] && !this.familiars.isUnlocked(id);
      this.familiars.setUnlocked(id, follows[id]);
      if (follows[id]) this.familiars.trainSingleFamiliar(id); // calm followers, not chaos
      if (joining && announce) {
        const name = id === 'scout_sprite' ? 'Scout' : id === 'ward_golem' ? 'Ward' : 'Critic';
        this.effects.spawnCallout(this.player.x, this.player.y - 60, `${name} follows you now!`, PALETTE.runeGoalGlow, 1.05);
        this.pushCaption('Archmage', `Your ${name} remembers its job and follows you now. ${this.getDojoStagePrompt()}`, 'swarm');
      }
    }
  }

  private syncDojoStage(): void {
    if (!this.dojoTrained.scout_sprite) {
      this.activeDojoStage = 0;
    } else if (!this.dojoTrained.ward_golem) {
      this.activeDojoStage = 1;
    } else if (!this.dojoTrained.critic_wisp) {
      this.activeDojoStage = 2;
    } else {
      this.activeDojoStage = 3;
    }
  }

  private getActiveDojoFamiliarId(): FamiliarId | null {
    if (this.activeDojoStage === 0) return 'scout_sprite';
    if (this.activeDojoStage === 1) return 'ward_golem';
    if (this.activeDojoStage === 2) return 'critic_wisp';
    return null;
  }

  private getDojoStagePrompt(): string {
    if (this.activeDojoStage === 0) return 'Your first helper is on the way. Get ready to meet the Scout!';
    if (this.activeDojoStage === 1) return 'Next up: meet the Ward.';
    if (this.activeDojoStage === 2) return 'Last one: meet the Critic.';
    return 'Your team is ready! On to the Garden Ruins.';
  }


  private isAllDojoTrained(): boolean {
    return (
      this.dojoTrained.scout_sprite &&
      this.dojoTrained.ward_golem &&
      this.dojoTrained.critic_wisp
    );
  }

  private checkDojoAllTrained(announceSplash = true, skipSpeech = false): void {
    if (!this.isAllDojoTrained()) return;
    if (this.zone2ArchUnlocked) return;

    // Ensure Swarm Sync is enabled when all 3 are trained
    if (!this.familiars.config.swarm.sharedBlackboard || !this.familiars.config.swarm.preventDuplicateTargets) {
      const nextCfg = structuredClone(this.familiars.config);
      nextCfg.swarm.sharedBlackboard = true;
      nextCfg.swarm.preventDuplicateTargets = true;
      this.familiars.updateConfig(nextCfg);
    }

    this.zone2ArchUnlocked = true;
    this.activeDojoStage = 3;
    this.xp += 60;
    this.sfx.playShrine();
    if (announceSplash) {
      this.effects.spawnArcadeSplash(
        '⚡ SWARM SYNC READY!',
        'Zone 3 Garden Ruins Unlocked!',
        PALETTE.feedbackCrit,
        PALETTE.runeVerification
      );
    }
    if (!skipSpeech) {
      this.pushCaption(
        'Archmage',
        'All 3 Helpers awakened and synced! Head east through the archway to the Garden Ruins!',
        'swarm'
      );
      this.sfx.speakHint('Swarm Sync ready! Head east to the Garden Ruins!', true);
    }
    this.fireZoneCompleted(2);
  }

  private fireZoneCompleted(zoneId: ZoneId): void {
    if (this.sandboxMode || this.completedZones.has(zoneId)) return;
    this.completedZones.add(zoneId);
    const zoneCasts = this.castHistory.filter((c) => c.zoneId === zoneId);
    this.callbacks.onZoneCompleted?.({
      zoneId,
      zoneName: ZONE_LAYOUTS[zoneId].name,
      casts: zoneCasts.length > 0 ? zoneCasts : [...this.castHistory],
    });
  }

  private activateProtectionRing(element: PlayerElement, hasGuardrails: boolean): void {
    this.protectionRing = {
      x: this.player.x,
      y: this.player.y,
      radius: 64,
      element,
      followsPlayer: hasGuardrails,
      safeForPlayer: hasGuardrails,
      life: 12,
      maxLife: 12,
      singeCooldown: 0,
    };
    if (hasGuardrails) {
      this.sfx.playShieldBlock();
      this.effects.spawnRipple(this.player.x, this.player.y, 76, PALETTE.runeVerification, 0.42, 3);
      this.effects.spawnArcadeSplash(
        '🛡️ SAFE RING!',
        'Moves With You & Blocks Hazards!',
        PALETTE.runeConstraints,
        PALETTE.runeVerification
      );
    } else {
      this.sfx.playMiscast();
      this.effects.spawnRipple(this.player.x, this.player.y, 72, PALETTE.feedbackMiscast, 0.42, 3);
      this.effects.spawnCallout(this.player.x, this.player.y - 44, '⚠️ Ring Pinned! No Guardrail!', PALETTE.feedbackMiscast, 0.95);
    }
  }

  applyDojoRecommended(familiarId?: FamiliarId): void {
    this.sfx.unlockFromGesture();
    this.syncDojoStage();
    const target = familiarId ?? this.getActiveDojoFamiliarId();
    if (!target) {
      const doneLine =
        'All three helpers are already trained and synced! Step east through the archway to face the Courtyard Imps.';
      this.pushCaption('Archmage', doneLine, 'swarm');
      this.sfx.speakHint(doneLine, true);
      this.emitHudSnapshot();
      return;
    }

    const explanations: Record<FamiliarId, string> = {
      scout_sprite:
        "I set Scout to lock onto the nearest Imp's core and ignore butterflies. Giving an AI a clear target and clue stops it from getting distracted.",
      ward_golem:
        'I set Ward to raise a front shield against incoming orbs and save 20% mana. Adding guardrails keeps your AI safe and prevents wasting energy.',
      critic_wisp:
        'I set Critic to check which targets are real and pop fake Decoys before you cast. Asking an AI to verify facts catches illusions before they trick you.',
    };

    const explanation = explanations[target];
    this.trainDojoFamiliar(target, true);
    this.pushCaption('Archmage', explanation, 'swarm');
    this.sfx.speakHint(explanation, true);
    this.emitHudSnapshot();
  }

  private trainDojoFamiliar(id: FamiliarId, silentCoach = false): void {
    const wasAlreadyTrained = this.dojoTrained[id];
    const wasAllTrained = this.isAllDojoTrained();

    this.familiars.trainSingleFamiliar(id);
    this.dojoTrained[id] = true;
    this.syncDojoStage();
    this.sfx.playHelperTrained();

    const splashMap: Record<FamiliarId, { title: string; sub: string; color: string }> = {
      scout_sprite: {
        title: '● SCOUT AWAKENED!',
        sub: 'Marks real targets & weak spots!',
        color: PALETTE.runeContext,
      },
      ward_golem: {
        title: '⬡ WARD AWAKENED!',
        sub: 'Shields incoming orbs & breath!',
        color: PALETTE.runeConstraints,
      },
      critic_wisp: {
        title: '▲ CRITIC AWAKENED!',
        sub: 'Checks what is real & pops Decoys!',
        color: PALETTE.runeVerification,
      },
    };
    const meta = splashMap[id];
    const famRt = this.familiars.runtimes[id];
    this.effects.spawnCritBurst(famRt.x, famRt.y, this.player.x, this.player.y - 8);
    this.effects.spawnArcadeSplash(meta.title, meta.sub, meta.color, PALETTE.runeGoal);

    if (!wasAlreadyTrained) {
      this.xp += 35;
    }

    if (!wasAllTrained && this.isAllDojoTrained()) {
      this.checkDojoAllTrained(true, silentCoach);
    } else if (!silentCoach) {
      const nextId = this.getActiveDojoFamiliarId();
      const nextName =
        nextId === 'scout_sprite'
          ? 'Scout'
          : nextId === 'ward_golem'
            ? 'Ward'
            : nextId === 'critic_wisp'
              ? 'Critic'
              : null;
      const line = nextName
        ? `${meta.sub} Now coach ${nextName} — or click Recommended & Explain!`
        : 'All helpers trained and synced!';
      this.pushCaption(
        id === 'scout_sprite' ? 'Scout' : id === 'ward_golem' ? 'Ward' : 'Critic',
        line,
        'swarm'
      );
    }
  }

  private spawnDojoProps(): void {
    const layout = ZONE_LAYOUTS[2];
    const stations = layout.dojoStations;
    if (!stations) return;

    this.enemies = [];
    this.hazards = [];
    this.dojoBubbleTimer = 1.4;
    this.dojoHoloRespawnTimer = 0;

    // Station 1: Scout Target Dummy (markable, non-lethal dojo prop)
    this.enemies.push({
      id: 'dojo-scout-dummy',
      x: stations.scoutDummy.x,
      y: stations.scoutDummy.y,
      vx: 0,
      vy: 0,
      r: 20,
      hp: 9999,
      maxHp: 9999,
      isMirage: false,
      verified: true,
      weakSpotMarked: false,
      weakSpotTimer: 0,
      hitFlash: 0,
      poofTimer: 0,
      attackCooldown: 999,
      phase: 0,
      calloutTimer: 0,
      isDojoProp: true,
    });

    // Station 3: Critic Shadowless Holo-Imp
    this.spawnDojoHoloImp();
  }

  private spawnDojoHoloImp(): void {
    const stations = ZONE_LAYOUTS[2].dojoStations;
    if (!stations) return;
    this.enemies.push({
      id: `dojo-holo-${Date.now()}`,
      x: stations.criticPedestal.x,
      y: stations.criticPedestal.y - 12,
      vx: 0,
      vy: 0,
      r: 16,
      hp: 1,
      maxHp: 1,
      isMirage: true,
      verified: false,
      weakSpotMarked: false,
      weakSpotTimer: 0,
      hitFlash: 0,
      poofTimer: 0,
      attackCooldown: 999,
      phase: Math.random() * Math.PI * 2,
      callout: 'Totally real!',
      calloutTimer: 2.8,
      isDojoProp: true,
    });
  }

  updateFamiliarConfig(
    config: FamiliarSwarmConfig,
    evalResponse?: FamiliarEvalResponse | null
  ): void {
    this.familiars.updateConfig(config, evalResponse);

    // Applying tuned rules from the Shrine marks qualifying Familiars as trained in Dojo
    const wasAllTrained = this.isAllDojoTrained();
    for (const id of ['scout_sprite', 'ward_golem', 'critic_wisp'] as FamiliarId[]) {
      const score = this.familiars.runtimes[id].evalScore?.overall ?? 0;
      if (score >= 0.7) {
        this.dojoTrained[id] = true;
      }
    }
    this.syncDojoStage();
    if (!wasAllTrained && this.isAllDojoTrained()) {
      this.checkDojoAllTrained(this.zoneId === 2);
    }

    if (evalResponse?.coachTip) {
      this.pushCaption(
        'Grimoire',
        evalResponse.coachTip,
        evalResponse.swarmResonanceReady ? 'swarm' : 'info'
      );
    }
    this.emitHudSnapshot();
  }

  getFamiliarConfig(): FamiliarSwarmConfig {
    return this.familiars.config;
  }

  pingFamiliar(index: 1 | 2 | 3): void {
    const name = this.familiars.pingFamiliar(index, this.effects);
    if (name) {
      this.sfx.playShrine();
      this.pushCaption('Grimoire', `${name} pinged and ready!`, 'info');
      this.emitHudSnapshot();
    }
  }

  /** Top-bar zone jump. Jumping to Zone 2 replays the dojo lessons from the start. */
  jumpToZoneFromMenu(zoneId: ZoneId): void {
    if (zoneId === 2) {
      this.dojoTrained = { scout_sprite: false, ward_golem: false, critic_wisp: false };
      this.zone2ArchUnlocked = false;
      this.battleArena.clearSavedHelperJobs();
      for (const k of ['z2_dojo_scout', 'z2_dojo_ward', 'z2_dojo_critic'] as BattleEncounterKind[]) {
        this.completedEncounters.delete(k);
      }
    }
    this.jumpToZone(zoneId);
  }

  jumpToZone(zoneId: ZoneId): void {
    // A zone's narration never follows the player into another zone
    if (this.narrationIndex >= 0) {
      this.narrationIndex = -1;
      this.sfx.cancelVoiceCoach();
    }
    this.mode = 'exploration';
    this.battleArena.reset();
    this.encounterTriggerCooldown = 1.2;
    playtest.log('zone-enter', { zone: zoneId, from: this.zoneId });
    this.zoneId = zoneId;
    const layout = ZONE_LAYOUTS[zoneId];
    this.player.x = layout.spawn.x;
    this.player.y = layout.spawn.y;
    this.player.vx = 0;
    this.player.vy = 0;
    this.player.scarfTrail = [
      { x: this.player.x - 8, y: this.player.y + 2 },
      { x: this.player.x - 16, y: this.player.y + 4 },
    ];
    this.enemies = [];
    this.hazards = [];
    this.protectionRing = null;
    this.resolve = this.maxResolve;
    this.mana = this.maxMana;
    this.victoryOpen = false;
    this.sfx.setMusicZone(zoneId, this.player.arcaneFocus);

    if (zoneId === 1) {
      // The legacy step tutorial (ring, spark, holo twin) is replaced by the Training Ground
      this.tutorialStep = 7;
      this.sparkShattered = true;
      this.holoTwinAlive = false;
      this.pushCaption(
        'Archmage',
        this.sandboxMode
          ? 'Sandbox Observatory! Practice any spell on the Dummy.'
          : this.completedEncounters.has('z1_tutorial')
            ? 'Welcome back to the Observatory!'
            : 'Walk to the training ground by the dummy when you are ready.',
        'info'
      );
    } else if (zoneId === 2) {
      this.zone1ArchUnlocked = true;
      this.syncDojoStage();
      this.familiars.updateConfig(
        structuredClone(PRESET_FAMILIAR_CONFIGS.chaos_demo) as FamiliarSwarmConfig
      );
      this.syncDojoFollowers();
      this.spawnDojoProps();
      if (!this.isAllDojoTrained()) {
        this.zone2LessonDelay = 0.6;
      } else {
        this.pushCaption('Archmage', 'Summoning Circle: your team is in sync! Head east to the Garden Ruins.', 'swarm');
      }
    } else if (zoneId === 3) {
      this.familiars.unlockAll();
      this.replaceChaosHelpers();
      this.zone1ArchUnlocked = true;
      this.zone2ArchUnlocked = true;
      this.zone3Wave = this.completedEncounters.has('z3_swarm_trial')
        ? 3
        : this.completedEncounters.has('z3_ring_trial')
          ? 2
          : 1;
      this.zone3ArchUnlocked = this.completedEncounters.has('z3_swarm_trial');
      this.spawnZone3Pack();
      this.pushCaption(
        'Archmage',
        this.zone3ArchUnlocked
          ? 'The ruins are safe. Head east through the archway to the Hydra Temple!'
          : this.completedEncounters.has('z3_ring_trial')
            ? 'A new pack of imps is roaming the ruins, and some are fakes. Bump into them to start the Swarm Trial.'
            : 'A pack of imps is roaming the ruins! Bump into them to start the Ring Trial.',
        'info'
      );
    } else if (zoneId === 4) {
      this.familiars.unlockAll();
      this.replaceChaosHelpers();
      this.zone1ArchUnlocked = true;
      this.zone2ArchUnlocked = true;
      this.zone3ArchUnlocked = true;
      this.hydra.reset();
      this.pushCaption(
        'Archmage',
        'Zone 4 Boss: Approach the Hydra altar ahead to enter the final Tactical Battle!',
        'swarm'
      );
      this.sfx.speakHint('The Hydra awaits! Find the real head and let your Swarm chain together!');
    }

    this.familiars.resetPositions(this.player.x, this.player.y);
    this.sfx.playShrine();
    this.emitHudSnapshot();
  }

  /**
   * Zone 2 starts the helpers with a deliberately broken setup. Skipping ahead with the zone
   * tabs would carry it into Zones 3 and 4, where the helpers then misbehave on the map and
   * talk over the Archmage: give them the well-behaved starter setup instead.
   */
  private replaceChaosHelpers(): void {
    if (this.familiars.config.presetId !== 'chaos_demo') return;
    this.familiars.updateConfig(
      structuredClone(PRESET_FAMILIAR_CONFIGS.storybook_starter) as FamiliarSwarmConfig
    );
  }

  resetGame(sandbox = false): void {
    this.mode = 'exploration';
    this.battleArena.reset();
    this.completedEncounters.clear();
    this.encounterTriggerCooldown = 1.0;
    this.sandboxMode = sandbox;
    this.victoryOpen = false;
    this.victorySummary = null;
    this.resolve = this.maxResolve;
    this.mana = this.maxMana;
    this.xp = sandbox ? 450 : 0;
    this.comboStreak = 0;
    this.totalCasts = 0;
    this.criticalCasts = 0;
    this.solidCasts = 0;
    this.miscasts = 0;
    this.tamedImps = 0;
    this.habitMastery = this.createEmptyMastery();
    this.castHistory = [];
    this.completedZones.clear();
    this.protectionRing = null;
    this.lastCastOutcome = null;
    this.lastMissingHabits = [];
    this.storyIntroSeen = sandbox;
    this.sparkShattered = sandbox;
    this.holoTwinAlive = false;
    this.zone1ArchUnlocked = sandbox;
    this.dojoTrained = {
      scout_sprite: sandbox,
      ward_golem: sandbox,
      critic_wisp: sandbox,
    };
    this.syncDojoStage();
    this.zone2ArchUnlocked = sandbox;
    this.zone3Wave = 0;
    this.zone3ArchUnlocked = sandbox;
    this.tutorialStep = 7;
    this.narrationIndex = -1;
    this.zone1NarrationDone = sandbox;
    this.battleArena.resetTraining();
    this.focusBudget = SLOW_MO_SCALES.COMBAT_FOCUS_BUDGET_SEC;
    this.focusActivityAge = 99;
    this.prevLitHabits.clear();
    this.familiars = new FamiliarSystem(ZONE_LAYOUTS[1].spawn.x, ZONE_LAYOUTS[1].spawn.y);
    if (sandbox) {
      this.familiars.unlockAll();
    }
    this.hydra.reset();
    this.jumpToZone(sandbox ? 3 : 1);
  }

  private getNextDojoEncounterKind(): BattleEncounterKind | null {
    if (!this.dojoTrained.scout_sprite) return 'z2_dojo_scout';
    if (!this.dojoTrained.ward_golem) return 'z2_dojo_ward';
    if (!this.dojoTrained.critic_wisp) return 'z2_dojo_critic';
    return null;
  }

  /** Zone 3 trials start when you walk up to one of the imps on the map, not at a map line. */
  private nearZone3Enemy(): boolean {
    const alive = this.enemies.filter((e) => e.hp > 0 && e.poofTimer <= 0);
    if (alive.length === 0) return this.player.x >= 690; // nothing on the map: the old east trigger
    return alive.some((e) => Math.hypot(e.x - this.player.x, e.y - this.player.y) < 120);
  }

  private getNextZone3EncounterKind(): BattleEncounterKind | null {
    if (!this.completedEncounters.has('z3_ring_trial')) return 'z3_ring_trial';
    if (!this.completedEncounters.has('z3_swarm_trial')) return 'z3_swarm_trial';
    return null;
  }

  private tryTriggerNearbyBattleInteract(): boolean {
    if (this.mode !== 'exploration') return false;
    const layout = ZONE_LAYOUTS[this.zoneId];

    if (this.zoneId === 1 && layout.dummyPos && !this.completedEncounters.has('z1_tutorial')) {
      const dist = Math.hypot(this.player.x - layout.dummyPos.x, this.player.y - layout.dummyPos.y);
      if (dist < 135) {
        this.startBattleEncounter('z1_tutorial');
        return true;
      }
    }

    if (this.zoneId === 2 && layout.dojoStations) {
      const nextDojo = this.getNextDojoEncounterKind();
      if (nextDojo) {
        const st = layout.dojoStations;
        const nearScout = Math.hypot(this.player.x - st.scoutDummy.x, this.player.y - st.scoutDummy.y) < 115;
        const nearWard = Math.hypot(this.player.x - st.wardLauncher.x, this.player.y - st.wardLauncher.y) < 115;
        const nearCritic = Math.hypot(this.player.x - st.criticPedestal.x, this.player.y - st.criticPedestal.y) < 115;
        if (nearScout || nearWard || nearCritic) {
          this.startBattleEncounter(nextDojo);
          return true;
        }
      }
    }

    if (this.zoneId === 3) {
      const nextZ3 = this.getNextZone3EncounterKind();
      if (nextZ3 && this.nearZone3Enemy()) {
        this.startBattleEncounter(nextZ3);
        return true;
      }
    }

    if (this.zoneId === 4 && !this.completedEncounters.has('z4_hydra_boss') && this.player.x >= 460) {
      this.startBattleEncounter('z4_hydra_boss');
      return true;
    }

    return false;
  }

  triggerInteract(): void {
    if (this.mode === 'battle') {
      if (this.battleArena.continueFromVictory()) this.emitHudSnapshot();
      return;
    }
    if (this.mode !== 'exploration') return;

    if (this.isNarrating()) {
      this.advanceNarration();
      return;
    }
    const prompt = this.computeInteractPrompt();
    if (!prompt) return;

    if (prompt.kind === 'battle') {
      this.tryTriggerNearbyBattleInteract();
    } else if (prompt.kind === 'pedestal') {
      this.familiars.unlockFamiliar('scout_sprite');
      this.xp += 25;
      this.sfx.playShrine();
      this.effects.spawnConfettiPoof(this.player.x + 25, this.player.y - 15, 14);
      this.effects.spawnCallout(this.player.x, this.player.y - 45, 'Scout Sprite Summoned!', PALETTE.runeContextGlow, 1.05);
      this.emitHudSnapshot();
    } else if (prompt.kind === 'shrine') {
      this.setShrineOpen(true);
      this.callbacks.onOpenShrine?.();
    } else if (prompt.kind === 'archway_next') {
      const next = ZONE_LAYOUTS[this.zoneId].archwayNext;
      if (next) this.jumpToZone(next.targetZone);
    } else if (prompt.kind === 'archway_prev') {
      const prev = ZONE_LAYOUTS[this.zoneId].archwayPrev;
      if (prev) this.jumpToZone(prev.targetZone);
    } else if (prompt.kind === 'archmage') {
      this.pushCaption('Archmage', this.getTutorialHint().instruction || 'Master all 4 AI Clarity Runes!', 'info');
      this.emitHudSnapshot();
    }
  }

  /**
   * Apply evaluated spell cast from /api/cast (Gemini Decisions API or local Simulator)
   */
  applyCastResult(result: CastResponse, transcript: string): void {
    playtest.log('cast-applied', {
      transcript,
      outcome: result.outcome,
      engine: result.engine,
      zone: this.zoneId,
      mode: this.mode,
      encounter: this.mode === 'battle' ? this.battleArena.getHudState().encounterKind : undefined,
    });
    this.player.arcaneFocus = false;
    this.prevLitHabits.clear();
    this.sfx.setMusicZone(this.zoneId, false);
    this.totalCasts += 1;
    this.lastCastOutcome = result.outcome;

    // Record 4-Habit Mastery stats & detect missing habits for Rune pill shake
    const missing: HabitKey[] = [];
    let passedCount = 0;
    const habitProbs: Record<HabitKey, number> = {
      clear_goal: 0,
      context_pointing: 0,
      constraints_guardrails: 0,
      verification: 0,
    };
    for (const key of HABIT_KEYS as HabitKey[]) {
      const score = result.habits[key];
      if (!score) continue;
      habitProbs[key] = score.probability;
      const entry = this.habitMastery[key];
      entry.count += 1;
      entry.totalScore += score.probability;
      entry.avgScore = entry.totalScore / entry.count;
      if (score.passed) {
        passedCount += 1;
      } else {
        missing.push(key);
      }
    }
    this.lastMissingHabits = result.outcome === 'miscast' ? missing : [];

    // Record session cast history for after-zone coaching & Victory badge
    this.castHistory.push({
      zoneId: this.zoneId,
      transcript: transcript.trim(),
      outcome: result.outcome,
      spellSchool: result.spellSchool,
      habits: habitProbs,
      timestamp: Date.now(),
    });

    // Tactical Battle Mode: delegate cast resolution directly to BattleArena
    if (this.mode === 'battle') {
      if (result.outcome === 'critical') {
        this.criticalCasts += 1;
        this.comboStreak += 1;
      } else if (result.outcome === 'solid') {
        this.solidCasts += 1;
        this.comboStreak += 1;
      } else {
        this.miscasts += 1;
        this.comboStreak = 0;
      }
      this.statsCast = { outcome: result.outcome, historyIndex: this.castHistory.length - 1 };
      this.xp += result.xpReward;
      this.battleArena.applyCastResult(transcript, result, this.familiars.config);
      this.emitHudSnapshot();
      return;
    }

    // Ignore casts mid-transition
    if (this.mode !== 'exploration') {
      return;
    }

    // Mana & XP
    this.mana = Math.max(0, Math.min(this.maxMana, this.mana + result.manaDelta));
    this.xp += result.xpReward;

    if (result.wordyDrain) {
      this.effects.spawnCallout(this.player.x, this.player.y - 54, 'Wordy Drain (-8 MP)', PALETTE.feedbackMiscast, 0.85);
    }

    // Trigger familiar boosts/misfires
    this.familiars.applySpellTriggers(result.familiarTriggers, this.effects);

    // Zone 2 Dojo: handle "Recommended & Explain" or direct Familiar coaching
    if (this.zoneId === 2) {
      if (
        isRecommendedExplainRequest(transcript) ||
        /\b(recommend|recommended|explain|suggest|auto)\b/i.test(transcript)
      ) {
        this.applyDojoRecommended();
        return;
      }

      const coaching = detectDojoFamiliarCoaching(transcript);
      const targetFam = (coaching.familiarId as FamiliarId | null) ?? this.getActiveDojoFamiliarId();
      if (coaching.hasCoachingIntent && targetFam) {
        this.comboStreak += 1;
        this.solidCasts += 1;
        this.trainDojoFamiliar(targetFam);
        this.emitHudSnapshot();
        return;
      }
    }

    // Protection Ring Guardrail Spell Mechanic (outside Zone 2 Dojo)
    const isRingSpell =
      this.zoneId !== 2 &&
      (result.spellSchool === 'arcane_ward' ||
        /\b(ring|shield|protect|barrier|bubble|around me|guard me)\b/i.test(transcript));
    if (isRingSpell) {
      const hasGuardrails = Boolean(result.habits.constraints_guardrails?.passed);
      const ringElement = this.resolveCastElement(transcript);
      this.activateProtectionRing(ringElement, hasGuardrails);

      // Zone 1 Step 5: Protection Ring training beat!
      if (this.zoneId === 1 && this.tutorialStep === 5) {
        const layout = ZONE_LAYOUTS[1];
        if (hasGuardrails) {
          this.solidCasts += 1;
          this.comboStreak += 1;
          this.tutorialStep = 6;
          this.holoTwinAlive = true;
          if (layout.holoDummyPos) {
            this.effects.spawnRipple(
              layout.holoDummyPos.x,
              layout.holoDummyPos.y,
              64,
              PALETTE.runeVerification,
              0.45,
              3
            );
          }
          const nextLine =
            "Safe Ring mastered! Now a see-through Decoy appeared — cast with 'check it first' to shatter it!";
          this.pushCaption('Archmage', nextLine, 'crit');
          this.sfx.speakHint(nextLine, true);
        } else {
          this.miscasts += 1;
          const pinnedLine =
            "Aha! Without a guardrail, your ring stayed pinned! Try walking into its rim, then recast with 'moves with me, don't hurt me'!";
          this.pushCaption('Archmage', pinnedLine, 'miscast');
          this.sfx.speakHint(pinnedLine, true);
        }
        this.emitHudSnapshot();
        return;
      }

      if (!hasGuardrails && result.outcome === 'miscast') {
        this.miscasts += 1;
        this.comboStreak = 0;
        const tip =
          "Your ring stayed pinned! Add a guardrail like 'moves with me, don't hurt me' so it follows you safely.";
        this.pushCaption('Archmage', tip, 'miscast');
        this.sfx.speakHint(tip, true);
        this.emitHudSnapshot();
        return;
      }
    }

    // Handle Miscast (< 0.55)
    if (result.outcome === 'miscast') {
      this.miscasts += 1;
      this.comboStreak = 0;
      this.player.wandWobbleTimer = 0.65;
      this.sfx.playMiscast();
      this.effects.spawnMiscastPuff(this.player.x + this.player.facingX * 26, this.player.y - 6);
      this.effects.spawnCallout(this.player.x, this.player.y - 40, 'Miscast! +5 XP', PALETTE.feedbackMiscast, 1.0);

      // Zone 1: if an Imp is alive and player tried attacking it, make the Imp visibly react!
      const aliveZone1Imp =
        this.zoneId === 1 ? this.enemies.find((e) => e.hp > 0 && e.poofTimer <= 0) : undefined;
      if (aliveZone1Imp && /\b(imp|hit|attack|banish|zap)\b/i.test(transcript)) {
        aliveZone1Imp.hitFlash = 0.24;
        aliveZone1Imp.callout = 'Almost! Add a rule!';
        aliveZone1Imp.calloutTimer = 2.4;
        const dx = aliveZone1Imp.x - this.player.x;
        const dy = aliveZone1Imp.y - this.player.y;
        const dist = Math.hypot(dx, dy) || 1;
        const knocked = resolveWorldCollisions(
          aliveZone1Imp.x + (dx / dist) * 18,
          aliveZone1Imp.y + (dy / dist) * 18,
          aliveZone1Imp.r,
          ZONE_LAYOUTS[1]
        );
        aliveZone1Imp.x = knocked.x;
        aliveZone1Imp.y = knocked.y;
        this.effects.spawnMiscastPuff(aliveZone1Imp.x, aliveZone1Imp.y);
        this.effects.spawnRipple(aliveZone1Imp.x, aliveZone1Imp.y, 34, PALETTE.feedbackMiscast, 0.3, 2.2);
      }

      // Spawn goofy Imp (capped at 2 miscast imps; skip in Zone 2 Dojo)
      const currentMiscastImps = this.enemies.filter((e) => e.fromMiscast && e.hp > 0).length;
      if (this.zoneId !== 2 && result.spawnHallucinationImp && currentMiscastImps < 2) {
        const spawnX = Math.min(ZONE_LAYOUTS[this.zoneId].bounds.right - 60, this.player.x + 120);
        const spawnY = this.player.y + (Math.random() - 0.5) * 60;
        this.spawnImp(spawnX, spawnY, false, true, 'Ooh, a butterfly!');
      }

      // Zone 1 Tutorial Step 3 (Vague Miscast Demo) advances to Step 4 (Guardrail Fix)!
      if (this.zoneId === 1 && this.tutorialStep === 3) {
        this.tutorialStep = 4;
        this.pushCaption(
          'Archmage',
          "Haha, too vague! Now banish the Imp with a Guardrail: 'frost only, avoid lanterns, 1 target!'",
          'miscast'
        );
        this.sfx.speakHint('Now banish the Imp with a guardrail, like frost only, avoid lanterns!');
      } else {
        this.pushCaption('Archmage', result.coachTip, 'miscast');
        if (result.coachTip) {
          this.sfx.speakHint(result.coachTip, true);
        }
      }
      this.emitHudSnapshot();
      return;
    }

    // Solid (0.55-0.84) or Critical Clarity (>= 0.85)
    const isCrit = result.outcome === 'critical';
    const castElement = this.resolveCastElement(transcript);
    if (isCrit) {
      this.criticalCasts += 1;
      this.comboStreak += 1;
      this.sfx.playCrit();
    } else {
      this.solidCasts += 1;
      this.comboStreak += 1;
      this.sfx.playSolid();
    }

    // Japanese Arcade Splashes on 4/4 Clarity, Critical Cast, and Combo Milestones
    if (this.zoneId !== 2) {
      if (passedCount === 4) {
        this.effects.spawnArcadeSplash(
          '4/4 FULL CLARITY!!',
          'All 4 AI Runes Locked!',
          PALETTE.feedbackCrit,
          PALETTE.runeVerification
        );
      } else if (isCrit) {
        this.effects.spawnArcadeSplash(
          'CRITICAL CAST!',
          `+${result.xpReward} XP • Mana Refund!`,
          PALETTE.feedbackCrit,
          PALETTE.runeGoal
        );
      } else if (this.comboStreak >= 3 && (this.comboStreak === 3 || this.comboStreak % 2 === 1)) {
        this.effects.spawnArcadeSplash(
          `${this.comboStreak}x CLARITY CHAIN!`,
          'Precision Streak!',
          PALETTE.runeContext,
          PALETTE.feedbackCrit
        );
      }
    }

    const mult = isCrit
      ? this.familiars.blackboard.resonanceActive
        ? IMPACT_MULTIPLIERS.CRITICAL_SWARM_RESONANCE
        : IMPACT_MULTIPLIERS.CRITICAL
      : IMPACT_MULTIPLIERS.SOLID;
    const baseClarityPower = 48 * mult;

    // Resolve spell against current zone target
    if (this.zoneId === 1) {
      this.resolveZone1Spell(isCrit, baseClarityPower, transcript, result, castElement);
    } else if (this.zoneId === 2) {
      this.resolveZone2DojoSpell(isCrit, transcript, result, castElement);
    } else if (this.zoneId === 3) {
      this.resolveZone3CourtyardSpell(isCrit, baseClarityPower, result, castElement);
    } else {
      this.resolveZone4HydraSpell(isCrit, baseClarityPower, transcript, result, castElement);
    }

    this.emitHudSnapshot();
  }

  private resolveZone1Spell(
    isCrit: boolean,
    power: number,
    transcript: string,
    result: CastResponse,
    castElement: PlayerElement
  ): void {
    const layout = ZONE_LAYOUTS[1];

    // Step 6 (Shadow Check): Shatter the Shadowless Decoy!
    if (this.tutorialStep === 6 && this.holoTwinAlive && layout.holoDummyPos) {
      const hasVerify =
        Boolean(result.habits.verification?.passed) ||
        /\b(shadow|real|verify|check|fake|holo|mirage|decoy|illusion)\b/i.test(transcript);

      const hx = layout.holoDummyPos.x;
      const hy = layout.holoDummyPos.y - 16;

      if (hasVerify) {
        this.holoTwinAlive = false;
        this.zone1ArchUnlocked = true;
        this.tutorialStep = 7;
        this.xp += 40;
        this.sfx.playHelperTrained();
        this.effects.spawnElementalCast(castElement, this.player.x, this.player.y - 8, hx, hy, true);
        this.effects.spawnConfettiPoof(hx, hy, 18);
        this.effects.spawnArcadeSplash(
          '▲ DECOY SHATTERED!',
          'Zone 2 Summoning Circle Unlocked!',
          PALETTE.runeVerification,
          PALETTE.runeGoal
        );
        this.pushCaption(
          'Archmage',
          'You practised all four habits! Step through the glowing East Archway to the Summoning Circle!',
          'crit'
        );
        this.sfx.speakHint('Decoy shattered! Step east into the Summoning Circle!', true);
        this.fireZoneCompleted(1);
      } else {
        this.sfx.playMirageSqueak();
        this.effects.spawnConfettiPoof(hx, hy, 6);
        this.effects.spawnCallout(hx, hy - 26, 'Fake? Check It!', PALETTE.feedbackMiscast, 1.0);
        const decoyTip = "That Decoy is see-through! Add 'check if it's real' to shatter it.";
        this.pushCaption('Archmage', decoyTip, 'miscast');
        this.sfx.speakHint(decoyTip, true);
      }
      return;
    }

    // Step 4 (Guardrail Imp): If there's a tutorial Imp alive, target it first!
    const imp = this.enemies.find((e) => e.hp > 0 && e.poofTimer <= 0);
    if (imp) {
      this.hitImpWithSpell(imp, isCrit, power + 30, castElement);
      if (this.tutorialStep === 4) {
        this.tutorialStep = 5;
        const elem = this.settings.playerElement ?? 'fire';
        const ringInvite = `Imp banished! Now cast a ${elem} ring around yourself — add "moves with me, don't hurt me" so it follows you safely!`;
        this.pushCaption('Archmage', ringInvite, 'crit');
        this.sfx.speakHint(ringInvite, true);
      } else {
        this.pushCaption('Archmage', result.coachTip, isCrit ? 'crit' : 'solid');
        if (!isCrit && result.coachTip) {
          this.sfx.speakHint(result.coachTip, true);
        }
      }
      return;
    }

    // Step 2 (Goal + Context) or Sandbox: Hit the Dummy
    if (layout.dummyPos) {
      const dx = layout.dummyPos.x;
      const dy = layout.dummyPos.y - 16;
      this.dummyHitWobble = 1.0;
      this.effects.spawnElementalCast(castElement, this.player.x, this.player.y - 8, dx, dy, isCrit);
      if (isCrit) {
        this.effects.spawnCallout(dx, dy - 38, '✨ Critical Clarity!', PALETTE.feedbackCrit, 1.15);
      } else {
        this.effects.spawnCallout(dx, dy - 34, '✦ Solid Spell!', PALETTE.feedbackSolid, 1.0);
      }

      if (this.tutorialStep === 2) {
        this.tutorialStep = 3;
        this.pushCaption(
          'Archmage',
          "Great aim! Now try a lazy vague spell — just say 'Do something!' to see what happens.",
          'solid'
        );
        this.sfx.speakHint('Nice hit! Now try saying something vague, like do something!');
      } else {
        this.pushCaption('Archmage', result.coachTip, isCrit ? 'crit' : 'solid');
        if (!isCrit && result.coachTip) {
          this.sfx.speakHint(result.coachTip, true);
        }
      }
    }
  }

  private resolveZone2DojoSpell(
    isCrit: boolean,
    transcript: string,
    result: CastResponse,
    castElement: PlayerElement
  ): void {
    const coaching = detectDojoFamiliarCoaching(transcript);
    const activeTarget = this.getActiveDojoFamiliarId();
    const targetFamiliar = (coaching.familiarId as FamiliarId | null) ?? activeTarget ?? null;

    if (targetFamiliar) {
      this.trainDojoFamiliar(targetFamiliar);
      return;
    }

    // All 3 already trained — fire celebratory elemental burst on Dojo Dummy
    const stations = ZONE_LAYOUTS[2].dojoStations;
    const tx = stations?.scoutDummy.x ?? this.player.x + 120;
    const ty = stations?.scoutDummy.y ?? this.player.y;
    this.effects.spawnElementalCast(castElement, this.player.x, this.player.y - 8, tx, ty, isCrit);
    this.pushCaption('Grimoire', result.coachTip, isCrit ? 'crit' : 'solid');
    if (!isCrit && result.coachTip) {
      this.sfx.speakHint(result.coachTip, true);
    }
  }

  private resolveZone3CourtyardSpell(
    isCrit: boolean,
    power: number,
    result: CastResponse,
    castElement: PlayerElement
  ): void {
    const alive = this.enemies.filter((e) => e.hp > 0 && e.poofTimer <= 0);
    if (alive.length === 0) {
      this.effects.spawnElementalCast(
        castElement,
        this.player.x,
        this.player.y - 8,
        this.player.x + this.player.facingX * 140,
        this.player.y + this.player.facingY * 140,
        isCrit
      );
      this.pushCaption('Grimoire', result.coachTip, isCrit ? 'crit' : 'solid');
      if (!isCrit && result.coachTip) {
        this.sfx.speakHint(result.coachTip, true);
      }
      return;
    }

    const hasVerify = result.habits.verification?.passed;

    // Prefer Scout-marked enemy, or verified real enemy if player used verification
    const target =
      alive.find((e) => e.weakSpotMarked && !e.isMirage) ??
      (hasVerify ? alive.find((e) => !e.isMirage) : undefined) ??
      alive.reduce((best, cur) => {
        const dCur = Math.hypot(cur.x - this.player.x, cur.y - this.player.y);
        const dBest = Math.hypot(best.x - this.player.x, best.y - this.player.y);
        return dCur < dBest ? cur : best;
      });

    if (target.isMirage) {
      if (hasVerify) {
        // Verification spell pops Decoy cleanly!
        this.effects.spawnElementalCast(castElement, this.player.x, this.player.y - 8, target.x, target.y, isCrit);
        this.popMirageEnemy(target);
        this.pushCaption('Critic', 'Checked it and poofed the fake Decoy!', 'crit');
      } else {
        this.sfx.playMirageSqueak();
        this.effects.spawnConfettiPoof(target.x, target.y, 6);
        this.effects.spawnCallout(target.x, target.y - 26, 'Squeak! Decoy!', PALETTE.feedbackMiscast, 1.0);
        const decoyTip = 'That Decoy was a fake! Ask your spell or the Critic to check, to pop Decoys.';
        this.pushCaption('Archmage', decoyTip, 'miscast');
        this.sfx.speakHint(decoyTip, true);
      }
      return;
    }

    const weakSpotBonus = target.weakSpotMarked ? 1.35 : 1.0;
    this.hitImpWithSpell(target, isCrit, power * weakSpotBonus, castElement);
    this.pushCaption('Grimoire', result.coachTip, isCrit ? 'crit' : 'solid');
    if (!isCrit && result.coachTip) {
      this.sfx.speakHint(result.coachTip, true);
    }
  }

  private resolveZone4HydraSpell(
    isCrit: boolean,
    power: number,
    transcript: string,
    result: CastResponse,
    castElement: PlayerElement
  ): void {
    const realHead = this.hydra.getRealHead();
    const hasVerify = Boolean(result.habits.verification?.passed);
    const resonanceActive = this.familiars.blackboard.resonanceActive;

    const outcome = this.hydra.applyPlayerCast(
      power,
      transcript,
      hasVerify,
      resonanceActive,
      this.effects,
      this.sfx
    );

    if (!outcome.hitReal) {
      const bounceTip =
        'A Decoy head bounced your spell! Let Critic verify the real Hydra head or include a Verification check.';
      this.pushCaption('Archmage', bounceTip, 'miscast');
      this.sfx.speakHint(bounceTip, true);
      return;
    }

    this.effects.spawnElementalCast(
      castElement,
      this.player.x,
      this.player.y - 8,
      realHead.x,
      realHead.y,
      isCrit || outcome.swarmFinisher
    );
    if (isCrit || outcome.swarmFinisher) {
      this.effects.spawnCallout(
        realHead.x,
        realHead.y - 36,
        outcome.swarmFinisher ? '✨ SWARM FINISHER!' : '✨ Critical Clarity!',
        PALETTE.feedbackCrit,
        1.15
      );
    } else {
      this.effects.spawnCallout(realHead.x, realHead.y - 32, '✦ Solid Spell!', PALETTE.feedbackSolid, 1.0);
    }

    if (outcome.swarmFinisher) {
      this.mana = Math.min(this.maxMana, this.mana + Math.round(this.maxMana * 0.5));
      this.xp += XP_REWARDS.SWARM_FINISHER;
      this.familiars.blackboard.resonanceActive = false;
      this.familiars.blackboard.resonanceTimer = 0;
    }

    if (outcome.tamedNow) {
      this.xp = Math.max(this.xp + 120, 450);
      this.pushCaption(
        'Archmage',
        'Incredible! The Hydra is tamed and curled up sleeping on its star pillow!',
        'crit'
      );
      this.triggerVictory();
    } else {
      this.pushCaption('Grimoire', result.coachTip, isCrit ? 'crit' : 'solid');
      if (!isCrit && result.coachTip) {
        this.sfx.speakHint(result.coachTip, true);
      }
    }
  }

  private hitImpWithSpell(
    imp: EnemyEntity,
    isCrit: boolean,
    power: number,
    castElement: PlayerElement
  ): void {
    imp.hp -= power;
    imp.hitFlash = 0.16;
    this.effects.spawnElementalCast(castElement, this.player.x, this.player.y - 8, imp.x, imp.y, isCrit);
    if (isCrit) {
      this.effects.spawnCallout(imp.x, imp.y - 30, '✨ Critical Clarity!', PALETTE.feedbackCrit, 1.1);
    } else {
      this.effects.spawnCallout(imp.x, imp.y - 26, '✦ Solid Spell!', PALETTE.feedbackSolid, 1.0);
    }
    if (imp.hp <= 0) {
      imp.poofTimer = 0.14;
      this.tamedImps += 1;
    }
  }

  private popMirageEnemy(enemy: EnemyEntity): void {
    enemy.hp = 0;
    enemy.poofTimer = 0.12;
    this.effects.spawnConfettiPoof(enemy.x, enemy.y, 10);
    this.effects.spawnCallout(enemy.x, enemy.y - 26, '✗ Mirage Poofed!', PALETTE.runeVerificationGlow, 0.95);
  }

  private spawnImp(x: number, y: number, isMirage: boolean, fromMiscast = false, callout?: string): void {
    const baseHp = isMirage ? 1 : this.zoneId === 1 && fromMiscast ? 40 : 65;
    this.enemies.push({
      id: `imp-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      x,
      y,
      vx: 0,
      vy: 0,
      r: 16,
      hp: baseHp,
      maxHp: baseHp,
      isMirage,
      verified: false,
      weakSpotMarked: false,
      weakSpotTimer: 0,
      hitFlash: 0,
      poofTimer: 0,
      attackCooldown: 2.0 + Math.random() * 1.5,
      phase: Math.random() * Math.PI * 2,
      callout,
      calloutTimer: callout ? 2.4 : 0,
      fromMiscast,
    });
  }

  /**
   * Zone 3 imps roam the ruins as one pack, circling each other (like the old imp waves).
   * Bumping into the pack starts the next trial: the first pack is the Ring Trial, the second
   * (with see-through decoys) the Swarm Trial.
   */
  private spawnZone3Pack(): void {
    this.enemies = [];
    this.hazards = [];
    const next = this.getNextZone3EncounterKind();
    if (!next) {
      this.zone3Pack = null;
      return;
    }
    // Start on the east side of the patrol loop, away from the player
    this.zone3Pack = { x: ZONE3_PATROL.cx + ZONE3_PATROL.rx, y: ZONE3_PATROL.cy, patrol: 0, spin: 0 };
    const members: Array<{ mirage: boolean; callout?: string }> =
      next === 'z3_ring_trial'
        ? [{ mirage: false, callout: 'Volley ready!' }, { mirage: false }, { mirage: false }, { mirage: false }]
        : [{ mirage: false, callout: 'Guard the lantern!' }, { mirage: false }, { mirage: true, callout: 'Totally real!' }, { mirage: true }];
    members.forEach((m, i) => {
      this.spawnImp(this.zone3Pack!.x, this.zone3Pack!.y, m.mirage, false, m.callout);
      this.enemies[this.enemies.length - 1].packSlot = (i / members.length) * Math.PI * 2;
    });
    this.placeZone3Pack(ZONE_LAYOUTS[3]);
  }

  /** Move the pack along its patrol loop; it gets curious and comes at a player who walks close. */
  private updateZone3Pack(dt: number, layout: (typeof ZONE_LAYOUTS)[ZoneId]): void {
    const pack = this.zone3Pack;
    if (!pack || dt <= 0) return;
    pack.spin += dt * 1.6;
    const toPlayer = Math.hypot(this.player.x - pack.x, this.player.y - pack.y);
    const curious = toPlayer < 240 && this.encounterTriggerCooldown <= 0;
    let tx: number;
    let ty: number;
    let speed: number;
    if (curious) {
      tx = this.player.x;
      ty = this.player.y;
      speed = 80;
    } else {
      pack.patrol += dt * 0.32;
      tx = ZONE3_PATROL.cx + Math.cos(pack.patrol) * ZONE3_PATROL.rx;
      ty = ZONE3_PATROL.cy + Math.sin(pack.patrol) * ZONE3_PATROL.ry;
      speed = 70;
    }
    const d = Math.hypot(tx - pack.x, ty - pack.y);
    if (d > 1) {
      const step = Math.min(d, speed * dt);
      pack.x += ((tx - pack.x) / d) * step;
      pack.y += ((ty - pack.y) / d) * step;
    }
    this.placeZone3Pack(layout);
  }

  private placeZone3Pack(layout: (typeof ZONE_LAYOUTS)[ZoneId]): void {
    const pack = this.zone3Pack;
    if (!pack) return;
    for (const e of this.enemies) {
      if (e.packSlot === undefined || e.poofTimer > 0) continue;
      const a = e.packSlot + pack.spin;
      const r = 46 + Math.sin(pack.spin * 1.3 + e.phase) * 6;
      const res = resolveWorldCollisions(pack.x + Math.cos(a) * r, pack.y + Math.sin(a) * r * 0.8, e.r, layout);
      e.vx = res.x - e.x;
      e.vy = res.y - e.y;
      e.x = res.x;
      e.y = res.y;
    }
  }

  /** Did the player walk into the roaming pack? */
  private touchingZone3Pack(): boolean {
    return this.enemies.some(
      (e) =>
        e.packSlot !== undefined &&
        e.hp > 0 &&
        e.poofTimer <= 0 &&
        Math.hypot(e.x - this.player.x, e.y - this.player.y) < e.r + 22
    );
  }

  private triggerVictory(): void {
    const avgAll =
      (HABIT_KEYS as HabitKey[]).reduce((acc, k) => acc + this.habitMastery[k].avgScore, 0) / 4;
    const rank =
      avgAll >= 0.8
        ? 'Grand Promptmancer (S)'
        : avgAll >= 0.65
          ? 'Master Rune Weaver (A)'
          : 'Rising Swarm Keeper (B)';

    this.victorySummary = {
      rank,
      totalXp: this.xp,
      totalCasts: this.totalCasts,
      criticalCasts: this.criticalCasts,
      solidCasts: this.solidCasts,
      miscasts: this.miscasts,
      tamedImps: this.tamedImps,
      hydraTamed: true,
      habitMastery: structuredClone(this.habitMastery),
      castHistory: structuredClone(this.castHistory),
    };
    this.victoryOpen = true;
    this.callbacks.onVictory?.(this.victorySummary);
    this.emitHudSnapshot();
  }

  private pushCaption(
    speaker: CaptionMessage['speaker'],
    text: string,
    tone: CaptionMessage['tone']
  ): void {
    this.captionSeq += 1;
    this.caption = { id: this.captionSeq, speaker, text, tone };
    playtest.log('caption', { speaker, text, tone, zone: this.zoneId, mode: this.mode });
  }

  private handleKeyDown(e: KeyboardEvent): void {
    this.sfx.unlockFromGesture();
    this.sfx.setMusicZone(this.zoneId, this.player.arcaneFocus);

    const target = e.target as HTMLElement | null;
    const isTyping =
      target &&
      (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable);

    // The victory lesson card waits for E (or Enter), even if the spell box still has focus
    const k = e.key.toLowerCase();
    if (
      this.mode === 'battle' &&
      (k === 'e' || k === 'enter') &&
      this.battleArena.isAwaitingVictoryContinue() &&
      (!isTyping || !String((target as HTMLInputElement).value ?? '').trim())
    ) {
      e.preventDefault();
      if (this.battleArena.continueFromVictory()) this.emitHudSnapshot();
      return;
    }

    if (isTyping) return;

    if (this.mode !== 'exploration') return;

    const key = e.key.toLowerCase();
    this.keys.add(key);

    if (key === 'e' && !this.shrineOpen && !this.paused && !this.victoryOpen) {
      this.triggerInteract();
    } else if (key === 'shift' && !this.shrineOpen && !this.paused && !this.victoryOpen) {
      this.tryArcaneHop();
    } else if ((key === '1' || key === '2' || key === '3') && !this.player.arcaneFocus && !this.shrineOpen) {
      this.pingFamiliar(Number(key) as 1 | 2 | 3);
    }
  }

  private handleKeyUp(e: KeyboardEvent): void {
    this.keys.delete(e.key.toLowerCase());
  }

  private tryArcaneHop(): void {
    if (this.hopCooldown > 0 || this.player.hopTimer > 0) return;
    if (this.zoneId === 2 && !this.isAllDojoTrained()) return; // no walking in the lessons
    this.player.hopTimer = 0.2;
    this.player.invulnTimer = Math.max(this.player.invulnTimer, 0.3);
    this.hopCooldown = 1.8;
    const mag = Math.hypot(this.player.facingX, this.player.facingY) || 1;
    this.hopDirX = this.player.facingX / mag;
    this.hopDirY = this.player.facingY / mag;
    this.sfx.playHop();
    this.effects.spawnHopSparkles(this.player.x, this.player.y);
  }


  private update(realDt: number): void {
    // Always advance screen iris transition on top of everything
    this.transition.update(realDt);
    this.sfx.pumpVoiceQueue();

    if (this.narrationIndex >= 0 && !this.paused) {
      // Move on only once the wizard has finished the line (plus a short beat), so speech is
      // never cut off; the reading-time timer is the floor, and a long cap guards stuck audio.
      this.narrationTimer -= realDt;
      this.narrationQuiet = this.sfx.isVoiceBusy() ? 0 : this.narrationQuiet + realDt;
      if ((this.narrationTimer <= 0 && this.narrationQuiet >= 0.7) || this.narrationTimer <= -12) {
        this.advanceNarration();
      }
    }
    if (this.encounterTriggerCooldown > 0) {
      this.encounterTriggerCooldown = Math.max(0, this.encounterTriggerCooldown - realDt);
    }
    if (this.zone2LessonDelay >= 0 && !this.paused && !this.shrineOpen && !this.transition.active) {
      this.zone2LessonDelay -= realDt;
      if (this.zone2LessonDelay < 0) this.startNextDojoLesson();
    }

    if (playtest.enabled) this.watchPlaytestState();

    // Tactical Battle Mode: run BattleArena only (no exploration kiting, WASD, or focus drain)
    if (this.mode === 'battle') {
      const simActive = !this.paused && !this.shrineOpen && !this.victoryOpen;
      if (simActive) {
        this.elapsedTime += realDt;
        this.battleArena.update(realDt, this.familiars.config);
      }
      this.player.focusBudgetPct = 1;
      this.effects.update(simActive ? realDt : 0, realDt);
      this.hudEmitAccum += realDt;
      if (this.hudEmitAccum >= 0.1) {
        this.hudEmitAccum = 0;
        this.emitHudSnapshot();
      }
      return;
    }

    // Screen transition in/out: freeze exploration movement & focus drain cleanly
    if (this.mode !== 'exploration') {
      this.player.focusBudgetPct = 1;
      this.effects.update(0, realDt);
      this.hudEmitAccum += realDt;
      if (this.hudEmitAccum >= 0.1) {
        this.hudEmitAccum = 0;
        this.emitHudSnapshot();
      }
      return;
    }

    // Hit-stop freeze on Critical Clarity (60ms)
    if (this.effects.hitStopTimer > 0) {
      this.effects.hitStopTimer = Math.max(0, this.effects.hitStopTimer - realDt);
      this.effects.update(0, realDt);
      return;
    }

    // Generous Dynamic Bullet Time (20s combat budget, speech grace pause, 0.35x fallback floor)
    this.focusActivityAge += realDt;
    let targetScale = 1.0;
    if (this.paused || this.shrineOpen || this.victoryOpen) {
      targetScale = SLOW_MO_SCALES.PAUSED;
    } else if (this.player.arcaneFocus) {
      if (this.settings.classroomSilentMode) {
        targetScale = SLOW_MO_SCALES.PAUSED;
      } else if (this.zoneId <= 2) {
        // Safe learning zones (Z1 Observatory & Z2 Summoning Circle) never drain Focus
        targetScale = SLOW_MO_SCALES.TUTORIAL;
      } else if (this.focusBudget > 0) {
        targetScale = SLOW_MO_SCALES.COMBAT;
        if (this.focusActivityAge >= SLOW_MO_SCALES.ACTIVE_SPEECH_GRACE_SEC) {
          this.focusBudget = Math.max(0, this.focusBudget - realDt);
        }
      } else {
        targetScale = SLOW_MO_SCALES.FALLBACK_FLOOR;
      }
    } else {
      this.focusBudget = Math.min(
        SLOW_MO_SCALES.COMBAT_FOCUS_BUDGET_SEC,
        this.focusBudget + realDt * SLOW_MO_SCALES.RECHARGE_PER_SEC
      );
    }
    this.player.focusBudgetPct = this.focusBudget / SLOW_MO_SCALES.COMBAT_FOCUS_BUDGET_SEC;

    // Smooth timeScale lerp
    this.timeScale += (targetScale - this.timeScale) * Math.min(1, realDt * 14);
    const dt = realDt * this.timeScale;
    this.elapsedTime += dt;

    // Timers
    if (this.player.invulnTimer > 0) this.player.invulnTimer = Math.max(0, this.player.invulnTimer - dt);
    if (this.player.wandWobbleTimer > 0) this.player.wandWobbleTimer = Math.max(0, this.player.wandWobbleTimer - realDt);
    if (this.player.dizzyTimer > 0) this.player.dizzyTimer = Math.max(0, this.player.dizzyTimer - dt);
    if (this.hopCooldown > 0) this.hopCooldown = Math.max(0, this.hopCooldown - dt);
    if (this.dummyHitWobble > 0) this.dummyHitWobble = Math.max(0, this.dummyHitWobble - realDt * 1.4);

    // Passive Mana regen (+12/s, paused during Arcane Focus)
    if (!this.player.arcaneFocus && dt > 0) {
      this.mana = Math.min(this.maxMana, this.mana + MANA_RULES.REGEN_PER_SEC * dt);
    }

    // Player 8-way movement (220 px/s) + Arcane Hop burst
    const layout = ZONE_LAYOUTS[this.zoneId];
    if (dt > 0) {
      let ix = 0;
      let iy = 0;
      if (this.keys.has('w') || this.keys.has('arrowup')) iy -= 1;
      if (this.keys.has('s') || this.keys.has('arrowdown')) iy += 1;
      if (this.keys.has('a') || this.keys.has('arrowleft')) ix -= 1;
      if (this.keys.has('d') || this.keys.has('arrowright')) ix += 1;
      // Zone 2 has no walking: the helper lessons run back to back
      if (this.zoneId === 2 && !this.isAllDojoTrained()) {
        ix = 0;
        iy = 0;
      }

      if (this.player.hopTimer > 0) {
        this.player.hopTimer = Math.max(0, this.player.hopTimer - dt);
        this.player.vx = this.hopDirX * 550; // ~110px over 0.2s
        this.player.vy = this.hopDirY * 550;
        if (Math.random() < 0.6) {
          this.effects.spawnHopSparkles(this.player.x, this.player.y + 8);
        }
      } else if (ix !== 0 || iy !== 0) {
        const mag = Math.hypot(ix, iy);
        const nx = ix / mag;
        const ny = iy / mag;
        this.player.facingX = nx;
        this.player.facingY = ny;
        this.player.vx += (nx * 220 - this.player.vx) * Math.min(1, dt * 16);
        this.player.vy += (ny * 220 - this.player.vy) * Math.min(1, dt * 16);
      } else {
        this.player.vx *= Math.pow(0.001, dt);
        this.player.vy *= Math.pow(0.001, dt);
      }

      const resolved = resolveWorldCollisions(
        this.player.x + this.player.vx * dt,
        this.player.y + this.player.vy * dt,
        18,
        layout
      );
      this.player.x = resolved.x;
      this.player.y = resolved.y;

      // Update trailing scarf
      const s0 = this.player.scarfTrail[0];
      const s1 = this.player.scarfTrail[1];
      s0.x += (this.player.x - this.player.facingX * 10 - s0.x) * Math.min(1, dt * 12);
      s0.y += (this.player.y + 4 - this.player.facingY * 6 - s0.y) * Math.min(1, dt * 12);
      s1.x += (s0.x - this.player.facingX * 8 - s1.x) * Math.min(1, dt * 10);
      s1.y += (s0.y + 2 - this.player.facingY * 5 - s1.y) * Math.min(1, dt * 10);
    }

    // Fights never start on proximity (a confirm bubble appears instead, see computeInteractPrompt),
    // except Zone 3: bumping into the roaming imp pack starts the next trial
    if (this.zoneId === 3 && this.encounterTriggerCooldown <= 0 && this.touchingZone3Pack()) {
      const nextZ3 = this.getNextZone3EncounterKind();
      if (nextZ3) {
        playtest.log('pack-bump', { encounter: nextZ3 });
        this.startBattleEncounter(nextZ3);
        return;
      }
    }

    // Zone 1 Tutorial Step 0: Stepping into the glowing Astral Ring
    if (this.zoneId === 1 && this.tutorialStep === 0 && layout.tutorialCircle) {
      const dist = Math.hypot(
        this.player.x - layout.tutorialCircle.x,
        this.player.y - layout.tutorialCircle.y
      );
      if (dist <= layout.tutorialCircle.r) {
        this.tutorialStep = 1;
        this.sfx.playShrine();
        this.effects.spawnRipple(layout.tutorialCircle.x, layout.tutorialCircle.y, 70, PALETTE.runeGoal, 0.45, 3);
        this.pushCaption(
          'Archmage',
          'A Fractured Spark is pulsing ahead! Press [E] (or click Strike Spark) to seal it!',
          'info'
        );
        this.sfx.speakHint('Press E to seal the Fractured Spark!');
        this.emitHudSnapshot();
      }
    }

    // Zone 2 Summoning Circle: Clockwork Bubble Launcher & Holo-Imp respawn
    if (this.zoneId === 2 && dt > 0 && layout.dojoStations) {
      this.dojoBubbleTimer -= dt;
      if (this.dojoBubbleTimer <= 0) {
        this.dojoBubbleTimer = 2.2;
        const launcher = layout.dojoStations.wardLauncher;
        const angle = Math.atan2(this.player.y - launcher.y, this.player.x - launcher.x);
        this.hazards.push({
          id: `dojo-bubble-${Date.now()}-${Math.random()}`,
          x: launcher.x,
          y: launcher.y,
          vx: Math.cos(angle) * 120,
          vy: Math.sin(angle) * 120,
          r: 11,
          color: PALETTE.runeConstraintsGlow,
          kind: 'dojo_bubble',
          life: 4.5,
          harmless: true,
        });
      }

      const hasHoloImp = this.enemies.some((e) => e.isDojoProp && e.isMirage && e.hp > 0);
      if (!hasHoloImp) {
        if (this.dojoHoloRespawnTimer <= 0) {
          this.dojoHoloRespawnTimer = 3.5;
        } else {
          this.dojoHoloRespawnTimer -= dt;
          if (this.dojoHoloRespawnTimer <= 0) {
            this.spawnDojoHoloImp();
          }
        }
      }
    }

    // Update Familiars
    if (dt > 0) {
      this.familiars.update({
        dt,
        time: this.elapsedTime,
        playerX: this.player.x,
        playerY: this.player.y,
        mana: this.mana,
        maxMana: this.maxMana,
        spendMana: (amt) => {
          if (this.mana < amt) return false;
          this.mana -= amt;
          return true;
        },
        refundMana: (amt) => {
          this.mana = Math.min(this.maxMana, this.mana + amt);
        },
        enemies: this.zoneId === 3 ? [] : this.enemies,
        hazards: this.hazards,
        effects: this.effects,
        sfx: this.sfx,
        onCoachCaption: (speaker, text, tone) => this.pushCaption(speaker, text, tone),
        onMiragePopped: (enemy) => this.popMirageEnemy(enemy),
        isDojo: this.zoneId === 2,
      });
    }

    // Update Enemies (Imps & Mirage Decoys) + Protection Ring
    if (dt > 0) {
      this.updateProtectionRing(dt, layout);
      this.updateEnemies(dt, layout);
      this.updateHazards(dt, layout);
    }

    // Update Zone 4 Hallucination Hydra (only in exploration if boss already tamed; otherwise battleArena runs combat)
    if (this.zoneId === 4 && dt > 0 && this.completedEncounters.has('z4_hydra_boss')) {
      this.hydra.update({
        dt,
        time: this.elapsedTime,
        playerX: this.player.x,
        playerY: this.player.y,
        familiars: this.familiars,
        hazards: this.hazards,
        effects: this.effects,
        sfx: this.sfx,
        onCoachCaption: (speaker, text, tone) => this.pushCaption(speaker, text, tone),
        onPlayerPushedByBreath: () => {
          this.player.x = Math.max(layout.bounds.left + 24, this.player.x - 55);
          this.player.dizzyTimer = 1.5;
          // Do NOT cancel arcaneFocus on Hydra breath pushback!
          this.sfx.playMiscast();
        },
      });
    }

    // Update Effects
    this.effects.update(dt, realDt);

    // Throttled ~10Hz HUD Snapshot emission
    this.hudEmitAccum += realDt;
    if (this.hudEmitAccum >= 0.1) {
      this.hudEmitAccum = 0;
      this.emitHudSnapshot();
    }
  }

  private updateProtectionRing(dt: number, layout: (typeof ZONE_LAYOUTS)[ZoneId]): void {
    const ring = this.protectionRing;
    if (!ring) return;

    ring.life -= dt;
    if (ring.singeCooldown > 0) {
      ring.singeCooldown = Math.max(0, ring.singeCooldown - dt);
    }
    if (ring.life <= 0) {
      this.protectionRing = null;
      return;
    }

    if (ring.followsPlayer) {
      ring.x += (this.player.x - ring.x) * Math.min(1, dt * 14);
      ring.y += (this.player.y - ring.y) * Math.min(1, dt * 14);
    }

    if (ring.safeForPlayer) {
      // Block incoming enemy projectiles
      for (let i = this.hazards.length - 1; i >= 0; i--) {
        const h = this.hazards[i];
        if (h.bounced) continue;
        const d = Math.hypot(h.x - ring.x, h.y - ring.y);
        if (d <= ring.radius + h.r) {
          this.sfx.playShieldBlock();
          this.effects.spawnRipple(h.x, h.y, 28, PALETTE.runeVerificationGlow, 0.28, 2.4);
          this.hazards.splice(i, 1);
        }
      }

      // Push Imps smoothly back outside the protective ring
      for (const e of this.enemies) {
        if (e.isDojoProp || e.hp <= 0 || e.poofTimer > 0) continue;
        const dx = e.x - ring.x;
        const dy = e.y - ring.y;
        const d = Math.hypot(dx, dy) || 1;
        const minDist = ring.radius + e.r + 6;
        if (d < minDist) {
          const pushX = ring.x + (dx / d) * minDist;
          const pushY = ring.y + (dy / d) * minDist;
          const clamped = resolveWorldCollisions(pushX, pushY, e.r, layout);
          e.x = clamped.x;
          e.y = clamped.y;
        }
      }
    } else if (ring.singeCooldown <= 0) {
      // Stationary unguarded ring: walking onto its rim triggers a funny, harmless singe-hop bounce!
      const dx = this.player.x - ring.x;
      const dy = this.player.y - ring.y;
      const d = Math.hypot(dx, dy);
      if (Math.abs(d - ring.radius) < 16) {
        ring.singeCooldown = 1.15;
        const nx = d > 1 ? dx / d : 1;
        const ny = d > 1 ? dy / d : 0;
        // Bounce gently back toward center if crossing outward, or outward if crossing inward
        const sign = d < ring.radius ? -1 : 1;
        const nudged = resolveWorldCollisions(
          this.player.x + nx * sign * 24,
          this.player.y + ny * sign * 24,
          18,
          layout
        );
        this.player.x = nudged.x;
        this.player.y = nudged.y;
        this.sfx.playMiscast();
        this.effects.spawnRingSingeBounce(this.player.x, this.player.y, ring.element);
      }
    }
  }

  private updateEnemies(dt: number, layout: (typeof ZONE_LAYOUTS)[ZoneId]): void {
    if (this.zoneId === 3) this.updateZone3Pack(dt, layout);
    for (let i = this.enemies.length - 1; i >= 0; i--) {
      const e = this.enemies[i];
      if (e.hitFlash > 0) e.hitFlash = Math.max(0, e.hitFlash - dt);
      if (e.calloutTimer > 0) {
        e.calloutTimer = Math.max(0, e.calloutTimer - dt);
        if (e.calloutTimer === 0) e.callout = undefined;
      }
      if (e.weakSpotTimer > 0) {
        e.weakSpotTimer = Math.max(0, e.weakSpotTimer - dt);
        if (e.weakSpotTimer === 0) e.weakSpotMarked = false;
      }

      // Non-violent inflate & star-confetti poof when clarified!
      if (e.poofTimer > 0) {
        e.poofTimer -= dt;
        if (e.poofTimer <= 0) {
          this.effects.spawnConfettiPoof(e.x, e.y, 12);
          if (!e.isMirage) {
            this.effects.spawnCallout(e.x, e.y - 20, 'Clarified!', PALETTE.runeVerificationGlow, 0.95);
          }
          this.enemies.splice(i, 1);
        }
        continue;
      }

      // Gentle kiting chase (harmless goofy wander if spawned in Zone 1 tutorial)
      const dx = this.player.x - e.x;
      const dy = this.player.y - e.y;
      const dist = Math.hypot(dx, dy) || 1;

      if (e.isDojoProp || e.packSlot !== undefined) {
        // Stationary Dojo targets stay at their pedestals; Zone 3 pack imps move with the pack
        continue;
      }

      if (this.zoneId === 1) {
        // Goofy butterfly-chasing loop in Zone 1
        e.x += Math.cos(this.elapsedTime * 2.2 + e.phase) * 45 * dt;
        e.y += Math.sin(this.elapsedTime * 3.1 + e.phase) * 35 * dt;
      } else {
        const desiredDist = e.isMirage ? 150 : 175;
        const speed = e.isMirage ? 68 : 62;
        if (dist > desiredDist) {
          e.vx = (dx / dist) * speed;
          e.vy = (dy / dist) * speed;
        } else {
          // Orbit playfully
          e.vx = (-dy / dist) * speed * 0.65;
          e.vy = (dx / dist) * speed * 0.65;
        }
        const res = resolveWorldCollisions(e.x + e.vx * dt, e.y + e.vy * dt, e.r, layout);
        e.x = res.x;
        e.y = res.y;

        // Real imps lob slow telegraphed purple mud-bubbles
        if (!e.isMirage) {
          e.attackCooldown -= dt;
          if (e.attackCooldown <= 0) {
            e.attackCooldown = 3.2 + Math.random() * 1.4;
            const angle = Math.atan2(dy, dx);
            this.hazards.push({
              id: `mud-${Date.now()}-${Math.random()}`,
              x: e.x,
              y: e.y,
              vx: Math.cos(angle) * 135,
              vy: Math.sin(angle) * 135,
              r: 10,
              color: PALETTE.feedbackMiscast,
              kind: 'mud_bubble',
              life: 4.2,
            });
          }
        }
      }
    }

  }

  private updateHazards(dt: number, layout: (typeof ZONE_LAYOUTS)[ZoneId]): void {
    for (let i = this.hazards.length - 1; i >= 0; i--) {
      const h = this.hazards[i];
      h.life -= dt;
      h.x += h.vx * dt;
      h.y += h.vy * dt;

      if (
        h.life <= 0 ||
        h.x < layout.bounds.left ||
        h.x > layout.bounds.right ||
        h.y < layout.bounds.top ||
        h.y > layout.bounds.bottom
      ) {
        this.hazards.splice(i, 1);
        continue;
      }

      // Pillar collision (cover!)
      let hitPillar = false;
      for (const p of layout.pillars) {
        if (Math.hypot(h.x - p.x, h.y - p.y) < h.r + p.r) {
          this.effects.spawnRipple(h.x, h.y, 24, h.color, 0.25, 2);
          hitPillar = true;
          break;
        }
      }
      if (hitPillar) {
        this.hazards.splice(i, 1);
        continue;
      }

      // Safe Shrine aura in Zone 2 protects player
      if (
        layout.shrinePos &&
        Math.hypot(this.player.x - layout.shrinePos.x, this.player.y - layout.shrinePos.y) <
          layout.shrinePos.r + 12
      ) {
        continue;
      }

      // Player hit check (gentle coral-rose ring, never harsh red screen flash)
      if (this.player.invulnTimer <= 0 && Math.hypot(h.x - this.player.x, h.y - this.player.y) < h.r + 16) {
        this.hazards.splice(i, 1);

        // Zone 2 Dojo test bubbles are completely harmless — never reduce Resolve Hearts!
        if (h.kind === 'dojo_bubble' || h.harmless) {
          this.effects.spawnRipple(this.player.x, this.player.y, 32, PALETTE.runeConstraintsGlow, 0.3, 2);
          this.effects.spawnCallout(this.player.x, this.player.y - 34, 'Harmless Bubble!', PALETTE.runeConstraintsGlow, 0.85);
          continue;
        }

        this.resolve = Math.max(0, this.resolve - 20);
        this.player.invulnTimer = 1.2;
        this.sfx.playResolveBump();
        this.effects.spawnRipple(this.player.x, this.player.y, 44, PALETTE.meterResolve, 0.36, 3);
        this.effects.spawnCallout(this.player.x, this.player.y - 34, '-20 Resolve', PALETTE.meterResolve, 0.95);

        // Friendly Time Rewind at 0 Resolve (never harsh Game Over!)
        if (this.resolve <= 0) {
          this.resolve = this.maxResolve;
          this.mana = this.maxMana;
          this.hazards = [];
          this.sfx.playShrine();
          this.effects.spawnRipple(this.player.x, this.player.y, 95, PALETTE.runeGoal, 0.55, 3);
          this.effects.spawnCallout(this.player.x, this.player.y - 48, 'Time Rewind! Full Resolve!', PALETTE.runeGoalGlow, 1.1);
          this.pushCaption(
            'Archmage',
            'Time Rewind! Your Resolve is restored — use Shift to Hop or let Ward Golem shield you!',
            'info'
          );
        }
        this.emitHudSnapshot();
      }
    }
  }

  private render(): void {
    const ctx = this.ctx;

    // Tactical Battle Screen (also keep rendering during fade-out until midpoint reset)
    if (
      this.mode === 'battle' ||
      (this.mode === 'battle_transition_out' && this.battleArena.isActive())
    ) {
      this.battleArena.render(
        ctx,
        WORLD_WIDTH,
        WORLD_HEIGHT,
        this.elapsedTime,
        this.getAvatarStyle()
      );
      this.transition.render(ctx, WORLD_WIDTH, WORLD_HEIGHT);
      return;
    }

    const layout = ZONE_LAYOUTS[this.zoneId];
    const cam = this.effects.getCameraOffset();

    ctx.save();
    ctx.translate(cam.x, cam.y);

    // 1. World floor, tiles, lanterns, pillars, shrine, archways
    const nextArchUnlocked =
      this.zoneId === 1
        ? this.zone1ArchUnlocked
        : this.zoneId === 2
          ? this.zone2ArchUnlocked
          : this.zoneId === 3
            ? this.zone3ArchUnlocked
            : false;

    renderWorld(ctx, layout, this.elapsedTime, {
      nextArchUnlocked,
      tutorialStep: this.tutorialStep,
      shrineHighlighted:
        (this.zoneId === 2 && !this.isAllDojoTrained()) ||
        false,
      reducedMotion: this.settings.reducedMotion,
      dojoTrained: this.dojoTrained,
    });

    // 2. Zone 1 NPCs (Archmage, Fractured Spark, Training Dummy & Shadowless Holo-Twin)
    if (this.zoneId === 1) {
      if (layout.archmagePos) {
        const bubble =
          this.tutorialStep === 0
            ? 'Step into the ring!'
            : this.tutorialStep === 1
              ? 'Press [E] to seal Spark!'
              : this.tutorialStep === 2
                ? 'Cast at the bullseye!'
                : this.tutorialStep === 3
                  ? "Try saying 'Do something!'"
                  : this.tutorialStep === 4
                    ? 'Add a Guardrail rule!'
                    : this.tutorialStep === 5
                      ? 'Cast a safe ring!'
                      : this.tutorialStep === 6
                        ? 'Check if it is real!'
                        : this.completedEncounters.has('z1_tutorial')
                          ? 'Off to the Summoning Circle!'
                          : 'Training ground: by the dummy!';
        drawArchmage(
          ctx,
          layout.archmagePos.x,
          layout.archmagePos.y,
          this.elapsedTime,
          bubble,
          this.settings.reducedMotion
        );
      }
      if (!this.sparkShattered && this.tutorialStep <= 1 && layout.sparkPos) {
        drawFracturedSpark(
          ctx,
          layout.sparkPos.x,
          layout.sparkPos.y,
          this.elapsedTime,
          this.settings.reducedMotion
        );
      }
      if (layout.dummyPos) {
        drawTrainingDummy(
          ctx,
          layout.dummyPos.x,
          layout.dummyPos.y,
          this.dummyHitWobble,
          this.settings.reducedMotion,
          false
        );
      }
      if (this.holoTwinAlive && layout.holoDummyPos) {
        drawTrainingDummy(
          ctx,
          layout.holoDummyPos.x,
          layout.holoDummyPos.y,
          0,
          this.settings.reducedMotion,
          true
        );
      }
    }

    // 2b. Zone 2 Summoning Circle Clockwork Bubble Launcher + Golden Active-Stage Spotlight Ring
    if (this.zoneId === 2 && layout.dojoStations) {
      if (this.activeDojoStage < 3) {
        const focusPt =
          this.activeDojoStage === 0
            ? layout.dojoStations.scoutDummy
            : this.activeDojoStage === 1
              ? layout.dojoStations.wardLauncher
              : layout.dojoStations.criticPedestal;
        const pulse = this.settings.reducedMotion ? 1 : 0.94 + 0.08 * Math.sin(this.elapsedTime * 4.5);
        ctx.save();
        const grad = ctx.createRadialGradient(focusPt.x, focusPt.y, 8, focusPt.x, focusPt.y, 58 * pulse);
        grad.addColorStop(0, 'rgba(255, 201, 60, 0.28)');
        grad.addColorStop(0.7, 'rgba(255, 201, 60, 0.1)');
        grad.addColorStop(1, 'rgba(255, 201, 60, 0)');
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(focusPt.x, focusPt.y, 58 * pulse, 0, Math.PI * 2);
        ctx.fill();

        ctx.translate(focusPt.x, focusPt.y);
        if (!this.settings.reducedMotion) ctx.rotate(this.elapsedTime * 0.8);
        ctx.strokeStyle = PALETTE.runeGoal;
        ctx.lineWidth = 2.6;
        ctx.setLineDash([8, 6]);
        ctx.beginPath();
        ctx.arc(0, 0, 44 * pulse, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.restore();
      }

      drawDojoLauncher(
        ctx,
        layout.dojoStations.wardLauncher.x,
        layout.dojoStations.wardLauncher.y,
        this.elapsedTime,
        this.settings.reducedMotion
      );
    }

    // 3. Swarm Resonance golden triangle links
    this.familiars.renderSwarmLinks(ctx, this.player.x, this.player.y, this.elapsedTime);

    // 4. Zone 4 Hallucination Hydra
    if (this.zoneId === 4) {
      drawHydra(ctx, this.hydra.getRenderState(), this.elapsedTime, this.settings.reducedMotion);
    }

    // 5. Enemies (Imps, Mirage Decoys & Dojo Target Dummy prop)
    for (const e of this.enemies) {
      if (e.isDojoProp && !e.isMirage) {
        drawTrainingDummy(ctx, e.x, e.y, e.weakSpotMarked ? 0.35 : 0, this.settings.reducedMotion, false);
        if (e.weakSpotMarked) {
          ctx.save();
          ctx.strokeStyle = PALETTE.runeContextGlow;
          ctx.lineWidth = 2.5;
          ctx.beginPath();
          ctx.arc(e.x, e.y - 16, 26 + Math.sin(this.elapsedTime * 8) * 3, 0, Math.PI * 2);
          ctx.stroke();
          ctx.restore();
        }
      } else {
        drawImp(ctx, e, this.elapsedTime, this.settings.reducedMotion);
      }
    }

    // 6. Hazards (mud bubbles & speech rings)
    for (const h of this.hazards) {
      ctx.save();
      ctx.fillStyle = h.color;
      ctx.strokeStyle = PALETTE.void;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(h.x, h.y, h.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#FFFFFF';
      ctx.globalAlpha = 0.65;
      ctx.beginPath();
      ctx.arc(h.x - h.r * 0.3, h.y - h.r * 0.3, h.r * 0.3, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // 6b. Active Elemental Protection Ring
    if (this.protectionRing) {
      drawProtectionRing(ctx, this.protectionRing, this.elapsedTime, this.settings.reducedMotion);
    }

    // 7. Apprentice Wizard
    drawWizard(ctx, this.player, this.elapsedTime, this.settings.reducedMotion);

    // 8. Orbiting AI Familiars
    const spiritAnimal = this.settings.spiritAnimal ?? 'owl';
    for (const f of this.familiars.getRenderStates()) {
      drawFamiliar(ctx, f, this.elapsedTime, this.settings.reducedMotion, spiritAnimal);
    }

    // 8b. Diegetic prompts where the player is looking: above / below their wizard
    this.renderPlayerPrompts(ctx);

    // 9. Particles, Beams, Visual Ripples, Floating Callouts
    this.effects.render(ctx);

    ctx.restore();

    // 10. Soft Arcane Focus edge vignette (never darkens center)
    if (this.player.arcaneFocus) {
      const vig = ctx.createRadialGradient(
        WORLD_WIDTH / 2,
        WORLD_HEIGHT / 2,
        WORLD_HEIGHT * 0.32,
        WORLD_WIDTH / 2,
        WORLD_HEIGHT / 2,
        WORLD_WIDTH * 0.56
      );
      vig.addColorStop(0, 'rgba(19, 23, 46, 0)');
      vig.addColorStop(1, 'rgba(19, 23, 46, 0.38)');
      ctx.fillStyle = vig;
      ctx.fillRect(0, 0, WORLD_WIDTH, WORLD_HEIGHT);
    }

    // 11. Screen Transition Iris Overlay (always on top of everything)
    this.transition.render(ctx, WORLD_WIDTH, WORLD_HEIGHT);
  }

  private computeInteractPrompt(): InteractPrompt | null {
    if (this.mode !== 'exploration') return null;
    const layout = ZONE_LAYOUTS[this.zoneId];

    if (
      this.zoneId === 1 &&
      !this.completedEncounters.has('z1_tutorial') &&
      layout.dummyPos &&
      Math.hypot(this.player.x - layout.dummyPos.x, this.player.y - layout.dummyPos.y) < 135
    ) {
      return { label: 'Ready to train?', kind: 'battle' };
    }
    if (this.zoneId === 2 && layout.dojoStations) {
      const nextDojo = this.getNextDojoEncounterKind();
      if (nextDojo) {
        const st = layout.dojoStations;
        const label =
          nextDojo === 'z2_dojo_scout'
            ? 'Meet the Scout?'
            : nextDojo === 'z2_dojo_ward'
              ? 'Meet the Ward?'
              : 'Meet the Critic?';
        const nearAny =
          Math.hypot(this.player.x - st.scoutDummy.x, this.player.y - st.scoutDummy.y) < 115 ||
          Math.hypot(this.player.x - st.wardLauncher.x, this.player.y - st.wardLauncher.y) < 115 ||
          Math.hypot(this.player.x - st.criticPedestal.x, this.player.y - st.criticPedestal.y) < 115;
        if (nearAny) {
          return { label, kind: 'battle' };
        }
      }
    }
    if (this.zoneId === 3 && this.nearZone3Enemy()) {
      const nextZ3 = this.getNextZone3EncounterKind();
      if (nextZ3) {
        return {
          label: nextZ3 === 'z3_ring_trial' ? 'Start the Ring Trial?' : 'Start the Swarm Trial?',
          kind: 'battle',
        };
      }
    }
    if (this.zoneId === 4 && !this.completedEncounters.has('z4_hydra_boss') && this.player.x >= 460) {
      return { label: 'Face the Hydra?', kind: 'battle' };
    }
    // The dojo teaches helpers inside the spell; the Shrine returns from Zone 3 on
    if (layout.shrinePos && this.zoneId !== 2) {
      if (Math.hypot(this.player.x - layout.shrinePos.x, this.player.y - layout.shrinePos.y) < 84) {
        return { label: 'Open the Summoning Shrine?', kind: 'shrine' };
      }
    }
    if (layout.archwayNext) {
      const unlocked =
        this.zoneId === 1
          ? this.zone1ArchUnlocked
          : this.zoneId === 2
            ? this.zone2ArchUnlocked
            : this.zoneId === 3
              ? this.zone3ArchUnlocked
              : false;
      if (unlocked && Math.hypot(this.player.x - layout.archwayNext.x, this.player.y - layout.archwayNext.y) < 76) {
        return { label: `Go to ${layout.archwayNext.label}?`, kind: 'archway_next' };
      }
    }
    if (layout.archwayPrev) {
      if (Math.hypot(this.player.x - layout.archwayPrev.x, this.player.y - layout.archwayPrev.y) < 72) {
        return { label: `Back to ${layout.archwayPrev.label}?`, kind: 'archway_prev' };
      }
    }
    if (layout.archmagePos) {
      if (Math.hypot(this.player.x - layout.archmagePos.x, this.player.y - layout.archmagePos.y) < 75) {
        return { label: 'Talk to the Archmage?', kind: 'archmage' };
      }
    }
    return null;
  }

  private getTutorialHint(): TutorialHint {
    if (this.zoneId !== 1 || this.tutorialStep >= 7) {
      return { active: false, step: 7, title: '', instruction: '', highlightHabits: [] };
    }
    if (this.tutorialStep === 0) {
      return {
        active: true,
        step: 0,
        title: 'Apprentice Trial — Move',
        instruction: 'Use WASD or Arrow Keys to step into the glowing Astral Ring.',
        highlightHabits: [],
      };
    }
    if (this.tutorialStep === 1) {
      return {
        active: true,
        step: 1,
        title: 'Fractured Spark!',
        instruction: 'Press [E] or click Strike Spark to shatter the rogue magic spark!',
        highlightHabits: ['clear_goal'],
      };
    }
    if (this.tutorialStep === 2) {
      return {
        active: true,
        step: 2,
        title: 'Rune 1 & 2 — Goal + Context',
        instruction: 'Hold SPACE (or press ENTER) and aim at the Dummy bullseye.',
        suggestedPrompt: "Fire bolt the Dummy's glowing bullseye",
        highlightHabits: ['clear_goal', 'context_pointing'],
      };
    }
    if (this.tutorialStep === 3) {
      return {
        active: true,
        step: 3,
        title: 'Vague Spell Demo',
        instruction: "Cast a vague wish like 'Do something!' to see a playful Miscast.",
        suggestedPrompt: 'Do something!',
        highlightHabits: [],
      };
    }
    if (this.tutorialStep === 4) {
      return {
        active: true,
        step: 4,
        title: 'Rune 3 — Guardrail',
        instruction: 'Banish the Imp with a safety rule (frost only, avoid lanterns).',
        suggestedPrompt: 'Banish the Imp with frost only, avoid lanterns, 1 target',
        highlightHabits: ['clear_goal', 'context_pointing', 'constraints_guardrails'],
      };
    }
    if (this.tutorialStep === 5) {
      const elem = this.settings.playerElement ?? 'fire';
      return {
        active: true,
        step: 5,
        title: 'Guardrail — Protection Ring',
        instruction: `Cast a ${elem} ring around yourself with a guardrail so it moves safely with you!`,
        suggestedPrompt: `Cast a ${elem} ring around me that moves with me and never hurts me`,
        highlightHabits: ['clear_goal', 'context_pointing', 'constraints_guardrails'],
      };
    }
    return {
      active: true,
      step: 6,
      title: 'Rune 4 — Reality Check',
      instruction: 'Check which one is fake before striking, to shatter it!',
      suggestedPrompt: 'Check if the Decoy is real and shatter it',
      highlightHabits: ['clear_goal', 'context_pointing', 'verification'],
    };
  }

  private getEncounterContext(): EncounterContext {
    const activeFamiliars = this.familiars.getActiveFamiliarIds();
    if (this.mode === 'battle' && this.battleArena.isActive()) {
      const battle = this.battleArena.getHudState();
      switch (battle.encounterKind) {
        case 'z1_tutorial': {
          const stage = this.battleArena.getTrainingStage();
          const tg = trainingEncounterContext(stage);
          return {
            zoneId: 'zone1_observatory',
            lessonId: `battle_z1_training_${stage + 1}`,
            targetName: tg.targetName,
            targetWeakSpot: tg.targetWeakSpot,
            hazards: tg.hazards,
            activeFamiliars,
            requiredHabits: tg.requiredHabits as HabitKey[],
          };
        }
        case 'z2_dojo_scout':
        case 'z2_dojo_ward':
        case 'z2_dojo_critic': {
          const stage = this.battleArena.getLessonStage();
          const hl = helperEncounterContext(stage);
          return {
            zoneId: 'zone2_dojo',
            lessonId: `battle_z2_lesson_${stage + 1}`,
            targetName: hl.targetName,
            targetWeakSpot: hl.targetWeakSpot,
            hazards: hl.hazards,
            activeFamiliars,
            requiredHabits: hl.requiredHabits as HabitKey[],
          };
        }
        case 'z3_ring_trial':
          return {
            zoneId: 'zone3_courtyard',
            lessonId: 'battle_z3_ring_trial',
            targetName: 'Volley Imp',
            targetWeakSpot: 'around me',
            hazards: ['mud bubbles', 'myself'],
            activeFamiliars,
            requiredHabits: ['clear_goal', 'constraints_guardrails'],
          };
        case 'z3_swarm_trial':
          return {
            zoneId: 'zone3_courtyard',
            lessonId: 'battle_z3_swarm_trial',
            targetName: 'Imp',
            targetWeakSpot: 'solid, not see-through',
            hazards: ['Glass Lantern', 'see-through fake imp'],
            activeFamiliars,
            requiredHabits: [
              'clear_goal',
              'context_pointing',
              'constraints_guardrails',
              'verification',
            ],
          };
        case 'z4_hydra_boss': {
          return {
            zoneId: 'zone4_hydra',
            lessonId: 'battle_z4_hydra_boss',
            targetName: 'Hydra head',
            targetWeakSpot: 'the real head is solid; the two mirage heads are see-through',
            hazards: ['mirage heads'],
            activeFamiliars,
            requiredHabits: ['clear_goal', 'context_pointing', 'verification'],
          };
        }
      }
    }
    if (this.zoneId === 1) {
      if (this.tutorialStep === 4) {
        return {
          zoneId: 'zone1_observatory',
          lessonId: 'tutorial_guardrail',
          targetName: 'Imp',
          targetWeakSpot: 'glowing core',
          hazards: ['lanterns'],
          activeFamiliars,
          requiredHabits: ['clear_goal', 'context_pointing', 'constraints_guardrails'],
        };
      }
      if (this.tutorialStep === 5) {
        return {
          zoneId: 'zone1_observatory',
          lessonId: 'tutorial_protection_ring',
          targetName: 'Dummy',
          targetWeakSpot: 'around me',
          hazards: ['lanterns', 'myself'],
          activeFamiliars,
          requiredHabits: ['clear_goal', 'constraints_guardrails'],
        };
      }
      if (this.tutorialStep === 6) {
        return {
          zoneId: 'zone1_observatory',
          lessonId: 'tutorial_shadow_check',
          targetName: 'Decoy',
          targetWeakSpot: 'see-through fake',
          hazards: ['lanterns', 'Decoy'],
          activeFamiliars,
          requiredHabits: ['clear_goal', 'context_pointing', 'verification'],
        };
      }
      return {
        zoneId: 'zone1_observatory',
        lessonId: this.tutorialStep === 3 ? 'tutorial_miscast' : 'tutorial_first_cast',
        targetName: 'Dummy',
        targetWeakSpot: 'glowing bullseye',
        hazards: ['lanterns'],
        activeFamiliars,
        requiredHabits: ['clear_goal', 'context_pointing'],
      };
    }
    if (this.zoneId === 2) {
      return {
        zoneId: 'zone2_dojo',
        lessonId: 'dojo_train_helpers',
        targetName: 'Dummy',
        targetWeakSpot: 'glowing rune',
        hazards: ['bubbles', 'Decoy'],
        activeFamiliars,
        requiredHabits: ['clear_goal', 'context_pointing'],
      };
    }
    if (this.zoneId === 3) {
      return {
        zoneId: 'zone3_courtyard',
        lessonId: this.zone3Wave === 2 ? 'courtyard_mirage_wave' : 'courtyard_imp_wave',
        targetName: 'Imp',
        targetWeakSpot: this.zone3Wave === 2 ? 'solid, not see-through' : 'glowing core',
        hazards: ['mud bubbles', 'Decoy'],
        activeFamiliars,
        requiredHabits:
          this.zone3Wave === 2
            ? ['clear_goal', 'context_pointing', 'verification']
            : ['clear_goal', 'context_pointing', 'constraints_guardrails'],
      };
    }
    const realHead = this.hydra.getRealHead();
    return {
      zoneId: 'zone4_hydra',
      lessonId: 'hydra_swarm_boss',
      targetName: 'Hydra',
      targetWeakSpot: `${realHead.weaknessElement} collar rune`,
      hazards: ['Decoy', 'glitter breath'],
      activeFamiliars,
      requiredHabits: ['clear_goal', 'context_pointing', 'constraints_guardrails', 'verification'],
    };
  }

  private computeLevelInfo(): { level: number; levelTitle: string; xpToNextLevel: number } {
    let current = LEVEL_THRESHOLDS[0];
    let next = LEVEL_THRESHOLDS[1];
    for (let i = 0; i < LEVEL_THRESHOLDS.length; i++) {
      if (this.xp >= LEVEL_THRESHOLDS[i].xp) {
        current = LEVEL_THRESHOLDS[i];
        next = LEVEL_THRESHOLDS[i + 1] ?? LEVEL_THRESHOLDS[i];
      }
    }
    return {
      level: current.level,
      levelTitle: current.title,
      xpToNextLevel: next.xp,
    };
  }

  getSnapshot(): HudSnapshot {
    const layout = ZONE_LAYOUTS[this.zoneId];
    const levelInfo = this.computeLevelInfo();
    return {
      resolve: this.resolve,
      maxResolve: this.maxResolve,
      mana: Math.round(this.mana),
      maxMana: this.maxMana,
      xp: this.xp,
      level: levelInfo.level,
      levelTitle: levelInfo.levelTitle,
      xpToNextLevel: levelInfo.xpToNextLevel,
      zoneId: this.zoneId,
      zoneName: layout.name,
      zoneSubtitle: layout.subtitle,
      waveIndex: this.zoneId === 3 ? Math.min(2, this.zone3Wave) : 0,
      waveTotal: this.zoneId === 3 ? 2 : 0,
      arcaneFocusActive: this.player.arcaneFocus,
      focusBudgetPct: this.focusBudget / SLOW_MO_SCALES.COMBAT_FOCUS_BUDGET_SEC,
      comboStreak: this.comboStreak,
      storyIntroSeen: this.storyIntroSeen,
      dojoTrained: { ...this.dojoTrained },
      dojo: {
        active: this.zoneId === 2,
        trained: { ...this.dojoTrained },
        allTrained: this.isAllDojoTrained(),
        activeStage: this.activeDojoStage,
        activeFamiliarId: this.getActiveDojoFamiliarId(),
        stagePrompt: this.getDojoStagePrompt(),
      },
      familiars: this.familiars.getHudStates(),
      swarmResonanceReady: this.familiars.isSwarmResonanceReady(),
      boss: this.hydra.getHudState(this.zoneId === 4, this.familiars.blackboard.resonanceActive),
      caption: this.caption,
      interactPrompt: this.computeInteractPrompt(),
      narration:
        this.narrationIndex >= 0
          ? { habit: this.narrationLines[this.narrationIndex].habit, text: this.narrationLines[this.narrationIndex].text }
          : null,
      tutorial: this.getTutorialHint(),
      encounter: this.getEncounterContext(),
      shrineOpen: this.shrineOpen,
      victoryOpen: this.victoryOpen,
      victorySummary: this.victorySummary,
      sandboxMode: this.sandboxMode,
      lastCastOutcome: this.lastCastOutcome,
      lastMissingHabits: this.lastMissingHabits,
      mode: this.mode,
      battle: this.mode === 'battle' ? this.battleArena.getHudState() : null,
    };
  }

  /**
   * Prompts live next to the player's wizard (where their eyes are), not in a screen corner:
   * the four-habit narration below the wizard, and the clickable "start?" bubble above it.
   */
  private renderPlayerPrompts(ctx: CanvasRenderingContext2D): void {
    this.promptBubbleRect = null;
    if (this.mode !== 'exploration') return;
    const px = this.player.x;
    const py = this.player.y;

    if (this.narrationIndex >= 0) {
      const raw = this.narrationLines[this.narrationIndex];
      const line = { ...raw, text: this.withPlayerElement(raw.text) };
      const w = 500;
      const x = Math.max(16, Math.min(WORLD_WIDTH - w - 16, px - w / 2));
      ctx.save();
      ctx.font = '600 17px Inter, system-ui, sans-serif';
      const lines = wrapText(ctx, line.text, w - 36);
      const h = 86 + lines.length * 24;
      const y = py + 46 + h > WORLD_HEIGHT - 8 ? py - 70 - h : py + 46;
      ctx.fillStyle = 'rgba(22, 17, 15, 0.88)';
      ctx.strokeStyle = PALETTE.runeGoal;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.roundRect(x, y, w, h, 14);
      ctx.fill();
      ctx.stroke();
      // the four habit gems; the one being explained glows
      const gems: Array<{ key: HabitKey; label: string; color: string }> = [
        { key: 'clear_goal', label: 'What', color: PALETTE.runeGoal },
        { key: 'context_pointing', label: 'Which', color: PALETTE.runeContext },
        { key: 'constraints_guardrails', label: 'Avoid', color: PALETTE.runeConstraints },
        { key: 'verification', label: 'Check', color: PALETTE.runeVerification },
      ];
      const reached = (k: HabitKey) =>
        this.narrationLines.slice(0, this.narrationIndex + 1).some((l) => l.habit === k);
      gems.forEach((g, i) => {
        const gx = x + 34 + i * ((w - 120) / 3);
        const gy = y + 26;
        const on = line.habit === g.key;
        const seen = reached(g.key) || this.narrationIndex === this.narrationLines.length - 1;
        if (on) {
          ctx.fillStyle = g.color + '66';
          ctx.beginPath();
          ctx.arc(gx, gy, 17, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.fillStyle = on || seen ? g.color : 'rgba(70, 60, 50, 0.95)';
        ctx.strokeStyle = g.color;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(gx, gy, on ? 12 : 9, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.font = `${on ? 800 : 600} 12px Inter, system-ui, sans-serif`;
        ctx.fillStyle = on ? PALETTE.parchment : 'rgba(250, 243, 224, 0.6)';
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        ctx.fillText(g.label, gx + 16, gy);
      });
      ctx.font = '600 17px Inter, system-ui, sans-serif';
      ctx.fillStyle = PALETTE.parchment;
      ctx.textBaseline = 'top';
      lines.forEach((l, i) => ctx.fillText(l, x + 18, y + 52 + i * 24));
      ctx.font = '600 12px Inter, system-ui, sans-serif';
      ctx.fillStyle = 'rgba(250, 243, 224, 0.55)';
      ctx.textAlign = 'right';
      ctx.fillText('click or E: next', x + w - 14, y + h - 22);
      ctx.restore();
      return;
    }

    const prompt = this.computeInteractPrompt();
    if (!prompt) return;
    const isBattle = prompt.kind === 'battle';
    const title = isBattle ? prompt.label : prompt.label.replace(/^Press \[E\] to /i, '');
    const sub = isBattle ? "Press E, click here, or say 'yes'" : 'Press E or click';
    ctx.save();
    ctx.font = '800 17px Inter, system-ui, sans-serif';
    const tw = ctx.measureText(title).width;
    ctx.font = '600 13px Inter, system-ui, sans-serif';
    const sw = ctx.measureText(sub).width;
    const w = Math.max(tw, sw) + 36;
    const h = 56;
    const x = Math.max(8, Math.min(WORLD_WIDTH - w - 8, px - w / 2));
    const bob = this.settings.reducedMotion ? 0 : Math.sin(this.elapsedTime * 3) * 2;
    const y = Math.max(8, py - 104 + bob);
    ctx.fillStyle = 'rgba(22, 17, 15, 0.9)';
    ctx.strokeStyle = isBattle ? PALETTE.feedbackCrit : PALETTE.runeGoal;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, 14);
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(px - 9, y + h - 1);
    ctx.lineTo(px, y + h + 10);
    ctx.lineTo(px + 9, y + h - 1);
    ctx.closePath();
    ctx.fill();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    ctx.font = '800 17px Inter, system-ui, sans-serif';
    ctx.fillStyle = PALETTE.parchment;
    ctx.fillText(title, x + w / 2, y + 9);
    ctx.font = '600 13px Inter, system-ui, sans-serif';
    ctx.fillStyle = '#F5D68A';
    ctx.fillText(sub, x + w / 2, y + 32);
    ctx.restore();
    this.promptBubbleRect = { x, y, w, h };
  }


  private playtestStateKey = '';

  /** Play-test recorder: logs each change of mode, battle phase or target health, in order. */
  private watchPlaytestState(): void {
    const b = this.mode === 'battle' ? this.battleArena.getHudState() : null;
    const targets = b?.targets.map((t) => `${t.name}@${t.slot} ${t.hp}/${t.maxHp}${t.defeated ? ' defeated' : ''}`) ?? [];
    const key = `${this.mode}|${this.zoneId}|${b?.encounterKind ?? ''}|${b?.phase ?? ''}|${b?.ringActive ? 'ring' : ''}|${b?.training?.stage ?? ''}|${targets.join(',')}`;
    if (key === this.playtestStateKey) return;
    this.playtestStateKey = key;
    playtest.log('state', {
      mode: this.mode,
      zone: this.zoneId,
      encounter: b?.encounterKind,
      phase: b?.phase,
      round: b?.round,
      ring: b ? { active: b.ringActive, safe: b.ringSafe, turns: b.ringTurns } : undefined,
      targets: b ? targets : undefined,
      training: b?.training ? `${b.training.stage}/${b.training.total} ${b.training.title} (help: ${b.training.help})` : undefined,
      chips: b?.starterChips?.length ? b.starterChips : undefined,
    });
  }

  private emitHudSnapshot(): void {
    this.callbacks.onHudUpdate(this.getSnapshot());
  }
}
