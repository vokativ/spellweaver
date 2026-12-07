// Orbiting AI Familiars (Scout ●, Ward ⬡, Critic ▲), Spring-Damped Follow,
// 6-State Machine, Swarm Blackboard, Golden Synapse Triangle, and 5 Playful Misbehaviors.

import { PRESET_FAMILIAR_CONFIGS, FAMILIAR_META } from '../../shared/constants.js';
import { evaluateFamiliarSwarmLocally } from '../../shared/promptEvaluator.js';
import type {
  FamiliarConfig,
  FamiliarEvalItem,
  FamiliarEvalResponse,
  FamiliarId,
  FamiliarMisbehavior,
  FamiliarSwarmConfig,
  FamiliarTrigger,
} from '../../shared/types.ts';
import type { EffectsManager } from './effects.ts';
import { PALETTE } from './palette.ts';
import type { SoundEffects } from './sfx.ts';
import type { FamiliarRenderState } from './sprites.ts';
import type {
  EnemyEntity,
  FamiliarEntityState,
  FamiliarHudState,
  HazardProjectile,
  SwarmBlackboard,
} from './types.ts';

interface FamiliarRuntime {
  id: FamiliarId;
  name: string;
  unlocked: boolean;
  x: number;
  y: number;
  vx: number;
  vy: number;
  orbitIndex: number;
  phase: number;
  state: FamiliarEntityState;
  stateTimer: number;
  cooldown: number;
  targetX: number;
  targetY: number;
  shieldAngle: number;
  callout?: string;
  calloutTimer: number;
  misbehavior: FamiliarMisbehavior;
  evalScore: FamiliarEvalItem;
}

export interface FamiliarUpdateContext {
  dt: number;
  time: number;
  playerX: number;
  playerY: number;
  mana: number;
  maxMana: number;
  spendMana: (amount: number) => boolean;
  refundMana: (amount: number) => void;
  enemies: EnemyEntity[];
  hazards: HazardProjectile[];
  effects: EffectsManager;
  sfx: SoundEffects;
  onCoachCaption: (speaker: 'Scout' | 'Ward' | 'Critic' | 'Archmage', text: string, tone: 'info' | 'swarm' | 'miscast') => void;
  onMiragePopped: (enemy: EnemyEntity) => void;
  isDojo?: boolean;
}

export class FamiliarSystem {
  config: FamiliarSwarmConfig;
  evalResult: FamiliarEvalResponse;
  blackboard: SwarmBlackboard;
  runtimes: Record<FamiliarId, FamiliarRuntime>;

  private misbehaviorToastCooldown = 0;

  constructor(startX: number, startY: number) {
    // Deep clone default starter preset
    this.config = structuredClone(PRESET_FAMILIAR_CONFIGS.storybook_starter) as FamiliarSwarmConfig;
    this.evalResult = evaluateFamiliarSwarmLocally(this.config) as FamiliarEvalResponse;

    this.blackboard = {
      markedEnemyId: null,
      verifiedEnemyIds: new Set<string>(),
      poppedMirageIds: new Set<string>(),
      hydraRealHeadId: null,
      hydraWeakness: null,
      hydraVerified: false,
      wardShieldingBreath: false,
      resonanceActive: false,
      resonanceTimer: 0,
    };

    const makeRuntime = (id: FamiliarId, orbitIndex: number): FamiliarRuntime => ({
      id,
      name: FAMILIAR_META[id].name,
      unlocked: false,
      x: startX + Math.cos((orbitIndex * Math.PI * 2) / 3) * 56,
      y: startY + Math.sin((orbitIndex * Math.PI * 2) / 3) * 56,
      vx: 0,
      vy: 0,
      orbitIndex,
      phase: orbitIndex * 2.1,
      state: 'ORBIT',
      stateTimer: 0,
      cooldown: 1.2 + orbitIndex * 0.4,
      targetX: startX,
      targetY: startY,
      shieldAngle: 0,
      calloutTimer: 0,
      misbehavior: this.evalResult.familiars[id]?.misbehavior ?? 'none',
      evalScore: this.evalResult.familiars[id],
    });

    this.runtimes = {
      scout_sprite: makeRuntime('scout_sprite', 0),
      ward_golem: makeRuntime('ward_golem', 1),
      critic_wisp: makeRuntime('critic_wisp', 2),
    };
  }

  unlockFamiliar(id: FamiliarId): void {
    this.runtimes[id].unlocked = true;
  }

  setUnlocked(id: FamiliarId, unlocked: boolean): void {
    this.runtimes[id].unlocked = unlocked;
  }

  unlockAll(): void {
    this.runtimes.scout_sprite.unlocked = true;
    this.runtimes.ward_golem.unlocked = true;
    this.runtimes.critic_wisp.unlocked = true;
  }

  isUnlocked(id: FamiliarId): boolean {
    return this.runtimes[id].unlocked;
  }

  getActiveFamiliarIds(): FamiliarId[] {
    return (['scout_sprite', 'ward_golem', 'critic_wisp'] as FamiliarId[]).filter((id) => {
      const cfg = this.getConfigFor(id);
      return this.runtimes[id].unlocked && Boolean(cfg?.enabled);
    });
  }

  getConfigFor(id: FamiliarId): FamiliarConfig | undefined {
    return this.config.familiars.find((f) => f.id === id);
  }

  private resolveEffectiveMisbehavior(id: FamiliarId, item: FamiliarEvalItem): FamiliarMisbehavior {
    if (item.misbehavior !== 'too_many_cooks') return item.misbehavior;
    if (id === 'scout_sprite' && (item.clearGoal < 0.55 || item.contextPointing < 0.55)) {
      return 'butterfly_distraction';
    }
    if (id === 'ward_golem' && item.constraints < 0.55) {
      return 'wrong_way_shield';
    }
    if (id === 'critic_wisp' && item.verification < 0.55) {
      return 'gullible_stamp';
    }
    return item.misbehavior;
  }

  private isFamiliarConfigTuned(cfg: FamiliarConfig | undefined): boolean {
    if (!cfg) return false;
    const goalOk = Boolean(
      cfg.goal && cfg.goal.trim().length >= 12 && !/do magic|whatever|agree/i.test(cfg.goal)
    );
    const ctxOk = Boolean(cfg.contextRule && cfg.contextRule.trim().length >= 10);
    const verOk = Boolean(
      cfg.verification?.checkBeforeActing &&
        cfg.verification?.requireEvidence &&
        cfg.verification.requireEvidence !== 'none'
    );
    return goalOk && ctxOk && verOk;
  }

  updateConfig(config: FamiliarSwarmConfig, evalResponse?: FamiliarEvalResponse | null): void {
    this.config = structuredClone(config);
    this.evalResult = (evalResponse ?? evaluateFamiliarSwarmLocally(this.config)) as FamiliarEvalResponse;

    for (const id of ['scout_sprite', 'ward_golem', 'critic_wisp'] as FamiliarId[]) {
      const item = this.evalResult.familiars[id];
      if (item) {
        this.runtimes[id].evalScore = item;
        this.runtimes[id].misbehavior = this.resolveEffectiveMisbehavior(id, item);
      }
      this.runtimes[id].state = 'ORBIT';
      this.runtimes[id].cooldown = 0.5;
    }
  }

  /**
   * Upgrade a single Familiar to its tuned storybook_starter rule (keeping untrained
   * companions in chaos until coached). Enables Shared Blackboard when all 3 are trained.
   */
  trainSingleFamiliar(id: FamiliarId): void {
    const starter = PRESET_FAMILIAR_CONFIGS.storybook_starter.familiars.find((f) => f.id === id);
    if (!starter) return;

    const nextConfig = structuredClone(this.config);
    const idx = nextConfig.familiars.findIndex((f) => f.id === id);
    const tunedCopy = structuredClone(starter) as FamiliarConfig;
    if (idx >= 0) {
      nextConfig.familiars[idx] = tunedCopy;
    } else {
      nextConfig.familiars.push(tunedCopy);
    }

    const allTrained = (['scout_sprite', 'ward_golem', 'critic_wisp'] as FamiliarId[]).every((fid) =>
      this.isFamiliarConfigTuned(nextConfig.familiars.find((f) => f.id === fid))
    );
    if (allTrained) {
      nextConfig.swarm.sharedBlackboard = true;
      nextConfig.swarm.preventDuplicateTargets = true;
    }

    this.updateConfig(nextConfig);

    const rt = this.runtimes[id];
    rt.state = 'ORBIT';
    rt.cooldown = 0.15;
    rt.callout =
      id === 'scout_sprite' ? 'Scout Ready!' : id === 'ward_golem' ? 'Ward Ready!' : 'Critic Ready!';
    rt.calloutTimer = 2.0;
  }

  isSwarmResonanceReady(): boolean {
    const active = this.getActiveFamiliarIds();
    return (
      active.length === 3 &&
      this.config.swarm.sharedBlackboard &&
      this.evalResult.swarmResonanceReady
    );
  }

  applySpellTriggers(
    triggers: Record<FamiliarId, FamiliarTrigger>,
    effects: EffectsManager
  ): void {
    for (const id of ['scout_sprite', 'ward_golem', 'critic_wisp'] as FamiliarId[]) {
      const rt = this.runtimes[id];
      if (!rt.unlocked) continue;
      const trig = triggers[id];
      if (trig === 'boost') {
        rt.cooldown = Math.min(rt.cooldown, 0.2);
        rt.callout = id === 'scout_sprite' ? 'Locked!' : id === 'ward_golem' ? 'Guarding!' : 'Verified!';
        rt.calloutTimer = 1.4;
        effects.spawnRipple(rt.x, rt.y, 34, FAMILIAR_META[id].color, 0.35, 2);
      } else if (trig === 'misfire') {
        rt.state = 'MISBEHAVING';
        rt.stateTimer = 2.2;
        rt.callout = id === 'scout_sprite' ? 'Ooh, shiny!' : id === 'ward_golem' ? 'Oops!' : 'Hmm...?';
        rt.calloutTimer = 2.0;
      }
    }
  }

  pingFamiliar(index: 1 | 2 | 3, effects: EffectsManager): string | null {
    const id: FamiliarId =
      index === 1 ? 'scout_sprite' : index === 2 ? 'ward_golem' : 'critic_wisp';
    const rt = this.runtimes[id];
    if (!rt.unlocked) return null;
    rt.cooldown = 0;
    rt.callout = 'Ready!';
    rt.calloutTimer = 1.2;
    effects.spawnRipple(rt.x, rt.y, 38, FAMILIAR_META[id].color, 0.35, 2.5);
    return rt.name;
  }

  resetPositions(x: number, y: number): void {
    for (const id of ['scout_sprite', 'ward_golem', 'critic_wisp'] as FamiliarId[]) {
      const rt = this.runtimes[id];
      const angle = (rt.orbitIndex * Math.PI * 2) / 3;
      rt.x = x + Math.cos(angle) * 56;
      rt.y = y + Math.sin(angle) * 56;
      rt.vx = 0;
      rt.vy = 0;
      rt.state = 'ORBIT';
      rt.cooldown = 0.8;
    }
    this.blackboard.markedEnemyId = null;
    this.blackboard.verifiedEnemyIds.clear();
    this.blackboard.poppedMirageIds.clear();
    this.blackboard.resonanceActive = false;
    this.blackboard.resonanceTimer = 0;
  }

  update(ctx: FamiliarUpdateContext): void {
    if (this.misbehaviorToastCooldown > 0) {
      this.misbehaviorToastCooldown = Math.max(0, this.misbehaviorToastCooldown - ctx.dt);
    }

    if (this.blackboard.resonanceTimer > 0) {
      this.blackboard.resonanceTimer = Math.max(0, this.blackboard.resonanceTimer - ctx.dt);
      if (this.blackboard.resonanceTimer === 0) {
        this.blackboard.resonanceActive = false;
      }
    }

    const activeIds = this.getActiveFamiliarIds();
    const tooManyCooks =
      !ctx.isDojo &&
      activeIds.length >= 2 &&
      !this.config.swarm.preventDuplicateTargets &&
      !this.config.swarm.sharedBlackboard;

    for (const id of ['scout_sprite', 'ward_golem', 'critic_wisp'] as FamiliarId[]) {
      const rt = this.runtimes[id];
      const cfg = this.getConfigFor(id);
      if (!rt.unlocked || !cfg?.enabled) continue;

      if (rt.calloutTimer > 0) {
        rt.calloutTimer = Math.max(0, rt.calloutTimer - ctx.dt);
        if (rt.calloutTimer === 0) rt.callout = undefined;
      }

      if (rt.cooldown > 0) {
        rt.cooldown = Math.max(0, rt.cooldown - ctx.dt);
      }

      // Compute default orbit anchor (120deg spacing, 56px radius)
      const orbitAngle = ctx.time * 0.9 + (rt.orbitIndex * Math.PI * 2) / 3;
      let desiredX = ctx.playerX + Math.cos(orbitAngle) * 58;
      let desiredY = ctx.playerY + Math.sin(orbitAngle) * 58;

      if (rt.stateTimer > 0) {
        rt.stateTimer = Math.max(0, rt.stateTimer - ctx.dt);
        if (rt.stateTimer === 0 && rt.state !== 'ORBIT') {
          rt.state = 'ORBIT';
        }
      }

      // Handle MISBEHAVING animations
      if (rt.state === 'MISBEHAVING') {
        if (tooManyCooks || rt.misbehavior === 'too_many_cooks') {
          desiredX = ctx.playerX + Math.cos(ctx.time * 10 + rt.orbitIndex * 2) * 14;
          desiredY = ctx.playerY - 36 + Math.sin(ctx.time * 10 + rt.orbitIndex * 2) * 10;
        } else if (rt.misbehavior === 'butterfly_distraction') {
          desiredX = ctx.playerX + Math.sin(ctx.time * 3.5) * 95;
          desiredY = ctx.playerY + Math.sin(ctx.time * 7) * 45;
          if (Math.random() < ctx.dt * 2.5) {
            ctx.effects.spawnButterfly(rt.x, rt.y - 10);
          }
        } else if (rt.misbehavior === 'wrong_way_shield') {
          desiredX = ctx.playerX - 50;
          desiredY = ctx.playerY + 20;
          if (Math.random() < ctx.dt * 2) {
            ctx.effects.spawnParchmentLeak(rt.x, rt.y);
          }
        } else if (rt.misbehavior === 'gullible_stamp') {
          if (Math.random() < ctx.dt * 2) {
            ctx.effects.spawnParchmentLeak(rt.x, rt.y);
          }
        }
      } else if (rt.state === 'ACTING' || rt.state === 'SEEK_TARGET') {
        desiredX = rt.targetX;
        desiredY = rt.targetY;
      } else if (this.blackboard.resonanceActive) {
        rt.state = 'SYNERGY_LINK';
      }

      // Try taking autonomous combat action when off cooldown
      if (rt.state === 'ORBIT' && rt.cooldown <= 0) {
        this.tryAct(rt, cfg, ctx, tooManyCooks);
      }

      // Enforce leash radius
      const leash = cfg.constraints.leashRadiusPx || 180;
      const distToPlayer = Math.hypot(desiredX - ctx.playerX, desiredY - ctx.playerY);
      if (distToPlayer > leash) {
        const ratio = leash / distToPlayer;
        desiredX = ctx.playerX + (desiredX - ctx.playerX) * ratio;
        desiredY = ctx.playerY + (desiredY - ctx.playerY) * ratio;
      }

      // Spring-damped follow (Doc 03: vel += (target - pos) * 0.14; vel *= 0.78)
      const stepScale = Math.min(2, ctx.dt * 60);
      rt.vx += (desiredX - rt.x) * 0.14 * stepScale;
      rt.vy += (desiredY - rt.y) * 0.14 * stepScale;
      const damp = Math.pow(0.78, stepScale);
      rt.vx *= damp;
      rt.vy *= damp;
      rt.x += rt.vx;
      rt.y += rt.vy;
    }

    // Ward Golem active hazard interception (even while orbiting if hazard is close!)
    this.interceptHazardsWithWard(ctx);
  }

  private tryAct(
    rt: FamiliarRuntime,
    cfg: FamiliarConfig,
    ctx: FamiliarUpdateContext,
    tooManyCooks: boolean
  ): void {
    const aliveEnemies = ctx.enemies.filter((e) => e.hp > 0 && e.poofTimer <= 0);

    // Check mana reserve guardrail (Ward / Scout / Critic respect reserveManaPct)
    const reserveRatio = (cfg.constraints.reserveManaPct ?? 20) / 100;
    const hasGuardrail = rt.evalScore.constraints >= 0.55;
    if (hasGuardrail && ctx.mana / ctx.maxMana < reserveRatio) {
      rt.cooldown = 1.2;
      return;
    }

    // Too Many Cooks collision misbehavior
    if (tooManyCooks && aliveEnemies.length > 0) {
      rt.state = 'MISBEHAVING';
      rt.stateTimer = 2.0;
      rt.cooldown = 4.2;
      rt.callout = 'Who goes first?!';
      rt.calloutTimer = 2.0;
      if (this.misbehaviorToastCooldown <= 0) {
        ctx.onCoachCaption(
          'Archmage',
          "Give each Familiar one distinct job and enable Shared Blackboard so they don't collide!",
          'miscast'
        );
        this.misbehaviorToastCooldown = 6;
      }
      return;
    }

    // Misbehavior trigger when familiar config has a missing habit
    const effectiveMisbehavior: FamiliarMisbehavior =
      ctx.isDojo && rt.misbehavior === 'too_many_cooks' ? 'none' : rt.misbehavior;

    if (
      effectiveMisbehavior !== 'none' &&
      (aliveEnemies.length > 0 ||
        ctx.isDojo ||
        effectiveMisbehavior === 'butterfly_distraction')
    ) {
      rt.state = 'MISBEHAVING';
      rt.stateTimer = 2.4;
      rt.cooldown = 4.4;

      if (effectiveMisbehavior === 'butterfly_distraction') {
        rt.callout = 'Ooh, shiny!';
        rt.calloutTimer = 2.2;
        ctx.effects.spawnButterfly(rt.x, rt.y);
      } else if (effectiveMisbehavior === 'wild_guessing') {
        const randX = ctx.playerX + (Math.random() - 0.5) * 200;
        const randY = ctx.playerY + (Math.random() - 0.5) * 140;
        ctx.effects.spawnBeam(rt.x, rt.y, randX, randY, PALETTE.runeContext, 'tether', 0.6, 2.5);
        ctx.effects.spawnCallout(randX, randY, 'Weak spot?', PALETTE.runeContextGlow, 0.85);
        rt.callout = 'Maybe here?';
        rt.calloutTimer = 2.0;
      } else if (effectiveMisbehavior === 'wrong_way_shield') {
        rt.shieldAngle = Math.PI;
        rt.callout = 'Wait—from behind?!';
        rt.calloutTimer = 2.2;
        if (!ctx.isDojo) {
          ctx.spendMana(4);
        }
      } else if (effectiveMisbehavior === 'gullible_stamp') {
        const mirage = aliveEnemies.find((e) => e.isMirage);
        if (mirage) {
          mirage.callout = '100% REAL!';
          mirage.calloutTimer = 2.2;
        }
        rt.callout = 'Totally real!';
        rt.calloutTimer = 2.2;
      }

      if (this.misbehaviorToastCooldown <= 0) {
        const speaker =
          rt.id === 'scout_sprite' ? 'Scout' : rt.id === 'ward_golem' ? 'Ward' : 'Critic';
        ctx.onCoachCaption(speaker, rt.evalScore.tip, 'miscast');
        this.misbehaviorToastCooldown = 6.5;
      }
      return;
    }

    const dojoBubbles = ctx.isDojo ? ctx.hazards.filter((h) => h.kind === 'dojo_bubble' && !h.bounced) : [];
    if (aliveEnemies.length === 0 && !(ctx.isDojo && rt.id === 'ward_golem' && dojoBubbles.length > 0)) {
      return;
    }

    const meta = FAMILIAR_META[rt.id];
    const cdMult = rt.evalScore.clearGoal >= 0.75 ? 0.85 : 1.0;

    if (rt.id === 'scout_sprite') {
      // Scout marks nearest real enemy (or Dojo target dummy in Zone 2)
      const candidates = aliveEnemies.filter((e) => !e.isMirage || !this.blackboard.poppedMirageIds.has(e.id));
      const realFirst =
        (ctx.isDojo ? candidates.find((e) => e.isDojoProp && !e.isMirage) : undefined) ??
        candidates.find((e) => !e.isMirage) ??
        candidates[0];
      if (!realFirst) return;

      const manaCost = ctx.isDojo ? 0 : Math.min(cfg.constraints.maxManaPerAction, meta.baseManaCost);
      if (manaCost > 0 && !ctx.spendMana(manaCost)) return;

      realFirst.weakSpotMarked = true;
      realFirst.weakSpotTimer = 5.5;
      this.blackboard.markedEnemyId = realFirst.id;

      rt.state = 'ACTING';
      rt.stateTimer = 0.7;
      rt.cooldown = meta.baseCooldownSec * cdMult;
      rt.targetX = (ctx.playerX + realFirst.x) * 0.5;
      rt.targetY = (ctx.playerY + realFirst.y) * 0.5;
      rt.callout = 'Weak spot!';
      rt.calloutTimer = 1.6;

      ctx.effects.spawnBeam(rt.x, rt.y, realFirst.x, realFirst.y, PALETTE.runeContext, 'tether', 0.55, 3);
      ctx.effects.spawnRipple(realFirst.x, realFirst.y, 34, PALETTE.runeContext, 0.35, 2);
    } else if (rt.id === 'critic_wisp') {
      // Critic fires Fact-Check Pulse: pops Mirage Decoys (including Dojo holo-decoys) and verifies real enemies!
      const unverified = ctx.isDojo
        ? aliveEnemies.filter((e) => e.isMirage && !e.verified)
        : aliveEnemies.filter((e) => !e.verified);
      if (unverified.length === 0) return;

      const manaCost = ctx.isDojo ? 0 : Math.min(cfg.constraints.maxManaPerAction, meta.baseManaCost);
      if (manaCost > 0 && !ctx.spendMana(manaCost)) return;

      rt.state = 'ACTING';
      rt.stateTimer = 0.75;
      rt.cooldown = meta.baseCooldownSec * cdMult;
      rt.callout = 'Fact-Check!';
      rt.calloutTimer = 1.5;

      ctx.effects.spawnRipple(rt.x, rt.y, 130, PALETTE.runeVerification, 0.45, 3);

      for (const enemy of unverified) {
        enemy.verified = true;
        ctx.effects.spawnBeam(rt.x, rt.y, enemy.x, enemy.y, PALETTE.runeVerification, 'verify', 0.4, 2.5);
        if (enemy.isMirage) {
          this.blackboard.poppedMirageIds.add(enemy.id);
          ctx.refundMana(3);
          ctx.onMiragePopped(enemy);
          rt.callout = '✗ Mirage Poofed!';
          rt.calloutTimer = 1.8;
        } else {
          this.blackboard.verifiedEnemyIds.add(enemy.id);
        }
      }
    } else if (rt.id === 'ward_golem') {
      // Ward proactively positions between player and closest threat or Dojo test bubble
      const threat = ctx.isDojo && dojoBubbles.length > 0 ? dojoBubbles[0] : aliveEnemies[0];
      if (!threat) return;
      const angle = Math.atan2(threat.y - ctx.playerY, threat.x - ctx.playerX);
      rt.shieldAngle = angle;
      rt.targetX = ctx.playerX + Math.cos(angle) * 52;
      rt.targetY = ctx.playerY + Math.sin(angle) * 52;
      rt.state = 'ACTING';
      rt.stateTimer = 0.9;
      rt.cooldown = meta.baseCooldownSec * cdMult;
    }
  }

  private interceptHazardsWithWard(ctx: FamiliarUpdateContext): void {
    const ward = this.runtimes.ward_golem;
    const cfg = this.getConfigFor('ward_golem');
    if (!ward.unlocked || !cfg?.enabled) return;
    const effectiveMisbehavior: FamiliarMisbehavior =
      ctx.isDojo && ward.misbehavior === 'too_many_cooks' ? 'none' : ward.misbehavior;
    if (ward.state === 'MISBEHAVING' || effectiveMisbehavior === 'wrong_way_shield') return;

    for (let i = ctx.hazards.length - 1; i >= 0; i--) {
      const h = ctx.hazards[i];
      if (h.bounced) continue;
      const distToPlayer = Math.hypot(h.x - ctx.playerX, h.y - ctx.playerY);
      const distToWard = Math.hypot(h.x - ward.x, h.y - ward.y);
      const isDojoBubble = ctx.isDojo && h.kind === 'dojo_bubble';
      const wardReach = isDojoBubble ? 64 : 44;
      const playerReach = isDojoBubble ? 125 : 82;

      if (distToWard < wardReach || distToPlayer < playerReach) {
        const angle = Math.atan2(h.y - ctx.playerY, h.x - ctx.playerX);
        ward.shieldAngle = angle;
        ward.targetX = ctx.playerX + Math.cos(angle) * 44;
        ward.targetY = ctx.playerY + Math.sin(angle) * 44;
        ward.state = 'ACTING';
        ward.stateTimer = 0.8;
        ward.callout = 'Blocked!';
        ward.calloutTimer = 1.3;

        ctx.effects.spawnRipple(h.x, h.y, 32, PALETTE.runeConstraints, 0.3, 2.5);
        ctx.effects.spawnConfettiPoof(h.x, h.y, 5);
        ctx.sfx.playShieldBlock();
        ctx.hazards.splice(i, 1);
      }
    }
  }

  renderSwarmLinks(ctx: CanvasRenderingContext2D, playerX: number, playerY: number, time: number): void {
    if (!this.blackboard.resonanceActive) return;
    const ids: FamiliarId[] = ['scout_sprite', 'ward_golem', 'critic_wisp'];
    const pts = ids.map((id) => this.runtimes[id]);
    if (!pts.every((p) => p.unlocked)) return;

    ctx.save();
    ctx.strokeStyle = PALETTE.runeGoal;
    ctx.lineWidth = 3;
    ctx.globalAlpha = 0.65 + 0.2 * Math.sin(time * 8);
    ctx.beginPath();
    ctx.moveTo(pts[0].x, pts[0].y);
    ctx.lineTo(pts[1].x, pts[1].y);
    ctx.lineTo(pts[2].x, pts[2].y);
    ctx.closePath();
    ctx.stroke();

    // Synapse rays to player
    ctx.strokeStyle = PALETTE.runeGoalGlow;
    ctx.lineWidth = 1.8;
    ctx.setLineDash([5, 5]);
    for (const p of pts) {
      ctx.beginPath();
      ctx.moveTo(p.x, p.y);
      ctx.lineTo(playerX, playerY);
      ctx.stroke();
    }
    ctx.restore();
  }

  getRenderStates(): FamiliarRenderState[] {
    return (['scout_sprite', 'ward_golem', 'critic_wisp'] as FamiliarId[])
      .filter((id) => this.runtimes[id].unlocked && Boolean(this.getConfigFor(id)?.enabled))
      .map((id) => {
        const rt = this.runtimes[id];
        return {
          id: rt.id,
          x: rt.x,
          y: rt.y,
          state: rt.state,
          misbehavior: rt.misbehavior,
          shieldAngle: rt.shieldAngle,
          callout: rt.callout,
          phase: rt.phase,
        };
      });
  }

  getHudStates(): FamiliarHudState[] {
    return (['scout_sprite', 'ward_golem', 'critic_wisp'] as FamiliarId[]).map((id) => {
      const rt = this.runtimes[id];
      const cfg = this.getConfigFor(id);
      let statusText = 'Locked';
      if (rt.unlocked) {
        if (!cfg?.enabled) statusText = 'Resting';
        else if (rt.state === 'MISBEHAVING') statusText = 'Goofing Off';
        else if (this.blackboard.resonanceActive) statusText = 'Swarm Sync!';
        else if (rt.state === 'ACTING') statusText = 'Active';
        else statusText = 'Ready';
      }
      return {
        id,
        name: rt.name,
        unlocked: rt.unlocked,
        enabled: Boolean(cfg?.enabled),
        state: rt.state,
        misbehavior: rt.misbehavior,
        statusText,
      };
    });
  }
}

export interface BattleSwarmSummary {
  handoffOrder: FamiliarId[];
  resonanceReady: boolean;
  sharedBlackboard: boolean;
  preventDuplicateTargets: boolean;
  evalResult: FamiliarEvalResponse;
  byId: Record<
    FamiliarId,
    {
      enabled: boolean;
      tuned: boolean;
      misbehavior: FamiliarMisbehavior;
      tip: string;
    }
  >;
}

/**
 * Turn-based battle helper: evaluates a FamiliarSwarmConfig for BattleArena SWARM_PREP
 * and Stage 3 Test Run waves without mutating real-time FamiliarSystem state.
 */
export function evaluateBattleSwarmConfig(
  swarmConfig?: Partial<FamiliarSwarmConfig> | null
): BattleSwarmSummary {
  const effectiveConfig = (
    swarmConfig && Array.isArray(swarmConfig.familiars)
      ? swarmConfig
      : PRESET_FAMILIAR_CONFIGS.storybook_starter
  ) as FamiliarSwarmConfig;

  const evalResult = evaluateFamiliarSwarmLocally(effectiveConfig) as FamiliarEvalResponse;
  const rawOrder = effectiveConfig.swarm?.handoffOrder;
  const defaultOrder: FamiliarId[] = ['scout_sprite', 'critic_wisp', 'ward_golem'];
  const handoffOrder: FamiliarId[] =
    Array.isArray(rawOrder) && rawOrder.length > 0
      ? (rawOrder.filter((id): id is FamiliarId =>
          id === 'scout_sprite' || id === 'ward_golem' || id === 'critic_wisp'
        ) as FamiliarId[])
      : defaultOrder;

  for (const id of defaultOrder) {
    if (!handoffOrder.includes(id)) handoffOrder.push(id);
  }

  const sharedBlackboard = Boolean(effectiveConfig.swarm?.sharedBlackboard);
  const preventDuplicateTargets = Boolean(effectiveConfig.swarm?.preventDuplicateTargets);

  const buildEntry = (id: FamiliarId) => {
    const cfg = effectiveConfig.familiars?.find((f) => f.id === id);
    const ev = evalResult.familiars?.[id];
    const enabled = cfg ? Boolean(cfg.enabled) : true;
    let misbehavior: FamiliarMisbehavior = ev?.misbehavior ?? 'none';

    if (misbehavior === 'too_many_cooks') {
      if (id === 'scout_sprite' && ((ev?.clearGoal ?? 0) < 0.55 || (ev?.contextPointing ?? 0) < 0.55)) {
        misbehavior = 'butterfly_distraction';
      } else if (id === 'ward_golem' && (ev?.constraints ?? 0) < 0.55) {
        misbehavior = 'wrong_way_shield';
      } else if (id === 'critic_wisp' && (ev?.verification ?? 0) < 0.55) {
        misbehavior = 'gullible_stamp';
      }
    }

    const tuned = enabled && misbehavior === 'none';
    return {
      enabled,
      tuned,
      misbehavior,
      tip: ev?.tip ?? `${FAMILIAR_META[id].name} ready!`,
    };
  };

  const byId: BattleSwarmSummary['byId'] = {
    scout_sprite: buildEntry('scout_sprite'),
    ward_golem: buildEntry('ward_golem'),
    critic_wisp: buildEntry('critic_wisp'),
  };

  const resonanceReady =
    sharedBlackboard &&
    preventDuplicateTargets &&
    byId.scout_sprite.tuned &&
    byId.ward_golem.tuned &&
    byId.critic_wisp.tuned;

  return {
    handoffOrder,
    resonanceReady,
    sharedBlackboard,
    preventDuplicateTargets,
    evalResult,
    byId,
  };
}
