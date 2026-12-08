// Zone 3 Boss: The Hallucination Hydra
// 240 Resolve (same as the battle), 3 plush heads (1 Real Core + 2 Mirages shuffling every 10s),
// and the 4-Beat Swarm Resonance Loop (Scout -> Critic -> Ward -> Player Finisher).

import type { EffectsManager } from './effects.ts';
import type { FamiliarSystem } from './familiars.ts';
import { PALETTE } from './palette.ts';
import type { SoundEffects } from './sfx.ts';
import type { HydraHeadRenderState, HydraRenderState } from './sprites.ts';
import type { BossHudState, HazardProjectile } from './types.ts';

const ELEMENTS: Array<'Frost' | 'Spark' | 'Sun'> = ['Frost', 'Spark', 'Sun'];
const MIRAGE_BOASTS = [
  "I'm definitely real!",
  'Pick me! Trust me!',
  'Nobody can tell!',
];

export interface HydraUpdateContext {
  dt: number;
  time: number;
  playerX: number;
  playerY: number;
  familiars: FamiliarSystem;
  hazards: HazardProjectile[];
  effects: EffectsManager;
  sfx: SoundEffects;
  onCoachCaption: (
    speaker: 'Archmage' | 'Scout' | 'Ward' | 'Critic',
    text: string,
    tone: 'info' | 'swarm' | 'miscast'
  ) => void;
  onPlayerPushedByBreath: () => void;
}

export class HallucinationHydra {
  x = 890;
  y = 355;
  hp = 240;
  maxHp = 240;
  crownsRemaining = 3;
  tamed = false;
  tameAnimProgress = 0;
  hitFlash = 0;

  heads: HydraHeadRenderState[] = [];

  private shuffleTimer = 10;
  private cycleStep: 'idle' | 'scout_marked' | 'critic_verified' | 'breath_telegraph' | 'resonance_open' =
    'idle';
  private stepTimer = 1.6;
  private projectileTimer = 2.6;
  private currentWeakness: 'Frost' | 'Spark' | 'Sun' = 'Frost';
  private breathWarningSpoken = false;

  constructor() {
    this.reset();
  }

  reset(): void {
    this.hp = 240;
    this.maxHp = 240;
    this.crownsRemaining = 3;
    this.tamed = false;
    this.tameAnimProgress = 0;
    this.hitFlash = 0;
    this.shuffleTimer = 10;
    this.cycleStep = 'idle';
    this.stepTimer = 1.4;
    this.projectileTimer = 2.4;
    this.breathWarningSpoken = false;
    this.setupHeads(0);
  }

  private setupHeads(realIndex: number): void {
    const ids: Array<'tall_tale' | 'mirage' | 'ramble'> = ['tall_tale', 'mirage', 'ramble'];
    this.currentWeakness = ELEMENTS[Math.floor(Math.random() * ELEMENTS.length)];
    this.heads = ids.map((id, idx) => ({
      id,
      x: this.x - 78,
      y: this.y + (idx - 1) * 95,
      isReal: idx === realIndex,
      miragePopped: false,
      verified: false,
      weaknessElement: this.currentWeakness,
      telegraphProgress: 0,
      callout: idx === realIndex ? undefined : MIRAGE_BOASTS[idx % MIRAGE_BOASTS.length],
    }));
  }

  getPhase(): 1 | 2 | 3 {
    if (this.hp > 200) return 1;
    if (this.hp > 100) return 2;
    return 3;
  }

  getRealHead(): HydraHeadRenderState {
    return this.heads.find((h) => h.isReal) ?? this.heads[0];
  }

  update(ctx: HydraUpdateContext): void {
    if (this.hitFlash > 0) {
      this.hitFlash = Math.max(0, this.hitFlash - ctx.dt);
    }

    if (this.tamed) {
      this.tameAnimProgress = Math.min(1, this.tameAnimProgress + ctx.dt / 0.6);
      return;
    }

    // Gentle sinusoidal bobbing for all 3 heads
    for (let i = 0; i < this.heads.length; i++) {
      const h = this.heads[i];
      h.x = this.x - 84 + Math.cos(ctx.time * 1.8 + i * 2.1) * 16;
      h.y = this.y + (i - 1) * 96 + Math.sin(ctx.time * 2.4 + i * 1.9) * 18;
    }

    // Periodic playful speech-ring / confetti-puff hazards
    this.projectileTimer -= ctx.dt;
    if (this.projectileTimer <= 0) {
      this.projectileTimer = this.getPhase() === 3 ? 2.4 : 3.2;
      const shooter = this.getRealHead();
      const angle = Math.atan2(ctx.playerY - shooter.y, ctx.playerX - shooter.x);
      ctx.hazards.push({
        id: `hydra-puff-${Date.now()}-${Math.random()}`,
        x: shooter.x - 12,
        y: shooter.y,
        vx: Math.cos(angle) * 145,
        vy: Math.sin(angle) * 145,
        r: 12,
        color: PALETTE.runeConstraints,
        kind: 'speech_ring',
        life: 4.5,
      });
    }

    // 10s Head Shuffle Cycle
    this.shuffleTimer -= ctx.dt;
    if (this.shuffleTimer <= 0) {
      this.shuffleTimer = 10;
      const newReal = Math.floor(Math.random() * 3);
      this.setupHeads(newReal);
      this.cycleStep = 'idle';
      this.stepTimer = 1.2;
      this.breathWarningSpoken = false;
      ctx.familiars.blackboard.hydraVerified = false;
      ctx.familiars.blackboard.resonanceActive = false;
      ctx.effects.spawnRipple(this.x - 40, this.y, 120, PALETTE.meterXp, 0.5, 2.5);
      ctx.effects.spawnCallout(this.x - 40, this.y - 90, 'Heads Shuffled!', PALETTE.runeGoalGlow, 0.95);
      ctx.sfx.speakHint('Heads shuffled! Find the real head again.');
    }

    // 4-Beat Swarm Resonance Relay Loop
    const realHead = this.getRealHead();
    const scoutRt = ctx.familiars.runtimes.scout_sprite;
    const criticRt = ctx.familiars.runtimes.critic_wisp;
    const wardRt = ctx.familiars.runtimes.ward_golem;

    const scoutReady = scoutRt.unlocked && scoutRt.misbehavior === 'none' && Boolean(ctx.familiars.getConfigFor('scout_sprite')?.enabled);
    const criticReady = criticRt.unlocked && criticRt.misbehavior === 'none' && Boolean(ctx.familiars.getConfigFor('critic_wisp')?.enabled);
    const wardReady = wardRt.unlocked && wardRt.misbehavior === 'none' && Boolean(ctx.familiars.getConfigFor('ward_golem')?.enabled);

    this.stepTimer -= ctx.dt;

    if (this.cycleStep === 'idle' && this.stepTimer <= 0) {
      // Beat 1: Scout Sprite inspects shadows & collar rune
      if (scoutReady) {
        ctx.familiars.blackboard.hydraRealHeadId = realHead.id;
        ctx.familiars.blackboard.hydraWeakness = realHead.weaknessElement;
        scoutRt.callout = `Solid! Weak to ${realHead.weaknessElement}!`;
        scoutRt.calloutTimer = 2.4;
        ctx.effects.spawnBeam(scoutRt.x, scoutRt.y, realHead.x, realHead.y, PALETTE.runeContext, 'tether', 0.9, 3.5);
        ctx.onCoachCaption(
          'Scout',
          `Found the real head! It's solid, not see-through, and weak to ${realHead.weaknessElement}!`,
          'swarm'
        );
        this.cycleStep = 'scout_marked';
        this.stepTimer = 0.55;
      } else {
        this.cycleStep = 'scout_marked';
        this.stepTimer = 2.5;
      }
    } else if (this.cycleStep === 'scout_marked' && this.stepTimer <= 0) {
      // Beat 2: Critic Wisp Fact-Check Pulse pops the 2 Mirage Heads!
      if (criticReady) {
        ctx.effects.spawnRipple(criticRt.x, criticRt.y, 180, PALETTE.runeVerification, 0.5, 3);
        for (const h of this.heads) {
          if (!h.isReal) {
            h.miragePopped = true;
            ctx.effects.spawnConfettiPoof(h.x, h.y, 10);
            ctx.effects.spawnCallout(h.x, h.y - 16, '✗ Mirage Cleared!', PALETTE.runeVerificationGlow, 0.9);
          } else {
            h.verified = true;
          }
        }
        ctx.familiars.blackboard.hydraVerified = true;
        criticRt.callout = '✓ Real Core Verified!';
        criticRt.calloutTimer = 2.4;
        ctx.onCoachCaption('Critic', 'Mirage heads popped! Real Core is open for 4.5s!', 'swarm');
      } else {
        ctx.onCoachCaption('Archmage', 'Tip: Enable Critic Wisp Verification at the Shrine to pop the Mirage Heads!', 'info');
      }
      this.cycleStep = 'critic_verified';
      this.stepTimer = 0.8;
      this.breathWarningSpoken = false;
    } else if (this.cycleStep === 'critic_verified') {
      // Beat 3: Real Head inhales Glitter-Confetti Breath (telegraph 1.6s)
      if (!wardReady && !this.breathWarningSpoken) {
        this.breathWarningSpoken = true;
        ctx.sfx.speakHint('Hydra inhaling! Set Ward guardrails!', true);
      }
      realHead.telegraphProgress = Math.min(1, realHead.telegraphProgress + ctx.dt / 1.6);
      if (realHead.telegraphProgress >= 1) {
        realHead.telegraphProgress = 0;
        if (wardReady) {
          wardRt.callout = 'Breath blocked! Safe to cast!';
          wardRt.calloutTimer = 2.4;
          wardRt.shieldAngle = 0;
          wardRt.state = 'SYNERGY_LINK';
          wardRt.stateTimer = 4.2;
          ctx.effects.spawnRipple(ctx.playerX + 42, ctx.playerY, 64, PALETTE.runeConstraints, 0.45, 3.5);
          ctx.sfx.playShieldBlock();

          // Beat 4: Activate Swarm Resonance!
          if (ctx.familiars.isSwarmResonanceReady()) {
            ctx.familiars.blackboard.resonanceActive = true;
            ctx.familiars.blackboard.resonanceTimer = 4.8;
            ctx.effects.spawnCallout(ctx.playerX, ctx.playerY - 56, 'SWARM RESONANCE!', PALETTE.feedbackCrit, 1.15);
            ctx.sfx.speakHint(`Swarm Resonance open! Strike with ${realHead.weaknessElement}!`, true);
            ctx.onCoachCaption(
              'Ward',
              `Breath blocked! Swarm Resonance active — cast with ${realHead.weaknessElement} for 2x Clarity!`,
              'swarm'
            );
          }
        } else {
          // Gentle non-violent breath pushback + comic dizzy stars
          ctx.effects.spawnConfettiPoof(ctx.playerX, ctx.playerY, 8);
          ctx.onPlayerPushedByBreath();
          ctx.onCoachCaption(
            'Archmage',
            'Configure Ward Golem guardrails at the Shrine to block the Glitter-Confetti Breath!',
            'miscast'
          );
        }
        this.cycleStep = 'resonance_open';
        this.stepTimer = 4.5;
      }
    }
  }

  /**
   * Apply a player cast against the Hydra. Returns { hitReal, resolveReduced, crownKnocked, tamedNow, swarmFinisher }.
   */
  applyPlayerCast(
    basePower: number,
    transcript: string,
    hasVerification: boolean,
    swarmResonanceActive: boolean,
    effects: EffectsManager,
    sfx: SoundEffects
  ): {
    hitReal: boolean;
    resolveReduced: number;
    crownKnocked: boolean;
    tamedNow: boolean;
    swarmFinisher: boolean;
  } {
    if (this.tamed) {
      return { hitReal: false, resolveReduced: 0, crownKnocked: false, tamedNow: false, swarmFinisher: false };
    }

    const realHead = this.getRealHead();
    const unpoppedMirages = this.heads.filter((h) => !h.isReal && !h.miragePopped);

    // If mirages are still up and the player didn't verify, 45% chance a mirage intercepts with a squeaky bounce!
    if (unpoppedMirages.length > 0 && !realHead.verified && !hasVerification && Math.random() < 0.45) {
      const decoy = unpoppedMirages[0];
      sfx.playMirageSqueak();
      effects.spawnConfettiPoof(decoy.x, decoy.y, 6);
      effects.spawnCallout(decoy.x, decoy.y - 24, 'Squeak! Mirage!', PALETTE.feedbackMiscast, 1);
      return { hitReal: false, resolveReduced: 0, crownKnocked: false, tamedNow: false, swarmFinisher: false };
    }

    // Check if transcript mentions Scout's weakness element or verification
    const lower = transcript.toLowerCase();
    const mentionedElement =
      lower.includes(realHead.weaknessElement.toLowerCase()) ||
      (realHead.weaknessElement === 'Frost' && lower.includes('ice')) ||
      (realHead.weaknessElement === 'Spark' && (lower.includes('lightning') || lower.includes('bolt'))) ||
      (realHead.weaknessElement === 'Sun' && (lower.includes('solar') || lower.includes('light')));

    const swarmFinisher = swarmResonanceActive && (mentionedElement || basePower >= 90);
    let resolveReduced = Math.round(basePower);
    if (swarmFinisher) {
      resolveReduced = Math.max(105, Math.round(basePower * 1.35));
    } else if (mentionedElement) {
      resolveReduced = Math.round(basePower * 1.2);
    }

    const prevCrowns = this.crownsRemaining;
    this.hp = Math.max(0, this.hp - resolveReduced);
    this.hitFlash = 0.22;
    this.crownsRemaining = Math.ceil(this.hp / 100);
    const crownKnocked = this.crownsRemaining < prevCrowns;

    if (crownKnocked) {
      effects.spawnConfettiPoof(realHead.x, realHead.y, 18);
      effects.spawnCallout(
        this.x - 30,
        this.y - 75,
        this.hp <= 0 ? 'Hydra Tamed & Fact-Checked!' : 'Crown Knocked Off!',
        PALETTE.feedbackCrit,
        1.15
      );
    }

    let tamedNow = false;
    if (this.hp <= 0) {
      this.tamed = true;
      this.tameAnimProgress = 0;
      tamedNow = true;
      sfx.playVictory();
      effects.spawnConfettiPoof(this.x, this.y, 26);
    }

    if (swarmFinisher) {
      effects.spawnArcadeSplash(
        '⚡ TRIAD RESONANCE!!',
        tamedNow
          ? 'Hydra Tamed & Fact-Checked!'
          : crownKnocked
            ? 'Crown Knocked Off! • 2x Clarity!'
            : `${realHead.weaknessElement.toUpperCase()} FINISHER • 2x CLARITY!`,
        PALETTE.feedbackCrit,
        PALETTE.runeContext
      );
    } else if (crownKnocked) {
      effects.spawnArcadeSplash(
        tamedNow ? 'HYDRA TAMED!!' : 'CROWN KNOCKED OFF!!',
        tamedNow
          ? 'Fact-Checked & Sleeping!'
          : `${this.crownsRemaining} Crown${this.crownsRemaining === 1 ? '' : 's'} Left`,
        PALETTE.feedbackCrit,
        PALETTE.runeVerification
      );
    }

    return { hitReal: true, resolveReduced, crownKnocked, tamedNow, swarmFinisher };
  }

  getRenderState(): HydraRenderState {
    return {
      x: this.x,
      y: this.y,
      hp: this.hp,
      maxHp: this.maxHp,
      crownsRemaining: this.crownsRemaining,
      tamed: this.tamed,
      tameAnimProgress: this.tameAnimProgress,
      hitFlash: this.hitFlash,
      heads: this.heads,
    };
  }

  getHudState(active: boolean, swarmResonanceActive: boolean): BossHudState {
    const realHead = this.getRealHead();
    return {
      active,
      name: 'The Hallucination Hydra',
      resolve: this.hp,
      maxResolve: this.maxHp,
      crownsRemaining: this.crownsRemaining,
      totalCrowns: 3,
      phase: this.getPhase(),
      tamed: this.tamed,
      swarmResonanceActive,
      activeWeakness: realHead?.verified || this.cycleStep !== 'idle' ? realHead.weaknessElement : null,
    };
  }
}

export interface BattleHydraHeadSpec {
  id: 'tall_tale' | 'mirage' | 'ramble';
  slot: 'top' | 'middle' | 'bottom';
  name: string;
  isReal: boolean;
  weakness: 'Frost' | 'Spark' | 'Sun';
  boast?: string;
}

/**
 * Turn-based battle helper: generates the 3 Hydra head slots (1 real with shadow + 2 mirages)
 * and rotates the real head cleanly during ENEMY_TURN shuffles.
 */
export function buildBattleHydraHeads(
  realIndex: number,
  weakness?: 'Frost' | 'Spark' | 'Sun'
): BattleHydraHeadSpec[] {
  const safeReal = ((realIndex % 3) + 3) % 3;
  const activeWeakness = weakness ?? ELEMENTS[Math.floor(Math.random() * ELEMENTS.length)];
  const slots: Array<'top' | 'middle' | 'bottom'> = ['top', 'middle', 'bottom'];
  const ids: Array<'tall_tale' | 'mirage' | 'ramble'> = ['tall_tale', 'mirage', 'ramble'];
  const names = ['Crown Head (Top)', 'Visor Head (Middle)', 'Collar Head (Bottom)'];

  return slots.map((slot, idx) => ({
    id: ids[idx],
    slot,
    name: names[idx],
    isReal: idx === safeReal,
    weakness: activeWeakness,
    boast: idx === safeReal ? undefined : MIRAGE_BOASTS[idx % MIRAGE_BOASTS.length],
  }));
}

export function pickNextHydraRealIndex(prevRealIndex: number): number {
  const candidates = [0, 1, 2].filter((i) => i !== prevRealIndex);
  return candidates[Math.floor(Math.random() * candidates.length)] ?? 0;
}
