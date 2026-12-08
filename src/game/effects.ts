// Particles, non-violent poofs, sound-off visual ripples, geometric rune rings,
// multi-layered glow cores, tapered spark trails, beams, callouts, gilded scrolls & camera shake.
// Respects reducedMotion setting everywhere.

import { CONFETTI_COLORS, PALETTE } from './palette.ts';
import type { PlayerElement } from './types.ts';

export interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  color: string;
  alpha: number;
  life: number;
  maxLife: number;
  shape: 'circle' | 'star' | 'bubble' | 'page' | 'butterfly' | 'spark' | 'rock' | 'water_bubble' | 'droplet';
  rotation: number;
  vRot: number;
  gravity?: number;
  prevX?: number;
  prevY?: number;
  glow?: boolean;
}

export interface VisualRipple {
  x: number;
  y: number;
  radius: number;
  maxRadius: number;
  color: string;
  life: number;
  maxLife: number;
  lineWidth: number;
  kind?: 'shockwave' | 'rune' | 'shield';
  rotation?: number;
  secondaryColor?: string;
}

export interface FloatingCallout {
  x: number;
  y: number;
  vy: number;
  text: string;
  color: string;
  life: number;
  maxLife: number;
  scale: number;
}

export interface SpellBeam {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  color: string;
  secondaryColor?: string;
  life: number;
  maxLife: number;
  width: number;
  kind: 'crit' | 'solid' | 'tether' | 'verify' | 'flame' | 'lightning' | 'water_jet';
}

export interface ArcadeSplash {
  text: string;
  subtext?: string;
  color: string;
  accentColor: string;
  elapsed: number;
  life: number;
  maxLife: number;
  yOffset: number;
  seed: number;
}

const MAX_PARTICLES = 260;

export class EffectsManager {
  particles: Particle[] = [];
  ripples: VisualRipple[] = [];
  callouts: FloatingCallout[] = [];
  beams: SpellBeam[] = [];
  splashes: ArcadeSplash[] = [];

  reducedMotion = false;

  // Damped camera punch/shake (4px / 140ms on Critical Clarity)
  private shakeTime = 0;
  private shakeDuration = 0.14;
  private shakeMagnitude = 0;
  private shakeSeed = 0;

  // Hit-stop freeze timer (60ms on Critical Clarity)
  hitStopTimer = 0;

  setReducedMotion(enabled: boolean): void {
    this.reducedMotion = enabled;
  }

  triggerCameraShake(magnitude = 4, durationSec = 0.14): void {
    if (this.reducedMotion) return;
    this.shakeMagnitude = Math.max(this.shakeMagnitude, magnitude);
    this.shakeDuration = durationSec;
    this.shakeTime = durationSec;
    this.shakeSeed = Math.random() * 100;
  }

  triggerHitStop(durationSec = 0.06): void {
    if (this.reducedMotion) return;
    this.hitStopTimer = Math.max(this.hitStopTimer, durationSec);
  }

  getCameraOffset(): { x: number; y: number } {
    if (this.reducedMotion || this.shakeTime <= 0) {
      return { x: 0, y: 0 };
    }
    const ratio = this.shakeTime / Math.max(0.001, this.shakeDuration);
    const amp = this.shakeMagnitude * ratio;
    const t = this.shakeTime * 70 + this.shakeSeed;
    return {
      x: Math.cos(t) * amp,
      y: Math.sin(t * 1.3) * amp,
    };
  }

  private pushParticle(p: Particle): void {
    if (this.particles.length >= MAX_PARTICLES) {
      this.particles.shift();
    }
    p.prevX = p.x;
    p.prevY = p.y;
    this.particles.push(p);
  }

  spawnRipple(
    x: number,
    y: number,
    maxRadius: number,
    color: string,
    maxLife = 0.42,
    lineWidth = 2.5,
    kind: VisualRipple['kind'] = 'shockwave',
    secondaryColor?: string
  ): void {
    this.ripples.push({
      x,
      y,
      radius: 8,
      maxRadius,
      color,
      life: maxLife,
      maxLife,
      lineWidth,
      kind,
      rotation: Math.random() * Math.PI * 2,
      secondaryColor,
    });
  }

  spawnCallout(x: number, y: number, text: string, color: string = PALETTE.textPrimary, scale = 1): void {
    // Anti-overlap: if any active callout is within |dx|<85 and |dy|<26, nudge y upward by 26px (up to 4 times)
    let adjY = y;
    for (let attempt = 0; attempt < 4; attempt++) {
      const collides = this.callouts.some(
        (c) => Math.abs(c.x - x) < 85 && Math.abs(c.y - adjY) < 26
      );
      if (!collides) break;
      adjY -= 26;
    }

    this.callouts.push({
      x,
      y: adjY,
      vy: -36,
      text,
      color,
      life: 1.15,
      maxLife: 1.15,
      scale,
    });
  }

  /**
   * Japanese arcade-style kinetic combo/action splash banner.
   * Updates with realDt so it remains snappy during Bullet Time.
   */
  spawnArcadeSplash(
    text: string,
    subtext?: string,
    color: string = PALETTE.feedbackCrit,
    accentColor: string = PALETTE.runeContext
  ): void {
    // Keep at most 2 concurrent splashes so playfield stays clean
    if (this.splashes.length >= 2) {
      this.splashes.shift();
    }
    // Stagger vertically if another splash is still active
    const yOffset = this.splashes.length > 0 && this.splashes[0].yOffset === 0 ? 64 : 0;
    const maxLife = 1.15;
    this.splashes.push({
      text,
      subtext,
      color,
      accentColor,
      elapsed: 0,
      life: maxLife,
      maxLife,
      yOffset,
      seed: Math.random() * 100,
    });
  }

  spawnBeam(
    x1: number,
    y1: number,
    x2: number,
    y2: number,
    color: string,
    kind: SpellBeam['kind'],
    maxLife = 0.28,
    width = 6,
    secondaryColor?: string
  ): void {
    this.beams.push({
      x1,
      y1,
      x2,
      y2,
      color,
      secondaryColor,
      life: maxLife,
      maxLife,
      width,
      kind,
    });
  }

  /** Star-confetti poof when an Imp is Clarified / Tamed / Banished or Mirage popped */
  spawnConfettiPoof(x: number, y: number, count = 12): void {
    const actualCount = this.reducedMotion ? Math.max(4, Math.round(count * 0.3)) : count;
    this.spawnRipple(x, y, 56, PALETTE.feedbackCrit, 0.38, 2.8, 'shockwave', '#FFF9EA');
    this.spawnRipple(x, y, 42, PALETTE.runeGoal, 0.34, 1.8, 'rune', PALETTE.runeGoalGlow);
    for (let i = 0; i < actualCount; i++) {
      const angle = (Math.PI * 2 * i) / actualCount + (Math.random() - 0.5) * 0.4;
      const speed = 72 + Math.random() * 105;
      this.pushParticle({
        x,
        y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 22,
        size: 5 + Math.random() * 4,
        color: CONFETTI_COLORS[i % CONFETTI_COLORS.length],
        alpha: 1,
        life: 0.65 + Math.random() * 0.25,
        maxLife: 0.9,
        shape: i % 4 === 0 ? 'spark' : 'star',
        rotation: Math.random() * Math.PI * 2,
        vRot: (Math.random() - 0.5) * 8,
        gravity: 90,
        glow: true,
      });
    }
  }

  /** Golden-rainbow starburst impact for Critical Clarity (>= 0.85) */
  spawnCritBurst(x: number, y: number, originX: number, originY: number): void {
    this.triggerCameraShake(4.2, 0.14);
    this.triggerHitStop(0.06);
    this.spawnBeam(originX, originY, x, y, PALETTE.feedbackCrit, 'crit', 0.36, 10, PALETTE.runeContext);
    this.spawnRipple(originX, originY, 42, PALETTE.runeGoal, 0.32, 2, 'rune', PALETTE.runeGoalGlow);
    this.spawnRipple(x, y, 86, PALETTE.feedbackCrit, 0.46, 3.6, 'shockwave', '#FFF9EA');
    this.spawnRipple(x, y, 60, PALETTE.runeContext, 0.38, 2.2, 'rune', PALETTE.runeContextGlow);
    this.spawnConfettiPoof(x, y, 16);
  }

  /** Crisp cerulean impact for Solid Spell (0.55-0.84) */
  spawnSolidSplash(x: number, y: number, originX: number, originY: number): void {
    this.spawnBeam(originX, originY, x, y, PALETTE.feedbackSolid, 'solid', 0.26, 5.5, PALETTE.runeContextGlow);
    this.spawnRipple(originX, originY, 32, PALETTE.runeContext, 0.26, 1.8, 'rune', PALETTE.runeContextGlow);
    this.spawnRipple(x, y, 52, PALETTE.feedbackSolid, 0.36, 2.8, 'shockwave', '#E0F2FE');
    const count = this.reducedMotion ? 4 : 10;
    for (let i = 0; i < count; i++) {
      const angle = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.35;
      const speed = 55 + Math.random() * 85;
      this.pushParticle({
        x,
        y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        size: 3.8 + Math.random() * 2.5,
        color: i % 2 === 0 ? PALETTE.feedbackSolid : PALETTE.runeContextGlow,
        alpha: 1,
        life: 0.46,
        maxLife: 0.46,
        shape: 'spark',
        rotation: angle,
        vRot: 0,
        glow: true,
      });
    }
  }

  /**
   * Preloaded elemental spell VFX:
   * - fire: blazing expanding fire ring + flame bolt + ember sparks + casting rune ring
   * - thunder: crackling thunder ring + jagged zigzag lightning beam + electric rune ring
   * - water: water splash arcs + translucent rising water bubbles + aqua ring
   * - rock: faceted tumbling boulders thrown from wizard to target + earthen shield/shockwave ring
   */
  spawnElementalCast(
    element: PlayerElement,
    originX: number,
    originY: number,
    targetX: number,
    targetY: number,
    isCrit: boolean
  ): void {
    if (isCrit) {
      this.triggerCameraShake(element === 'rock' ? 5.5 : 4.2, 0.15);
      this.triggerHitStop(0.06);
      this.spawnConfettiPoof(targetX, targetY, 12);
    } else if (element === 'rock') {
      this.triggerCameraShake(2.5, 0.1);
    }

    const dx = targetX - originX;
    const dy = targetY - originY;

    if (element === 'fire') {
      // Blazing expanding fire rings + flame bolt + rising ember sparks
      this.spawnBeam(
        originX,
        originY,
        targetX,
        targetY,
        '#DC6B24',
        'flame',
        isCrit ? 0.38 : 0.28,
        isCrit ? 11 : 7.5,
        '#F6D365'
      );
      this.spawnRipple(originX, originY, 38, '#E58A3C', 0.28, 2, 'rune', '#FDE68A');
      this.spawnRipple(targetX, targetY, isCrit ? 98 : 68, '#DC6B24', 0.48, isCrit ? 4.5 : 3.2, 'shockwave', '#FEF08A');
      this.spawnRipple(targetX, targetY, isCrit ? 66 : 46, '#E6A82E', 0.38, 2.4, 'rune', '#FFF7D1');

      const emberCount = this.reducedMotion ? 6 : isCrit ? 24 : 15;
      const fireColors = ['#DC6B24', '#C84B31', '#E6A82E', '#F8DF9B'];
      for (let i = 0; i < emberCount; i++) {
        const alongBeam = i < Math.floor(emberCount * 0.35);
        const t = alongBeam ? Math.random() : 1;
        const px = originX + dx * t + (Math.random() - 0.5) * 18;
        const py = originY + dy * t + (Math.random() - 0.5) * 18;
        const angle = Math.random() * Math.PI * 2;
        const speed = alongBeam ? 28 + Math.random() * 48 : 75 + Math.random() * 120;
        this.pushParticle({
          x: px,
          y: py,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed - 35,
          size: 3.5 + Math.random() * 3.5,
          color: fireColors[i % fireColors.length],
          alpha: 1,
          life: 0.45 + Math.random() * 0.3,
          maxLife: 0.75,
          shape: i % 3 === 0 ? 'circle' : 'spark',
          rotation: angle,
          vRot: (Math.random() - 0.5) * 6,
          gravity: -40,
          glow: true,
        });
      }
      return;
    }

    if (element === 'thunder') {
      // Crackling thunder rings + jagged zigzag lightning beam(s)
      this.spawnBeam(
        originX,
        originY,
        targetX,
        targetY,
        '#2E8BC0',
        'lightning',
        isCrit ? 0.38 : 0.28,
        isCrit ? 8.5 : 6,
        '#F6D365'
      );
      if (isCrit && !this.reducedMotion) {
        // Secondary forked lightning arc on Critical
        this.spawnBeam(
          originX,
          originY,
          targetX + (Math.random() - 0.5) * 28,
          targetY + (Math.random() - 0.5) * 28,
          '#E6A82E',
          'lightning',
          0.3,
          4.5,
          '#FAF3E0'
        );
      }
      this.spawnRipple(originX, originY, 36, '#38BDF8', 0.26, 2, 'rune', '#FEF08A');
      this.spawnRipple(targetX, targetY, isCrit ? 94 : 66, '#2E8BC0', 0.42, isCrit ? 4.2 : 3, 'shockwave', '#E0F2FE');
      this.spawnRipple(targetX, targetY, isCrit ? 62 : 42, '#E6A82E', 0.34, 2.2, 'rune', '#FFFBEB');

      const sparkCount = this.reducedMotion ? 5 : isCrit ? 22 : 14;
      const thunderColors = ['#F6D365', '#2E8BC0', '#FAF3E0', '#A5D8F3'];
      for (let i = 0; i < sparkCount; i++) {
        const angle = (Math.PI * 2 * i) / sparkCount + (Math.random() - 0.5) * 0.35;
        const speed = 92 + Math.random() * 125;
        this.pushParticle({
          x: targetX,
          y: targetY,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed,
          size: 3.5 + Math.random() * 3,
          color: thunderColors[i % thunderColors.length],
          alpha: 1,
          life: 0.32 + Math.random() * 0.22,
          maxLife: 0.54,
          shape: 'spark',
          rotation: angle,
          vRot: 0,
          glow: true,
        });
      }
      return;
    }

    if (element === 'water') {
      // Water splash arcs + translucent rising water bubbles
      this.spawnBeam(
        originX,
        originY,
        targetX,
        targetY,
        '#2B8CC4',
        'water_jet',
        isCrit ? 0.34 : 0.26,
        isCrit ? 9 : 6.5,
        '#D6EEFA'
      );
      this.spawnRipple(originX, originY, 34, '#38BDF8', 0.28, 1.8, 'rune', '#E0F2FE');
      this.spawnRipple(targetX, targetY, isCrit ? 90 : 64, '#2E8BC0', 0.48, 3.2, 'shockwave', '#E0F2FE');
      this.spawnRipple(targetX, targetY, isCrit ? 58 : 40, '#D6EEFA', 0.36, 2.2, 'shield', '#7DD3FC');

      // Arcing splash droplets
      const splashCount = this.reducedMotion ? 5 : isCrit ? 16 : 10;
      for (let i = 0; i < splashCount; i++) {
        const angle = -Math.PI + (Math.PI * i) / Math.max(1, splashCount - 1) + (Math.random() - 0.5) * 0.25;
        const speed = 78 + Math.random() * 98;
        this.pushParticle({
          x: targetX + (Math.random() - 0.5) * 14,
          y: targetY + (Math.random() - 0.5) * 10,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed - 35,
          size: 4 + Math.random() * 3,
          color: i % 2 === 0 ? '#0EA5E9' : '#7DD3FC',
          alpha: 0.95,
          life: 0.48 + Math.random() * 0.24,
          maxLife: 0.72,
          shape: 'droplet',
          rotation: angle,
          vRot: 0,
          gravity: 210,
        });
      }

      // Translucent rising water bubbles
      const bubbleCount = this.reducedMotion ? 4 : isCrit ? 14 : 9;
      for (let i = 0; i < bubbleCount; i++) {
        this.pushParticle({
          x: targetX + (Math.random() - 0.5) * 56,
          y: targetY + (Math.random() - 0.5) * 32,
          vx: (Math.random() - 0.5) * 28,
          vy: -48 - Math.random() * 52,
          size: 5 + Math.random() * 6,
          color: i % 2 === 0 ? '#38BDF8' : '#BAE6FD',
          alpha: 0.85,
          life: 0.75 + Math.random() * 0.35,
          maxLife: 1.1,
          shape: 'water_bubble',
          rotation: 0,
          vRot: 0,
          gravity: -28,
        });
      }
      return;
    }

    // element === 'rock': Faceted tumbling boulders thrown from wizard to target + earthen shield/shockwave ring
    this.spawnRipple(originX, originY, 34, '#A86E34', 0.28, 2, 'shield', '#E2D7BE');
    this.spawnRipple(targetX, targetY, isCrit ? 98 : 70, '#A86E34', 0.52, isCrit ? 5 : 3.6, 'shockwave', '#E8DFC8');
    this.spawnRipple(targetX, targetY, isCrit ? 66 : 46, '#C7B899', 0.4, 2.5, 'shield', '#FAF3E0');

    const boulderCount = this.reducedMotion ? 3 : isCrit ? 7 : 5;
    const rockColors = ['#8A7B61', '#A89A80', '#A86E34', '#6E5D46'];
    for (let i = 0; i < boulderCount; i++) {
      const flightTime = 0.24 + i * 0.035;
      const spreadX = (Math.random() - 0.5) * 26;
      const spreadY = (Math.random() - 0.5) * 22;
      const gravity = 280;
      const vx = (dx + spreadX) / flightTime;
      const vy = (dy + spreadY - 0.5 * gravity * flightTime * flightTime) / flightTime;
      this.pushParticle({
        x: originX + (Math.random() - 0.5) * 14,
        y: originY + (Math.random() - 0.5) * 14,
        vx,
        vy,
        size: (isCrit ? 8 : 6.5) + Math.random() * 4,
        color: rockColors[i % rockColors.length],
        alpha: 1,
        life: flightTime + 0.14,
        maxLife: flightTime + 0.14,
        shape: 'rock',
        rotation: Math.random() * Math.PI * 2,
        vRot: (Math.random() > 0.5 ? 1 : -1) * (8 + Math.random() * 6),
        gravity,
      });
    }

    // Stone impact rubble shards + golden dust sparks at target
    const shardCount = this.reducedMotion ? 4 : isCrit ? 14 : 9;
    for (let i = 0; i < shardCount; i++) {
      const angle = Math.random() * Math.PI * 2;
      const speed = 58 + Math.random() * 95;
      this.pushParticle({
        x: targetX + (Math.random() - 0.5) * 12,
        y: targetY + (Math.random() - 0.5) * 12,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 45,
        size: 4 + Math.random() * 3.5,
        color: rockColors[i % rockColors.length],
        alpha: 1,
        life: 0.48 + Math.random() * 0.24,
        maxLife: 0.72,
        shape: i % 4 === 0 ? 'spark' : 'rock',
        rotation: Math.random() * Math.PI * 2,
        vRot: (Math.random() - 0.5) * 12,
        gravity: 240,
      });
    }
  }

  /** Whimsical lilac puff cloud for Miscast (< 0.55) */
  spawnMiscastPuff(x: number, y: number): void {
    this.spawnRipple(x, y, 46, PALETTE.feedbackMiscast, 0.38, 2.2, 'shockwave', '#F5D0FE');
    const count = this.reducedMotion ? 4 : 10;
    for (let i = 0; i < count; i++) {
      const angle = Math.random() * Math.PI * 2;
      const speed = 25 + Math.random() * 55;
      this.pushParticle({
        x: x + (Math.random() - 0.5) * 14,
        y: y + (Math.random() - 0.5) * 14,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 18,
        size: 6 + Math.random() * 6,
        color: i % 2 === 0 ? PALETTE.feedbackMiscast : '#F5D0FE',
        alpha: 0.9,
        life: 0.65,
        maxLife: 0.65,
        shape: 'bubble',
        rotation: 0,
        vRot: 0,
      });
    }
  }

  /** Comic harmless singe-hop spark puff when walking onto an unguarded stationary Protection Ring */
  spawnRingSingeBounce(x: number, y: number, element: PlayerElement, label: string | null = "Oops! Didn't say 'move with me'!"): void {
    const colorMap: Record<PlayerElement, string> = {
      fire: '#DC6B24',
      thunder: '#E6A82E',
      water: '#2E8BC0',
      rock: '#A86E34',
    };
    const accent = colorMap[element];
    this.spawnRipple(x, y, 50, accent, 0.36, 3, 'shield', '#FFF9EA');
    const count = this.reducedMotion ? 4 : 10;
    for (let i = 0; i < count; i++) {
      const angle = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.4;
      const speed = 55 + Math.random() * 75;
      this.pushParticle({
        x,
        y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 25,
        size: 4 + Math.random() * 3,
        color: i % 2 === 0 ? accent : '#FFFFFF',
        alpha: 1,
        life: 0.48,
        maxLife: 0.48,
        shape: element === 'water' ? 'water_bubble' : element === 'rock' ? 'rock' : 'spark',
        rotation: angle,
        vRot: (Math.random() - 0.5) * 8,
        gravity: element === 'water' ? -20 : 120,
        glow: true,
      });
    }
    if (label) this.spawnCallout(x, y - 42, label, PALETTE.feedbackMiscast, 0.96);
  }

  /** Sparkle dash trail for Arcane Hop */
  spawnHopSparkles(x: number, y: number): void {
    const count = this.reducedMotion ? 2 : 6;
    for (let i = 0; i < count; i++) {
      this.pushParticle({
        x: x + (Math.random() - 0.5) * 16,
        y: y + (Math.random() - 0.5) * 16,
        vx: (Math.random() - 0.5) * 32,
        vy: (Math.random() - 0.5) * 32 - 12,
        size: 3 + Math.random() * 2.5,
        color: i % 2 === 0 ? PALETTE.runeGoal : PALETTE.runeContextGlow,
        alpha: 1,
        life: 0.36,
        maxLife: 0.36,
        shape: i % 3 === 0 ? 'spark' : 'star',
        rotation: Math.random() * Math.PI,
        vRot: 4,
        glow: true,
      });
    }
  }

  /** Gentle butterfly particles for Scout Sprite's Butterfly Distraction failure state */
  spawnButterfly(x: number, y: number): void {
    this.pushParticle({
      x,
      y,
      vx: (Math.random() - 0.5) * 40,
      vy: -18 - Math.random() * 22,
      size: 6,
      color: PALETTE.runeConstraints,
      alpha: 1,
      life: 1.1,
      maxLife: 1.1,
      shape: 'butterfly',
      rotation: 0,
      vRot: 6,
    });
  }

  /** Floating parchment pages for Over-Explaining failure state */
  spawnParchmentLeak(x: number, y: number): void {
    this.pushParticle({
      x: x + (Math.random() - 0.5) * 18,
      y: y + (Math.random() - 0.5) * 18,
      vx: (Math.random() - 0.5) * 32,
      vy: -24 - Math.random() * 20,
      size: 6,
      color: '#FEF3C7',
      alpha: 0.95,
      life: 0.9,
      maxLife: 0.9,
      shape: 'page',
      rotation: (Math.random() - 0.5) * 0.8,
      vRot: (Math.random() - 0.5) * 4,
    });
  }

  update(dt: number, realDt: number): void {
    if (this.shakeTime > 0) {
      this.shakeTime = Math.max(0, this.shakeTime - realDt);
    }

    // Particles
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life -= dt;
      if (p.life <= 0) {
        this.particles.splice(i, 1);
        continue;
      }
      p.prevX = p.x;
      p.prevY = p.y;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      if (p.gravity) p.vy += p.gravity * dt;
      p.vx *= 0.965;
      p.rotation += p.vRot * dt;
      p.alpha = Math.max(0, p.life / p.maxLife);
    }

    // Ripples
    for (let i = this.ripples.length - 1; i >= 0; i--) {
      const r = this.ripples[i];
      r.life -= dt;
      if (r.life <= 0) {
        this.ripples.splice(i, 1);
        continue;
      }
      const progress = 1 - r.life / r.maxLife;
      // Snappy ease-out cubic for punchy shockwave expansion
      const easeOut = 1 - Math.pow(1 - progress, 3);
      r.radius = 8 + (r.maxRadius - 8) * easeOut;
      if (r.rotation !== undefined && !this.reducedMotion) {
        r.rotation += (r.kind === 'rune' ? 1.8 : 0.7) * dt;
      }
    }

    // Beams
    for (let i = this.beams.length - 1; i >= 0; i--) {
      const b = this.beams[i];
      b.life -= realDt;
      if (b.life <= 0) {
        this.beams.splice(i, 1);
      }
    }

    // Floating callouts (use realDt so callouts stay legible even in slow-mo)
    for (let i = this.callouts.length - 1; i >= 0; i--) {
      const c = this.callouts[i];
      c.life -= realDt;
      if (c.life <= 0) {
        this.callouts.splice(i, 1);
        continue;
      }
      c.y += c.vy * realDt;
      c.vy *= 0.94;
    }

    // Japanese arcade splashes (use realDt so they stay snappy during Bullet Time)
    for (let i = this.splashes.length - 1; i >= 0; i--) {
      const s = this.splashes[i];
      s.elapsed += realDt;
      s.life -= realDt;
      if (s.life <= 0) {
        this.splashes.splice(i, 1);
      }
    }
  }

  render(ctx: CanvasRenderingContext2D): void {
    // 1. Visual Ripples: Radial Shockwaves, Geometric Rune Rings & Shield Rings
    for (const r of this.ripples) {
      this.renderRipple(ctx, r);
    }

    // 2. Spell Beams with Multi-Layered Glow Cores & Impact Starbursts
    for (const b of this.beams) {
      this.renderBeam(ctx, b);
    }

    // 3. Particles with Tapered Spark Trails & Luminous Cores
    for (const p of this.particles) {
      this.renderParticle(ctx, p);
    }

    // 4. Floating Callouts (Inter 18px Bold with crisp obsidian stroke)
    for (const c of this.callouts) {
      const alpha = Math.min(1, (c.life / c.maxLife) * 1.6);
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.font = `700 ${Math.round(18 * c.scale)}px Inter, system-ui, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.lineWidth = 3.5;
      ctx.strokeStyle = PALETTE.void;
      ctx.lineJoin = 'round';
      ctx.strokeText(c.text, c.x, c.y);
      ctx.fillStyle = c.color;
      ctx.fillText(c.text, c.x, c.y);
      ctx.restore();
    }

    // 5. Gilded Parchment Kinetic Splashes
    this.renderArcadeSplashes(ctx);
  }

  private renderRipple(ctx: CanvasRenderingContext2D, r: VisualRipple): void {
    const alpha = Math.max(0, r.life / r.maxLife);
    const kind = r.kind || 'shockwave';
    const rot = r.rotation || 0;
    const highlight = r.secondaryColor || '#FFFDF5';

    ctx.save();
    ctx.translate(r.x, r.y);

    if (kind === 'rune') {
      // Crisp geometric arcane casting/impact rune ring
      ctx.rotate(rot);

      // Soft outer luminous halo
      ctx.globalAlpha = alpha * 0.25;
      ctx.strokeStyle = r.color;
      ctx.lineWidth = r.lineWidth * 2.6;
      ctx.beginPath();
      ctx.arc(0, 0, r.radius, 0, Math.PI * 2);
      ctx.stroke();

      // Main outer rune ring
      ctx.globalAlpha = alpha * 0.9;
      ctx.strokeStyle = r.color;
      ctx.lineWidth = r.lineWidth;
      ctx.beginPath();
      ctx.arc(0, 0, r.radius, 0, Math.PI * 2);
      ctx.stroke();

      // Dashed inner geometric ring
      ctx.strokeStyle = highlight;
      ctx.lineWidth = Math.max(1.2, r.lineWidth * 0.65);
      ctx.setLineDash([6, 5]);
      ctx.beginPath();
      ctx.arc(0, 0, r.radius * 0.78, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);

      // Inscribed 6-point rune star
      ctx.globalAlpha = alpha * 0.55;
      ctx.strokeStyle = highlight;
      ctx.lineWidth = 1.25;
      for (let t = 0; t < 2; t++) {
        ctx.beginPath();
        for (let i = 0; i < 3; i++) {
          const a = (Math.PI * 2 * i) / 3 + t * Math.PI;
          const px = Math.cos(a) * r.radius * 0.94;
          const py = Math.sin(a) * r.radius * 0.94;
          if (i === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        ctx.closePath();
        ctx.stroke();
      }

      // 4 cardinal diamond glyph nodes on the outer perimeter
      ctx.globalAlpha = alpha * 0.95;
      ctx.fillStyle = highlight;
      const nodeR = Math.max(2.2, Math.min(4.5, r.radius * 0.08));
      for (let i = 0; i < 4; i++) {
        const a = (Math.PI / 2) * i;
        const nx = Math.cos(a) * r.radius;
        const ny = Math.sin(a) * r.radius;
        ctx.beginPath();
        ctx.moveTo(nx, ny - nodeR);
        ctx.lineTo(nx + nodeR * 0.7, ny);
        ctx.lineTo(nx, ny + nodeR);
        ctx.lineTo(nx - nodeR * 0.7, ny);
        ctx.closePath();
        ctx.fill();
      }
    } else if (kind === 'shield') {
      // Crystalline hexagonal ward/shield ring
      ctx.rotate(rot * 0.4);
      const drawHex = (rad: number) => {
        ctx.beginPath();
        for (let i = 0; i < 6; i++) {
          const a = (Math.PI / 3) * i;
          const px = Math.cos(a) * rad;
          const py = Math.sin(a) * rad;
          if (i === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        ctx.closePath();
      };

      // Outer glow
      ctx.globalAlpha = alpha * 0.24;
      ctx.strokeStyle = r.color;
      ctx.lineWidth = r.lineWidth * 2.8;
      drawHex(r.radius);
      ctx.stroke();

      // Main crisp hexagonal ward rim
      ctx.globalAlpha = alpha * 0.92;
      ctx.strokeStyle = r.color;
      ctx.lineWidth = r.lineWidth;
      drawHex(r.radius);
      ctx.stroke();

      // Inner bright facet rim
      ctx.globalAlpha = alpha * 0.7;
      ctx.strokeStyle = highlight;
      ctx.lineWidth = Math.max(1.2, r.lineWidth * 0.5);
      drawHex(r.radius * 0.86);
      ctx.stroke();
    } else {
      // Punchy multi-layered radial shockwave
      const dynamicWidth = Math.max(1.2, r.lineWidth * (0.45 + 0.85 * alpha));

      // Soft outer bloom ring
      ctx.globalAlpha = alpha * 0.28;
      ctx.strokeStyle = r.color;
      ctx.lineWidth = dynamicWidth * 2.6;
      ctx.beginPath();
      ctx.arc(0, 0, r.radius, 0, Math.PI * 2);
      ctx.stroke();

      // Primary crisp shockwave ring
      ctx.globalAlpha = alpha * 0.92;
      ctx.strokeStyle = r.color;
      ctx.lineWidth = dynamicWidth;
      ctx.beginPath();
      ctx.arc(0, 0, r.radius, 0, Math.PI * 2);
      ctx.stroke();

      // Hot bright inner crest edge
      ctx.globalAlpha = alpha * 0.78;
      ctx.strokeStyle = highlight;
      ctx.lineWidth = Math.max(1, dynamicWidth * 0.42);
      ctx.beginPath();
      ctx.arc(0, 0, Math.max(2, r.radius - dynamicWidth * 0.45), 0, Math.PI * 2);
      ctx.stroke();

      // Punchy radial impact tick lines during initial burst
      if (alpha > 0.35) {
        ctx.globalAlpha = (alpha - 0.35) * 0.95;
        ctx.strokeStyle = highlight;
        ctx.lineWidth = 1.6;
        ctx.lineCap = 'round';
        const ticks = 8;
        const innerR = r.radius * 0.82;
        const outerR = r.radius * 1.12;
        for (let i = 0; i < ticks; i++) {
          const a = (Math.PI * 2 * i) / ticks + rot;
          ctx.beginPath();
          ctx.moveTo(Math.cos(a) * innerR, Math.sin(a) * innerR);
          ctx.lineTo(Math.cos(a) * outerR, Math.sin(a) * outerR);
          ctx.stroke();
        }
      }
    }

    ctx.restore();
  }

  private renderGlowCore(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    radius: number,
    color: string,
    alpha: number,
    starburst = true
  ): void {
    ctx.save();
    ctx.translate(x, y);

    // Outer luminous bloom
    ctx.globalAlpha = alpha * 0.28;
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(0, 0, radius * 2.1, 0, Math.PI * 2);
    ctx.fill();

    // Mid bright aura
    ctx.globalAlpha = alpha * 0.62;
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(0, 0, radius * 1.15, 0, Math.PI * 2);
    ctx.fill();

    // Crisp white-hot core
    ctx.globalAlpha = alpha * 0.96;
    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath();
    ctx.arc(0, 0, radius * 0.55, 0, Math.PI * 2);
    ctx.fill();

    // Crisp 4-point starburst glint
    if (starburst) {
      const arm = radius * 2.4;
      const thin = radius * 0.28;
      ctx.globalAlpha = alpha * 0.9;
      ctx.fillStyle = '#FFFDF5';
      ctx.beginPath();
      ctx.moveTo(0, -arm);
      ctx.lineTo(thin, -thin);
      ctx.lineTo(arm, 0);
      ctx.lineTo(thin, thin);
      ctx.lineTo(0, arm);
      ctx.lineTo(-thin, thin);
      ctx.lineTo(-arm, 0);
      ctx.lineTo(-thin, -thin);
      ctx.closePath();
      ctx.fill();
    }

    ctx.restore();
  }

  private renderBeam(ctx: CanvasRenderingContext2D, b: SpellBeam): void {
    const alpha = Math.max(0, b.life / b.maxLife);
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    if (b.kind === 'tether' || b.kind === 'verify') {
      ctx.setLineDash([6, 6]);
    }

    if (b.kind === 'crit' || b.kind === 'flame') {
      const dx = b.x2 - b.x1;
      const dy = b.y2 - b.y1;
      const dist = Math.hypot(dx, dy) || 1;
      const nx = -dy / dist;
      const ny = dx / dist;

      // Wide warm outer bloom
      ctx.strokeStyle = b.secondaryColor || PALETTE.runeContext;
      ctx.lineWidth = b.width * 2.5;
      ctx.globalAlpha = alpha * 0.26;
      ctx.beginPath();
      ctx.moveTo(b.x1, b.y1);
      ctx.lineTo(b.x2, b.y2);
      ctx.stroke();

      // Mid outer glow
      ctx.strokeStyle = b.secondaryColor || PALETTE.runeContext;
      ctx.lineWidth = b.width * 1.65;
      ctx.globalAlpha = alpha * 0.52;
      ctx.beginPath();
      ctx.moveTo(b.x1, b.y1);
      ctx.lineTo(b.x2, b.y2);
      ctx.stroke();

      // Main vivid beam body
      ctx.globalAlpha = alpha;
      ctx.strokeStyle = b.color;
      ctx.lineWidth = b.width;
      ctx.beginPath();
      ctx.moveTo(b.x1, b.y1);
      ctx.lineTo(b.x2, b.y2);
      ctx.stroke();

      // Helical undulating energy ribbon wrapped around the beam
      if (!this.reducedMotion && dist > 30) {
        const steps = 14;
        const amp = b.width * 0.75;
        const phase = b.life * 26;
        ctx.strokeStyle = b.secondaryColor || '#FEF08A';
        ctx.lineWidth = Math.max(1.8, b.width * 0.3);
        ctx.globalAlpha = alpha * 0.85;
        ctx.beginPath();
        for (let i = 0; i <= steps; i++) {
          const t = i / steps;
          const env = Math.sin(t * Math.PI);
          const wave = Math.sin(t * Math.PI * 3.5 + phase) * amp * env;
          const px = b.x1 + dx * t + nx * wave;
          const py = b.y1 + dy * t + ny * wave;
          if (i === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        ctx.stroke();
      }

      // Crisp white-hot inner core
      ctx.globalAlpha = alpha;
      ctx.strokeStyle = '#FFFFFF';
      ctx.lineWidth = Math.max(2, b.width * 0.42);
      ctx.beginPath();
      ctx.moveTo(b.x1, b.y1);
      ctx.lineTo(b.x2, b.y2);
      ctx.stroke();

      // Multi-layered muzzle & impact glow cores
      this.renderGlowCore(ctx, b.x1, b.y1, b.width * 0.7, b.secondaryColor || b.color, alpha * 0.8, false);
      this.renderGlowCore(ctx, b.x2, b.y2, b.width * 1.15, b.color, alpha, true);
    } else if (b.kind === 'lightning') {
      // Jagged zigzag lightning bolt + secondary crackling fork
      const segments = 8;
      const dx = b.x2 - b.x1;
      const dy = b.y2 - b.y1;
      const dist = Math.hypot(dx, dy) || 1;
      const nx = -dy / dist;
      const ny = dx / dist;
      const jitterAmp = this.reducedMotion ? 6 : 16;
      const seedPhase = Math.floor(b.life * 32);

      const buildZigzag = (phaseShift: number, ampScale: number) => {
        ctx.beginPath();
        ctx.moveTo(b.x1, b.y1);
        for (let i = 1; i < segments; i++) {
          const t = i / segments;
          const jag = Math.sin(i * 19.7 + (seedPhase + phaseShift) * 7.3) * jitterAmp * ampScale;
          ctx.lineTo(b.x1 + dx * t + nx * jag, b.y1 + dy * t + ny * jag);
        }
        ctx.lineTo(b.x2, b.y2);
      };

      // Wide electric bloom
      ctx.strokeStyle = b.color;
      ctx.lineWidth = b.width * 2.5;
      ctx.globalAlpha = alpha * 0.34;
      buildZigzag(0, 1);
      ctx.stroke();

      // Secondary crisp gold-cyan arc
      ctx.strokeStyle = b.secondaryColor || '#FDE047';
      ctx.lineWidth = b.width;
      ctx.globalAlpha = alpha;
      buildZigzag(0, 1);
      ctx.stroke();

      // Crackling secondary companion filament
      if (!this.reducedMotion) {
        ctx.strokeStyle = '#BAE6FD';
        ctx.lineWidth = Math.max(1.4, b.width * 0.32);
        ctx.globalAlpha = alpha * 0.72;
        buildZigzag(3, 1.35);
        ctx.stroke();
      }

      // White-hot core
      ctx.strokeStyle = '#FFFFFF';
      ctx.lineWidth = Math.max(2, b.width * 0.4);
      ctx.globalAlpha = alpha;
      buildZigzag(0, 1);
      ctx.stroke();

      // Electric impact starburst
      this.renderGlowCore(ctx, b.x2, b.y2, b.width * 1.1, b.secondaryColor || '#FDE047', alpha, true);
    } else if (b.kind === 'water_jet') {
      // Curved aqua splash stream arc with foam crest
      const mx = (b.x1 + b.x2) / 2;
      const my = (b.y1 + b.y2) / 2 - 28;

      ctx.strokeStyle = b.color;
      ctx.lineWidth = b.width * 2.0;
      ctx.globalAlpha = alpha * 0.34;
      ctx.beginPath();
      ctx.moveTo(b.x1, b.y1);
      ctx.quadraticCurveTo(mx, my, b.x2, b.y2);
      ctx.stroke();

      ctx.strokeStyle = b.color;
      ctx.lineWidth = b.width * 1.15;
      ctx.globalAlpha = alpha * 0.85;
      ctx.beginPath();
      ctx.moveTo(b.x1, b.y1);
      ctx.quadraticCurveTo(mx, my, b.x2, b.y2);
      ctx.stroke();

      // Foam-white inner crest
      ctx.strokeStyle = b.secondaryColor || '#E0F2FE';
      ctx.lineWidth = b.width * 0.48;
      ctx.globalAlpha = alpha;
      ctx.beginPath();
      ctx.moveTo(b.x1, b.y1);
      ctx.quadraticCurveTo(mx, my - 2, b.x2, b.y2);
      ctx.stroke();

      this.renderGlowCore(ctx, b.x2, b.y2, b.width * 0.85, '#7DD3FC', alpha * 0.9, false);
    } else {
      // Solid / tether / verify beams with soft outer aura + crisp bright core
      ctx.strokeStyle = b.secondaryColor || b.color;
      ctx.lineWidth = b.width * 1.9;
      ctx.globalAlpha = alpha * 0.32;
      ctx.beginPath();
      ctx.moveTo(b.x1, b.y1);
      ctx.lineTo(b.x2, b.y2);
      ctx.stroke();

      ctx.globalAlpha = alpha;
      ctx.strokeStyle = b.color;
      ctx.lineWidth = b.width;
      ctx.beginPath();
      ctx.moveTo(b.x1, b.y1);
      ctx.lineTo(b.x2, b.y2);
      ctx.stroke();

      if (b.kind === 'solid') {
        ctx.strokeStyle = '#FFFFFF';
        ctx.lineWidth = Math.max(1.6, b.width * 0.36);
        ctx.beginPath();
        ctx.moveTo(b.x1, b.y1);
        ctx.lineTo(b.x2, b.y2);
        ctx.stroke();
        this.renderGlowCore(ctx, b.x2, b.y2, b.width * 0.9, b.color, alpha * 0.9, true);
      }
    }

    ctx.restore();
  }

  private renderParticle(ctx: CanvasRenderingContext2D, p: Particle): void {
    ctx.save();
    ctx.globalAlpha = p.alpha;

    if (p.shape === 'spark') {
      // Tapered glowing spark trail oriented along velocity vector
      const speed = Math.hypot(p.vx, p.vy);
      const angle = speed > 4 ? Math.atan2(p.vy, p.vx) : p.rotation;
      const tailLen = Math.min(28, Math.max(p.size * 2.2, speed * 0.085));

      ctx.translate(p.x, p.y);
      ctx.rotate(angle);

      // Soft outer glow trail
      if (p.glow) {
        ctx.globalAlpha = p.alpha * 0.32;
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.moveTo(p.size * 1.1, 0);
        ctx.lineTo(-tailLen * 1.1, p.size * 0.9);
        ctx.lineTo(-tailLen * 1.35, 0);
        ctx.lineTo(-tailLen * 1.1, -p.size * 0.9);
        ctx.closePath();
        ctx.fill();
      }

      // Main tapered spark diamond-dart
      ctx.globalAlpha = p.alpha;
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.moveTo(p.size * 0.95, 0);
      ctx.lineTo(-tailLen * 0.25, p.size * 0.55);
      ctx.lineTo(-tailLen, 0);
      ctx.lineTo(-tailLen * 0.25, -p.size * 0.55);
      ctx.closePath();
      ctx.fill();

      // White-hot leading spark head core
      ctx.fillStyle = '#FFFDF5';
      ctx.beginPath();
      ctx.ellipse(p.size * 0.15, 0, p.size * 0.55, p.size * 0.26, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.restore();
      return;
    }

    ctx.translate(p.x, p.y);
    ctx.rotate(p.rotation);

    if (p.shape === 'star') {
      // Luminous halo behind star
      if (p.glow) {
        ctx.globalAlpha = p.alpha * 0.28;
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(0, 0, p.size * 1.45, 0, Math.PI * 2);
        ctx.fill();
        ctx.globalAlpha = p.alpha;
      }

      ctx.fillStyle = p.color;
      ctx.beginPath();
      for (let i = 0; i < 8; i++) {
        const r = i % 2 === 0 ? p.size : p.size * 0.42;
        const a = (Math.PI / 4) * i;
        if (i === 0) ctx.moveTo(Math.cos(a) * r, Math.sin(a) * r);
        else ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
      }
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = PALETTE.void;
      ctx.lineWidth = 1;
      ctx.stroke();

      // Bright cream-white inner glint
      ctx.fillStyle = '#FFFDF5';
      ctx.beginPath();
      ctx.arc(0, 0, p.size * 0.3, 0, Math.PI * 2);
      ctx.fill();
    } else if (p.shape === 'bubble') {
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(0, 0, p.size, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#FFFFFF';
      ctx.lineWidth = 1.2;
      ctx.stroke();
      ctx.fillStyle = 'rgba(255, 255, 255, 0.7)';
      ctx.beginPath();
      ctx.arc(-p.size * 0.28, -p.size * 0.28, p.size * 0.24, 0, Math.PI * 2);
      ctx.fill();
    } else if (p.shape === 'page') {
      ctx.fillStyle = p.color;
      ctx.fillRect(-p.size, -p.size * 0.75, p.size * 2, p.size * 1.5);
      ctx.strokeStyle = PALETTE.void;
      ctx.lineWidth = 1.2;
      ctx.strokeRect(-p.size, -p.size * 0.75, p.size * 2, p.size * 1.5);
      // Tiny ink script lines on parchment page
      ctx.strokeStyle = 'rgba(107, 78, 35, 0.55)';
      ctx.lineWidth = 0.9;
      ctx.beginPath();
      ctx.moveTo(-p.size * 0.65, -p.size * 0.25);
      ctx.lineTo(p.size * 0.65, -p.size * 0.25);
      ctx.moveTo(-p.size * 0.65, p.size * 0.2);
      ctx.lineTo(p.size * 0.45, p.size * 0.2);
      ctx.stroke();
    } else if (p.shape === 'butterfly') {
      const flap = Math.abs(Math.sin(p.rotation * 2));
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.ellipse(-p.size * 0.55, 0, p.size * 0.65 * flap + 1.5, p.size * 0.5, -0.3, 0, Math.PI * 2);
      ctx.ellipse(p.size * 0.55, 0, p.size * 0.65 * flap + 1.5, p.size * 0.5, 0.3, 0, Math.PI * 2);
      ctx.fill();
    } else if (p.shape === 'rock') {
      // Faceted tumbling boulder with dark outline, shadow facet + sunlit highlight facet
      ctx.fillStyle = p.color;
      ctx.strokeStyle = PALETTE.void;
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.moveTo(-p.size * 0.9, -p.size * 0.35);
      ctx.lineTo(-p.size * 0.3, -p.size * 0.95);
      ctx.lineTo(p.size * 0.65, -p.size * 0.75);
      ctx.lineTo(p.size, p.size * 0.1);
      ctx.lineTo(p.size * 0.45, p.size * 0.85);
      ctx.lineTo(-p.size * 0.55, p.size * 0.75);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Bottom-right shadow facet
      ctx.fillStyle = 'rgba(43, 30, 22, 0.25)';
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(p.size * 0.92, p.size * 0.1);
      ctx.lineTo(p.size * 0.42, p.size * 0.78);
      ctx.lineTo(-p.size * 0.48, p.size * 0.68);
      ctx.closePath();
      ctx.fill();

      // Top-left stone highlight facet
      ctx.fillStyle = 'rgba(255, 248, 232, 0.32)';
      ctx.beginPath();
      ctx.moveTo(-p.size * 0.6, -p.size * 0.25);
      ctx.lineTo(-p.size * 0.2, -p.size * 0.72);
      ctx.lineTo(p.size * 0.35, -p.size * 0.45);
      ctx.lineTo(-p.size * 0.05, 0);
      ctx.closePath();
      ctx.fill();
    } else if (p.shape === 'water_bubble') {
      // Translucent rising water bubble with double specular glint
      ctx.fillStyle = p.color;
      ctx.globalAlpha = p.alpha * 0.34;
      ctx.beginPath();
      ctx.arc(0, 0, p.size, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = p.alpha * 0.94;
      ctx.strokeStyle = '#E0F2FE';
      ctx.lineWidth = 1.5;
      ctx.stroke();
      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.arc(-p.size * 0.32, -p.size * 0.32, Math.max(1.2, p.size * 0.25), 0, Math.PI * 2);
      ctx.arc(p.size * 0.24, p.size * 0.26, Math.max(0.8, p.size * 0.12), 0, Math.PI * 2);
      ctx.fill();
    } else if (p.shape === 'droplet') {
      // Teardrop splash aligned with travel direction
      const travelAngle = Math.atan2(p.vy, p.vx);
      ctx.rotate(travelAngle - p.rotation);
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.moveTo(p.size * 1.45, 0);
      ctx.quadraticCurveTo(0, p.size * 0.9, -p.size * 1.0, 0);
      ctx.quadraticCurveTo(0, -p.size * 0.9, p.size * 1.45, 0);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = 'rgba(255, 255, 255, 0.75)';
      ctx.beginPath();
      ctx.ellipse(p.size * 0.25, -p.size * 0.2, p.size * 0.42, p.size * 0.18, 0, 0, Math.PI * 2);
      ctx.fill();
    } else {
      // Glowing ember / orb particle
      if (p.glow) {
        ctx.globalAlpha = p.alpha * 0.3;
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(0, 0, p.size * 2.1, 0, Math.PI * 2);
        ctx.fill();
        ctx.globalAlpha = p.alpha;
      }
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(0, 0, p.size, 0, Math.PI * 2);
      ctx.fill();
      if (p.glow) {
        ctx.fillStyle = '#FFFDF5';
        ctx.beginPath();
        ctx.arc(0, 0, p.size * 0.45, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    ctx.restore();
  }

  /**
   * Classic illustrated Wizardry / Zelda gilded parchment scroll ribbon.
   * Replaces cyberpunk neon skewed banners with warm parchment, antique-gold filigree,
   * Cinzel/Georgia serif typography, gentle unfurl scale, and floating golden star-motes.
   */
  private renderArcadeSplashes(ctx: CanvasRenderingContext2D): void {
    if (this.splashes.length === 0) return;

    const canvasW = 1280;

    for (const s of this.splashes) {
      const unfurlDuration = 0.16;
      const unfurlT = Math.min(1, s.elapsed / unfurlDuration);
      const easeOut = 1 - Math.pow(1 - unfurlT, 3);
      const scale = this.reducedMotion ? 1 : 0.84 + 0.16 * easeOut;

      const fadeOutT = s.life < 0.28 ? Math.max(0, s.life / 0.28) : 1;
      const alpha = fadeOutT;

      const cx = canvasW / 2;
      const cy = 152 + s.yOffset;

      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.translate(cx, cy);
      ctx.scale(scale, scale);

      // Measure serif title to size the gilded parchment scroll ribbon
      ctx.font = '700 26px Cinzel, Georgia, serif';
      const mainWidth = ctx.measureText(s.text).width;
      let subWidth = 0;
      if (s.subtext) {
        ctx.font = '700 12px Georgia, Inter, serif';
        subWidth = ctx.measureText(s.subtext).width;
      }
      const ribbonW = Math.max(290, Math.max(mainWidth, subWidth) + 92);
      const ribbonH = s.subtext ? 62 : 48;

      // Floating golden star-motes & sunlit leaf petals around the scroll
      if (!this.reducedMotion) {
        const drift = s.elapsed * 28;
        for (let i = 0; i < 6; i++) {
          const side = i % 2 === 0 ? -1 : 1;
          const idx = Math.floor(i / 2);
          const mx = side * (ribbonW / 2 + 18 + idx * 14 + drift * 0.45);
          const my = (idx - 1) * 16 + Math.sin(s.elapsed * 5 + s.seed + i) * 4;
          ctx.fillStyle = i % 2 === 0 ? '#E6A82E' : '#FAF3E0';
          ctx.beginPath();
          ctx.arc(mx, my, 2.8 + (i % 2), 0, Math.PI * 2);
          ctx.fill();
        }
      }

      // Soft warm drop shadow behind scroll
      ctx.fillStyle = 'rgba(43, 30, 22, 0.28)';
      ctx.beginPath();
      ctx.roundRect(-ribbonW / 2 + 3, -ribbonH / 2 + 5, ribbonW, ribbonH, 10);
      ctx.fill();

      // Ornate diamond filigree end-caps on left & right
      ctx.fillStyle = '#C8962E';
      ctx.strokeStyle = PALETTE.void;
      ctx.lineWidth = 2;
      for (const side of [-1, 1]) {
        const ex = side * (ribbonW / 2 + 4);
        ctx.beginPath();
        ctx.moveTo(ex, -11);
        ctx.lineTo(ex + side * 12, 0);
        ctx.lineTo(ex, 11);
        ctx.lineTo(ex - side * 6, 0);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      }

      // Illuminated parchment ribbon body
      const grad = ctx.createLinearGradient(0, -ribbonH / 2, 0, ribbonH / 2);
      grad.addColorStop(0, '#FDF8EA');
      grad.addColorStop(0.55, '#FAF0D7');
      grad.addColorStop(1, '#EADAB3');
      ctx.fillStyle = grad;
      ctx.strokeStyle = '#7A561E';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.roundRect(-ribbonW / 2, -ribbonH / 2, ribbonW, ribbonH, 10);
      ctx.fill();
      ctx.stroke();

      // Inner antique-gold trim rule
      ctx.strokeStyle = '#D99B26';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.roundRect(-ribbonW / 2 + 5, -ribbonH / 2 + 5, ribbonW - 10, ribbonH - 10, 6);
      ctx.stroke();

      // Top colored role-accent jewel dot
      ctx.fillStyle = s.color;
      ctx.strokeStyle = PALETTE.void;
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.arc(0, -ribbonH / 2, 4.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Main classic wizardry serif title
      const mainY = s.subtext ? -7 : 1;
      ctx.font = '700 25px Cinzel, Georgia, serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = 'rgba(217, 155, 38, 0.35)';
      ctx.fillText(s.text, 0, mainY + 1.5);
      ctx.fillStyle = '#2B1E16';
      ctx.fillText(s.text, 0, mainY);

      // Optional subtext line in warm bronze ink
      if (s.subtext) {
        ctx.font = '700 12px Georgia, Inter, serif';
        ctx.fillStyle = '#6B4E23';
        ctx.fillText(s.subtext, 0, 16);
      }

      ctx.restore();
    }
  }
}
