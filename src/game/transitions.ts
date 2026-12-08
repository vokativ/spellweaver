// Smooth Final Fantasy / HoMM-style dark arcane iris + fade screen transition controller.

export type TransitionPhase = 'idle' | 'fading_out' | 'fading_in';

function easeInOutCubic(t: number): number {
  const clamped = Math.max(0, Math.min(1, t));
  return clamped < 0.5
    ? 4 * clamped * clamped * clamped
    : 1 - Math.pow(-2 * clamped + 2, 3) / 2;
}

export class ScreenTransition {
  phase: TransitionPhase = 'idle';
  progress = 0;

  private elapsed = 0;
  private duration = 0.55;
  private midpointFired = false;
  private onMidpoint: (() => void) | null = null;
  private onComplete: (() => void) | null = null;

  get active(): boolean {
    return this.phase !== 'idle';
  }

  /**
   * Start a fade-out -> midpoint scene swap -> fade-in transition.
   */
  start(onMidpoint: () => void, onComplete?: () => void, durationSec = 0.55): void {
    this.duration = Math.max(0.08, durationSec);
    this.elapsed = 0;
    this.progress = 0;
    this.phase = 'fading_out';
    this.midpointFired = false;
    this.onMidpoint = onMidpoint;
    this.onComplete = onComplete ?? null;
  }

  update(dt: number): void {
    if (!this.active) return;

    this.elapsed += Math.max(0, dt);
    const half = this.duration * 0.5;
    this.progress = Math.min(1, this.elapsed / this.duration);

    if (!this.midpointFired && this.elapsed >= half) {
      this.midpointFired = true;
      this.phase = 'fading_in';
      const midCb = this.onMidpoint;
      this.onMidpoint = null;
      midCb?.();
    }

    if (this.elapsed >= this.duration) {
      this.phase = 'idle';
      this.progress = 1;
      const doneCb = this.onComplete;
      this.onComplete = null;
      doneCb?.();
    }
  }

  render(ctx: CanvasRenderingContext2D, width: number, height: number): void {
    if (!this.active) return;

    const half = this.duration * 0.5;
    const rawIntensity =
      this.phase === 'fading_out'
        ? Math.min(1, this.elapsed / Math.max(0.001, half))
        : Math.max(0, 1 - (this.elapsed - half) / Math.max(0.001, half));

    const intensity = easeInOutCubic(rawIntensity);
    const cx = width * 0.5;
    const cy = height * 0.5;
    const maxRadius = Math.hypot(cx, cy) * 1.12;
    const irisRadius = Math.max(0, maxRadius * (1 - intensity));

    ctx.save();

    // 1. Dark arcane iris curtain (even-odd fill around shrinking/expanding circular portal)
    ctx.fillStyle = `rgba(14, 16, 34, ${Math.min(0.98, 0.35 + intensity * 0.63)})`;
    ctx.beginPath();
    ctx.rect(0, 0, width, height);
    if (irisRadius > 1) {
      ctx.arc(cx, cy, irisRadius, 0, Math.PI * 2, true);
    }
    ctx.fill('evenodd');

    // 2. Subtle full-screen velvet veil near peak midpoint for crisp scene swap
    if (intensity > 0.2) {
      const veilAlpha = Math.pow(intensity, 1.8) * 0.96;
      ctx.fillStyle = `rgba(11, 13, 28, ${veilAlpha})`;
      ctx.fillRect(0, 0, width, height);
    }

    // 3. Gilded arcane iris ring accent around the portal edge
    if (irisRadius > 8 && irisRadius < maxRadius * 0.96) {
      const ringAlpha = Math.sin(intensity * Math.PI) * 0.85;
      ctx.strokeStyle = `rgba(251, 191, 36, ${ringAlpha})`;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(cx, cy, irisRadius, 0, Math.PI * 2);
      ctx.stroke();

      ctx.strokeStyle = `rgba(125, 211, 252, ${ringAlpha * 0.55})`;
      ctx.lineWidth = 1.5;
      ctx.setLineDash([12, 10]);
      ctx.beginPath();
      ctx.arc(cx, cy, irisRadius + 10, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    ctx.restore();
  }
}
