// V4 High-Fidelity Multi-Part Skeletal Indie-RPG Procedural 2D Canvas Sprites
// Articulated anatomy, rich multi-stop gradients, crisp #1B1626 dark-ink outlines,
// warm specular rim highlights, periodic blinking, and secondary motion at 60fps.

import { PALETTE, RUNE_SPECS, drawRuneShape, type HabitRuneKey } from './palette.ts';
import type { ProtectionRing, SpiritAnimal } from './types.ts';

const INK = '#1B1626';
const INK_SOFT = '#1F1928';
const RIM_WARM = 'rgba(255, 248, 224, 0.78)';
const SHADOW_TINT = 'rgba(20, 14, 34, 0.30)';

export interface WizardRenderState {
  x: number;
  y: number;
  vx: number;
  vy: number;
  facingX: number;
  facingY: number;
  arcaneFocus: boolean;
  focusBudgetPct?: number;
  /** Draw the round focus meter (exploration only; in battle it reads as a protection ring). */
  showFocusRing?: boolean;
  activeRune: HabitRuneKey;
  invulnTimer: number;
  wandWobbleTimer: number; // Comical wobble/boing on Miscast
  hopTimer: number;
  scarfTrail: Array<{ x: number; y: number }>;
  dizzyTimer: number;
}

export interface ImpRenderState {
  id: string;
  x: number;
  y: number;
  r: number;
  isMirage: boolean;
  verified: boolean;
  weakSpotMarked: boolean;
  hp: number;
  maxHp: number;
  hitFlash: number;
  poofTimer: number; // >0 when inflating before confetti poof
  phase: number;
  callout?: string;
}

export interface FamiliarRenderState {
  id: 'scout_sprite' | 'ward_golem' | 'critic_wisp';
  x: number;
  y: number;
  state: 'ORBIT' | 'SEEK_TARGET' | 'ACTING' | 'SYNERGY_LINK' | 'MISBEHAVING' | 'COOLDOWN';
  misbehavior?: string;
  shieldAngle?: number;
  callout?: string;
  phase: number;
}

export interface HydraHeadRenderState {
  id: 'tall_tale' | 'mirage' | 'ramble';
  x: number;
  y: number;
  isReal: boolean;
  miragePopped: boolean;
  verified: boolean;
  weaknessElement: 'Frost' | 'Spark' | 'Sun';
  telegraphProgress: number; // 0..1 when inhaling Glitter-Confetti Breath
  callout?: string;
}

export interface HydraRenderState {
  x: number;
  y: number;
  hp: number;
  maxHp: number;
  crownsRemaining: number;
  tamed: boolean;
  tameAnimProgress: number; // 0..1 shrink into sleek Spirit-Wyrm
  hitFlash: number;
  heads: HydraHeadRenderState[];
}

function isBlinking(time: number, offset: number, reducedMotion: boolean): boolean {
  if (reducedMotion) return false;
  const cycle = (time + offset) % 4.1;
  return cycle > 3.96;
}

function makeLinearGrad(
  ctx: CanvasRenderingContext2D,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  stops: ReadonlyArray<[number, string]>
): CanvasGradient {
  const g = ctx.createLinearGradient(x0, y0, x1, y1);
  for (const [offset, color] of stops) {
    g.addColorStop(offset, color);
  }
  return g;
}

function drawGroundShadow(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  rx: number,
  ry: number
): void {
  ctx.save();
  ctx.fillStyle = 'rgba(22, 18, 30, 0.22)';
  ctx.beginPath();
  ctx.ellipse(x, y, rx * 1.2, ry * 1.2, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(18, 14, 26, 0.38)';
  ctx.beginPath();
  ctx.ellipse(x, y, rx * 0.85, ry * 0.85, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawSoftGlow(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  radius: number,
  innerColor: string,
  outerColor: string
): void {
  ctx.save();
  const grad = ctx.createRadialGradient(x, y, 1, x, y, radius);
  grad.addColorStop(0, innerColor);
  grad.addColorStop(1, outerColor);
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawSparkleStar(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  size: number,
  color: string,
  rotation = 0
): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rotation);
  ctx.fillStyle = color;
  ctx.beginPath();
  for (let i = 0; i < 8; i++) {
    const a = (Math.PI / 4) * i;
    const rad = i % 2 === 0 ? size : size * 0.3;
    const px = Math.cos(a) * rad;
    const py = Math.sin(a) * rad;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function drawHoloScanlines(
  ctx: CanvasRenderingContext2D,
  left: number,
  top: number,
  width: number,
  height: number,
  time: number,
  reducedMotion: boolean
): void {
  ctx.save();
  const scroll = reducedMotion ? 0 : (time * 28) % 6;
  ctx.fillStyle = PALETTE.holoScan;
  for (let sy = top + scroll; sy < top + height; sy += 6) {
    ctx.fillRect(left, sy, width, 1.5);
  }
  ctx.restore();
}

function wrapCalloutLines(text: string, maxCharsPerLine = 28): string[] {
  const cleaned = text.trim().replace(/\s+/g, ' ');
  if (!cleaned) return [''];
  if (cleaned.length <= maxCharsPerLine) return [cleaned];

  const words = cleaned.split(' ');
  const lines: string[] = [];
  let current = '';

  for (const word of words) {
    if (!current) {
      current = word;
    } else if (current.length + 1 + word.length <= maxCharsPerLine) {
      current = `${current} ${word}`;
    } else {
      lines.push(current);
      current = word;
    }
  }
  if (current) lines.push(current);

  if (lines.length > 3) {
    return [lines[0], lines[1], lines.slice(2).join(' ')];
  }
  return lines;
}

function drawMicroCallout(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  text: string,
  color: string = PALETTE.parchmentBorder
): void {
  ctx.save();
  ctx.font = '700 12px Georgia, Inter, serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  const lines = wrapCalloutLines(text, 28);
  const lineHeight = 15;
  const padX = 11;
  const padY = 6;
  const maxLineWidth = Math.max(...lines.map((l) => ctx.measureText(l).width), 24);
  const w = maxLineWidth + padX * 2;
  const h = lines.length * lineHeight + padY * 2;
  const centerY = y - ((lines.length - 1) * lineHeight) / 2;

  ctx.fillStyle = 'rgba(27, 22, 38, 0.28)';
  ctx.beginPath();
  ctx.roundRect(x - w / 2 + 1.5, centerY - h / 2 + 2.5, w, h, 8);
  ctx.fill();

  ctx.fillStyle = 'rgba(251, 245, 228, 0.97)';
  ctx.strokeStyle = INK;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(x - w / 2, centerY - h / 2, w, h, 8);
  ctx.fill();
  ctx.stroke();

  if (color && color !== PALETTE.parchmentBorder) {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.roundRect(x - w / 2 + 6, centerY - h / 2 + 2, w - 12, 2.8, 2);
    ctx.fill();
  }

  ctx.fillStyle = '#261B16';
  const firstLineY = centerY - ((lines.length - 1) * lineHeight) / 2 + 1;
  for (let i = 0; i < lines.length; i++) {
    ctx.fillText(lines[i], x, firstLineY + i * lineHeight);
  }
  ctx.restore();
}

/**
 * 1. Multi-Part Articulated Hero Wizard
 *    - Animated boots/stance, layered tunic + waist sash & brass buckle, billowing 2-layer cloak with sine-wave hem,
 *      articulated left/right sleeves, blinking glowing eyes, tilted pointed hat with swaying tip + radiant star clasp,
 *      and extended casting arm holding a carved gnarled staff with rotating brass rings + pulsing elemental crystal orb.
 */
export function drawWizard(
  ctx: CanvasRenderingContext2D,
  w: WizardRenderState,
  time: number,
  reducedMotion: boolean
): void {
  ctx.save();
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';

  if (w.invulnTimer > 0 && Math.floor(time * 14) % 2 === 0) {
    ctx.globalAlpha = 0.65;
  }

  drawGroundShadow(ctx, w.x, w.y + 22, 19.5, 8);

  // Bullet-Time Focus Arc ring when arcaneFocus is active
  if (w.arcaneFocus && w.showFocusRing !== false) {
    const pct = Math.max(0, Math.min(100, w.focusBudgetPct ?? 100)) / 100;
    const arcColor = pct < 0.25 ? PALETTE.meterResolve : PALETTE.runeContext;
    ctx.save();
    ctx.translate(w.x, w.y + 5);

    ctx.strokeStyle = 'rgba(20, 16, 36, 0.56)';
    ctx.lineWidth = 5.5;
    ctx.beginPath();
    ctx.arc(0, 0, 44, 0, Math.PI * 2);
    ctx.stroke();

    ctx.save();
    if (!reducedMotion) ctx.rotate(time * 1.25);
    ctx.strokeStyle = 'rgba(248, 223, 155, 0.5)';
    ctx.lineWidth = 1.6;
    ctx.setLineDash([6, 8]);
    ctx.beginPath();
    ctx.arc(0, 0, 36, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();

    const startAngle = -Math.PI / 2;
    const endAngle = startAngle + Math.PI * 2 * pct;
    ctx.strokeStyle = arcColor;
    ctx.lineWidth = 3.8;
    ctx.beginPath();
    ctx.arc(0, 0, 44, startAngle, endAngle);
    ctx.stroke();

    if (pct > 0.02) {
      drawSparkleStar(
        ctx,
        Math.cos(endAngle) * 44,
        Math.sin(endAngle) * 44,
        5,
        '#FFFFFF',
        reducedMotion ? 0 : time * 3
      );
    }
    ctx.restore();
  }

  // Flowing golden-azure arcane scarf ribbon trail
  if (w.scarfTrail.length > 0) {
    for (let i = w.scarfTrail.length - 1; i >= 0; i--) {
      const pt = w.scarfTrail[i];
      const flutter = reducedMotion ? 0 : Math.sin(time * 6.8 + i * 1.6) * 2.4;
      const r = i === 0 ? 7.2 : 5.2;
      ctx.save();
      ctx.translate(pt.x, pt.y + flutter);
      ctx.fillStyle = makeLinearGrad(ctx, -r, -r, r, r, [
        [0, '#F8DF9B'],
        [0.5, '#D99B26'],
        [1, '#9A6314'],
      ]);
      ctx.strokeStyle = INK;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(-r * 1.4, -r * 0.25);
      ctx.quadraticCurveTo(0, -r * 0.95, r * 1.15, -r * 0.1);
      ctx.quadraticCurveTo(0, r * 0.9, -r * 1.4, r * 0.35);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }
  }

  const speed = Math.hypot(w.vx, w.vy);
  const walkCycle = reducedMotion ? 0 : time * (speed > 8 ? 11 : 3.2);
  const stride = speed > 8 && !reducedMotion ? Math.sin(walkCycle) * 3.8 : 0;
  const breath = reducedMotion ? 0 : Math.sin(time * 3.8);
  const torsoBob = breath * 1.2;
  const lean = Math.max(-0.14, Math.min(0.14, w.vx * 0.0006));
  const hemWaveA = reducedMotion ? 0 : Math.sin(time * 5.2) * 2.6;
  const hemWaveB = reducedMotion ? 0 : Math.cos(time * 4.6) * 2.2;

  ctx.save();
  ctx.translate(w.x, w.y);
  ctx.rotate(lean);

  // 1) Animated Leather Boots / Stance (left & right articulated feet)
  for (const [dir, step] of [
    [-1, stride],
    [1, -stride],
  ] as const) {
    ctx.save();
    ctx.translate(dir * 6.2 + step * 0.5, 17.5 + Math.max(0, -step * 0.35));
    ctx.fillStyle = makeLinearGrad(ctx, -4, -3, 5, 4, [
      [0, '#7C4D2B'],
      [0.6, '#4D2C16'],
      [1, '#2D180C'],
    ]);
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2.1;
    ctx.beginPath();
    ctx.ellipse(dir * 1.2, 1, 5.4, 3.4, dir * 0.08, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    // Brass boot cuff buckle
    ctx.fillStyle = '#E6B94D';
    ctx.fillRect(dir * 1 - 1.5, -2.5, 3, 2);
    ctx.restore();
  }

  // 2) Billowing Back Cloak Layer (2-layer cloak with dynamic sine-wave hem flutter)
  ctx.save();
  ctx.translate(0, torsoBob);

  ctx.fillStyle = makeLinearGrad(ctx, -20, -10, 18, 20, [
    [0, '#23427A'],
    [0.55, '#172C54'],
    [1, '#0F1C38'],
  ]);
  ctx.strokeStyle = INK;
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.moveTo(-11, -8);
  ctx.quadraticCurveTo(-22, 4, -22 - hemWaveA * 0.6, 16 + hemWaveB * 0.3);
  ctx.quadraticCurveTo(-13, 21 + hemWaveA * 0.35, -3, 17.5);
  ctx.quadraticCurveTo(8, 21 - hemWaveB * 0.3, 18 - hemWaveA * 0.3, 15.5);
  ctx.quadraticCurveTo(18, 3, 11, -8);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Inner cloak golden lining peek on left edge
  ctx.fillStyle = '#C88D2B';
  ctx.beginPath();
  ctx.moveTo(-19 - hemWaveA * 0.5, 14.5 + hemWaveB * 0.25);
  ctx.quadraticCurveTo(-13, 19 + hemWaveA * 0.3, -10, 16);
  ctx.lineTo(-14, 10);
  ctx.closePath();
  ctx.fill();

  // 3) Articulated Back (Left) Robe Sleeve with subtle swing
  ctx.save();
  const leftArmSwing = reducedMotion ? 0 : Math.sin(time * 3.8 + 0.8) * 0.12;
  ctx.translate(-11.5, -3);
  ctx.rotate(0.28 + leftArmSwing);
  ctx.fillStyle = makeLinearGrad(ctx, -4, -3, 6, 12, [
    [0, '#3668B5'],
    [1, '#1C3B6B'],
  ]);
  ctx.strokeStyle = INK;
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.moveTo(-2, -3);
  ctx.quadraticCurveTo(-8, 4, -6, 11);
  ctx.lineTo(2, 11);
  ctx.quadraticCurveTo(3, 4, 3, -3);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  // Gold cuff trim
  ctx.fillStyle = '#E6B94D';
  ctx.fillRect(-5.6, 8.2, 7.2, 2.5);
  ctx.restore();

  // 4) Layered Shaded Tunic / Main Robe with Multi-Stop Gradient
  ctx.fillStyle = makeLinearGrad(ctx, -14, -8, 14, 18, [
    [0, '#3B72C4'],
    [0.52, '#244A82'],
    [1, '#162F57'],
  ]);
  ctx.strokeStyle = INK;
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.moveTo(-10, -8);
  ctx.quadraticCurveTo(-14.5, 4, -14.5, 16.5);
  ctx.quadraticCurveTo(-6, 19.8 + hemWaveB * 0.2, 0, 17.8);
  ctx.quadraticCurveTo(6, 19.8 - hemWaveB * 0.2, 14.5, 16.5);
  ctx.quadraticCurveTo(14.5, 4, 10, -8);
  ctx.closePath();
  ctx.fill();

  // Warm top-left rim highlight along tunic
  ctx.strokeStyle = 'rgba(186, 230, 253, 0.62)';
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.moveTo(-12.2, 12);
  ctx.quadraticCurveTo(-12.6, 2, -9, -6.5);
  ctx.stroke();

  // Embroidered vertical gold stole + diamond runes
  ctx.fillStyle = makeLinearGrad(ctx, -4, -6, 4, 17, [
    [0, '#FCE69B'],
    [0.5, '#E6B94D'],
    [1, '#B88322'],
  ]);
  ctx.beginPath();
  ctx.moveTo(-3.2, -6);
  ctx.lineTo(3.2, -6);
  ctx.lineTo(4.4, 17);
  ctx.lineTo(-4.4, 17);
  ctx.closePath();
  ctx.fill();

  // Waist Sash & Brass Belt Buckle
  ctx.fillStyle = '#8E3859';
  ctx.strokeStyle = INK;
  ctx.lineWidth = 1.9;
  ctx.beginPath();
  ctx.roundRect(-12.2, 2.2, 24.4, 4.8, 2.2);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = '#FCE69B';
  ctx.strokeStyle = INK;
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.roundRect(-3.6, 1.4, 7.2, 6.4, 1.6);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#8E3859';
  ctx.fillRect(-1.4, 3.2, 2.8, 2.8);

  // Re-stroke tunic outline cleanly
  ctx.strokeStyle = INK;
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.moveTo(-10, -8);
  ctx.quadraticCurveTo(-14.5, 4, -14.5, 16.5);
  ctx.quadraticCurveTo(-6, 19.8 + hemWaveB * 0.2, 0, 17.8);
  ctx.quadraticCurveTo(6, 19.8 - hemWaveB * 0.2, 14.5, 16.5);
  ctx.quadraticCurveTo(14.5, 4, 10, -8);
  ctx.closePath();
  ctx.stroke();

  // 5) Sculpted Shoulder Mantle / Capelet with Gold Trim & Gem Clasp
  ctx.fillStyle = makeLinearGrad(ctx, -15, -10, 15, 2, [
    [0, '#4682D4'],
    [0.55, '#2A5594'],
    [1, '#1A3868'],
  ]);
  ctx.strokeStyle = INK;
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.moveTo(-15.5, -2);
  ctx.quadraticCurveTo(-12.5, -10.5, 0, -10.5);
  ctx.quadraticCurveTo(12.5, -10.5, 15.5, -2);
  ctx.quadraticCurveTo(7.5, 2.5, 0, 0.2);
  ctx.quadraticCurveTo(-7.5, 2.5, -15.5, -2);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  ctx.strokeStyle = '#FCE69B';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(-13.2, -2.5);
  ctx.quadraticCurveTo(-6, 0.6, 0, -1.2);
  ctx.quadraticCurveTo(6, 0.6, 13.2, -2.5);
  ctx.stroke();

  // Glowing sapphire-gold collar clasp
  ctx.fillStyle = '#F8DF9B';
  ctx.strokeStyle = INK;
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.arc(0, -4.6, 3.3, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // 6) Head with Shadowed Visage & Blinking Expressive Glowing Eyes
  ctx.save();
  ctx.translate(0, -13 + breath * 0.4);

  ctx.fillStyle = '#130F1F';
  ctx.strokeStyle = INK;
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.ellipse(0, 0, 9.4, 7.4, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  const eyeOffsetX = Math.max(-2.4, Math.min(2.4, w.facingX * 2.4));
  const eyeOffsetY = Math.max(-1.2, Math.min(1.2, w.facingY * 1.2));
  const blink = isBlinking(time, 0.5, reducedMotion);
  const eyeGlowColor = w.arcaneFocus ? '#FFF7C2' : '#FDE047';

  for (const ex of [-3.7, 3.7]) {
    const cx = ex + eyeOffsetX;
    const cy = 0.2 + eyeOffsetY;
    if (blink) {
      ctx.strokeStyle = eyeGlowColor;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(cx - 2.2, cy);
      ctx.lineTo(cx + 2.2, cy);
      ctx.stroke();
    } else {
      drawSoftGlow(ctx, cx, cy, 4.8, 'rgba(253, 224, 71, 0.5)', 'rgba(253, 224, 71, 0)');
      ctx.fillStyle = eyeGlowColor;
      ctx.beginPath();
      ctx.ellipse(cx, cy, 2.3, 2.8, ex < 0 ? -0.15 : 0.15, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.arc(cx - 0.7, cy - 0.9, 0.85, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // 7) Sculpted Tilted Pointed Wizard Hat with Swaying Tip, Gold Band & Radiant Star Emblem
  const tipSway = reducedMotion ? 0 : Math.sin(time * 3.4) * 2.1;

  // Wide curved hat brim
  ctx.fillStyle = makeLinearGrad(ctx, -18, -7, 18, 0, [
    [0, '#3C70BF'],
    [0.55, '#244A82'],
    [1, '#142A4F'],
  ]);
  ctx.strokeStyle = INK;
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.ellipse(0, -4.8, 20, 6.4, -0.06, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(14, 24, 48, 0.48)';
  ctx.beginPath();
  ctx.ellipse(1.5, -3.5, 16.5, 3.8, -0.06, 0, Math.PI);
  ctx.fill();
  ctx.strokeStyle = 'rgba(186, 230, 253, 0.68)';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.ellipse(0, -5.6, 17.5, 4.4, -0.06, Math.PI * 1.05, Math.PI * 1.75);
  ctx.stroke();
  ctx.strokeStyle = INK;
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.ellipse(0, -4.8, 20, 6.4, -0.06, 0, Math.PI * 2);
  ctx.stroke();

  // Sculpted conical hat crown with jaunty bent swaying tip
  ctx.fillStyle = makeLinearGrad(ctx, -12, -26, 12, -5, [
    [0, '#467FD1'],
    [0.52, '#244A82'],
    [1, '#152C54'],
  ]);
  ctx.beginPath();
  ctx.moveTo(-11.5, -5.2);
  ctx.quadraticCurveTo(-10.5, -17, -2.5, -25.5);
  ctx.quadraticCurveTo(3.5, -30, 10 + tipSway, -26.5 + tipSway * 0.25);
  ctx.quadraticCurveTo(5.5, -22, 8.5, -15.5);
  ctx.quadraticCurveTo(11, -10, 11.5, -5.2);
  ctx.quadraticCurveTo(0, -1.8, -11.5, -5.2);
  ctx.closePath();
  ctx.fill();

  ctx.strokeStyle = 'rgba(186, 230, 253, 0.62)';
  ctx.lineWidth = 1.7;
  ctx.beginPath();
  ctx.moveTo(-9.2, -7.5);
  ctx.quadraticCurveTo(-8, -17, -1.2, -23.5);
  ctx.stroke();

  ctx.strokeStyle = INK;
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.moveTo(-11.5, -5.2);
  ctx.quadraticCurveTo(-10.5, -17, -2.5, -25.5);
  ctx.quadraticCurveTo(3.5, -30, 10 + tipSway, -26.5 + tipSway * 0.25);
  ctx.quadraticCurveTo(5.5, -22, 8.5, -15.5);
  ctx.quadraticCurveTo(11, -10, 11.5, -5.2);
  ctx.quadraticCurveTo(0, -1.8, -11.5, -5.2);
  ctx.closePath();
  ctx.stroke();

  // Golden hatband + radiant star emblem
  ctx.fillStyle = makeLinearGrad(ctx, -11, -8, 11, -4, [
    [0, '#FCE69B'],
    [0.5, '#E6B94D'],
    [1, '#B37B1C'],
  ]);
  ctx.strokeStyle = INK;
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.moveTo(-11, -5.6);
  ctx.quadraticCurveTo(0, -2.2, 11, -5.6);
  ctx.lineTo(10.2, -9.2);
  ctx.quadraticCurveTo(0, -6, -10.2, -9.2);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  drawSparkleStar(ctx, -3, -6.5, 5.2, '#FFF9D6', reducedMotion ? 0 : Math.sin(time * 2.2) * 0.18);
  ctx.restore(); // end head

  // 8) Articulated Right Casting Arm + Carved Gnarled Arcane Staff (held cleanly to the right!)
  ctx.save();
  const wobbleAngle =
    w.wandWobbleTimer > 0 && !reducedMotion
      ? Math.sin(w.wandWobbleTimer * 42) * 0.55 * Math.min(1, w.wandWobbleTimer * 2)
      : 0;
  const castLift = w.arcaneFocus ? -0.18 : 0.14;
  const armBreath = reducedMotion ? 0 : Math.sin(time * 3.8 - 0.5) * 0.06;

  // Articulated right sleeve extending toward staff hand
  ctx.save();
  ctx.translate(10.5, -3.5);
  ctx.rotate((w.arcaneFocus ? -0.45 : -0.1) + armBreath);
  ctx.fillStyle = makeLinearGrad(ctx, -2, -3, 12, 8, [
    [0, '#3B72C4'],
    [1, '#1C3B6B'],
  ]);
  ctx.strokeStyle = INK;
  ctx.lineWidth = 2.1;
  ctx.beginPath();
  ctx.moveTo(-2, -3.2);
  ctx.quadraticCurveTo(6, -4.5, 11, -1.5);
  ctx.lineTo(10, 5.5);
  ctx.quadraticCurveTo(4, 4.5, -2, 3.2);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  // Gold sleeve cuff
  ctx.fillStyle = '#E6B94D';
  ctx.fillRect(7.5, -1.8, 2.8, 7);
  ctx.restore();

  // Positioned cleanly outside hat brim so orb never obscures the face!
  const staffX = w.arcaneFocus ? 21 : 19.5;
  const staffY = w.arcaneFocus ? -3 : 1.5;
  ctx.translate(staffX, staffY);
  ctx.rotate(castLift + armBreath + wobbleAngle);

  // Carved gnarled wooden shaft
  ctx.strokeStyle = INK;
  ctx.lineWidth = 6.4;
  ctx.beginPath();
  ctx.moveTo(0, 17);
  ctx.quadraticCurveTo(-1.8, 2, 0, -15);
  ctx.stroke();

  ctx.strokeStyle = '#8C5A2B';
  ctx.lineWidth = 3.5;
  ctx.beginPath();
  ctx.moveTo(0, 16.5);
  ctx.quadraticCurveTo(-1.8, 2, 0, -14.5);
  ctx.stroke();

  ctx.strokeStyle = '#CFA068';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(-1, 14);
  ctx.quadraticCurveTo(-2.4, 2, -0.9, -13);
  ctx.stroke();

  // Carved golden ferrule & brass crescent cradle
  ctx.fillStyle = '#E6B94D';
  ctx.strokeStyle = INK;
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.roundRect(-3.6, -16, 7.2, 4.5, 1.5);
  ctx.fill();
  ctx.stroke();

  ctx.strokeStyle = INK;
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.arc(0, -22, 8.6, 0.18 * Math.PI, 0.82 * Math.PI);
  ctx.stroke();
  ctx.strokeStyle = '#FCE69B';
  ctx.lineWidth = 2.1;
  ctx.beginPath();
  ctx.arc(0, -22, 8.6, 0.18 * Math.PI, 0.82 * Math.PI);
  ctx.stroke();

  // Pulsing Multi-Layered Elemental Crystal Orb + Rotating Brass Ring + Orbiting Sparkles
  const orbSpec = RUNE_SPECS[w.activeRune];
  const orbPulse = reducedMotion ? 1 : 0.92 + 0.12 * Math.sin(time * 5.6);
  const orbR = (w.arcaneFocus ? 7.2 : 5.8) * orbPulse;

  drawSoftGlow(ctx, 0, -23, orbR * 3.4, `${orbSpec.glow}B8`, `${orbSpec.color}00`);

  // Rotating brass gyro ring around crystal orb
  ctx.save();
  ctx.translate(0, -23);
  ctx.rotate(reducedMotion ? 0.35 : time * 2.1);
  ctx.strokeStyle = '#F6D365';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.ellipse(0, 0, orbR + 3.8, orbR * 0.5, 0.45, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();

  // Multi-stop elemental crystal orb
  const orbGrad = ctx.createRadialGradient(-2, -25, 1, 0, -23, orbR);
  orbGrad.addColorStop(0, '#FFFFFF');
  orbGrad.addColorStop(0.35, orbSpec.glow);
  orbGrad.addColorStop(1, orbSpec.color);
  ctx.fillStyle = orbGrad;
  ctx.strokeStyle = INK;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(0, -23, orbR, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Orbiting micro sparkles around staff orb
  for (let i = 0; i < 2; i++) {
    const sa = (reducedMotion ? 0.8 : time * 3.2) + i * Math.PI;
    drawSparkleStar(
      ctx,
      Math.cos(sa) * (orbR + 5.2),
      -23 + Math.sin(sa) * (orbR + 3.2),
      2.8,
      '#FFFFFF',
      sa
    );
  }

  // Gloved hand gripping the staff
  ctx.fillStyle = '#F7D7BC';
  ctx.strokeStyle = INK;
  ctx.lineWidth = 1.9;
  ctx.beginPath();
  ctx.arc(-0.5, -1, 3.4, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.restore(); // end staff

  // Dizzy stars if pushed back without Ward
  if (w.dizzyTimer > 0) {
    for (let i = 0; i < 3; i++) {
      const a = time * 6 + (i * Math.PI * 2) / 3;
      drawSparkleStar(ctx, Math.cos(a) * 14, -44 + Math.sin(a) * 4, 4.4, '#FDE047', a);
    }
  }

  ctx.restore(); // end torsoBob
  ctx.restore(); // end w.x, w.y
  ctx.restore();
}

/**
 * 2. High-Fidelity Storybook Archmage Mentor
 *    - Rich layered starry robe with multi-stop gradient, articulated beard locks & sleeves,
 *      golden mantle clasps & pauldrons, blinking wise eyes, and a radiant lantern staff.
 */
export function drawArchmage(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  time: number,
  speechBubble: string | null,
  reducedMotion: boolean
): void {
  ctx.save();
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';

  const auraR = reducedMotion ? 48 : 48 + Math.sin(time * 2.4) * 3;
  drawSoftGlow(ctx, x, y + 6, auraR * 1.15, 'rgba(248, 223, 155, 0.30)', 'rgba(217, 155, 38, 0)');
  ctx.strokeStyle = 'rgba(217, 155, 38, 0.48)';
  ctx.lineWidth = 2;
  ctx.setLineDash([7, 6]);
  ctx.beginPath();
  ctx.arc(x, y + 6, auraR, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);

  drawGroundShadow(ctx, x, y + 25, 24, 9.5);

  const bob = reducedMotion ? 0 : Math.sin(time * 2.4) * 1.6;
  const beardSway = reducedMotion ? 0 : Math.sin(time * 3.1) * 1.4;

  // Rotating Golden Astrolabe Halo behind head/shoulders
  ctx.save();
  ctx.translate(x, y - 15 + bob);
  if (!reducedMotion) ctx.rotate(time * 0.45);
  ctx.strokeStyle = '#E6B94D';
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.arc(0, 0, 28, 0, Math.PI * 2);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(248, 223, 155, 0.65)';
  ctx.lineWidth = 1.4;
  ctx.setLineDash([5, 5]);
  ctx.beginPath();
  ctx.arc(0, 0, 22, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);
  for (let i = 0; i < 4; i++) {
    const a = (Math.PI / 2) * i;
    drawSparkleStar(ctx, Math.cos(a) * 28, Math.sin(a) * 28, 4.4, '#FFF3B0', a);
  }
  ctx.restore();

  ctx.save();
  ctx.translate(x, y + bob);

  // Starry Midnight-Blue Layered Mantle (multi-stop gradient)
  ctx.fillStyle = makeLinearGrad(ctx, -22, -12, 22, 26, [
    [0, '#365094'],
    [0.5, '#233567'],
    [1, '#141F42'],
  ]);
  ctx.strokeStyle = INK;
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.moveTo(-22, 23);
  ctx.quadraticCurveTo(-20, 2, -16, -9);
  ctx.quadraticCurveTo(0, -14, 16, -9);
  ctx.quadraticCurveTo(20, 2, 22, 23);
  ctx.quadraticCurveTo(0, 28, -22, 23);
  ctx.closePath();
  ctx.fill();

  // Inner royal plum under-robe V panel
  ctx.fillStyle = '#4B2D6E';
  ctx.beginPath();
  ctx.moveTo(-7, -6);
  ctx.lineTo(7, -6);
  ctx.lineTo(9, 25);
  ctx.lineTo(-9, 25);
  ctx.closePath();
  ctx.fill();

  // Gold embroidered hem & twinkling starry constellations
  ctx.strokeStyle = '#F6D365';
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.moveTo(-19.5, 20.5);
  ctx.quadraticCurveTo(0, 25.5, 19.5, 20.5);
  ctx.stroke();

  const starPts: Array<[number, number, number]> = [
    [-13, 8, 2.6],
    [-10, 16, 2.0],
    [12, 12, 2.5],
    [14, 3, 2.0],
    [-14, -1, 1.8],
  ];
  for (const [sx, sy, sr] of starPts) {
    drawSparkleStar(ctx, sx, sy, sr, '#FEF08A', 0);
  }

  ctx.strokeStyle = INK;
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.moveTo(-22, 23);
  ctx.quadraticCurveTo(-20, 2, -16, -9);
  ctx.quadraticCurveTo(0, -14, 16, -9);
  ctx.quadraticCurveTo(20, 2, 22, 23);
  ctx.quadraticCurveTo(0, 28, -22, 23);
  ctx.closePath();
  ctx.stroke();

  // Articulated Flowing Sleeves (left & right)
  for (const dir of [-1, 1]) {
    const sleeveWave = reducedMotion ? 0 : Math.sin(time * 2.8 + dir) * 0.08;
    ctx.save();
    ctx.translate(dir * 16, -4);
    ctx.rotate(dir * 0.16 + sleeveWave);
    ctx.fillStyle = makeLinearGrad(ctx, -5, -4, 5, 14, [
      [0, '#365094'],
      [1, '#1A2752'],
    ]);
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(-4, -3);
    ctx.lineTo(4, -3);
    ctx.lineTo(dir * 6 + 3, 12);
    ctx.lineTo(dir * 6 - 5, 12);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  // Sculpted Golden Pauldrons + Mantle Chain Clasp
  for (const dir of [-1, 1]) {
    ctx.fillStyle = makeLinearGrad(ctx, dir * 5, -13, dir * 19, 0, [
      [0, '#FFF3C4'],
      [0.45, '#E6B94D'],
      [1, '#A6721B'],
    ]);
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(dir * 6, -10);
    ctx.quadraticCurveTo(dir * 17, -13.5, dir * 20, -4);
    ctx.quadraticCurveTo(dir * 13, 1.5, dir * 5, -3);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }

  // Gold mantle clasp chain across chest
  ctx.strokeStyle = '#F6D365';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(-9, -6);
  ctx.quadraticCurveTo(0, -1, 9, -6);
  ctx.stroke();

  // Warm Storybook Face
  ctx.fillStyle = '#F7D7BC';
  ctx.strokeStyle = INK;
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.arc(0, -15, 10.6, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = 'rgba(35, 53, 103, 0.32)';
  ctx.beginPath();
  ctx.arc(0, -15, 10.1, Math.PI, Math.PI * 2);
  ctx.fill();

  // Articulated Flowing Layered Silver Beard Locks
  ctx.fillStyle = makeLinearGrad(ctx, -10, -11, 10, 15, [
    [0, '#FFFFFF'],
    [0.55, '#F2EDE0'],
    [1, '#CFC8B8'],
  ]);
  ctx.strokeStyle = INK;
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.moveTo(-10.5, -11);
  ctx.quadraticCurveTo(-12.5, 2, -5 + beardSway * 0.6, 10.5);
  ctx.quadraticCurveTo(beardSway, 16.5, 3.5 + beardSway * 0.7, 12.5);
  ctx.quadraticCurveTo(11.5, 4, 10.5, -11);
  ctx.quadraticCurveTo(0, -8, -10.5, -11);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Bushy eyebrows & blinking kindly glowing eyes
  ctx.fillStyle = '#F7F3E6';
  ctx.fillRect(-7.5, -19.5, 5.5, 2.2);
  ctx.fillRect(2, -19.5, 5.5, 2.2);

  if (isBlinking(time, 1.9, reducedMotion)) {
    ctx.strokeStyle = '#B45309';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(-6, -15.5);
    ctx.lineTo(-2.5, -15.5);
    ctx.moveTo(2.5, -15.5);
    ctx.lineTo(6, -15.5);
    ctx.stroke();
  } else {
    ctx.fillStyle = '#F59E0B';
    ctx.beginPath();
    ctx.arc(-4.2, -15.5, 2.1, 0, Math.PI * 2);
    ctx.arc(4.2, -15.5, 2.1, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath();
    ctx.arc(-4.8, -16.1, 0.8, 0, Math.PI * 2);
    ctx.arc(3.6, -16.1, 0.8, 0, Math.PI * 2);
    ctx.fill();
  }

  // Tall Celestial Wizard Hat with multi-stop gradient
  ctx.fillStyle = makeLinearGrad(ctx, -18, -23, 18, -19, [
    [0, '#3C59A3'],
    [0.55, '#2B3F7A'],
    [1, '#19254A'],
  ]);
  ctx.strokeStyle = INK;
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.ellipse(0, -21, 19.5, 5.6, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = makeLinearGrad(ctx, -13, -46, 13, -21, [
    [0, '#4465B5'],
    [0.5, '#2B3F7A'],
    [1, '#182447'],
  ]);
  ctx.beginPath();
  ctx.moveTo(-13, -21.5);
  ctx.quadraticCurveTo(-8, -36, 0, -48);
  ctx.quadraticCurveTo(8, -36, 13, -21.5);
  ctx.quadraticCurveTo(0, -18, -13, -21.5);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  drawRuneShape(ctx, 'goal', 0, -29.5, 5.4, true, true);

  // Radiant Swinging Lantern Staff on right side
  ctx.save();
  ctx.translate(24, 2);
  ctx.strokeStyle = INK;
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.moveTo(0, 22);
  ctx.lineTo(0, -23);
  ctx.quadraticCurveTo(0, -30, 8, -28);
  ctx.stroke();
  ctx.strokeStyle = '#9A6330';
  ctx.lineWidth = 3.2;
  ctx.beginPath();
  ctx.moveTo(0, 21);
  ctx.lineTo(0, -23);
  ctx.quadraticCurveTo(0, -29.5, 7.5, -28);
  ctx.stroke();

  // Swinging golden lantern hanging from staff crook
  const lanternSwing = reducedMotion ? 0 : Math.sin(time * 2.8) * 0.16;
  ctx.save();
  ctx.translate(8, -27);
  ctx.rotate(lanternSwing);
  drawSoftGlow(ctx, 0, 7, 18, 'rgba(255, 240, 170, 0.78)', 'rgba(217, 155, 38, 0)');
  ctx.fillStyle = '#FEF08A';
  ctx.strokeStyle = INK;
  ctx.lineWidth = 1.9;
  ctx.beginPath();
  ctx.moveTo(-4.5, 2);
  ctx.lineTo(4.5, 2);
  ctx.lineTo(5.5, 9);
  ctx.lineTo(0, 13);
  ctx.lineTo(-5.5, 9);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#D99B26';
  ctx.fillRect(-5, 0.5, 10, 2.5);
  ctx.restore();
  ctx.restore();

  // Levitating Open Grimoire on left side
  const bookBob = reducedMotion ? 0 : Math.sin(time * 3) * 3.5;
  const bx = -34;
  const by = -4 + bookBob;
  drawSoftGlow(ctx, bx, by, 17, 'rgba(254, 240, 138, 0.45)', 'rgba(254, 240, 138, 0)');
  ctx.fillStyle = '#5B3A7D';
  ctx.strokeStyle = INK;
  ctx.lineWidth = 2.1;
  ctx.beginPath();
  ctx.roundRect(bx - 11, by - 7.5, 22, 15, 3);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#FEF3C7';
  ctx.fillRect(bx - 8.5, by - 5, 7, 10);
  ctx.fillRect(bx + 1.5, by - 5, 7, 10);
  ctx.strokeStyle = '#B45309';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(bx - 7, by - 2);
  ctx.lineTo(bx - 3, by - 2);
  ctx.moveTo(bx - 7, by + 1);
  ctx.lineTo(bx - 3, by + 1);
  ctx.moveTo(bx + 3, by - 2);
  ctx.lineTo(bx + 7, by - 2);
  ctx.stroke();

  ctx.restore();

  if (speechBubble) {
    drawMicroCallout(ctx, x, y - 66, speechBubble, PALETTE.runeGoalGlow);
  }
  ctx.restore();
}

/**
 * 3. Articulated Woven Burlap Straw Training Dummy (or Shadowless Holo Mirage)
 *    - Layered burlap torso with stitched seams, dangling articulated wooden arms swaying on wind/hit,
 *      wood-grain post, stitched leather bullseye with brass rivets, and fluttering straw tufts.
 */
export function drawTrainingDummy(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  hitWobbleTime: number,
  reducedMotion: boolean,
  isHoloMirage = false
): void {
  ctx.save();
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';

  if (!isHoloMirage) {
    drawGroundShadow(ctx, x, y + 21, 19, 7.5);
  }

  const now = performance.now() * 0.001;
  const glitchX = isHoloMirage && !reducedMotion && Math.sin(hitWobbleTime * 19 + x) > 0.85 ? 2 : 0;
  ctx.translate(x + glitchX, y + 17);

  const rot =
    hitWobbleTime > 0 && !reducedMotion
      ? Math.sin(hitWobbleTime * 24) * Math.exp(-(1 - hitWobbleTime) * 4) * 0.42
      : 0;
  ctx.rotate(rot);

  if (isHoloMirage) {
    ctx.globalAlpha = 0.72;
  }

  const outline = isHoloMirage ? PALETTE.runeContextGlow : INK;
  ctx.strokeStyle = outline;
  ctx.lineWidth = 2.4;
  if (isHoloMirage) ctx.setLineDash([5, 3]);

  // Vertical wood-grain post with knots
  ctx.fillStyle = isHoloMirage
    ? 'rgba(30, 64, 175, 0.55)'
    : makeLinearGrad(ctx, -5, -38, 5, 3, [
        [0, '#A66F3B'],
        [0.55, '#825024'],
        [1, '#573314'],
      ]);
  ctx.beginPath();
  ctx.roundRect(-4.8, -37, 9.6, 40, 2);
  ctx.fill();
  ctx.stroke();

  if (!isHoloMirage) {
    ctx.strokeStyle = 'rgba(59, 32, 12, 0.45)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(-1.5, -34);
    ctx.lineTo(-1.5, -1);
    ctx.moveTo(2, -32);
    ctx.lineTo(2, -3);
    ctx.stroke();
    ctx.strokeStyle = outline;
    ctx.lineWidth = 2.4;
  }

  // Horizontal crossbeam shoulders
  ctx.fillStyle = isHoloMirage
    ? 'rgba(30, 64, 175, 0.55)'
    : makeLinearGrad(ctx, -23, -30, 23, -22, [
        [0, '#A66F3B'],
        [1, '#6B401B'],
      ]);
  ctx.beginPath();
  ctx.roundRect(-22, -29.5, 44, 6.5, 2.5);
  ctx.fill();
  ctx.stroke();

  // Articulated Dangling Wooden Forearms (sway smoothly on wind & hit!)
  const armSway = reducedMotion ? 0 : Math.sin(now * 3.1 + x * 0.04) * 0.14 + rot * 1.15;
  for (const dir of [-1, 1]) {
    ctx.save();
    ctx.translate(dir * 20, -26);
    ctx.rotate(dir * 0.18 + armSway * (dir === -1 ? 1 : -0.8));
    ctx.fillStyle = isHoloMirage ? 'rgba(56, 189, 248, 0.35)' : '#8C5A2B';
    ctx.strokeStyle = outline;
    ctx.lineWidth = 2.1;
    ctx.beginPath();
    ctx.roundRect(-3, 0, 6, 14, 2.2);
    ctx.fill();
    ctx.stroke();
    // Rope wrist joint & fluttering straw hand tuft
    if (!isHoloMirage) {
      ctx.setLineDash([]);
      ctx.strokeStyle = '#E8BE54';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(-1.5, 13.5);
      ctx.lineTo(-4.5, 19);
      ctx.moveTo(0, 14);
      ctx.lineTo(0, 20);
      ctx.moveTo(1.5, 13.5);
      ctx.lineTo(4.5, 19);
      ctx.stroke();
    }
    ctx.restore();
  }

  // Fluttering bottom straw tufts
  if (!isHoloMirage) {
    const strawFlutter = reducedMotion ? 0 : Math.sin(now * 5.5 + x) * 1.4;
    ctx.setLineDash([]);
    ctx.strokeStyle = '#E8BE54';
    ctx.lineWidth = 2.2;
    for (const [sx, dx] of [
      [-10, -3],
      [-4, -1],
      [4, 1.5],
      [10, 3.5],
    ] as const) {
      ctx.beginPath();
      ctx.moveTo(sx, -6);
      ctx.lineTo(sx + dx + strawFlutter * 0.5, 2.5);
      ctx.stroke();
    }
    ctx.strokeStyle = outline;
  }

  // Layered Woven Burlap Sack Torso (multi-stop warm gradient + stitched seams)
  ctx.fillStyle = isHoloMirage
    ? 'rgba(56, 189, 248, 0.34)'
    : makeLinearGrad(ctx, -16, -34, 16, -6, [
        [0, '#ECD7B3'],
        [0.52, '#D4B689'],
        [1, '#A68356'],
      ]);
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.moveTo(-12.5, -34.5);
  ctx.quadraticCurveTo(-18.5, -22, -14.5, -6.5);
  ctx.quadraticCurveTo(0, -3.5, 14.5, -6.5);
  ctx.quadraticCurveTo(18.5, -22, 12.5, -34.5);
  ctx.quadraticCurveTo(0, -36.5, -12.5, -34.5);
  ctx.closePath();
  ctx.fill();

  if (!isHoloMirage) {
    // Stitched patch seams & cross-hatch burlap texture
    ctx.strokeStyle = 'rgba(105, 72, 38, 0.35)';
    ctx.lineWidth = 1.1;
    for (let wy = -30; wy <= -10; wy += 5) {
      ctx.beginPath();
      ctx.moveTo(-12, wy);
      ctx.lineTo(12, wy);
      ctx.stroke();
    }
    // Stitched shoulder patch
    ctx.strokeStyle = '#5E3D1E';
    ctx.lineWidth = 1.4;
    ctx.setLineDash([2.5, 2.5]);
    ctx.beginPath();
    ctx.moveTo(-12, -26);
    ctx.lineTo(-10, -14);
    ctx.moveTo(12, -26);
    ctx.lineTo(10, -14);
    ctx.stroke();
    ctx.setLineDash([]);

    // Warm top-left rim highlight
    ctx.strokeStyle = RIM_WARM;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(-13.5, -15);
    ctx.quadraticCurveTo(-15, -25, -11, -32.5);
    ctx.stroke();
  }

  ctx.strokeStyle = outline;
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.moveTo(-12.5, -34.5);
  ctx.quadraticCurveTo(-18.5, -22, -14.5, -6.5);
  ctx.quadraticCurveTo(0, -3.5, 14.5, -6.5);
  ctx.quadraticCurveTo(18.5, -22, 12.5, -34.5);
  ctx.quadraticCurveTo(0, -36.5, -12.5, -34.5);
  ctx.closePath();
  ctx.stroke();

  // Twisted Rope Belt Lashing
  ctx.setLineDash([]);
  ctx.fillStyle = isHoloMirage ? PALETTE.runeContext : '#9E6E3B';
  ctx.strokeStyle = outline;
  ctx.lineWidth = 1.7;
  ctx.beginPath();
  ctx.roundRect(-14.8, -11.5, 29.6, 4.2, 2);
  ctx.fill();
  ctx.stroke();

  // Stitched Leather Target Bullseye with Brass Rivets
  ctx.fillStyle = isHoloMirage ? PALETTE.runeContextGlow : '#FAF3E0';
  ctx.strokeStyle = outline;
  ctx.lineWidth = 1.9;
  ctx.beginPath();
  ctx.arc(0, -21, 9, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = isHoloMirage ? PALETTE.bossMagenta : '#C8444E';
  ctx.beginPath();
  ctx.arc(0, -21, 5.6, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#F6D365';
  ctx.beginPath();
  ctx.arc(0, -21, 2.4, 0, Math.PI * 2);
  ctx.fill();

  // Burlap Sack Head with Straw Crown & Stitched X-Eyes
  if (!isHoloMirage) {
    ctx.strokeStyle = '#E8BE54';
    ctx.lineWidth = 2.1;
    ctx.beginPath();
    ctx.moveTo(-2, -52.5);
    ctx.lineTo(-6.5, -58);
    ctx.moveTo(0, -52.5);
    ctx.lineTo(0, -59);
    ctx.moveTo(2, -52.5);
    ctx.lineTo(6.5, -58);
    ctx.stroke();
  }

  ctx.fillStyle = isHoloMirage
    ? 'rgba(56, 189, 248, 0.42)'
    : makeLinearGrad(ctx, -10, -53, 10, -35, [
        [0, '#EFE0C0'],
        [0.55, '#D9BE94'],
        [1, '#A68356'],
      ]);
  ctx.strokeStyle = outline;
  ctx.lineWidth = 2.3;
  if (isHoloMirage) ctx.setLineDash([4, 3]);
  ctx.beginPath();
  ctx.ellipse(0, -44, 10.2, 9.6, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.setLineDash([]);

  // Rope neck tie
  ctx.fillStyle = isHoloMirage ? PALETTE.runeContext : '#9E6E3B';
  ctx.beginPath();
  ctx.roundRect(-7.2, -36.5, 14.4, 3.4, 1.5);
  ctx.fill();
  ctx.stroke();

  // Stitched X eyes
  ctx.strokeStyle = isHoloMirage ? '#FFFFFF' : '#3B2818';
  ctx.lineWidth = 2;
  for (const ex of [-3.9, 3.9]) {
    ctx.beginPath();
    ctx.moveTo(ex - 2.1, -46.2);
    ctx.lineTo(ex + 2.1, -42);
    ctx.moveTo(ex + 2.1, -46.2);
    ctx.lineTo(ex - 2.1, -42);
    ctx.stroke();
  }

  if (isHoloMirage) {
    drawHoloScanlines(ctx, -23, -57, 46, 60, now, reducedMotion);
  }

  ctx.restore();
}

/**
 * 3b. Ornate Multi-Part Brass & Emerald Crystal Shrine Lantern / Relic
 */
export function drawFracturedSpark(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  time: number,
  reducedMotion: boolean
): void {
  const bob = reducedMotion ? 0 : Math.sin(time * 3.4) * 4.5;
  const pulse = reducedMotion ? 1 : 0.92 + 0.12 * Math.sin(time * 4.8);

  ctx.save();
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  drawGroundShadow(ctx, x, y + 26, 18.5, 7);

  // Warm emerald-and-gold radial light pool
  drawSoftGlow(ctx, x, y + bob, 50 * pulse, 'rgba(255, 236, 150, 0.52)', 'rgba(46, 158, 107, 0)');
  drawSoftGlow(ctx, x, y + bob, 30 * pulse, 'rgba(168, 230, 200, 0.45)', 'rgba(168, 230, 200, 0)');

  // Pulsing outer rune ring
  ctx.strokeStyle = 'rgba(230, 185, 77, 0.78)';
  ctx.lineWidth = 2;
  ctx.setLineDash([6, 6]);
  ctx.beginPath();
  ctx.arc(x, y + bob, 32 * pulse, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);

  // Orbiting glowing firefly motes
  for (let i = 0; i < 4; i++) {
    const a = (reducedMotion ? 0.5 : time * 2.1) + (i * Math.PI) / 2;
    const sx = x + Math.cos(a) * (24 + (i % 2) * 4);
    const sy = y + bob + Math.sin(a * 1.2) * 14;
    drawSoftGlow(ctx, sx, sy, 6.5, 'rgba(255, 248, 180, 0.85)', 'rgba(255, 248, 180, 0)');
    ctx.fillStyle = i % 2 === 0 ? '#6EE7B7' : '#FEF08A';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.arc(sx, sy, 2.8, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }

  ctx.translate(x, y + bob);

  // Top hanging brass loop & scrolled finial
  ctx.strokeStyle = INK;
  ctx.lineWidth = 4.4;
  ctx.beginPath();
  ctx.arc(0, -25, 4.6, 0, Math.PI * 2);
  ctx.stroke();
  ctx.strokeStyle = '#F6D365';
  ctx.lineWidth = 2.1;
  ctx.beginPath();
  ctx.arc(0, -25, 4.6, 0, Math.PI * 2);
  ctx.stroke();

  // Faceted Emerald-Gold Crystal Core Chamber (multi-stop gradient)
  ctx.fillStyle = makeLinearGrad(ctx, -14, -14, 14, 14, [
    [0, '#6EE7B7'],
    [0.48, '#2E9E6B'],
    [1, '#145238'],
  ]);
  ctx.strokeStyle = INK;
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.moveTo(-10.5, -13.5);
  ctx.lineTo(10.5, -13.5);
  ctx.lineTo(14.5, 0);
  ctx.lineTo(9.5, 14.5);
  ctx.lineTo(-9.5, 14.5);
  ctx.lineTo(-14.5, 0);
  ctx.closePath();
  ctx.fill();

  // Pulsing inner golden crystal core
  drawSoftGlow(ctx, 0, 0, 12.5 * pulse, 'rgba(255, 252, 220, 0.96)', 'rgba(255, 210, 80, 0)');
  ctx.fillStyle = '#FFF9CC';
  ctx.beginPath();
  ctx.moveTo(0, -9.5);
  ctx.lineTo(6.2, 0);
  ctx.lineTo(0, 9.5);
  ctx.lineTo(-6.2, 0);
  ctx.closePath();
  ctx.fill();

  // Crisp left glass specular glint
  ctx.fillStyle = 'rgba(255, 255, 255, 0.62)';
  ctx.beginPath();
  ctx.moveTo(-8.5, -10.5);
  ctx.lineTo(-4.2, -10.5);
  ctx.lineTo(-7.2, 2.5);
  ctx.lineTo(-11, 0);
  ctx.closePath();
  ctx.fill();

  // Brass vertical cage ribs, filigree struts & outer outline
  ctx.strokeStyle = INK;
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.moveTo(-10.5, -13.5);
  ctx.lineTo(10.5, -13.5);
  ctx.lineTo(14.5, 0);
  ctx.lineTo(9.5, 14.5);
  ctx.lineTo(-9.5, 14.5);
  ctx.lineTo(-14.5, 0);
  ctx.closePath();
  ctx.stroke();

  // Delicate brass vertical filigree ribs over glass
  ctx.strokeStyle = '#E6B94D';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(-5.5, -13.5);
  ctx.quadraticCurveTo(-7.5, 0, -5, 14.5);
  ctx.moveTo(5.5, -13.5);
  ctx.quadraticCurveTo(7.5, 0, 5, 14.5);
  ctx.stroke();

  // Multi-part ornate brass top cap, scrolled eaves & stepped base pedestal
  const brassGrad = makeLinearGrad(ctx, -14, -21, 14, 22, [
    [0, '#FFF3C4'],
    [0.45, '#E6B94D'],
    [1, '#8C5E12'],
  ]);
  ctx.fillStyle = brassGrad;
  ctx.strokeStyle = INK;
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.moveTo(-15.5, -12.5);
  ctx.quadraticCurveTo(-11, -18, -7, -21);
  ctx.lineTo(7, -21);
  ctx.quadraticCurveTo(11, -18, 15.5, -12.5);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Stepped brass base plinth with emerald gem stud
  ctx.fillStyle = brassGrad;
  ctx.beginPath();
  ctx.moveTo(-12.5, 14.5);
  ctx.lineTo(12.5, 14.5);
  ctx.lineTo(9.5, 19.5);
  ctx.lineTo(11.5, 22.5);
  ctx.lineTo(-11.5, 22.5);
  ctx.lineTo(-9.5, 19.5);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = '#6EE7B7';
  ctx.strokeStyle = INK;
  ctx.lineWidth = 1.3;
  ctx.beginPath();
  ctx.arc(0, 18.2, 2.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  drawSparkleStar(ctx, 0, 0, 4.5 * pulse, '#FFFFFF', reducedMotion ? 0 : time * 1.8);

  ctx.restore();
}

/**
 * 3c. Sculpted Brass-and-Carved-Stone Arcane Bubble Cannon (Gears, Runes, Recoil Barrel & Glowing Core)
 */
export function drawDojoLauncher(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  time: number,
  reducedMotion: boolean
): void {
  const charge = reducedMotion ? 0.65 : 0.45 + 0.55 * (0.5 + 0.5 * Math.sin(time * 4.5));
  const recoilX = reducedMotion ? 0 : Math.pow(Math.max(0, Math.sin(time * 4.5)), 6) * 3.5;

  ctx.save();
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  drawGroundShadow(ctx, x, y + 20, 24, 9.5);

  // Soft arcane radial light pool on floor
  drawSoftGlow(ctx, x, y + 2, 36, `rgba(200, 90, 124, ${0.20 + charge * 0.16})`, 'rgba(200, 90, 124, 0)');

  // 1) Carved Octagonal Stonework Pedestal (2.5D bevel + inlaid brass rivets)
  ctx.fillStyle = makeLinearGrad(ctx, x - 22, y - 19, x + 22, y + 19, [
    [0, '#E8DEC8'],
    [0.52, '#B8A88C'],
    [1, '#70614B'],
  ]);
  ctx.strokeStyle = INK;
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  for (let i = 0; i < 6; i++) {
    const a = (Math.PI / 3) * i;
    const px = x + Math.cos(a) * 22;
    const py = y + Math.sin(a) * 19;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Top-left sunlit stone rim bevel + glowing carved runes
  ctx.strokeStyle = '#FAF3E0';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(x - 19, y - 1);
  ctx.lineTo(x - 10, y - 16);
  ctx.lineTo(x + 8, y - 16);
  ctx.stroke();

  ctx.strokeStyle = '#F4C2D1';
  ctx.lineWidth = 1.7;
  ctx.beginPath();
  ctx.moveTo(x + 7, y - 13);
  ctx.lineTo(x + 13, y - 8);
  ctx.moveTo(x + 7, y + 13);
  ctx.lineTo(x + 13, y + 8);
  ctx.stroke();

  // 2) Rotating Brass Clockwork Gear mounted behind cannon housing
  ctx.save();
  ctx.translate(x + 10, y - 11);
  if (!reducedMotion) ctx.rotate(time * 1.6);
  ctx.fillStyle = '#D99B26';
  ctx.strokeStyle = INK;
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  for (let i = 0; i < 12; i++) {
    const a = (Math.PI / 6) * i;
    const rad = i % 2 === 0 ? 9.5 : 6.8;
    const gx = Math.cos(a) * rad;
    const gy = Math.sin(a) * rad;
    if (i === 0) ctx.moveTo(gx, gy);
    else ctx.lineTo(gx, gy);
  }
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#4B535E';
  ctx.beginPath();
  ctx.arc(0, 0, 2.8, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // 3) Articulated Recoil Arcane Cannon Barrel with Ribbed Brass Bands
  ctx.save();
  ctx.translate(recoilX, 0);

  ctx.fillStyle = makeLinearGrad(ctx, x - 31, y - 10, x - 2, y + 10, [
    [0, '#B8C2CC'],
    [0.48, '#7A8591'],
    [1, '#444C56'],
  ]);
  ctx.strokeStyle = INK;
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.roundRect(x - 30, y - 9.5, 29, 19, 4);
  ctx.fill();
  ctx.stroke();

  // Mid-barrel brass reinforcing band
  const brassBand = makeLinearGrad(ctx, x - 32, y - 11, x - 14, y + 11, [
    [0, '#FFF3C4'],
    [0.5, '#E6B94D'],
    [1, '#8C5E12'],
  ]);
  ctx.fillStyle = brassBand;
  ctx.beginPath();
  ctx.roundRect(x - 19, y - 10.5, 5, 21, 1.5);
  ctx.fill();
  ctx.stroke();

  // Flared brass muzzle bell with glowing rose-berry energy ring
  ctx.fillStyle = brassBand;
  ctx.beginPath();
  ctx.moveTo(x - 27, y - 10);
  ctx.lineTo(x - 33, y - 12.5);
  ctx.lineTo(x - 33, y + 12.5);
  ctx.lineTo(x - 27, y + 10);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  drawSoftGlow(ctx, x - 32, y, 10 + charge * 4, 'rgba(244, 114, 182, 0.72)', 'rgba(200, 90, 124, 0)');
  ctx.fillStyle = '#F9A8D4';
  ctx.fillRect(x - 32.5, y - 6.5, 3, 13);
  ctx.restore();

  // 4) Sculpted Domed Turret Housing + Faceted Pulsing Energy Core
  ctx.fillStyle = makeLinearGrad(ctx, x - 11, y - 14, x + 16, y + 14, [
    [0, '#A6B0BA'],
    [0.5, '#6C7682'],
    [1, '#3A414A'],
  ]);
  ctx.strokeStyle = INK;
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.arc(x + 2, y, 14, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Brass bezel ring around core
  ctx.strokeStyle = '#E6B94D';
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.arc(x + 2, y, 9.2, 0, Math.PI * 2);
  ctx.stroke();

  drawSoftGlow(ctx, x + 2, y, 13 + charge * 6, 'rgba(244, 194, 209, 0.9)', 'rgba(200, 90, 124, 0)');
  ctx.fillStyle = PALETTE.runeConstraints;
  ctx.strokeStyle = INK;
  ctx.lineWidth = 1.9;
  ctx.beginPath();
  ctx.arc(x + 2, y, 7, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = '#FFF0F5';
  ctx.beginPath();
  ctx.arc(x + 0.1, y - 1.9, 2.5, 0, Math.PI * 2);
  ctx.fill();

  ctx.restore();
}

/**
 * 4. High-Fidelity Multi-Part Articulated Familiars (Scout, Ward, Critic)
 *    - Scout: 2-segment articulated flapping feathered wings, gradient plumage chest, blinking eyes,
 *             rotating brass spyglass lens with glinting glass reflection, and trailing wind feathers.
 *    - Ward: Multi-block runic stone golem with floating articulated shoulder pauldrons,
 *            independently bobbing runic shield plate, glowing cyan energy seams, and mossy crown.
 *    - Critic: Luminous crystal wisp-owl inside 2 counter-rotating golden astrolabe/filigree rings,
 *              faceted glowing crystal core, blinking eyes, and orbiting truth sparks.
 */
export function drawFamiliar(
  ctx: CanvasRenderingContext2D,
  f: FamiliarRenderState,
  time: number,
  reducedMotion: boolean,
  animal: SpiritAnimal = 'owl'
): void {
  const bob = reducedMotion ? 0 : Math.sin(time * 4.0 + f.phase) * 3.5;
  const fx = f.x;
  const fy = f.y + bob;

  const roleColor =
    f.id === 'scout_sprite'
      ? PALETTE.runeContext
      : f.id === 'ward_golem'
        ? PALETTE.runeConstraints
        : PALETTE.runeVerification;
  const roleGlow =
    f.id === 'scout_sprite'
      ? PALETTE.runeContextGlow
      : f.id === 'ward_golem'
        ? PALETTE.runeConstraintsGlow
        : PALETTE.runeVerificationGlow;
  const roleDark =
    f.id === 'scout_sprite'
      ? '#1B5E88'
      : f.id === 'ward_golem'
        ? '#8D3352'
        : '#1B6E4A';

  const puffScale = f.id === 'critic_wisp' && f.state === 'MISBEHAVING' ? 1.24 : 1;

  ctx.save();
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  drawGroundShadow(ctx, fx, f.y + 19, 13.5, 5.4);

  ctx.save();
  ctx.translate(fx, fy);
  ctx.scale(puffScale, puffScale);

  // Role halo: whatever the spirit animal, Scout (blue), Ward (rose) and Critic (green)
  // must be tellable apart at a glance (play-test feedback 2026-12-07).
  ctx.save();
  const haloR = 20 + (reducedMotion ? 0 : Math.sin(time * 3 + f.phase) * 1.2);
  ctx.globalAlpha = 0.38;
  ctx.fillStyle = roleGlow;
  ctx.beginPath();
  ctx.arc(0, 0, haloR, 0, Math.PI * 2);
  ctx.fill();
  ctx.globalAlpha = 0.95;
  ctx.strokeStyle = roleColor;
  ctx.lineWidth = 3;
  ctx.stroke();
  ctx.restore();

  ctx.strokeStyle = INK;
  ctx.lineWidth = 2.2;

  if (animal === 'owl' && f.id === 'scout_sprite') {
    // SCOUT: Articulated 2-segment feathered wings + layered plumage + rotating brass spyglass + wind feathers
    const wingBeat = reducedMotion ? 0.12 : Math.sin(time * 10.2 + f.phase);
    const upperAngle = 0.16 - wingBeat * 0.34;
    const lowerAngle = -wingBeat * 0.24;

    // Trailing wind feathers behind Scout
    if (!reducedMotion) {
      for (let i = 0; i < 2; i++) {
        const ft = (time * 2.2 + i * 0.5) % 1;
        ctx.fillStyle = `rgba(248, 223, 155, ${0.7 * (1 - ft)})`;
        ctx.beginPath();
        ctx.ellipse(-10 - ft * 12, 8 + Math.sin(time * 6 + i) * 2.5, 3.2, 1.3, -0.35, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Articulated 2-Segment Feathered Wings (upper covert + lower primary feathers)
    for (const dir of [-1, 1]) {
      ctx.save();
      ctx.translate(dir * 9.2, 0.5);
      ctx.rotate(dir * upperAngle);

      // Upper wing segment
      ctx.fillStyle = makeLinearGrad(ctx, 0, -6, dir * 13, 6, [
        [0, '#F5C451'],
        [0.6, '#C98A2E'],
        [1, '#8C5815'],
      ]);
      ctx.strokeStyle = INK;
      ctx.lineWidth = 2.1;
      ctx.beginPath();
      ctx.moveTo(0, -4);
      ctx.quadraticCurveTo(dir * 9, -9, dir * 12, -2);
      ctx.quadraticCurveTo(dir * 7, 4, 0, 4);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Articulated outer primary feather segment
      ctx.save();
      ctx.translate(dir * 10.5, -1.5);
      ctx.rotate(dir * lowerAngle);
      ctx.fillStyle = '#FCE69B';
      ctx.beginPath();
      ctx.moveTo(0, -2.5);
      ctx.lineTo(dir * 8.5, -4);
      ctx.lineTo(dir * 6.5, 2.5);
      ctx.lineTo(dir * 3.5, 6);
      ctx.lineTo(-dir * 1.5, 4);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
      ctx.restore();
    }

    // Layered Plumage Torso (multi-stop golden-amber gradient)
    ctx.fillStyle = makeLinearGrad(ctx, -11, -10, 12, 14, [
      [0, '#E8AE42'],
      [0.52, '#C28226'],
      [1, '#875313'],
    ]);
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2.3;
    ctx.beginPath();
    ctx.ellipse(0, 2.2, 11.8, 12.5, 0, 0, Math.PI * 2);
    ctx.fill();

    // Cream scalloped chest plumage gradient
    ctx.fillStyle = makeLinearGrad(ctx, 0, -1, 0, 13, [
      [0, '#FFFDF5'],
      [0.6, '#F5E5C0'],
      [1, '#D8BA85'],
    ]);
    ctx.beginPath();
    ctx.ellipse(0, 6.2, 7.5, 7, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#B87C22';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.arc(-2.6, 5.2, 2.1, 0.15 * Math.PI, 0.85 * Math.PI);
    ctx.arc(2.6, 5.2, 2.1, 0.15 * Math.PI, 0.85 * Math.PI);
    ctx.arc(0, 8.8, 2.1, 0.15 * Math.PI, 0.85 * Math.PI);
    ctx.stroke();

    ctx.strokeStyle = INK;
    ctx.lineWidth = 2.3;
    ctx.beginPath();
    ctx.ellipse(0, 2.2, 11.8, 12.5, 0, 0, Math.PI * 2);
    ctx.stroke();

    // Arcane Azure Scout Hood with pointed tip & gold trim
    ctx.fillStyle = makeLinearGrad(ctx, -12, -18, 12, -2, [
      [0, '#4EB3E8'],
      [0.55, '#2E8BC0'],
      [1, '#19547A'],
    ]);
    ctx.beginPath();
    ctx.moveTo(-12.8, -2);
    ctx.quadraticCurveTo(-13.2, -13.5, -1, -19);
    ctx.quadraticCurveTo(9.5, -15.5, 12.8, -2);
    ctx.quadraticCurveTo(6, -6, 0, -5.5);
    ctx.quadraticCurveTo(-6, -6, -12.8, -2);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.strokeStyle = '#FCE69B';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(-11.2, -3.5);
    ctx.quadraticCurveTo(0, -7, 11.2, -3.5);
    ctx.stroke();

    // Expressive Blinking Left Owl Eye
    const scoutBlink = isBlinking(time, f.phase + 0.7, reducedMotion);
    if (scoutBlink) {
      ctx.strokeStyle = INK;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(-7.5, -2.5);
      ctx.lineTo(-1.8, -2.5);
      ctx.stroke();
    } else {
      ctx.fillStyle = '#FEF08A';
      ctx.strokeStyle = INK;
      ctx.lineWidth = 1.9;
      ctx.beginPath();
      ctx.arc(-4.7, -2.5, 3.7, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = INK;
      ctx.beginPath();
      ctx.arc(-4.7, -2.5, 1.6, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.arc(-5.5, -3.4, 0.9, 0, Math.PI * 2);
      ctx.fill();
    }

    // Rotating Brass Spyglass Lens Eye with Glinting Glass Reflection
    drawSoftGlow(ctx, 4.9, -2.5, 9.5, 'rgba(165, 216, 243, 0.75)', 'rgba(46, 139, 192, 0)');
    ctx.save();
    ctx.translate(4.9, -2.5);
    ctx.fillStyle = makeLinearGrad(ctx, -5, -5, 5, 5, [
      [0, '#FCE69B'],
      [0.5, '#D99B26'],
      [1, '#8C5E12'],
    ]);
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(0, 0, 5.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Rotating brass bezel ticks
    if (!reducedMotion) ctx.rotate(time * 1.4);
    ctx.strokeStyle = '#FFF3C4';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(-4.6, 0);
    ctx.lineTo(-3.4, 0);
    ctx.moveTo(3.4, 0);
    ctx.lineTo(4.6, 0);
    ctx.stroke();

    // Cyan lens glass + diagonal reflection glint
    ctx.fillStyle = '#38BDF8';
    ctx.beginPath();
    ctx.arc(0, 0, 3.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath();
    ctx.arc(-1.1, -1.1, 1.25, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // Amber beak
    ctx.fillStyle = '#F59E0B';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 1.7;
    ctx.beginPath();
    ctx.moveTo(-2.3, 0.4);
    ctx.lineTo(2.3, 0.4);
    ctx.lineTo(0, 3.8);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  } else if (animal === 'owl' && f.id === 'ward_golem') {
    // WARD: Multi-Block Sculpted Runic Stone Golem with Floating Articulated Pauldrons,
    //       Independently Bobbing Runic Shield Plate, Glowing Cyan Seams & Mossy Crown
    const pauldronBob = reducedMotion ? 0 : Math.sin(time * 4.4 + f.phase) * 2.2;
    const shieldBob = reducedMotion ? 0 : Math.cos(time * 3.8 + f.phase) * 2.8;

    // Glowing cyan energy core behind stone blocks (visible through seams!)
    drawSoftGlow(ctx, 0, 0, 18, 'rgba(103, 232, 249, 0.55)', 'rgba(103, 232, 249, 0)');

    // Floating Articulated Stone Shoulder Pauldrons (left & right)
    for (const dir of [-1, 1]) {
      ctx.save();
      ctx.translate(dir * 14.5, -4 + dir * pauldronBob * 0.65);
      ctx.rotate(dir * (0.14 + pauldronBob * 0.04));
      ctx.fillStyle = makeLinearGrad(ctx, -5, -6, 5, 6, [
        [0, '#B0BCC7'],
        [0.55, '#768390'],
        [1, '#47515C'],
      ]);
      ctx.strokeStyle = INK;
      ctx.lineWidth = 2.1;
      ctx.beginPath();
      ctx.moveTo(-4, -6);
      ctx.lineTo(4.5, -4);
      ctx.lineTo(5, 4.5);
      ctx.lineTo(-4.5, 5.5);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.strokeStyle = '#67E8F9';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(0, -2.5);
      ctx.lineTo(0, 2.8);
      ctx.stroke();
      ctx.restore();
    }

    // Lower Stone Pelvis Block
    ctx.fillStyle = makeLinearGrad(ctx, -8, 4, 8, 15, [
      [0, '#85929E'],
      [1, '#454F59'],
    ]);
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(-8.5, 4);
    ctx.lineTo(8.5, 4);
    ctx.lineTo(6.5, 14);
    ctx.lineTo(-6.5, 14);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Glowing Cyan Energy Seam connecting Upper & Lower Monolith Blocks
    ctx.fillStyle = '#67E8F9';
    ctx.fillRect(-7.5, 2.2, 15, 2.8);

    // Upper Sculpted Stone Chest & Head Monolith Block
    ctx.fillStyle = makeLinearGrad(ctx, -12, -15, 12, 5, [
      [0, '#A5B2BE'],
      [0.5, '#6F7B87'],
      [1, '#434C57'],
    ]);
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(-11.5, -8.5);
    ctx.lineTo(0, -14.5);
    ctx.lineTo(11.5, -8.5);
    ctx.lineTo(12.5, 2.5);
    ctx.lineTo(-12.5, 2.5);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Warm sunlit top-left stone bevel highlight
    ctx.strokeStyle = '#E2E8F0';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(-10.5, -1);
    ctx.lineTo(-10, -7.8);
    ctx.lineTo(0, -13);
    ctx.stroke();

    // Lush Mossy Crown Details on brow & left shoulder
    ctx.fillStyle = makeLinearGrad(ctx, -12, -15, 4, -8, [
      [0, '#8CD47E'],
      [1, '#468C48'],
    ]);
    ctx.strokeStyle = INK;
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(-12.5, -6);
    ctx.quadraticCurveTo(-13.5, -14, -4.5, -15);
    ctx.quadraticCurveTo(0, -16.8, 3.5, -12);
    ctx.quadraticCurveTo(-3, -9.5, -8, -7.5);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Glowing Cyan Runic Eyes & Carved Chest Rune
    ctx.fillStyle = '#A5F3FC';
    ctx.beginPath();
    ctx.roundRect(-6.8, -6.2, 4.4, 2.8, 1);
    ctx.roundRect(2.4, -6.2, 4.4, 2.8, 1);
    ctx.fill();

    // Independently Bobbing Hovering Runic Shield Plate in front-right
    ctx.save();
    ctx.translate(11, 5 + shieldBob);
    ctx.fillStyle = makeLinearGrad(ctx, -6, -8, 6, 8, [
      [0, '#F4C2D1'],
      [0.45, '#C85A7C'],
      [1, '#7D2944'],
    ]);
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, -8.5);
    ctx.lineTo(6.8, -4.5);
    ctx.lineTo(5.8, 4.5);
    ctx.lineTo(0, 8.5);
    ctx.lineTo(-5.8, 4.5);
    ctx.lineTo(-6.8, -4.5);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#FFF0F5';
    ctx.beginPath();
    ctx.arc(0, 0, 2.1, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  } else if (animal === 'owl' && f.id === 'critic_wisp') {
    // CRITIC: Luminous Crystal Wisp-Owl inside 2 Counter-Rotating Golden Astrolabe/Filigree Rings,
    //         Faceted Glowing Crystal Core, Blinking Eyes & Orbiting Truth Sparks
    const ringRotA = reducedMotion ? 0.3 : time * 1.3;
    const ringRotB = reducedMotion ? -0.4 : -time * 1.75;

    drawSoftGlow(ctx, 0, 0, 26, 'rgba(168, 230, 200, 0.52)', 'rgba(46, 158, 107, 0)');

    // Outer Counter-Rotating Golden Astrolabe Ring 1
    ctx.save();
    ctx.rotate(ringRotA);
    ctx.strokeStyle = INK;
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.ellipse(0, 0, 19.5, 16.5, 0.2, 0, Math.PI * 2);
    ctx.stroke();
    ctx.strokeStyle = '#F6D365';
    ctx.lineWidth = 2.1;
    ctx.beginPath();
    ctx.ellipse(0, 0, 19.5, 16.5, 0.2, 0, Math.PI * 2);
    ctx.stroke();
    for (let i = 0; i < 4; i++) {
      const a = (Math.PI / 2) * i;
      drawSparkleStar(ctx, Math.cos(a) * 19.5, Math.sin(a) * 16.5, 4.2, '#FFF9CC', a);
    }
    ctx.restore();

    // Inner Tilted Counter-Rotating Filigree Ring 2
    ctx.save();
    ctx.rotate(ringRotB);
    ctx.strokeStyle = '#E6B94D';
    ctx.lineWidth = 1.6;
    ctx.setLineDash([5, 4]);
    ctx.beginPath();
    ctx.ellipse(0, 0, 16.5, 8.2, -0.5, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.restore();

    // Fluttering Faceted Crystal Wings
    const wingFlap = reducedMotion ? 0.1 : Math.sin(time * 9 + f.phase) * 0.28;
    for (const dir of [-1, 1]) {
      ctx.save();
      ctx.translate(dir * 8, 1);
      ctx.rotate(dir * (0.16 - wingFlap));
      ctx.fillStyle = makeLinearGrad(ctx, 0, -6, dir * 12, 6, [
        [0, '#A7F3D0'],
        [0.5, '#34D399'],
        [1, '#146E4B'],
      ]);
      ctx.strokeStyle = INK;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(0, -3.5);
      ctx.lineTo(dir * 12, -7.5);
      ctx.lineTo(dir * 9.5, 4);
      ctx.lineTo(0, 6);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }

    // Faceted Glowing Crystal Core Body (multi-stop emerald-gold gradient)
    ctx.fillStyle = makeLinearGrad(ctx, -10, -14, 10, 14, [
      [0, '#A7F3D0'],
      [0.45, '#2E9E6B'],
      [1, '#0F4F35'],
    ]);
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2.3;
    ctx.beginPath();
    ctx.moveTo(0, -14.5);
    ctx.lineTo(10, -6);
    ctx.lineTo(10.8, 4.2);
    ctx.lineTo(0, 14);
    ctx.lineTo(-10.8, 4.2);
    ctx.lineTo(-10, -6);
    ctx.closePath();
    ctx.fill();

    // Inner bright crystal facet highlight
    ctx.fillStyle = 'rgba(255, 255, 255, 0.45)';
    ctx.beginPath();
    ctx.moveTo(0, -12.5);
    ctx.lineTo(-8, -5.5);
    ctx.lineTo(-2.5, 2);
    ctx.lineTo(0, -2.5);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Crystal ear tufts
    for (const dir of [-1, 1]) {
      ctx.fillStyle = '#6EE7B7';
      ctx.beginPath();
      ctx.moveTo(dir * 4, -10);
      ctx.lineTo(dir * 10, -17.5);
      ctx.lineTo(dir * 9, -7);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }

    // Expressive Blinking Truth-Lens Eyes + Golden Beak
    const criticBlink = isBlinking(time, f.phase + 2.1, reducedMotion);
    for (const ex of [-4.2, 4.2]) {
      if (criticBlink) {
        ctx.strokeStyle = '#FFF9C4';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(ex - 2.6, -3);
        ctx.lineTo(ex + 2.6, -3);
        ctx.stroke();
      } else {
        ctx.fillStyle = '#FFF9C4';
        ctx.strokeStyle = INK;
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.arc(ex, -3, 3.4, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#065F46';
        ctx.beginPath();
        ctx.arc(ex, -3, 1.4, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#FFFFFF';
        ctx.beginPath();
        ctx.arc(ex - 0.8, -3.9, 0.8, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.fillStyle = '#F6D365';
    ctx.beginPath();
    ctx.moveTo(-2, 0.2);
    ctx.lineTo(2, 0.2);
    ctx.lineTo(0, 3.5);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Orbiting Truth Sparks
    for (let i = 0; i < 3; i++) {
      const sa = (reducedMotion ? 0.6 : time * 2.8) + (i * Math.PI * 2) / 3;
      drawSparkleStar(ctx, Math.cos(sa) * 21, Math.sin(sa) * 14, 3.0, '#A7F3D0', sa);
    }
  } else if (animal === 'fox') {
    const wag = reducedMotion ? 0 : Math.sin(time * 8 + f.phase) * 0.25;
    ctx.save();
    ctx.translate(9, 6);
    ctx.rotate(wag);
    ctx.fillStyle = '#E86A24';
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.quadraticCurveTo(15, -4, 12.5, -13.5);
    ctx.quadraticCurveTo(5, -12, 2, -3);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#FFF8E6';
    ctx.beginPath();
    ctx.arc(11, -11.5, 3.4, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    ctx.fillStyle = makeLinearGrad(ctx, -9, -3, 9, 13, [
      [0, '#F5853B'],
      [1, '#B84A14'],
    ]);
    ctx.beginPath();
    ctx.ellipse(0, 5, 9.5, 8.8, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = roleColor;
    ctx.beginPath();
    ctx.roundRect(-8.5, -1.5, 17, 4.8, 2.2);
    ctx.fill();
    ctx.stroke();

    for (const dir of [-1, 1]) {
      ctx.fillStyle = '#E86A24';
      ctx.beginPath();
      ctx.moveTo(dir * 3, -9);
      ctx.lineTo(dir * 10.5, -20.5);
      ctx.lineTo(dir * 11, -7);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = roleGlow;
      ctx.beginPath();
      ctx.moveTo(dir * 5, -10);
      ctx.lineTo(dir * 9, -16.5);
      ctx.lineTo(dir * 9.5, -9);
      ctx.closePath();
      ctx.fill();
    }

    ctx.fillStyle = '#F57C31';
    ctx.beginPath();
    ctx.moveTo(0, -12.5);
    ctx.lineTo(11.5, -5);
    ctx.lineTo(0, 2.2);
    ctx.lineTo(-11.5, -5);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#FFF3D1';
    ctx.beginPath();
    ctx.moveTo(-7.5, -4);
    ctx.lineTo(0, 1.8);
    ctx.lineTo(7.5, -4);
    ctx.lineTo(0, -1.8);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = INK;
    ctx.beginPath();
    ctx.arc(-4.2, -5.5, 1.9, 0, Math.PI * 2);
    ctx.arc(4.2, -5.5, 1.9, 0, Math.PI * 2);
    ctx.arc(0, -0.3, 1.9, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath();
    ctx.arc(-4.8, -6.1, 0.7, 0, Math.PI * 2);
    ctx.arc(3.6, -6.1, 0.7, 0, Math.PI * 2);
    ctx.fill();
  } else if (animal === 'wolf') {
    ctx.fillStyle = makeLinearGrad(ctx, -11, -1, 11, 11, [
      [0, '#6F8096'],
      [1, '#3D4857'],
    ]);
    ctx.beginPath();
    ctx.moveTo(-11, 11);
    ctx.lineTo(-10, -1);
    ctx.lineTo(10, -1);
    ctx.lineTo(11, 11);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = roleColor;
    ctx.beginPath();
    ctx.moveTo(-12.5, 1);
    ctx.lineTo(-7, -4);
    ctx.lineTo(0, 5.5);
    ctx.lineTo(7, -4);
    ctx.lineTo(12.5, 1);
    ctx.lineTo(6, 7.5);
    ctx.lineTo(0, 9.5);
    ctx.lineTo(-6, 7.5);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    for (const dir of [-1, 1]) {
      ctx.fillStyle = '#6B7A8F';
      ctx.beginPath();
      ctx.moveTo(dir * 4, -10);
      ctx.lineTo(dir * 9.5, -20.5);
      ctx.lineTo(dir * 11, -8);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }

    ctx.fillStyle = makeLinearGrad(ctx, -11, -14, 11, 3, [
      [0, '#8596AD'],
      [1, '#4B5768'],
    ]);
    ctx.beginPath();
    ctx.moveTo(0, -14.5);
    ctx.lineTo(11.5, -7);
    ctx.lineTo(8, 0.5);
    ctx.lineTo(0, 3.2);
    ctx.lineTo(-8, 0.5);
    ctx.lineTo(-11.5, -7);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = roleGlow;
    ctx.beginPath();
    ctx.moveTo(-6.8, -7);
    ctx.lineTo(-2, -5.5);
    ctx.lineTo(-5.5, -3.8);
    ctx.closePath();
    ctx.moveTo(6.8, -7);
    ctx.lineTo(2, -5.5);
    ctx.lineTo(5.5, -3.8);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = INK;
    ctx.beginPath();
    ctx.arc(0, 0.5, 2.2, 0, Math.PI * 2);
    ctx.fill();
  } else if (animal === 'dragon') {
    const wingFlap = reducedMotion ? 0.15 : Math.sin(time * 10 + f.phase) * 0.35;
    for (const dir of [-1, 1]) {
      ctx.save();
      ctx.translate(dir * 7, -1);
      ctx.rotate(dir * (0.2 - wingFlap));
      ctx.fillStyle = roleColor;
      ctx.beginPath();
      ctx.moveTo(0, -3);
      ctx.lineTo(dir * 16.5, -12.5);
      ctx.lineTo(dir * 14, 1);
      ctx.lineTo(dir * 8, -2);
      ctx.lineTo(dir * 6, 6);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }

    ctx.fillStyle = roleDark;
    ctx.beginPath();
    ctx.ellipse(0, 3, 9.8, 10.8, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#F6D365';
    ctx.beginPath();
    ctx.ellipse(0, 5, 5.2, 6.8, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#FDE047';
    for (const dir of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(dir * 4, -10);
      ctx.lineTo(dir * 10.5, -20.5);
      ctx.lineTo(dir * 8, -8);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }

    ctx.fillStyle = roleDark;
    ctx.beginPath();
    ctx.moveTo(0, -13.5);
    ctx.lineTo(9.5, -7);
    ctx.lineTo(6.5, 0.5);
    ctx.lineTo(-6.5, 0.5);
    ctx.lineTo(-9.5, -7);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#FEF08A';
    ctx.beginPath();
    ctx.arc(-3.8, -6.5, 2.2, 0, Math.PI * 2);
    ctx.arc(3.8, -6.5, 2.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = INK;
    ctx.beginPath();
    ctx.arc(-3.8, -6.5, 0.9, 0, Math.PI * 2);
    ctx.arc(3.8, -6.5, 0.9, 0, Math.PI * 2);
    ctx.fill();
  } else {
    const tailSway = reducedMotion ? 0 : Math.sin(time * 6 + f.phase) * 3;
    ctx.strokeStyle = INK;
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.moveTo(7, 8);
    ctx.quadraticCurveTo(16, 4, 14 + tailSway, -6);
    ctx.stroke();
    ctx.strokeStyle = '#3B367A';
    ctx.lineWidth = 3.2;
    ctx.beginPath();
    ctx.moveTo(7, 8);
    ctx.quadraticCurveTo(16, 4, 14 + tailSway, -6);
    ctx.stroke();

    ctx.strokeStyle = INK;
    ctx.lineWidth = 2.2;
    ctx.fillStyle = '#3B367A';
    ctx.beginPath();
    ctx.ellipse(0, 6, 8.8, 8.2, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = roleColor;
    ctx.beginPath();
    ctx.roundRect(-7.5, -0.5, 15, 4.2, 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#F6D365';
    ctx.beginPath();
    ctx.arc(0, 2.2, 2.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    for (const dir of [-1, 1]) {
      ctx.fillStyle = '#3B367A';
      ctx.beginPath();
      ctx.moveTo(dir * 3, -9);
      ctx.lineTo(dir * 9.8, -19);
      ctx.lineTo(dir * 10, -7);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = roleGlow;
      ctx.beginPath();
      ctx.moveTo(dir * 5, -10);
      ctx.lineTo(dir * 8.5, -15.5);
      ctx.lineTo(dir * 8.5, -9);
      ctx.closePath();
      ctx.fill();
    }

    ctx.fillStyle = makeLinearGrad(ctx, -9, -15, 9, 3, [
      [0, '#5550AB'],
      [1, '#2B275E'],
    ]);
    ctx.beginPath();
    ctx.arc(0, -6, 9.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = roleGlow;
    ctx.beginPath();
    ctx.ellipse(-3.8, -6.5, 2.3, 2.7, 0, 0, Math.PI * 2);
    ctx.ellipse(3.8, -6.5, 2.3, 2.7, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = INK;
    ctx.fillRect(-4.3, -8.5, 1, 4);
    ctx.fillRect(3.3, -8.5, 1, 4);

    ctx.fillStyle = '#F472B6';
    ctx.beginPath();
    ctx.arc(0, -3.5, 1.5, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = '#E2E8F0';
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.moveTo(-7, -4);
    ctx.lineTo(-13, -5);
    ctx.moveTo(-7, -2.5);
    ctx.lineTo(-13, -1.5);
    ctx.moveTo(7, -4);
    ctx.lineTo(13, -5);
    ctx.moveTo(7, -2.5);
    ctx.lineTo(13, -1.5);
    ctx.stroke();
  }

  // Role-specific floating gear emblem
  if (f.id === 'scout_sprite') {
    ctx.strokeStyle = PALETTE.runeContextGlow;
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.arc(16, -13, 5, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(16, -19.5);
    ctx.lineTo(16, -6.5);
    ctx.moveTo(9.5, -13);
    ctx.lineTo(22.5, -13);
    ctx.stroke();
  } else if (f.id === 'ward_golem' && animal !== 'owl') {
    drawRuneShape(ctx, 'constraints', 0, 7, 5.2, true, true);
  } else if (f.id === 'critic_wisp' && animal !== 'owl') {
    ctx.fillStyle = '#34D399';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(15, -18.5);
    ctx.lineTo(19.5, -11.5);
    ctx.lineTo(15, -4.5);
    ctx.lineTo(10.5, -11.5);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }

  ctx.restore();

  // Ward Active Guardrail Barrier Arc
  if (
    f.id === 'ward_golem' &&
    (f.state === 'ACTING' || f.state === 'SYNERGY_LINK' || f.state === 'MISBEHAVING')
  ) {
    const baseAngle = f.shieldAngle ?? 0;
    const angle = f.state === 'MISBEHAVING' ? baseAngle + Math.PI : baseAngle;
    ctx.save();
    ctx.strokeStyle = f.state === 'MISBEHAVING' ? PALETTE.feedbackMiscast : PALETTE.runeConstraints;
    ctx.lineWidth = 5.5;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.arc(fx, fy, 26, angle - Math.PI / 3, angle + Math.PI / 3);
    ctx.stroke();
    ctx.strokeStyle = '#FFFFFF';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.arc(fx, fy, 26, angle - Math.PI / 4, angle + Math.PI / 4);
    ctx.stroke();
    ctx.restore();
  }

  if (f.callout) {
    const badgeColor = f.state === 'MISBEHAVING' ? PALETTE.feedbackMiscast : roleColor;
    drawMicroCallout(ctx, fx, fy - 33, f.callout, badgeColor);
  }

  ctx.restore();
}

/**
 * 5. Multi-Part Articulated Mischievous Fantasy Imps (+ Shadowless Holographic Mirage Decoys)
 *    - Articulated flapping bat wings, mischievous swaying barbed tail, layered horned head,
 *      blinking glowing eyes & jagged grin, tattered multi-tone cloak, and bouncy hover/step motion.
 */
export function drawImp(
  ctx: CanvasRenderingContext2D,
  imp: ImpRenderState,
  time: number,
  reducedMotion: boolean
): void {
  ctx.save();
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';

  // Real Imps cast a grounded shadow; Mirage Decoys cast ZERO shadow!
  if (!imp.isMirage) {
    drawGroundShadow(ctx, imp.x, imp.y + imp.r + 3, imp.r * 0.96, imp.r * 0.42);
  }

  const bounce = reducedMotion ? 0 : Math.abs(Math.sin(time * 4.4 + imp.phase));
  const floatY = -bounce * 5.5;
  const squashX = reducedMotion ? 1 : 1 + (0.5 - bounce) * 0.06;
  const squashY = reducedMotion ? 1 : 1 - (0.5 - bounce) * 0.06;
  const poofScale = imp.poofTimer > 0 ? 1 + (1 - imp.poofTimer / 0.14) * 0.3 : 1;
  const glitchJitter =
    imp.isMirage && !reducedMotion && Math.sin(time * 18 + imp.phase) > 0.88 ? 2.2 : 0;
  const wingFlap = reducedMotion ? 0.12 : Math.sin(time * 12.5 + imp.phase) * 0.38;
  const tailSway = reducedMotion ? 0 : Math.sin(time * 5.8 + imp.phase) * 5.5;

  ctx.translate(imp.x + glitchJitter, imp.y + floatY);
  ctx.scale(poofScale * squashX, poofScale * squashY);

  if (imp.isMirage) {
    ctx.globalAlpha = 0.68 + (reducedMotion ? 0 : 0.14 * Math.sin(time * 9 + imp.phase));
  }

  const r = imp.r;
  const outline = imp.isMirage ? PALETTE.runeContextGlow : INK;
  const isFlash = imp.hitFlash > 0;

  // 1) Mischievous Swaying Barbed Tail curving out behind right flank
  ctx.save();
  ctx.strokeStyle = outline;
  ctx.lineWidth = 4.6;
  ctx.beginPath();
  ctx.moveTo(r * 0.3, r * 0.55);
  ctx.quadraticCurveTo(r * 1.15, r * 0.72, r * 1.08 + tailSway * 0.4, r * 0.05 + tailSway * 0.35);
  ctx.stroke();

  ctx.strokeStyle = isFlash ? '#FFFFFF' : imp.isMirage ? '#38BDF8' : '#5E3F99';
  ctx.lineWidth = 2.2;
  ctx.stroke();

  // Spade-shaped barbed tail tip
  const tx = r * 1.08 + tailSway * 0.4;
  const ty = r * 0.05 + tailSway * 0.35;
  ctx.fillStyle = isFlash ? '#FFFFFF' : imp.isMirage ? '#7DD3FC' : '#C85A7C';
  ctx.strokeStyle = outline;
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.moveTo(tx, ty - 5.5);
  ctx.lineTo(tx + 4.5, ty + 1.5);
  ctx.lineTo(tx, ty + 3.5);
  ctx.lineTo(tx - 4.5, ty + 1.5);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.restore();

  // 2) Articulated Flapping Bat Wings with Wing Ribs & Shaded Membrane
  for (const dir of [-1, 1]) {
    ctx.save();
    ctx.translate(dir * r * 0.52, -r * 0.14);
    ctx.rotate(dir * (-0.18 - wingFlap));
    ctx.fillStyle = isFlash
      ? '#FFFFFF'
      : imp.isMirage
        ? '#0EA5E9'
        : makeLinearGrad(ctx, 0, -r * 0.6, dir * r, r * 0.3, [
            [0, '#5A388A'],
            [1, '#2D1A4A'],
          ]);
    ctx.strokeStyle = outline;
    ctx.lineWidth = 2.1;
    if (imp.isMirage) ctx.setLineDash([4, 3]);
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.quadraticCurveTo(dir * r * 0.55, -r * 0.72, dir * r * 1.05, -r * 0.38);
    ctx.quadraticCurveTo(dir * r * 0.78, -r * 0.06, dir * r * 0.85, r * 0.28);
    ctx.quadraticCurveTo(dir * r * 0.5, r * 0.06, dir * r * 0.38, r * 0.38);
    ctx.quadraticCurveTo(dir * r * 0.16, r * 0.14, 0, r * 0.24);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    // Subtle wing bone rib
    if (!isFlash) {
      ctx.strokeStyle = imp.isMirage ? '#BAE6FD' : '#8E68C7';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(dir * r * 0.12, -r * 0.05);
      ctx.lineTo(dir * r * 0.76, -r * 0.22);
      ctx.stroke();
    }
    ctx.setLineDash([]);
    ctx.restore();
  }

  // 3) Articulated Little Imp Feet under tattered cloak
  const footStep = reducedMotion ? 0 : Math.sin(time * 8.8 + imp.phase) * 2.2;
  for (const [dir, fs] of [
    [-1, footStep],
    [1, -footStep],
  ] as const) {
    ctx.fillStyle = isFlash ? '#FFFFFF' : imp.isMirage ? '#38BDF8' : '#352254';
    ctx.strokeStyle = outline;
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.ellipse(dir * r * 0.32, r * 0.96 + fs * 0.4, 4.2, 2.5, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }

  // 4) Tattered Multi-Tone Shaded Fantasy Cloak
  ctx.fillStyle = isFlash
    ? '#FFFFFF'
    : imp.isMirage
      ? '#38BDF8'
      : makeLinearGrad(ctx, -r * 0.8, -r * 0.1, r * 0.8, r, [
          [0, '#7854BD'],
          [0.52, '#553791'],
          [1, '#321D5C'],
        ]);
  ctx.strokeStyle = outline;
  ctx.lineWidth = 2.4;
  if (imp.isMirage) ctx.setLineDash([5, 3]);
  const hemFlutter = reducedMotion ? 0 : Math.sin(time * 7 + imp.phase) * 1.8;
  ctx.beginPath();
  ctx.moveTo(-r * 0.54, -r * 0.08);
  ctx.quadraticCurveTo(-r * 0.9, r * 0.42, -r * 0.8, r * 0.96 + hemFlutter * 0.4);
  ctx.lineTo(-r * 0.38, r * 0.72);
  ctx.lineTo(0, r * 1.04 - hemFlutter * 0.3);
  ctx.lineTo(r * 0.38, r * 0.72);
  ctx.lineTo(r * 0.8, r * 0.96 + hemFlutter * 0.4);
  ctx.quadraticCurveTo(r * 0.9, r * 0.42, r * 0.54, -r * 0.08);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.setLineDash([]);

  // Ragged crimson-rose collar scarf
  if (!isFlash) {
    ctx.fillStyle = imp.isMirage ? '#7DD3FC' : '#C85A7C';
    ctx.strokeStyle = outline;
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(-r * 0.56, -r * 0.08);
    ctx.quadraticCurveTo(0, r * 0.25, r * 0.56, -r * 0.08);
    ctx.lineTo(r * 0.42, -r * 0.22);
    ctx.quadraticCurveTo(0, r * 0.03, -r * 0.42, -r * 0.22);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }

  // 5) Pointed Mischievous Ears (left & right)
  for (const dir of [-1, 1]) {
    ctx.fillStyle = isFlash ? '#FFFFFF' : imp.isMirage ? '#38BDF8' : '#7E5EC2';
    ctx.strokeStyle = outline;
    ctx.lineWidth = 2.1;
    ctx.beginPath();
    ctx.moveTo(dir * r * 0.48, -r * 0.52);
    ctx.quadraticCurveTo(dir * r * 0.98, -r * 0.82, dir * r * 1.15, -r * 0.44);
    ctx.quadraticCurveTo(dir * r * 0.86, -r * 0.2, dir * r * 0.46, -r * 0.28);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    if (!isFlash) {
      ctx.fillStyle = imp.isMirage ? '#BAE6FD' : '#D8CEF2';
      ctx.beginPath();
      ctx.moveTo(dir * r * 0.58, -r * 0.46);
      ctx.lineTo(dir * r * 0.94, -r * 0.48);
      ctx.lineTo(dir * r * 0.62, -r * 0.34);
      ctx.closePath();
      ctx.fill();
    }
  }

  // 6) Layered Horned Imp Head (multi-stop gradient + rim highlight)
  ctx.fillStyle = isFlash
    ? '#FFFFFF'
    : imp.isMirage
      ? '#38BDF8'
      : makeLinearGrad(ctx, -r * 0.6, -r, r * 0.6, 0, [
          [0, '#9676DB'],
          [0.55, '#6F4FA8'],
          [1, '#442B73'],
        ]);
  ctx.strokeStyle = outline;
  ctx.lineWidth = 2.4;
  if (imp.isMirage) ctx.setLineDash([5, 3]);
  ctx.beginPath();
  ctx.ellipse(0, -r * 0.44, r * 0.64, r * 0.55, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.setLineDash([]);

  // Curved ridged fantasy demon horns
  for (const dir of [-1, 1]) {
    ctx.fillStyle = isFlash
      ? '#FFFFFF'
      : imp.isMirage
        ? '#7DD3FC'
        : makeLinearGrad(ctx, dir * r * 0.2, -r * 0.9, dir * r * 0.7, -r * 1.45, [
            [0, '#5A4473'],
            [1, '#261A36'],
          ]);
    ctx.strokeStyle = outline;
    ctx.lineWidth = 2.1;
    ctx.beginPath();
    ctx.moveTo(dir * r * 0.24, -r * 0.86);
    ctx.quadraticCurveTo(dir * r * 0.82, -r * 1.18, dir * r * 0.68, -r * 1.48);
    ctx.quadraticCurveTo(dir * r * 0.45, -r * 1.1, dir * r * 0.08, -r * 0.93);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }

  // Expressive Blinking Glowing Eyes + Jagged Fang Grin
  const impBlink = isBlinking(time, imp.phase + 1.3, reducedMotion);
  const eyeColor = imp.isMirage ? '#FFFFFF' : '#FDE047';
  const pupilColor = imp.isMirage ? '#0284C7' : '#DC2626';
  for (const dir of [-1, 1]) {
    if (impBlink) {
      ctx.strokeStyle = eyeColor;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(dir * r * 0.42, -r * 0.48);
      ctx.lineTo(dir * r * 0.1, -r * 0.4);
      ctx.stroke();
    } else {
      ctx.fillStyle = eyeColor;
      ctx.strokeStyle = INK;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(dir * r * 0.44, -r * 0.57);
      ctx.lineTo(dir * r * 0.1, -r * 0.42);
      ctx.lineTo(dir * r * 0.39, -r * 0.29);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = pupilColor;
      ctx.beginPath();
      ctx.arc(dir * r * 0.28, -r * 0.43, 1.45, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Jagged mischievous grin with twin fangs
  ctx.strokeStyle = INK;
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.arc(0, -r * 0.27, r * 0.25, 0.15 * Math.PI, 0.85 * Math.PI);
  ctx.stroke();
  ctx.fillStyle = '#FFFFFF';
  for (const fx of [-r * 0.14, r * 0.14]) {
    ctx.beginPath();
    ctx.moveTo(fx - 1.8, -r * 0.15);
    ctx.lineTo(fx, -r * 0.03);
    ctx.lineTo(fx + 1.8, -r * 0.15);
    ctx.closePath();
    ctx.fill();
  }

  if (imp.isMirage) {
    drawHoloScanlines(ctx, -r, -r * 1.25, r * 2, r * 2.4, time, reducedMotion);
  }

  // Floating "?" sigil
  ctx.font = '800 13px Inter, system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.strokeStyle = INK;
  ctx.lineWidth = 3.2;
  ctx.strokeText('?', 0, -r * 1.5 - 6);
  ctx.fillStyle = imp.isMirage ? PALETTE.runeContextGlow : '#FDE047';
  ctx.fillText('?', 0, -r * 1.5 - 6);

  if (imp.weakSpotMarked) {
    ctx.save();
    if (!reducedMotion) ctx.rotate(time * 3);
    ctx.strokeStyle = PALETTE.runeContext;
    ctx.lineWidth = 2.5;
    ctx.setLineDash([6, 5]);
    ctx.beginPath();
    ctx.arc(0, 0, imp.r + 11, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  if (imp.verified) {
    ctx.font = '800 13px Inter, system-ui, sans-serif';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 3;
    const badge = imp.isMirage ? '✗ FAKE' : '✓';
    ctx.strokeText(badge, 22, -20);
    ctx.fillStyle = imp.isMirage ? PALETTE.feedbackMiscast : PALETTE.runeVerification;
    ctx.fillText(badge, 22, -20);
  }

  if (!imp.isMirage && imp.hp < imp.maxHp && imp.hp > 0) {
    const bw = 38;
    ctx.fillStyle = INK;
    ctx.beginPath();
    ctx.roundRect(-bw / 2, imp.r + 8, bw, 6.5, 3);
    ctx.fill();
    ctx.fillStyle = PALETTE.meterResolve;
    ctx.beginPath();
    ctx.roundRect(-bw / 2 + 1.2, imp.r + 9.2, (bw - 2.4) * Math.max(0, imp.hp / imp.maxHp), 4.1, 2);
    ctx.fill();
  }

  if (imp.callout) {
    drawMicroCallout(ctx, 0, -r * 1.5 - 24, imp.callout, PALETTE.runeGoalGlow);
  }

  ctx.restore();
}

/**
 * 6. Cel-Shaded 3-Headed Astral Serpent-Hydra (shrinks into sleek Spirit-Wyrm when tamed)
 */
export function drawHydra(
  ctx: CanvasRenderingContext2D,
  hydra: HydraRenderState,
  time: number,
  reducedMotion: boolean
): void {
  ctx.save();
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';

  if (hydra.tamed) {
    const scale = 1 - Math.min(1, hydra.tameAnimProgress) * 0.45;
    const floatY = reducedMotion ? 0 : Math.sin(time * 2.8) * 5;
    ctx.translate(hydra.x, hydra.y + 8 + floatY);
    ctx.scale(scale, scale);

    drawSoftGlow(ctx, 0, 12, 62, 'rgba(168, 230, 200, 0.38)', 'rgba(46, 158, 107, 0)');
    ctx.fillStyle = 'rgba(46, 158, 107, 0.22)';
    ctx.strokeStyle = PALETTE.runeVerification;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.ellipse(0, 16, 54, 18, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = makeLinearGrad(ctx, -42, -20, 40, 18, [
      [0, '#BD69AA'],
      [0.55, '#9E4B8A'],
      [1, '#5D2452'],
    ]);
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2.8;
    ctx.beginPath();
    ctx.moveTo(-42, 4);
    ctx.quadraticCurveTo(-24, -22, 0, -16);
    ctx.quadraticCurveTo(28, -22, 40, 2);
    ctx.quadraticCurveTo(22, 18, 0, 14);
    ctx.quadraticCurveTo(-24, 18, -42, 4);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#A5D8F3';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(-14, -14);
    ctx.lineTo(-6, -26);
    ctx.lineTo(2, -15);
    ctx.lineTo(10, -26);
    ctx.lineTo(18, -14);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.strokeStyle = '#FFF3B0';
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.arc(-10, -2, 5, 0.15 * Math.PI, 0.85 * Math.PI);
    ctx.arc(10, -2, 5, 0.15 * Math.PI, 0.85 * Math.PI);
    ctx.stroke();

    const zFloat = reducedMotion ? 0 : Math.sin(time * 2.5) * 6;
    drawMicroCallout(ctx, 24, -38 + zFloat, 'SPIRIT WYRM TAMED!', PALETTE.runeVerificationGlow);
    ctx.restore();
    return;
  }

  const auraPulse = reducedMotion ? 1 : 0.94 + 0.06 * Math.sin(time * 3.2);
  drawSoftGlow(ctx, hydra.x, hydra.y + 32, 86 * auraPulse, 'rgba(184, 59, 75, 0.28)', 'rgba(142, 68, 134, 0)');
  drawGroundShadow(ctx, hydra.x, hydra.y + 44, 68, 22);

  ctx.fillStyle =
    hydra.hitFlash > 0
      ? '#FFFFFF'
      : makeLinearGrad(ctx, hydra.x - 52, hydra.y - 28, hydra.x + 52, hydra.y + 42, [
          [0, '#6E3B99'],
          [0.52, '#4E2A6E'],
          [1, '#2D1445'],
        ]);
  ctx.strokeStyle = INK;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(hydra.x - 52, hydra.y + 18);
  ctx.quadraticCurveTo(hydra.x - 46, hydra.y - 16, hydra.x, hydra.y - 28);
  ctx.quadraticCurveTo(hydra.x + 46, hydra.y - 16, hydra.x + 52, hydra.y + 18);
  ctx.lineTo(hydra.x + 28, hydra.y + 42);
  ctx.lineTo(hydra.x - 28, hydra.y + 42);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  if (hydra.hitFlash <= 0) {
    ctx.fillStyle = PALETTE.bossCrimson;
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(hydra.x - 26, hydra.y + 2);
    ctx.lineTo(hydra.x, hydra.y - 12);
    ctx.lineTo(hydra.x + 26, hydra.y + 2);
    ctx.lineTo(hydra.x + 18, hydra.y + 30);
    ctx.lineTo(hydra.x, hydra.y + 36);
    ctx.lineTo(hydra.x - 18, hydra.y + 30);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    drawSoftGlow(ctx, hydra.x, hydra.y + 10, 18, 'rgba(255, 232, 140, 0.72)', 'rgba(217, 155, 38, 0)');
    ctx.fillStyle = '#F6D365';
    ctx.beginPath();
    ctx.moveTo(hydra.x, hydra.y - 2);
    ctx.lineTo(hydra.x + 9.5, hydra.y + 10);
    ctx.lineTo(hydra.x, hydra.y + 22);
    ctx.lineTo(hydra.x - 9.5, hydra.y + 10);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }

  for (let i = 0; i < hydra.heads.length; i++) {
    const head = hydra.heads[i];
    if (head.miragePopped) continue;

    ctx.save();
    if (!head.isReal) {
      ctx.globalAlpha = 0.68 + (reducedMotion ? 0 : 0.14 * Math.sin(time * 8 + i * 2));
    }

    if (head.isReal) {
      drawGroundShadow(ctx, head.x, head.y + 56, 22, 9);
    }

    const ctrlX = (hydra.x + head.x) / 2 + Math.sin(time * 2.6 + i * 2) * 18;
    const ctrlY = (hydra.y + head.y) / 2 + 10;

    ctx.strokeStyle = INK;
    ctx.lineWidth = 20;
    ctx.beginPath();
    ctx.moveTo(hydra.x + (i - 1) * 18, hydra.y - 10);
    ctx.quadraticCurveTo(ctrlX, ctrlY, head.x, head.y);
    ctx.stroke();

    ctx.strokeStyle = head.isReal ? '#6C3D8F' : '#4338CA';
    ctx.lineWidth = 14;
    ctx.stroke();

    ctx.strokeStyle = head.isReal ? '#C06CA8' : PALETTE.runeContextGlow;
    ctx.lineWidth = 4;
    ctx.setLineDash([6, 8]);
    ctx.stroke();
    ctx.setLineDash([]);

    if (head.telegraphProgress > 0) {
      ctx.save();
      ctx.fillStyle = `rgba(225, 29, 72, ${0.14 + head.telegraphProgress * 0.26})`;
      ctx.strokeStyle = PALETTE.bossCrimson;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(head.x, head.y);
      ctx.arc(head.x, head.y, 260, Math.PI - 0.42, Math.PI + 0.42);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }

    ctx.fillStyle = '#382B47';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2.1;
    ctx.beginPath();
    ctx.moveTo(head.x + 5, head.y - 16);
    ctx.quadraticCurveTo(head.x + 22, head.y - 24, head.x + 28, head.y - 31);
    ctx.quadraticCurveTo(head.x + 22, head.y - 15, head.x + 17, head.y - 9);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = hydra.hitFlash > 0 ? '#FFFFFF' : head.isReal ? '#6B2A8F' : '#3730A3';
    ctx.strokeStyle = head.isReal ? INK : PALETTE.runeContextGlow;
    ctx.lineWidth = 2.6;
    if (!head.isReal) ctx.setLineDash([5, 4]);
    ctx.beginPath();
    ctx.moveTo(head.x - 25, head.y + 4);
    ctx.lineTo(head.x - 14, head.y - 18);
    ctx.lineTo(head.x + 12, head.y - 20);
    ctx.lineTo(head.x + 22, head.y - 4);
    ctx.lineTo(head.x + 14, head.y + 18);
    ctx.lineTo(head.x - 14, head.y + 16);
    ctx.closePath();
    ctx.fill();
    if (hydra.hitFlash <= 0) {
      ctx.fillStyle = SHADOW_TINT;
      ctx.beginPath();
      ctx.moveTo(head.x - 22, head.y + 5);
      ctx.lineTo(head.x + 18, head.y + 2);
      ctx.lineTo(head.x + 14, head.y + 18);
      ctx.lineTo(head.x - 14, head.y + 16);
      ctx.closePath();
      ctx.fill();
    }
    ctx.stroke();
    ctx.setLineDash([]);

    ctx.fillStyle = '#FFFDF5';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(head.x - 18, head.y + 9);
    ctx.lineTo(head.x - 15, head.y + 16);
    ctx.lineTo(head.x - 12, head.y + 9);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = head.isReal ? '#FDE047' : PALETTE.runeContextGlow;
    ctx.strokeStyle = INK;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(head.x - 13, head.y - 6);
    ctx.lineTo(head.x - 2, head.y - 10);
    ctx.lineTo(head.x - 4, head.y - 2);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = head.isReal ? '#DC2626' : '#FFFFFF';
    ctx.beginPath();
    ctx.arc(head.x - 6.5, head.y - 5.5, 2, 0, Math.PI * 2);
    ctx.fill();

    if (head.id === 'tall_tale') {
      ctx.fillStyle = '#E6B94D';
      ctx.strokeStyle = INK;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(head.x - 10, head.y - 19);
      ctx.lineTo(head.x - 12, head.y - 34);
      ctx.lineTo(head.x - 3, head.y - 24);
      ctx.lineTo(head.x + 3, head.y - 36);
      ctx.lineTo(head.x + 9, head.y - 24);
      ctx.lineTo(head.x + 14, head.y - 31);
      ctx.lineTo(head.x + 10, head.y - 19);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    } else if (head.id === 'mirage') {
      ctx.strokeStyle = PALETTE.runeContextGlow;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.roundRect(head.x - 16, head.y - 11, 20, 10, 4);
      ctx.stroke();
    } else {
      ctx.fillStyle = PALETTE.runeConstraints;
      ctx.strokeStyle = INK;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(head.x - 10, head.y + 15);
      ctx.lineTo(head.x + 12, head.y + 15);
      ctx.lineTo(head.x + 16, head.y + 22);
      ctx.lineTo(head.x - 14, head.y + 22);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }

    if (!head.isReal) {
      drawHoloScanlines(ctx, head.x - 24, head.y - 24, 48, 46, time, reducedMotion);
    }

    if (head.isReal && head.verified) {
      ctx.strokeStyle = PALETTE.runeVerification;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(head.x, head.y, 31, 0, Math.PI * 2);
      ctx.stroke();
      drawMicroCallout(
        ctx,
        head.x,
        head.y - 46,
        `✓ REAL CORE (${head.weaknessElement})`,
        PALETTE.runeVerificationGlow
      );
    } else if (head.callout) {
      drawMicroCallout(ctx, head.x, head.y - 44, head.callout, PALETTE.textSecondary);
    }

    ctx.restore();
  }

  ctx.restore();
}

/**
 * 7. Layered Arcane Elemental Protection Ring
 *    - Rotating geometric rune segments, crystalline shimmer arcs, warm/emerald rim glow,
 *      crisp ink-rimmed shield energy nodes, and orbiting elemental ornaments.
 */
export function drawProtectionRing(
  ctx: CanvasRenderingContext2D,
  ring: ProtectionRing,
  time: number,
  reducedMotion: boolean
): void {
  const fade = ring.life < 0.8 ? Math.max(0.15, ring.life / 0.8) : 1;
  const paletteMap = {
    fire: { primary: '#DC6B24', glow: '#F8DF9B', fill: 'rgba(220, 107, 36, 0.16)' },
    thunder: { primary: '#2E8BC0', glow: '#F6D365', fill: 'rgba(46, 139, 192, 0.16)' },
    water: { primary: '#2B8CC4', glow: '#D6EEFA', fill: 'rgba(43, 140, 196, 0.17)' },
    rock: { primary: '#A86E34', glow: '#E2D7BE', fill: 'rgba(168, 110, 52, 0.16)' },
  } as const;
  const colors = paletteMap[ring.element];
  const r = ring.radius;
  const spin = reducedMotion ? 0 : time * (ring.element === 'thunder' ? 2.4 : 1.3);
  const counterSpin = reducedMotion ? 0 : -time * 0.85;

  ctx.save();
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.globalAlpha = fade;
  ctx.translate(ring.x, ring.y);

  // Soft warm/emerald radial rim glow pool
  drawSoftGlow(
    ctx,
    0,
    0,
    r * 1.15,
    ring.safeForPlayer ? 'rgba(168, 230, 200, 0.22)' : 'rgba(200, 90, 124, 0.20)',
    'rgba(0, 0, 0, 0)'
  );
  drawSoftGlow(ctx, 0, 0, r * 0.95, colors.fill, 'rgba(0, 0, 0, 0)');

  // Outer ink backing ring
  ctx.strokeStyle = INK_SOFT;
  ctx.lineWidth = ring.safeForPlayer ? 7.6 : 8.4;
  ctx.globalAlpha = fade * 0.42;
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, Math.PI * 2);
  ctx.stroke();

  // Primary elemental arcane barrier ring
  ctx.globalAlpha = fade;
  ctx.strokeStyle = colors.primary;
  ctx.lineWidth = ring.safeForPlayer ? 4.6 : 5.5;
  if (!ring.safeForPlayer) {
    ctx.setLineDash([10, 6]);
  }
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);

  // Counter-rotating geometric rune segment ring inside barrier
  ctx.save();
  ctx.rotate(counterSpin);
  ctx.strokeStyle = ring.safeForPlayer ? 'rgba(168, 230, 200, 0.78)' : PALETTE.feedbackMiscast;
  ctx.lineWidth = 2;
  ctx.setLineDash([12, 8, 3, 8]);
  ctx.beginPath();
  ctx.arc(0, 0, r - 6.5, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.restore();

  // Crystalline shimmer arcs gliding along outer rim
  for (let s = 0; s < 3; s++) {
    const arcStart = spin * 1.1 + (s * Math.PI * 2) / 3;
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.75)';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.arc(0, 0, r + 2.5, arcStart, arcStart + 0.45);
    ctx.stroke();
  }

  // Crisp ink-rimmed cardinal shield energy nodes
  for (let i = 0; i < 4; i++) {
    const na = counterSpin + (Math.PI / 2) * i;
    const cx = Math.cos(na) * (r - 6.5);
    const cy = Math.sin(na) * (r - 6.5);
    ctx.fillStyle = ring.safeForPlayer ? '#A7F3D0' : '#F4C2D1';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(cx, cy - 4.2);
    ctx.lineTo(cx + 3.6, cy);
    ctx.lineTo(cx, cy + 4.2);
    ctx.lineTo(cx - 3.6, cy);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }

  // Elemental ornaments orbiting the outer rim
  const nodeCount = ring.element === 'rock' ? 6 : 8;
  for (let i = 0; i < nodeCount; i++) {
    const a = spin + (Math.PI * 2 * i) / nodeCount;
    const nx = Math.cos(a) * r;
    const ny = Math.sin(a) * r;

    if (ring.element === 'fire') {
      const flicker = reducedMotion ? 0 : Math.sin(time * 14 + i * 1.9) * 2.5;
      ctx.fillStyle = i % 2 === 0 ? '#F97316' : '#FDE047';
      ctx.strokeStyle = INK;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(nx, ny - 9 - flicker);
      ctx.quadraticCurveTo(nx + 6, ny - 1, nx + 4.5, ny + 4);
      ctx.quadraticCurveTo(nx, ny + 6, nx - 4.5, ny + 4);
      ctx.quadraticCurveTo(nx - 6, ny - 1, nx, ny - 9 - flicker);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    } else if (ring.element === 'thunder') {
      const nextA = a + 0.35;
      const midA = a + 0.175;
      const jag = reducedMotion ? 4 : Math.sin(time * 24 + i * 3) * 7;
      ctx.strokeStyle = '#FDE047';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.moveTo(nx, ny);
      ctx.lineTo(Math.cos(midA) * (r + jag), Math.sin(midA) * (r + jag));
      ctx.lineTo(Math.cos(nextA) * r, Math.sin(nextA) * r);
      ctx.stroke();
    } else if (ring.element === 'water') {
      ctx.fillStyle = 'rgba(186, 230, 253, 0.85)';
      ctx.strokeStyle = INK;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(nx, ny, 4.8 + (i % 2) * 1.4, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.arc(nx - 1.5, ny - 1.5, 1.5, 0, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.save();
      ctx.translate(nx, ny);
      ctx.rotate(a + Math.PI / 2);
      ctx.fillStyle = i % 2 === 0 ? '#8C847A' : '#B5ACA0';
      ctx.strokeStyle = INK;
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.moveTo(-6, -3);
      ctx.lineTo(0, -6.5);
      ctx.lineTo(6, -2);
      ctx.lineTo(4.5, 5);
      ctx.lineTo(-5, 4);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }
  }

  const label = ring.safeForPlayer ? '🛡️ SAFE RING' : '⚠️ PINNED RING!';
  const labelColor = ring.safeForPlayer ? PALETTE.runeVerificationGlow : PALETTE.feedbackMiscast;
  drawMicroCallout(ctx, 0, r + 15, label, labelColor);

  ctx.restore();
}
