// V2.5 Storybook Sunlit Outdoor Fantasy World Geometry
// Painterly pastel-green meadows, beveled cobblestone walkways, swaying wildflowers & grass tufts,
// multi-layered sunlit tree canopies, mossy sandstone garden walls, ivy-draped carved temple pillars,
// flickering warm braziers (Zones 3 & 4), and zone-specific ambient particles.
// Logical coordinates: 1280 x 720 viewport.

import { PALETTE, drawRuneShape, type HabitRuneKey } from './palette.ts';
import type { ZoneId } from './types.ts';

export type { ZoneId };

export interface ObstacleCircle {
  x: number;
  y: number;
  r: number;
  label?: string;
}

export interface LanternPool {
  x: number;
  y: number;
  r: number;
}

export interface DojoStations {
  scoutDummy: { x: number; y: number };
  wardLauncher: { x: number; y: number };
  criticPedestal: { x: number; y: number };
}

export interface ZoneLayout {
  id: ZoneId;
  name: string;
  subtitle: string;
  bounds: { left: number; top: number; right: number; bottom: number };
  spawn: { x: number; y: number };
  pillars: ObstacleCircle[];
  lanterns: LanternPool[];
  archwayNext?: { x: number; y: number; r: number; targetZone: ZoneId; label: string };
  archwayPrev?: { x: number; y: number; r: number; targetZone: ZoneId; label: string };
  shrinePos?: { x: number; y: number; r: number };
  /** Zone 2: a signpost where the paths to the three helper posts meet (nothing to press). */
  gladeHubPos?: { x: number; y: number; r: number };
  tutorialCircle?: { x: number; y: number; r: number };
  archmagePos?: { x: number; y: number };
  dummyPos?: { x: number; y: number };
  holoDummyPos?: { x: number; y: number };
  sparkPos?: { x: number; y: number };
  pedestalPos?: { x: number; y: number; r: number };
  dojoStations?: DojoStations;
}

export const WORLD_WIDTH = 1280;
export const WORLD_HEIGHT = 720;

// Deterministic painterly turf blotches for organic hand-painted meadow shading
const TURF_PATCHES = Array.from({ length: 28 }, (_, i) => {
  const seed = (i + 3) * 149.73;
  return {
    x: 110 + ((seed * 37.1) % 1060),
    y: 120 + ((seed * 29.3) % 465),
    rx: 56 + (i % 5) * 24,
    ry: 34 + (i % 4) * 16,
    rot: ((i * 0.67) % Math.PI) - Math.PI / 2,
    warm: i % 2 === 0,
    alpha: 0.08 + (i % 3) * 0.035,
  };
});

// Deterministic ambient particles adapted per zone (pollen, fireflies, arcane motes, embers)
const AMBIENT_MOTES = Array.from({ length: 36 }, (_, i) => {
  const seed = (i + 1) * 137.508;
  return {
    x: ((seed * 19.3) % (WORLD_WIDTH - 180)) + 90,
    y: ((seed * 31.7) % (WORLD_HEIGHT - 200)) + 100,
    size: 1.9 + (i % 4) * 0.65,
    phase: (i * 1.17) % (Math.PI * 2),
    speed: 0.65 + (i % 5) * 0.18,
    driftAmpX: 7 + (i % 4) * 3.5,
    driftAmpY: 5 + (i % 3) * 3,
    variant: i % 3,
  };
});

// Deterministic meadow grass tufts & blooming wildflowers (cream, buttercup, sky-blue, rose, lavender)
const MEADOW_DETAILS = Array.from({ length: 92 }, (_, i) => {
  const seed = (i + 7) * 97.31;
  const x = 108 + ((seed * 41.7) % 1064);
  const y = 118 + ((seed * 23.9) % 470);
  const kind: 'flower' | 'tuft' | 'clover' = i % 3 === 0 ? 'flower' : i % 5 === 0 ? 'clover' : 'tuft';
  const flowerColors = ['#FFF9EA', '#F6D365', '#93C5FD', '#F7C6D9', '#DDD6FE'];
  return {
    x,
    y,
    kind,
    color: flowerColors[i % flowerColors.length],
    scale: 0.78 + (i % 4) * 0.15,
    phase: (i * 0.91) % (Math.PI * 2),
  };
});

interface CanopyTree {
  x: number;
  y: number;
  r: number;
  deepShade: string;
  midShade: string;
  lightShade: string;
  phase: number;
  hasBlossom: boolean;
  blossomColor: string;
  lobes: Array<{ dx: number; dy: number; rScale: number }>;
}

// Deterministic multi-layered storybook forest canopy clusters framing the perimeter
const CANOPY_TREES: CanopyTree[] = (() => {
  const trees: CanopyTree[] = [];
  const palettes = [
    { deep: '#1E3624', mid: '#2D5236', light: '#578E54' },
    { deep: '#223B28', mid: '#355E3D', light: '#689F5E' },
    { deep: '#27422A', mid: '#3F6A44', light: '#79AF66' },
    { deep: '#1C3325', mid: '#2B4E37', light: '#4F8554' },
  ];
  const blossoms = ['#FAF3E0', '#F6D365', '#F7C6D9'];

  const makeTree = (x: number, y: number, r: number, idx: number): CanopyTree => {
    const pal = palettes[idx % palettes.length];
    return {
      x,
      y,
      r,
      deepShade: pal.deep,
      midShade: pal.mid,
      lightShade: pal.light,
      phase: (idx * 0.83) % (Math.PI * 2),
      hasBlossom: idx % 4 === 1,
      blossomColor: blossoms[idx % blossoms.length],
      lobes: [
        { dx: -r * 0.42, dy: r * 0.14, rScale: 0.68 },
        { dx: r * 0.44, dy: r * 0.16, rScale: 0.64 },
        { dx: -r * 0.18, dy: -r * 0.34, rScale: 0.72 },
        { dx: r * 0.24, dy: -r * 0.26, rScale: 0.62 },
      ],
    };
  };

  let idx = 0;
  for (let x = 18; x <= WORLD_WIDTH - 18; x += 64) {
    trees.push(makeTree(x, 24 + ((x * 7) % 22), 36 + ((x * 3) % 14), idx++));
    trees.push(makeTree(x + 18, WORLD_HEIGHT - 22 - ((x * 5) % 20), 38 + ((x * 7) % 14), idx++));
  }
  for (let y = 86; y <= WORLD_HEIGHT - 86; y += 68) {
    trees.push(makeTree(24 + ((y * 5) % 16), y, 36 + ((y * 3) % 12), idx++));
    trees.push(makeTree(WORLD_WIDTH - 24 - ((y * 7) % 16), y + 12, 36 + ((y * 5) % 12), idx++));
  }
  return trees;
})();

// Precomputed cobblestone block geometry along zone paths (zero per-frame allocations)
interface CobbleStone {
  x: number;
  y: number;
  w: number;
  h: number;
  angle: number;
  tone: string;
  highlight: string;
}

function buildCobblestonesForPolyline(
  points: Array<[number, number]>,
  pathWidth: number,
  seedOffset: number
): CobbleStone[] {
  const stones: CobbleStone[] = [];
  const tones = ['#DFD5BC', '#D8CCB0', '#E4DAC3', '#CFC1A1'];
  const highlights = ['#F3ECD8', '#ECE2CA', '#F7F1E2', '#E3D7BC'];
  const step = 19;
  const rows = pathWidth >= 24 ? [-5.5, 5.5] : [-4.2, 4.2];
  let idx = seedOffset;

  for (let s = 0; s < points.length - 1; s++) {
    const [x1, y1] = points[s];
    const [x2, y2] = points[s + 1];
    const dx = x2 - x1;
    const dy = y2 - y1;
    const len = Math.hypot(dx, dy);
    if (len < 1) continue;
    const angle = Math.atan2(dy, dx);
    const nx = -dy / len;
    const ny = dx / len;
    const steps = Math.max(1, Math.floor(len / step));

    for (let i = 0; i <= steps; i++) {
      const baseT = i / steps;
      for (let r = 0; r < rows.length; r++) {
        // Stagger alternate rows like running-bond masonry
        const stagger = r === 1 ? 0.45 / steps : 0;
        const t = Math.min(1, baseT + stagger);
        const jitterAlong = (((idx * 37) % 7) - 3) * 0.6;
        const jitterAcross = (((idx * 23) % 5) - 2) * 0.55;
        const px = x1 + dx * t + nx * (rows[r] + jitterAcross) + (dx / len) * jitterAlong;
        const py = y1 + dy * t + ny * (rows[r] + jitterAcross) + (dy / len) * jitterAlong;
        stones.push({
          x: px,
          y: py,
          w: 13.5 + (idx % 3) * 1.4,
          h: 8.2 + ((idx + 1) % 3) * 0.9,
          angle: angle + (((idx * 17) % 7) - 3) * 0.025,
          tone: tones[idx % tones.length],
          highlight: highlights[idx % highlights.length],
        });
        idx++;
      }
    }
  }
  return stones;
}

const ZONE1_COBBLES: CobbleStone[] = [
  ...buildCobblestonesForPolyline(
    [
      [220, 380],
      [610, 380],
      [820, 350],
      [1110, 355],
    ],
    24,
    1
  ),
  ...buildCobblestonesForPolyline(
    [
      [610, 380],
      [820, 470],
    ],
    22,
    97
  ),
];

const ZONE2_COBBLES: CobbleStone[] = [
  ...buildCobblestonesForPolyline(
    [
      [470, 355],
      [620, 355],
      [680, 205],
      [880, 205],
    ],
    20,
    201
  ),
  ...buildCobblestonesForPolyline(
    [
      [470, 355],
      [920, 355],
    ],
    20,
    311
  ),
  ...buildCobblestonesForPolyline(
    [
      [470, 355],
      [620, 355],
      [680, 505],
      [880, 505],
    ],
    20,
    419
  ),
];

const ZONE3_COBBLES: CobbleStone[] = buildCobblestonesForPolyline(
  [
    [390, 225],
    [890, 225],
    [890, 495],
    [390, 495],
    [390, 225],
  ],
  26,
  521
);

const ZONE4_COBBLES: CobbleStone[] = buildCobblestonesForPolyline(
  [
    [165, 355],
    [330, 355],
    [560, 355],
  ],
  26,
  641
);

export const ZONE_LAYOUTS: Record<ZoneId, ZoneLayout> = {
  1: {
    id: 1,
    name: 'Zone 1: Observatory Meadow',
    subtitle: "Apprentice's Trial",
    bounds: { left: 90, top: 105, right: 1190, bottom: 600 },
    spawn: { x: 240, y: 380 },
    pillars: [],
    lanterns: [
      { x: 240, y: 215, r: 165 },
      { x: 610, y: 380, r: 195 },
      { x: 840, y: 365, r: 175 },
      { x: 410, y: 245, r: 155 },
    ],
    sparkPos: { x: 610, y: 380 },
    tutorialCircle: { x: 410, y: 380, r: 54 },
    archmagePos: { x: 410, y: 235 },
    dummyPos: { x: 820, y: 350 },
    holoDummyPos: { x: 820, y: 470 },
    archwayNext: { x: 1135, y: 355, r: 44, targetZone: 2, label: 'Z2: Familiar Glade' },
  },
  2: {
    id: 2,
    name: 'Zone 2: Familiar Glade',
    subtitle: 'Train Your Helpers',
    bounds: { left: 90, top: 105, right: 1190, bottom: 600 },
    spawn: { x: 210, y: 360 },
    pillars: [],
    lanterns: [
      { x: 470, y: 355, r: 185 },
      { x: 880, y: 205, r: 135 },
      { x: 920, y: 355, r: 135 },
      { x: 880, y: 505, r: 135 },
    ],
    gladeHubPos: { x: 470, y: 355, r: 46 },
    dojoStations: {
      scoutDummy: { x: 880, y: 205 },
      wardLauncher: { x: 920, y: 355 },
      criticPedestal: { x: 880, y: 505 },
    },
    archwayPrev: { x: 135, y: 355, r: 40, targetZone: 1, label: 'Z1: Meadow' },
    archwayNext: { x: 1135, y: 355, r: 44, targetZone: 3, label: 'Z3: Garden Ruins' },
  },
  3: {
    id: 3,
    name: 'Zone 3: Ancient Garden Ruins',
    subtitle: 'Swarm Combat Arena',
    bounds: { left: 90, top: 105, right: 1190, bottom: 600 },
    spawn: { x: 210, y: 360 },
    pillars: [
      { x: 390, y: 225, r: 28 },
      { x: 890, y: 225, r: 28 },
      { x: 390, y: 495, r: 28 },
      { x: 890, y: 495, r: 28 },
    ],
    lanterns: [
      { x: 640, y: 355, r: 195 },
      { x: 390, y: 225, r: 130 },
      { x: 890, y: 225, r: 130 },
      { x: 390, y: 495, r: 130 },
      { x: 890, y: 495, r: 130 },
    ],
    shrinePos: { x: 640, y: 355, r: 48 },
    archwayPrev: { x: 135, y: 355, r: 40, targetZone: 2, label: 'Z2: Familiar Glade' },
    archwayNext: { x: 1135, y: 355, r: 44, targetZone: 4, label: 'Z4: Highland Temple' },
  },
  4: {
    id: 4,
    name: 'Zone 4: Highland Temple',
    subtitle: 'The Hydra Boss',
    bounds: { left: 95, top: 110, right: 1185, bottom: 605 },
    spawn: { x: 250, y: 430 },
    pillars: [
      { x: 330, y: 245, r: 26 },
      { x: 330, y: 505, r: 26 },
    ],
    lanterns: [
      { x: 860, y: 335, r: 240 },
      { x: 290, y: 380, r: 165 },
      { x: 640, y: 190, r: 150 },
    ],
    archwayPrev: { x: 140, y: 355, r: 40, targetZone: 3, label: 'Z3: Garden Ruins' },
  },
};

/**
 * Clamp entity inside zone bounds and gently slide around circular stone temple pillars.
 */
export function resolveWorldCollisions(
  x: number,
  y: number,
  radius: number,
  layout: ZoneLayout
): { x: number; y: number } {
  let nx = Math.max(layout.bounds.left + radius, Math.min(layout.bounds.right - radius, x));
  let ny = Math.max(layout.bounds.top + radius, Math.min(layout.bounds.bottom - radius, y));

  for (const pillar of layout.pillars) {
    const dx = nx - pillar.x;
    const dy = ny - pillar.y;
    const dist = Math.hypot(dx, dy);
    const minDist = radius + pillar.r;
    if (dist < minDist) {
      const safeDist = dist || 0.001;
      const push = minDist - dist;
      nx += (dx / safeDist) * push;
      ny += (dy / safeDist) * push;
    }
  }

  return { x: nx, y: ny };
}

/**
 * Render the V2.5 Storybook Sunlit Outdoor Fantasy World.
 */
export function renderWorld(
  ctx: CanvasRenderingContext2D,
  layout: ZoneLayout,
  time: number,
  options: {
    nextArchUnlocked: boolean;
    tutorialStep: number;
    shrineHighlighted: boolean;
    reducedMotion: boolean;
    dojoTrained?: Record<'scout_sprite' | 'ward_golem' | 'critic_wisp', boolean>;
  }
): void {
  const floorColor =
    layout.id === 1
      ? PALETTE.zone1Floor
      : layout.id === 2
        ? PALETTE.zone2Floor
        : layout.id === 3
          ? PALETTE.zone3Floor
          : PALETTE.zone4Floor;
  const tileColor =
    layout.id === 1
      ? PALETTE.zone1Tile
      : layout.id === 2
        ? PALETTE.zone2Tile
        : layout.id === 3
          ? PALETTE.zone3Ring
          : PALETTE.zone4Ring;

  // 1. Deep sunlit forest canopy backdrop + multi-layered scalloped treetop foliage framing the meadow
  ctx.fillStyle = PALETTE.canopy;
  ctx.fillRect(0, 0, WORLD_WIDTH, WORLD_HEIGHT);

  drawForestCanopy(ctx, time, options.reducedMotion);

  // 2. Mossy Sandstone Low Garden Walls with 2.5D Depth, Ashlar Joints & Hanging Ivy
  const { left, top, right, bottom } = layout.bounds;
  const w = right - left;
  const h = bottom - top;

  ctx.save();
  // Soft directional drop shadow under outer garden wall
  ctx.fillStyle = 'rgba(20, 34, 20, 0.34)';
  ctx.beginPath();
  ctx.roundRect(left - 22, top - 14, w + 52, h + 52, 30);
  ctx.fill();

  // Outer drop-elevation wall plinth
  ctx.beginPath();
  ctx.roundRect(left - 24, top - 20, w + 48, h + 48, 28);
  ctx.fillStyle = PALETTE.stoneDeep;
  ctx.fill();
  ctx.strokeStyle = PALETTE.void;
  ctx.lineWidth = 3;
  ctx.stroke();

  // Main raised sunlit sandstone garden wall parapet
  ctx.beginPath();
  ctx.roundRect(left - 18, top - 20, w + 36, h + 38, 24);
  ctx.fillStyle = layout.id === 4 ? PALETTE.marble : PALETTE.stoneWall;
  ctx.fill();
  ctx.strokeStyle = PALETTE.void;
  ctx.lineWidth = 2.8;
  ctx.stroke();

  // Subtle carved ashlar stone block joints along top & bottom parapets
  ctx.strokeStyle = 'rgba(92, 78, 56, 0.36)';
  ctx.lineWidth = 1.4;
  for (let bx = left + 40; bx < right - 30; bx += 76) {
    ctx.beginPath();
    ctx.moveTo(bx, top - 19);
    ctx.lineTo(bx, top - 1);
    ctx.moveTo(bx + 34, bottom + 1);
    ctx.lineTo(bx + 34, bottom + 17);
    ctx.stroke();
  }
  for (let by = top + 40; by < bottom - 30; by += 72) {
    ctx.beginPath();
    ctx.moveTo(left - 17, by);
    ctx.lineTo(left - 1, by);
    ctx.moveTo(right + 1, by + 28);
    ctx.lineTo(right + 17, by + 28);
    ctx.stroke();
  }

  // Warm sunlit top-edge limestone bevel
  ctx.beginPath();
  ctx.roundRect(left - 15, top - 17, w + 30, h + 32, 21);
  ctx.strokeStyle = PALETTE.stoneRim;
  ctx.lineWidth = 2;
  ctx.stroke();

  // Corner carved moss-stone medallions with gilded rune rivets
  const corners = [
    [left - 8, top - 8],
    [right + 8, top - 8],
    [left - 8, bottom + 8],
    [right + 8, bottom + 8],
  ];
  for (const [cx, cy] of corners) {
    ctx.fillStyle = PALETTE.stoneHighlight;
    ctx.strokeStyle = PALETTE.void;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(cx, cy, 7.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = PALETTE.runeGoal;
    ctx.beginPath();
    ctx.arc(cx, cy, 3.8, 0, Math.PI * 2);
    ctx.fill();
  }

  // Layered mossy ivy clusters & tiny wildflowers clinging to garden walls
  const mossSpots = [
    [left + 140, top - 11],
    [left + 490, top - 11],
    [left + 840, top - 11],
    [left + 260, bottom + 9],
    [left + 720, bottom + 9],
    [left + 980, bottom + 9],
  ];
  for (let i = 0; i < mossSpots.length; i++) {
    const [mx, my] = mossSpots[i];
    ctx.fillStyle = '#2B5B35';
    ctx.beginPath();
    ctx.ellipse(mx + 2, my + 2, 21, 7.5, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = PALETTE.hedgeLeaf;
    ctx.beginPath();
    ctx.ellipse(mx, my, 19, 6.2, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = PALETTE.hedgeHighlight;
    ctx.beginPath();
    ctx.ellipse(mx - 5, my - 1.8, 10, 3.5, -0.1, 0, Math.PI * 2);
    ctx.ellipse(mx + 7, my - 0.5, 6.5, 2.8, 0.15, 0, Math.PI * 2);
    ctx.fill();

    // Tiny sunlit wall flower bud
    if (i % 2 === 0) {
      ctx.fillStyle = '#FFF6CC';
      ctx.beginPath();
      ctx.arc(mx + 3, my - 1, 2.1, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Recessed sunlit meadow clip region
  ctx.beginPath();
  ctx.roundRect(left, top, w, h, 18);
  ctx.fillStyle = floorColor;
  ctx.fill();
  ctx.clip();

  // 3. Layered Painterly Meadow Turf Shading (Sea of Stars / Minish Cap lawn craft)
  // 3a. Soft sunlit pastel lawn patchwork
  const tileSize = 48;
  ctx.fillStyle = tileColor;
  ctx.globalAlpha = 0.44;
  for (let gx = left; gx < right; gx += tileSize) {
    for (let gy = top; gy < bottom; gy += tileSize) {
      const ix = Math.floor((gx - left) / tileSize);
      const iy = Math.floor((gy - top) / tileSize);
      if ((ix + iy) % 2 === 0) {
        ctx.fillRect(gx + 1, gy + 1, tileSize - 2, tileSize - 2);
      }
    }
  }
  ctx.globalAlpha = 1;

  // 3b. Organic painterly turf watercolor blotches (warm sunlit patches & cool mossy hollows)
  for (const patch of TURF_PATCHES) {
    ctx.save();
    ctx.translate(patch.x, patch.y);
    ctx.rotate(patch.rot);
    ctx.fillStyle = patch.warm
      ? layout.id === 4
        ? `rgba(218, 192, 114, ${patch.alpha})`
        : `rgba(176, 224, 132, ${patch.alpha})`
      : `rgba(42, 86, 48, ${patch.alpha * 0.9})`;
    ctx.beginPath();
    ctx.ellipse(0, 0, patch.rx, patch.ry, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // 3c. Gentle diagonal golden sunlight atmospheric wash across the meadow
  const sunWash = ctx.createLinearGradient(left, top, right, bottom);
  if (layout.id === 4) {
    sunWash.addColorStop(0, 'rgba(255, 232, 168, 0.16)');
    sunWash.addColorStop(0.55, 'rgba(255, 232, 168, 0.02)');
    sunWash.addColorStop(1, 'rgba(38, 28, 18, 0.14)');
  } else if (layout.id === 3) {
    sunWash.addColorStop(0, 'rgba(248, 238, 196, 0.12)');
    sunWash.addColorStop(0.55, 'rgba(46, 158, 140, 0.03)');
    sunWash.addColorStop(1, 'rgba(26, 48, 34, 0.12)');
  } else {
    sunWash.addColorStop(0, 'rgba(255, 248, 208, 0.14)');
    sunWash.addColorStop(0.6, 'rgba(255, 248, 208, 0)');
    sunWash.addColorStop(1, 'rgba(28, 54, 34, 0.1)');
  }
  ctx.fillStyle = sunWash;
  ctx.fillRect(left, top, w, h);

  // 3d. Swaying grass tufts, clover clusters & blooming 5-petal wildflowers
  drawMeadowFlora(ctx, layout.bounds, time, options.reducedMotion);

  // 3e. Soft directional cast shadows from top & left garden walls + perimeter canopy dapple
  const topShadow = ctx.createLinearGradient(0, top, 0, top + 28);
  topShadow.addColorStop(0, 'rgba(28, 44, 24, 0.32)');
  topShadow.addColorStop(1, 'rgba(28, 44, 24, 0)');
  ctx.fillStyle = topShadow;
  ctx.fillRect(left, top, w, 28);

  const leftShadow = ctx.createLinearGradient(left, 0, left + 22, 0);
  leftShadow.addColorStop(0, 'rgba(28, 44, 24, 0.22)');
  leftShadow.addColorStop(1, 'rgba(28, 44, 24, 0)');
  ctx.fillStyle = leftShadow;
  ctx.fillRect(left, top, 22, h);

  // 4. Beveled Stone Cobblestone Paths, Flagstones & Carved Temple Plazas per Zone
  renderZoneFloorMarkings(ctx, layout, time, options.reducedMotion);

  // 5. Dappled Golden Sunbeam Pools + Warm Flickering Brazier Light Pools (Zones 3 & 4)
  for (const pool of layout.lanterns) {
    const pulse = options.reducedMotion ? 1 : 0.96 + 0.04 * Math.sin(time * 1.8 + pool.x * 0.01);
    const grad = ctx.createRadialGradient(
      pool.x,
      pool.y,
      10,
      pool.x,
      pool.y,
      pool.r * pulse
    );
    if (layout.id === 4) {
      grad.addColorStop(0, 'rgba(255, 232, 162, 0.30)');
      grad.addColorStop(0.55, 'rgba(230, 152, 42, 0.12)');
      grad.addColorStop(1, 'rgba(230, 152, 42, 0)');
    } else if (layout.id === 3) {
      grad.addColorStop(0, 'rgba(255, 240, 194, 0.24)');
      grad.addColorStop(0.55, 'rgba(222, 184, 108, 0.09)');
      grad.addColorStop(1, 'rgba(222, 184, 108, 0)');
    } else {
      grad.addColorStop(0, 'rgba(255, 248, 214, 0.24)');
      grad.addColorStop(0.55, 'rgba(248, 223, 155, 0.08)');
      grad.addColorStop(1, 'rgba(248, 223, 155, 0)');
    }
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(pool.x, pool.y, pool.r * pulse, 0, Math.PI * 2);
    ctx.fill();
  }

  // Warm flickering torch/brazier light pools around pillars in Zones 3 & 4
  if (layout.id === 3 || layout.id === 4) {
    for (const pillar of layout.pillars) {
      const flicker = options.reducedMotion
        ? 1
        : 0.92 + 0.06 * Math.sin(time * 9.5 + pillar.x * 0.07) + 0.04 * Math.cos(time * 15.3 + pillar.y * 0.05);
      const glowR = (layout.id === 4 ? 128 : 108) * flicker;
      const fireGrad = ctx.createRadialGradient(pillar.x, pillar.y - 6, 8, pillar.x, pillar.y - 6, glowR);
      fireGrad.addColorStop(0, 'rgba(255, 198, 92, 0.34)');
      fireGrad.addColorStop(0.45, 'rgba(235, 128, 42, 0.15)');
      fireGrad.addColorStop(1, 'rgba(235, 128, 42, 0)');
      ctx.fillStyle = fireGrad;
      ctx.beginPath();
      ctx.arc(pillar.x, pillar.y - 6, glowR, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // 5b. Zone-Specific Ambient Floating Particles (pollen Z1, fireflies Z2, turquoise motes Z3, embers Z4)
  drawAmbientParticles(ctx, layout.id, layout.bounds, time, options.reducedMotion);

  ctx.restore(); // End floor clip

  // Crisp inner wall rim stroke
  ctx.save();
  ctx.strokeStyle = PALETTE.void;
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.roundRect(left, top, w, h, 18);
  ctx.stroke();
  ctx.restore();

  // 6. Zone 1 Tutorial Floor Circle (Step 0: "STEP HERE") — Beveled brass & stone medallion
  if (layout.tutorialCircle && options.tutorialStep === 0) {
    const c = layout.tutorialCircle;
    const pulse = options.reducedMotion ? 1 : 1 + 0.05 * Math.sin(time * 4.2);
    const ink = '#1B1626';
    ctx.save();

    // Soft radial golden light pool
    const tutGlow = ctx.createRadialGradient(c.x, c.y, 10, c.x, c.y, c.r * 1.55 * pulse);
    tutGlow.addColorStop(0, 'rgba(255, 236, 168, 0.36)');
    tutGlow.addColorStop(0.65, 'rgba(217, 155, 38, 0.14)');
    tutGlow.addColorStop(1, 'rgba(217, 155, 38, 0)');
    ctx.fillStyle = tutGlow;
    ctx.beginPath();
    ctx.arc(c.x, c.y, c.r * 1.55 * pulse, 0, Math.PI * 2);
    ctx.fill();

    // Outer brass-trimmed ring with dark-ink edge
    ctx.fillStyle = 'rgba(250, 243, 224, 0.36)';
    ctx.strokeStyle = ink;
    ctx.lineWidth = 4.2;
    ctx.beginPath();
    ctx.arc(c.x, c.y, c.r * pulse, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.strokeStyle = PALETTE.runeGoal;
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.arc(c.x, c.y, c.r * pulse, 0, Math.PI * 2);
    ctx.stroke();

    // Rotating engraved inner rune ring + 4 cardinal brass chevrons
    ctx.save();
    ctx.translate(c.x, c.y);
    if (!options.reducedMotion) ctx.rotate(time * 0.7);
    ctx.strokeStyle = '#FFF6CC';
    ctx.lineWidth = 1.8;
    ctx.setLineDash([7, 6]);
    ctx.beginPath();
    ctx.arc(0, 0, c.r * 0.78 * pulse, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = PALETTE.runeGoal;
    ctx.strokeStyle = ink;
    ctx.lineWidth = 1.4;
    for (let i = 0; i < 4; i++) {
      const a = (Math.PI / 2) * i;
      const px = Math.cos(a) * c.r * pulse;
      const py = Math.sin(a) * c.r * pulse;
      ctx.beginPath();
      ctx.arc(px, py, 3.6, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
    ctx.restore();

    ctx.font = '800 13px Georgia, Inter, serif';
    ctx.textAlign = 'center';
    ctx.strokeStyle = ink;
    ctx.lineWidth = 3.8;
    ctx.strokeText('STEP HERE (WASD)', c.x, c.y + c.r + 22);
    ctx.fillStyle = PALETTE.parchment;
    ctx.fillText('STEP HERE (WASD)', c.x, c.y + c.r + 22);
    ctx.restore();
  }

  // 7. Zone 2 Familiar Glade Labeled Sandstone Pads
  if (layout.dojoStations) {
    const trained = options.dojoTrained;
    drawDojoPad(
      ctx,
      layout.dojoStations.scoutDummy.x,
      layout.dojoStations.scoutDummy.y,
      'context',
      'SCOUT PAD',
      'MARK TARGET',
      Boolean(trained?.scout_sprite),
      time,
      options.reducedMotion
    );
    drawDojoPad(
      ctx,
      layout.dojoStations.wardLauncher.x,
      layout.dojoStations.wardLauncher.y,
      'constraints',
      'WARD PAD',
      'BLOCK HAZARD',
      Boolean(trained?.ward_golem),
      time,
      options.reducedMotion
    );
    drawDojoPad(
      ctx,
      layout.dojoStations.criticPedestal.x,
      layout.dojoStations.criticPedestal.y,
      'verification',
      'CRITIC PAD',
      'POP DECOY',
      Boolean(trained?.critic_wisp),
      time,
      options.reducedMotion
    );
  }

  // 8. Optional Altar Pedestal — Stepped cel-shaded stone & brass crystal altar
  if (layout.pedestalPos) {
    const p = layout.pedestalPos;
    const active = options.tutorialStep >= 4;
    const ink = '#1B1626';
    const pulse = options.reducedMotion ? 1 : 0.94 + 0.06 * Math.sin(time * 3.2);
    ctx.save();

    // Soft radial azure/gold light pool
    const pedGlow = ctx.createRadialGradient(p.x, p.y, 4, p.x, p.y, (p.r + 24) * pulse);
    pedGlow.addColorStop(0, active ? 'rgba(56, 189, 248, 0.36)' : 'rgba(226, 215, 190, 0.16)');
    pedGlow.addColorStop(1, 'rgba(56, 189, 248, 0)');
    ctx.fillStyle = pedGlow;
    ctx.beginPath();
    ctx.arc(p.x, p.y, (p.r + 24) * pulse, 0, Math.PI * 2);
    ctx.fill();

    // Cast shadow
    ctx.fillStyle = 'rgba(26, 40, 22, 0.34)';
    ctx.beginPath();
    ctx.ellipse(p.x + 5, p.y + 10, 25, 14, 0, 0, Math.PI * 2);
    ctx.fill();

    // Lower octagonal stone plinth
    ctx.fillStyle = PALETTE.stoneDeep;
    ctx.strokeStyle = ink;
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    for (let i = 0; i < 8; i++) {
      const a = (Math.PI / 4) * i + Math.PI / 8;
      const px = p.x + Math.cos(a) * 23;
      const py = p.y + 3 + Math.sin(a) * 23;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Raised sunlit limestone cap + brass rim
    ctx.fillStyle = PALETTE.stoneHighlight;
    ctx.strokeStyle = ink;
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.arc(p.x, p.y - 2, 18, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.strokeStyle = '#C8962E';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.arc(p.x, p.y - 2, 13.5, 0, Math.PI * 2);
    ctx.stroke();

    // Floating faceted crystal prism
    const bob = options.reducedMotion ? 0 : Math.sin(time * 3.5) * 3;
    ctx.fillStyle = active ? PALETTE.runeContext : PALETTE.textMuted;
    ctx.strokeStyle = ink;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(p.x, p.y - 20 + bob);
    ctx.lineTo(p.x + 10, p.y - 6 + bob);
    ctx.lineTo(p.x, p.y + 8 + bob);
    ctx.lineTo(p.x - 10, p.y - 6 + bob);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Specular facet highlight
    ctx.fillStyle = active ? '#E0F2FE' : '#FAF3E0';
    ctx.beginPath();
    ctx.moveTo(p.x, p.y - 18 + bob);
    ctx.lineTo(p.x - 6, p.y - 6 + bob);
    ctx.lineTo(p.x, p.y - 6 + bob);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  // 9. Summoning Shrine (Zone 3) / helper signpost (Zone 2)
  if (layout.shrinePos) {
    drawSummoningShrine(ctx, layout.shrinePos, time, options.shrineHighlighted, options.reducedMotion);
  }
  if (layout.gladeHubPos && layout.dojoStations) {
    drawHelperSignpost(ctx, layout.gladeHubPos, layout.dojoStations, options.dojoTrained);
  }

  // 10. Ivy-Wrapped Ancient Carved Stone Temple Pillars with Flickering Braziers (Zones 3 & 4)
  for (const pillar of layout.pillars) {
    drawCrystalObelisk(ctx, pillar, layout.id === 4, time, options.reducedMotion);
  }

  // 11. Runic Stone Archways (Prev / Next)
  if (layout.archwayPrev) {
    drawArchway(
      ctx,
      layout.archwayPrev.x,
      layout.archwayPrev.y,
      true,
      layout.archwayPrev.label,
      time,
      options.reducedMotion
    );
  }
  if (layout.archwayNext) {
    drawArchway(
      ctx,
      layout.archwayNext.x,
      layout.archwayNext.y,
      options.nextArchUnlocked,
      options.nextArchUnlocked ? layout.archwayNext.label : 'LOCKED GATE',
      time,
      options.reducedMotion
    );
  }
}

/**
 * Multi-layered leafy perimeter forest canopy with dappled sunlight crowns & cast shadows.
 */
function drawForestCanopy(ctx: CanvasRenderingContext2D, time: number, reducedMotion: boolean): void {
  // Pass 1: Soft directional canopy cast shadow
  ctx.fillStyle = 'rgba(16, 30, 18, 0.36)';
  for (const tree of CANOPY_TREES) {
    ctx.beginPath();
    ctx.arc(tree.x + 8, tree.y + 10, tree.r * 1.04, 0, Math.PI * 2);
    ctx.fill();
  }

  // Pass 2: Deep under-canopy foliage silhouette
  for (const tree of CANOPY_TREES) {
    const swayX = reducedMotion ? 0 : Math.sin(time * 1.1 + tree.phase) * 1.6;
    const swayY = reducedMotion ? 0 : Math.cos(time * 0.9 + tree.phase) * 1.1;
    const tx = tree.x + swayX;
    const ty = tree.y + swayY;

    ctx.fillStyle = tree.deepShade;
    ctx.beginPath();
    ctx.arc(tx, ty, tree.r, 0, Math.PI * 2);
    for (const lobe of tree.lobes) {
      ctx.moveTo(tx + lobe.dx + tree.r * lobe.rScale, ty + lobe.dy);
      ctx.arc(tx + lobe.dx, ty + lobe.dy, tree.r * lobe.rScale, 0, Math.PI * 2);
    }
    ctx.fill();

    // Pass 3: Mid-tone leafy canopy clusters
    ctx.fillStyle = tree.midShade;
    ctx.beginPath();
    ctx.arc(tx - tree.r * 0.08, ty - tree.r * 0.08, tree.r * 0.84, 0, Math.PI * 2);
    ctx.arc(tx - tree.r * 0.34, ty + tree.r * 0.05, tree.r * 0.54, 0, Math.PI * 2);
    ctx.arc(tx + tree.r * 0.3, ty - tree.r * 0.18, tree.r * 0.52, 0, Math.PI * 2);
    ctx.fill();

    // Pass 4: Sunlit top-left leaf crown highlights & dappled golden-lime flecks
    ctx.fillStyle = tree.lightShade;
    ctx.globalAlpha = 0.65;
    ctx.beginPath();
    ctx.arc(tx - tree.r * 0.24, ty - tree.r * 0.26, tree.r * 0.48, 0, Math.PI * 2);
    ctx.arc(tx + tree.r * 0.08, ty - tree.r * 0.34, tree.r * 0.3, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = 'rgba(182, 232, 146, 0.32)';
    ctx.globalAlpha = 1;
    ctx.beginPath();
    ctx.arc(tx - tree.r * 0.32, ty - tree.r * 0.34, tree.r * 0.22, 0, Math.PI * 2);
    ctx.fill();

    if (tree.hasBlossom) {
      ctx.fillStyle = tree.blossomColor;
      ctx.globalAlpha = 0.85;
      ctx.beginPath();
      ctx.arc(tx - tree.r * 0.16, ty - tree.r * 0.14, 2.6, 0, Math.PI * 2);
      ctx.arc(tx + tree.r * 0.12, ty - tree.r * 0.24, 2.1, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 1;
    }
  }
}

/**
 * Swaying grass tufts, clover patches & 5-petal storybook wildflowers.
 */
function drawMeadowFlora(
  ctx: CanvasRenderingContext2D,
  bounds: ZoneLayout['bounds'],
  time: number,
  reducedMotion: boolean
): void {
  const { left, top, right, bottom } = bounds;
  ctx.lineCap = 'round';

  for (const d of MEADOW_DETAILS) {
    if (d.x < left + 12 || d.x > right - 12 || d.y < top + 12 || d.y > bottom - 12) continue;
    const sway = reducedMotion ? 0 : Math.sin(time * 2.1 + d.phase) * 1.8 * d.scale;

    if (d.kind === 'flower') {
      // Tiny dark-green leafy stem base
      ctx.fillStyle = 'rgba(42, 92, 48, 0.55)';
      ctx.beginPath();
      ctx.ellipse(d.x, d.y + 2.5 * d.scale, 4.2 * d.scale, 1.9 * d.scale, 0, 0, Math.PI * 2);
      ctx.fill();

      // 5-petal blooming wildflower with subtle breeze sway
      const fx = d.x + sway * 0.55;
      const fy = d.y;
      const pr = 2.15 * d.scale;
      const dist = 2.15 * d.scale;
      ctx.fillStyle = d.color;
      ctx.beginPath();
      for (let p = 0; p < 5; p++) {
        const a = (Math.PI * 2 * p) / 5 + d.phase;
        const px = fx + Math.cos(a) * dist;
        const py = fy + Math.sin(a) * dist;
        ctx.moveTo(px + pr, py);
        ctx.arc(px, py, pr, 0, Math.PI * 2);
      }
      ctx.fill();

      // Warm golden pollen center
      ctx.fillStyle = '#D99B26';
      ctx.beginPath();
      ctx.arc(fx, fy, 1.35 * d.scale, 0, Math.PI * 2);
      ctx.fill();
    } else if (d.kind === 'clover') {
      ctx.fillStyle = 'rgba(46, 102, 52, 0.34)';
      const r = 2.2 * d.scale;
      ctx.beginPath();
      ctx.arc(d.x - r * 0.85, d.y, r, 0, Math.PI * 2);
      ctx.arc(d.x + r * 0.85, d.y, r, 0, Math.PI * 2);
      ctx.arc(d.x, d.y - r * 0.9, r, 0, Math.PI * 2);
      ctx.fill();
    } else {
      // 3-blade gently swaying botanical grass tuft
      ctx.strokeStyle = 'rgba(40, 88, 46, 0.48)';
      ctx.lineWidth = 1.55;
      ctx.beginPath();
      // Left blade
      ctx.moveTo(d.x - 1 * d.scale, d.y + 2.5 * d.scale);
      ctx.quadraticCurveTo(
        d.x - 3.5 * d.scale + sway * 0.4,
        d.y - 1.5 * d.scale,
        d.x - 5 * d.scale + sway,
        d.y - 4.5 * d.scale
      );
      // Center tall blade
      ctx.moveTo(d.x, d.y + 2.5 * d.scale);
      ctx.quadraticCurveTo(
        d.x + sway * 0.5,
        d.y - 2.5 * d.scale,
        d.x + 0.8 * d.scale + sway * 1.1,
        d.y - 6.2 * d.scale
      );
      // Right blade
      ctx.moveTo(d.x + 1.2 * d.scale, d.y + 2.5 * d.scale);
      ctx.quadraticCurveTo(
        d.x + 3.4 * d.scale + sway * 0.4,
        d.y - 1.2 * d.scale,
        d.x + 4.8 * d.scale + sway * 0.9,
        d.y - 4 * d.scale
      );
      ctx.stroke();
    }
  }
}

/**
 * Zone-specific ambient floating particles (zero per-frame allocations).
 * Z1: sunlit pollen | Z2: golden fireflies | Z3: mystical turquoise motes | Z4: glowing embers
 */
function drawAmbientParticles(
  ctx: CanvasRenderingContext2D,
  zoneId: ZoneId,
  bounds: ZoneLayout['bounds'],
  time: number,
  reducedMotion: boolean
): void {
  const { left, top, right, bottom } = bounds;
  const count = reducedMotion ? 12 : 28;

  for (let i = 0; i < count; i++) {
    const m = AMBIENT_MOTES[i];
    let px = m.x;
    let py = m.y;

    if (!reducedMotion) {
      if (zoneId === 4) {
        // Rising embers drifting upward & slightly right
        const rise = ((time * (22 * m.speed) + m.phase * 45) % (bottom - top - 30));
        py = bottom - 18 - rise;
        px = m.x + Math.sin(time * 1.8 * m.speed + m.phase) * 14;
      } else if (zoneId === 3) {
        // Mystical turquoise motes rising gently
        const rise = ((time * (12 * m.speed) + m.phase * 55) % (bottom - top - 30));
        py = bottom - 18 - rise;
        px = m.x + Math.cos(time * 1.1 * m.speed + m.phase) * 12;
      } else if (zoneId === 2) {
        // Woodland golden fireflies weaving in lazy figure-8 loops
        px = m.x + Math.cos(time * 0.85 * m.speed + m.phase) * (m.driftAmpX * 1.4);
        py = m.y + Math.sin(time * 1.3 * m.speed + m.phase) * (m.driftAmpY * 1.5);
      } else {
        // Sunlit pollen drifting on a gentle breeze
        const breeze = ((time * (10 * m.speed) + m.phase * 60) % (right - left - 30));
        px = left + 16 + breeze;
        py = m.y + Math.sin(time * 1.1 * m.speed + m.phase) * m.driftAmpY;
      }
    }

    if (px < left + 10 || px > right - 10 || py < top + 10 || py > bottom - 10) continue;

    const twinkle = reducedMotion ? 0.55 : 0.24 + 0.56 * (0.5 + 0.5 * Math.sin(time * (2.2 * m.speed) + m.phase));

    if (zoneId === 1) {
      // Z1: Warm sunlit pollen & cream blossom motes
      ctx.globalAlpha = twinkle * 0.8;
      ctx.fillStyle = m.variant === 0 ? '#FFF7D1' : m.variant === 1 ? '#F8DF9B' : '#FAF3E0';
      ctx.beginPath();
      ctx.arc(px, py, m.size, 0, Math.PI * 2);
      ctx.fill();
    } else if (zoneId === 2) {
      // Z2: Golden woodland fireflies with soft halo glow
      ctx.globalAlpha = twinkle * 0.3;
      ctx.fillStyle = '#F6E05E';
      ctx.beginPath();
      ctx.arc(px, py, m.size * 2.8, 0, Math.PI * 2);
      ctx.fill();

      ctx.globalAlpha = twinkle * 0.95;
      ctx.fillStyle = '#FFFBEB';
      ctx.beginPath();
      ctx.arc(px, py, m.size * 0.95, 0, Math.PI * 2);
      ctx.fill();
    } else if (zoneId === 3) {
      // Z3: Mystical turquoise & celadon arcane motes
      ctx.globalAlpha = twinkle * 0.28;
      ctx.fillStyle = m.variant === 0 ? '#2DD4BF' : '#5EEAD4';
      ctx.beginPath();
      ctx.arc(px, py, m.size * 2.6, 0, Math.PI * 2);
      ctx.fill();

      ctx.globalAlpha = twinkle * 0.9;
      ctx.fillStyle = m.variant === 2 ? '#CCFBF1' : '#99F6E4';
      ctx.beginPath();
      ctx.arc(px, py, m.size * 0.9, 0, Math.PI * 2);
      ctx.fill();
    } else {
      // Z4: Glowing warm temple embers
      ctx.globalAlpha = twinkle * 0.32;
      ctx.fillStyle = m.variant === 0 ? '#F97316' : '#F59E0B';
      ctx.beginPath();
      ctx.arc(px, py, m.size * 2.5, 0, Math.PI * 2);
      ctx.fill();

      ctx.globalAlpha = twinkle * 0.95;
      ctx.fillStyle = m.variant === 2 ? '#FEF3C7' : '#FBBF24';
      ctx.beginPath();
      ctx.arc(px, py, m.size * 0.85, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.globalAlpha = 1;
}

/**
 * Draw precomputed cobblestones with warm bevel highlights and subtle mortar gaps.
 */
function drawCobblestones(ctx: CanvasRenderingContext2D, stones: CobbleStone[]): void {
  for (const st of stones) {
    ctx.save();
    ctx.translate(st.x, st.y);
    ctx.rotate(st.angle);
    const hw = st.w * 0.5;
    const hh = st.h * 0.5;

    // Stone body
    ctx.fillStyle = st.tone;
    ctx.strokeStyle = 'rgba(78, 66, 48, 0.52)';
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.roundRect(-hw, -hh, st.w, st.h, 2.8);
    ctx.fill();
    ctx.stroke();

    // Warm sunlit top-left bevel highlight
    ctx.strokeStyle = st.highlight;
    ctx.lineWidth = 1.25;
    ctx.beginPath();
    ctx.moveTo(-hw + 2.2, hh - 2.2);
    ctx.lineTo(-hw + 2.2, -hh + 1.6);
    ctx.lineTo(hw - 2.2, -hh + 1.6);
    ctx.stroke();

    ctx.restore();
  }
}

/**
 * Helper to draw a weathered stone mortar bed under cobblestone paths.
 */
function drawCobbleBed(
  ctx: CanvasRenderingContext2D,
  polylines: Array<Array<[number, number]>>,
  width: number
): void {
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  // Soft mossy earthen verge edge
  ctx.strokeStyle = 'rgba(64, 58, 38, 0.26)';
  ctx.lineWidth = width + 8;
  ctx.beginPath();
  for (const pts of polylines) {
    for (let i = 0; i < pts.length; i++) {
      if (i === 0) ctx.moveTo(pts[i][0], pts[i][1]);
      else ctx.lineTo(pts[i][0], pts[i][1]);
    }
  }
  ctx.stroke();

  // Warm recessed mortar bed
  ctx.strokeStyle = 'rgba(138, 123, 97, 0.72)';
  ctx.lineWidth = width + 1;
  ctx.stroke();
}

function renderZoneFloorMarkings(
  ctx: CanvasRenderingContext2D,
  layout: ZoneLayout,
  time: number,
  reducedMotion: boolean
): void {
  ctx.save();

  if (layout.id === 1) {
    // Zone 1: Observatory Meadow cobblestone paths + sunlit limestone astrolabe courtyard
    const cx = 610;
    const cy = 380;

    drawCobbleBed(
      ctx,
      [
        [
          [220, 380],
          [610, 380],
          [820, 350],
          [1110, 355],
        ],
        [
          [610, 380],
          [820, 470],
        ],
      ],
      24
    );
    drawCobblestones(ctx, ZONE1_COBBLES);

    // Limestone sunlit observatory plaza circle with crisp dark-ink rim & beveled stonework
    ctx.fillStyle = 'rgba(26, 40, 22, 0.28)';
    ctx.beginPath();
    ctx.arc(cx + 3, cy + 5, 142, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = 'rgba(223, 213, 188, 0.88)';
    ctx.strokeStyle = '#1B1626';
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.arc(cx, cy, 138, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Inner sunlit bevel ring & brass-inlaid concentric masonry rings
    ctx.strokeStyle = 'rgba(255, 250, 236, 0.78)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(cx, cy, 134, 0, Math.PI * 2);
    ctx.stroke();

    ctx.strokeStyle = 'rgba(184, 138, 48, 0.52)';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.arc(cx, cy, 82, 0, Math.PI * 2);
    ctx.stroke();

    // Antique-gold etched astrolabe dial with cardinal brass studs
    ctx.save();
    ctx.translate(cx, cy);
    if (!reducedMotion) ctx.rotate(time * 0.06);
    ctx.strokeStyle = 'rgba(184, 138, 48, 0.62)';
    ctx.lineWidth = 2.2;
    ctx.setLineDash([10, 8]);
    ctx.beginPath();
    ctx.arc(0, 0, 108, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
    for (let i = 0; i < 8; i++) {
      const a = (Math.PI / 4) * i;
      ctx.strokeStyle = 'rgba(140, 106, 50, 0.5)';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.moveTo(Math.cos(a) * 108, Math.sin(a) * 108);
      ctx.lineTo(Math.cos(a) * 135, Math.sin(a) * 135);
      ctx.stroke();

      // Engraved brass compass stud
      ctx.fillStyle = i % 2 === 0 ? '#E6B94D' : '#C8962E';
      ctx.strokeStyle = '#1B1626';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.arc(Math.cos(a) * 121, Math.sin(a) * 121, i % 2 === 0 ? 3.5 : 2.3, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
    ctx.restore();
  } else if (layout.id === 2 && layout.gladeHubPos && layout.dojoStations) {
    // Zone 2: Woodland Familiar Glade cobblestone paths linking the signpost -> 3 Pads
    const s = layout.gladeHubPos;
    const st = layout.dojoStations;
    const links: Array<{ to: { x: number; y: number }; accent: string }> = [
      { to: st.scoutDummy, accent: 'rgba(46, 139, 192, 0.5)' },
      { to: st.wardLauncher, accent: 'rgba(200, 90, 124, 0.5)' },
      { to: st.criticPedestal, accent: 'rgba(46, 158, 107, 0.5)' },
    ];

    drawCobbleBed(
      ctx,
      [
        [
          [s.x, s.y],
          [s.x + 150, s.y],
          [s.x + 210, st.scoutDummy.y],
          [st.scoutDummy.x, st.scoutDummy.y],
        ],
        [
          [s.x, s.y],
          [st.wardLauncher.x, st.wardLauncher.y],
        ],
        [
          [s.x, s.y],
          [s.x + 150, s.y],
          [s.x + 210, st.criticPedestal.y],
          [st.criticPedestal.x, st.criticPedestal.y],
        ],
      ],
      20
    );
    drawCobblestones(ctx, ZONE2_COBBLES);

    for (const link of links) {
      // Colored storybook inlay ley thread over cobblestones
      ctx.strokeStyle = link.accent;
      ctx.lineWidth = 2.6;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.setLineDash([8, 6]);
      ctx.beginPath();
      ctx.moveTo(s.x, s.y);
      ctx.lineTo(s.x + 150, s.y);
      ctx.lineTo(s.x + 210, link.to.y);
      ctx.lineTo(link.to.x, link.to.y);
      ctx.stroke();
    }
    ctx.setLineDash([]);

    // Warm sandstone clearing circle around Shrine with dark-ink bevel & brass studs
    ctx.fillStyle = 'rgba(26, 40, 22, 0.28)';
    ctx.beginPath();
    ctx.arc(s.x + 3, s.y + 4, 115, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = 'rgba(223, 213, 188, 0.86)';
    ctx.strokeStyle = '#1B1626';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(s.x, s.y, 112, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.strokeStyle = 'rgba(255, 250, 236, 0.72)';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.arc(s.x, s.y, 108, 0, Math.PI * 2);
    ctx.stroke();

    ctx.strokeStyle = 'rgba(184, 138, 48, 0.48)';
    ctx.lineWidth = 1.6;
    ctx.setLineDash([7, 7]);
    ctx.beginPath();
    ctx.arc(s.x, s.y, 88, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
  } else if (layout.id === 3) {
    // Zone 3: Ancient Garden Ruins weathered cobblestone perimeter & central courtyard circle
    drawCobbleBed(
      ctx,
      [
        [
          [390, 225],
          [890, 225],
          [890, 495],
          [390, 495],
          [390, 225],
        ],
      ],
      26
    );
    drawCobblestones(ctx, ZONE3_COBBLES);

    ctx.fillStyle = 'rgba(26, 40, 22, 0.3)';
    ctx.beginPath();
    ctx.arc(643, 360, 165, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = 'rgba(214, 200, 169, 0.86)';
    ctx.strokeStyle = '#1B1626';
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.arc(640, 355, 162, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.strokeStyle = 'rgba(248, 240, 220, 0.62)';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.arc(640, 355, 158, 0, Math.PI * 2);
    ctx.stroke();

    // Radial weathered flagstone joint lines + glowing turquoise engraved rune pips
    ctx.strokeStyle = 'rgba(92, 78, 56, 0.4)';
    ctx.lineWidth = 1.4;
    for (let i = 0; i < 12; i++) {
      const a = (Math.PI * 2 * i) / 12;
      ctx.beginPath();
      ctx.moveTo(640 + Math.cos(a) * 118, 355 + Math.sin(a) * 118);
      ctx.lineTo(640 + Math.cos(a) * 160, 355 + Math.sin(a) * 160);
      ctx.stroke();
    }

    const runePulse = reducedMotion ? 0.55 : 0.4 + 0.25 * Math.sin(time * 2.2);
    ctx.strokeStyle = `rgba(45, 212, 191, ${runePulse})`;
    ctx.lineWidth = 2.2;
    ctx.setLineDash([10, 8]);
    ctx.beginPath();
    ctx.arc(640, 355, 118, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
  } else if (layout.id === 4) {
    // Zone 4: Highland Temple Plateau cobblestone approach & pale marble sanctum with golden seal
    const cx = 780;
    const cy = 355;

    drawCobbleBed(
      ctx,
      [
        [
          [165, 355],
          [330, 355],
          [560, 355],
        ],
      ],
      26
    );
    drawCobblestones(ctx, ZONE4_COBBLES);

    ctx.fillStyle = 'rgba(26, 36, 22, 0.34)';
    ctx.beginPath();
    ctx.arc(cx + 4, cy + 6, 222, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = 'rgba(232, 223, 200, 0.88)';
    ctx.strokeStyle = '#1B1626';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(cx, cy, 218, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Sunlit pale marble bevel rim + inlaid brass outer band
    ctx.strokeStyle = 'rgba(255, 250, 236, 0.82)';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.arc(cx, cy, 213, 0, Math.PI * 2);
    ctx.stroke();

    ctx.strokeStyle = 'rgba(200, 150, 46, 0.55)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(cx, cy, 204, 0, Math.PI * 2);
    ctx.stroke();

    // Radial marble temple slab joints
    ctx.strokeStyle = 'rgba(110, 96, 74, 0.34)';
    ctx.lineWidth = 1.4;
    for (let i = 0; i < 12; i++) {
      const a = (Math.PI * 2 * i) / 12;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * 154, cy + Math.sin(a) * 154);
      ctx.lineTo(cx + Math.cos(a) * 215, cy + Math.sin(a) * 215);
      ctx.stroke();
    }

    ctx.save();
    ctx.translate(cx, cy);
    if (!reducedMotion) ctx.rotate(-time * 0.08);
    ctx.strokeStyle = 'rgba(217, 155, 38, 0.68)';
    ctx.lineWidth = 2.8;
    ctx.setLineDash([14, 10]);
    ctx.beginPath();
    ctx.arc(0, 0, 152, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);

    // Ancient 6-point golden-crimson temple seal + brass vertex studs
    ctx.strokeStyle = 'rgba(184, 59, 75, 0.34)';
    ctx.lineWidth = 2.4;
    for (let t = 0; t < 2; t++) {
      ctx.beginPath();
      for (let i = 0; i < 3; i++) {
        const a = (Math.PI * 2 * i) / 3 + t * Math.PI;
        const px = Math.cos(a) * 148;
        const py = Math.sin(a) * 148;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.stroke();
    }
    ctx.fillStyle = '#E6B94D';
    ctx.strokeStyle = '#1B1626';
    ctx.lineWidth = 1.4;
    for (let i = 0; i < 6; i++) {
      const a = (Math.PI / 3) * i;
      ctx.beginPath();
      ctx.arc(Math.cos(a) * 152, Math.sin(a) * 152, 4, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
    ctx.restore();
  }

  ctx.restore();
}

function drawDojoPad(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  rune: HabitRuneKey,
  title: string,
  subtitle: string,
  trained: boolean,
  time: number,
  reducedMotion: boolean
): void {
  const ink = '#1B1626';
  const pulse = reducedMotion ? 1 : 0.96 + 0.04 * Math.sin(time * 3.5 + y * 0.02);
  const accent = trained
    ? PALETTE.runeVerification
    : rune === 'context'
      ? PALETTE.runeContext
      : rune === 'constraints'
        ? PALETTE.runeConstraints
        : PALETTE.runeVerification;
  const glowRgba = trained
    ? 'rgba(46, 158, 107, 0.34)'
    : rune === 'context'
      ? 'rgba(46, 139, 192, 0.22)'
      : rune === 'constraints'
        ? 'rgba(200, 90, 124, 0.22)'
        : 'rgba(46, 158, 107, 0.22)';

  ctx.save();

  // Soft radial light pool beneath every training pad
  const padGlow = ctx.createRadialGradient(x, y, 16, x, y, (trained ? 72 : 60) * pulse);
  padGlow.addColorStop(0, glowRgba);
  padGlow.addColorStop(1, 'rgba(46, 158, 107, 0)');
  ctx.fillStyle = padGlow;
  ctx.beginPath();
  ctx.arc(x, y, (trained ? 72 : 60) * pulse, 0, Math.PI * 2);
  ctx.fill();

  // Soft directional cast shadow under sandstone pad
  ctx.fillStyle = 'rgba(26, 40, 22, 0.34)';
  ctx.beginPath();
  ctx.roundRect(x - 58, y - 34, 124, 86, 14);
  ctx.fill();

  // 2.5D carved plinth thickness base
  ctx.fillStyle = trained ? '#2B6E52' : PALETTE.stoneDeep;
  ctx.strokeStyle = ink;
  ctx.lineWidth = 2.6;
  ctx.beginPath();
  ctx.roundRect(x - 62, y - 38, 124, 86, 14);
  ctx.fill();
  ctx.stroke();

  // Carved sunlit sandstone top slab with crisp dark-ink outline
  ctx.fillStyle = trained ? '#E6F6EC' : '#DFD5BC';
  ctx.strokeStyle = ink;
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.roundRect(x - 62, y - 43, 124, 82, 14);
  ctx.fill();
  ctx.stroke();

  // 2-tone cel-shaded lower-right shadow strip & sunlit top-left bevel highlight
  ctx.fillStyle = trained ? 'rgba(46, 158, 107, 0.12)' : 'rgba(138, 123, 97, 0.2)';
  ctx.beginPath();
  ctx.roundRect(x - 58, y + 18, 116, 18, 8);
  ctx.fill();

  ctx.strokeStyle = 'rgba(255, 252, 240, 0.85)';
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.roundRect(x - 59, y - 40, 118, 76, 11);
  ctx.stroke();

  // Glowing engraved inner rune border
  ctx.strokeStyle = accent;
  ctx.lineWidth = 2;
  ctx.setLineDash([6, 5]);
  ctx.beginPath();
  ctx.roundRect(x - 53, y - 34, 106, 64, 9);
  ctx.stroke();
  ctx.setLineDash([]);

  // 4 riveted brass corner plates
  const rivets = [
    [x - 53, y - 34],
    [x + 53, y - 34],
    [x - 53, y + 30],
    [x + 53, y + 30],
  ];
  for (const [rx, ry] of rivets) {
    ctx.fillStyle = '#E6B94D';
    ctx.strokeStyle = ink;
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.arc(rx, ry, 3.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }

  // Carved rune medallion socket on top-left
  ctx.fillStyle = '#FAF3E0';
  ctx.strokeStyle = ink;
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.arc(x - 42, y - 22, 11, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  drawRuneShape(ctx, rune, x - 42, y - 22, 7.2, true, true);

  // Crisp parchment-contrasted label below pad
  ctx.font = '800 11px Georgia, Inter, serif';
  ctx.textAlign = 'center';
  ctx.strokeStyle = ink;
  ctx.lineWidth = 3.5;
  const labelText = trained ? `✓ ${title} READY` : `${title} • ${subtitle}`;
  ctx.strokeText(labelText, x, y + 57);
  ctx.fillStyle = trained ? PALETTE.runeVerificationGlow : PALETTE.parchment;
  ctx.fillText(labelText, x, y + 57);

  // Gilded emerald crest badge on top-right corner when trained
  if (trained) {
    ctx.fillStyle = '#E6B94D';
    ctx.strokeStyle = ink;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(x + 48, y - 29, 13, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = PALETTE.runeVerification;
    ctx.beginPath();
    ctx.arc(x + 48, y - 29, 9.5, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = '#FFFDF5';
    ctx.lineWidth = 2.6;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(x + 43.5, y - 29);
    ctx.lineTo(x + 46.8, y - 25.5);
    ctx.lineTo(x + 53, y - 32.5);
    ctx.stroke();
  }

  ctx.restore();
}

function drawSummoningShrine(
  ctx: CanvasRenderingContext2D,
  s: { x: number; y: number; r: number },
  time: number,
  highlighted: boolean,
  reducedMotion: boolean
): void {
  const ink = '#1B1626';
  const pulse = reducedMotion ? 1 : 1 + 0.04 * Math.sin(time * 3);
  ctx.save();

  // Soft radial sanctuary light pool
  const shrineGlow = ctx.createRadialGradient(s.x, s.y, 8, s.x, s.y, (s.r + 36) * pulse);
  shrineGlow.addColorStop(0, highlighted ? 'rgba(255, 224, 120, 0.42)' : 'rgba(56, 189, 248, 0.26)');
  shrineGlow.addColorStop(0.55, highlighted ? 'rgba(217, 155, 38, 0.16)' : 'rgba(46, 139, 192, 0.1)');
  shrineGlow.addColorStop(1, 'rgba(217, 155, 38, 0)');
  ctx.fillStyle = shrineGlow;
  ctx.beginPath();
  ctx.arc(s.x, s.y, (s.r + 36) * pulse, 0, Math.PI * 2);
  ctx.fill();

  // Outer golden-azure sanctuary ring with dark-ink definition
  ctx.fillStyle = highlighted ? 'rgba(217, 155, 38, 0.22)' : 'rgba(46, 139, 192, 0.12)';
  ctx.strokeStyle = highlighted ? PALETTE.runeGoal : PALETTE.runeContext;
  ctx.lineWidth = highlighted ? 3 : 2.2;
  ctx.beginPath();
  ctx.arc(s.x, s.y, s.r * pulse + 16, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Rotating engraved brass rune ring + cardinal diamond pips
  ctx.save();
  ctx.translate(s.x, s.y);
  if (!reducedMotion) ctx.rotate(time * 0.55);
  ctx.strokeStyle = highlighted ? '#E6B94D' : 'rgba(140, 106, 50, 0.65)';
  ctx.lineWidth = 2;
  ctx.setLineDash([7, 6]);
  ctx.beginPath();
  ctx.arc(0, 0, 39, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.fillStyle = highlighted ? '#FFF6CC' : PALETTE.runeContextGlow;
  ctx.strokeStyle = ink;
  ctx.lineWidth = 1.2;
  for (let i = 0; i < 4; i++) {
    const a = (Math.PI / 2) * i;
    const px = Math.cos(a) * 39;
    const py = Math.sin(a) * 39;
    ctx.beginPath();
    ctx.moveTo(px, py - 4);
    ctx.lineTo(px + 3, py);
    ctx.lineTo(px, py + 4);
    ctx.lineTo(px - 3, py);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }
  ctx.restore();

  // Soft directional pedestal shadow
  ctx.fillStyle = 'rgba(26, 40, 22, 0.36)';
  ctx.beginPath();
  ctx.ellipse(s.x + 6, s.y + 10, 34, 24, 0, 0, Math.PI * 2);
  ctx.fill();

  // Stepped 2.5D octagonal stone plinth base
  ctx.fillStyle = PALETTE.stoneDeep;
  ctx.strokeStyle = ink;
  ctx.lineWidth = 2.6;
  ctx.beginPath();
  for (let i = 0; i < 8; i++) {
    const a = (Math.PI / 4) * i + Math.PI / 8;
    const px = s.x + Math.cos(a) * 31;
    const py = s.y + 4 + Math.sin(a) * 31;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Octagonal carved sunlit marble pedestal top
  ctx.fillStyle = PALETTE.marble;
  ctx.strokeStyle = ink;
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  for (let i = 0; i < 8; i++) {
    const a = (Math.PI / 4) * i + Math.PI / 8;
    const px = s.x + Math.cos(a) * 29;
    const py = s.y - 1 + Math.sin(a) * 29;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Brass corner filigree studs on pedestal
  ctx.fillStyle = '#E6B94D';
  ctx.strokeStyle = ink;
  ctx.lineWidth = 1.3;
  for (let i = 0; i < 4; i++) {
    const a = (Math.PI / 2) * i + Math.PI / 4;
    ctx.beginPath();
    ctx.arc(s.x + Math.cos(a) * 22, s.y - 1 + Math.sin(a) * 22, 3, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }

  // Inner raised brass-rimmed plate
  ctx.fillStyle = PALETTE.stoneHighlight;
  ctx.strokeStyle = ink;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(s.x, s.y - 3, 17, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  ctx.strokeStyle = '#C8962E';
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.arc(s.x, s.y - 3, 13.5, 0, Math.PI * 2);
  ctx.stroke();

  // Hovering faceted antique-gold crystal core inside a delicate brass halo
  const bob = reducedMotion ? 0 : Math.sin(time * 2.8) * 2.2;
  ctx.fillStyle = PALETTE.runeGoal;
  ctx.strokeStyle = ink;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(s.x, s.y - 16 + bob);
  ctx.lineTo(s.x + 10, s.y - 4 + bob);
  ctx.lineTo(s.x, s.y + 8 + bob);
  ctx.lineTo(s.x - 10, s.y - 4 + bob);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Cel-shaded bright top-left specular facet + shaded lower-right facet
  ctx.fillStyle = '#FFF9DB';
  ctx.beginPath();
  ctx.moveTo(s.x, s.y - 14 + bob);
  ctx.lineTo(s.x - 7, s.y - 4 + bob);
  ctx.lineTo(s.x, s.y - 4 + bob);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = 'rgba(140, 86, 18, 0.35)';
  ctx.beginPath();
  ctx.moveTo(s.x, s.y - 4 + bob);
  ctx.lineTo(s.x + 7, s.y - 4 + bob);
  ctx.lineTo(s.x, s.y + 6 + bob);
  ctx.closePath();
  ctx.fill();

  ctx.font = '800 12px Georgia, Inter, serif';
  ctx.textAlign = 'center';
  ctx.strokeStyle = ink;
  ctx.lineWidth = 3.8;
  ctx.strokeText('SUMMONING SHRINE [E]', s.x, s.y + 50);
  ctx.fillStyle = PALETTE.parchment;
  ctx.fillText('SUMMONING SHRINE [E]', s.x, s.y + 50);
  ctx.restore();
}

/**
 * Zone 2 crossroads: a wooden signpost whose three arms point down the paths to the
 * Scout, Ward and Critic posts, each ticked once that helper has learned its job.
 */
function drawHelperSignpost(
  ctx: CanvasRenderingContext2D,
  s: { x: number; y: number; r: number },
  st: DojoStations,
  trained?: Record<'scout_sprite' | 'ward_golem' | 'critic_wisp', boolean>
): void {
  const ink = '#1B1626';
  ctx.save();
  // ground shadow + post
  ctx.fillStyle = 'rgba(26, 40, 22, 0.3)';
  ctx.beginPath();
  ctx.ellipse(s.x + 4, s.y + 30, 26, 8, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#7A4E2A';
  ctx.strokeStyle = ink;
  ctx.lineWidth = 2.5;
  ctx.fillRect(s.x - 6, s.y - 70, 12, 100);
  ctx.strokeRect(s.x - 6, s.y - 70, 12, 100);

  const arms: Array<{ label: string; done: boolean; y: number; tilt: number }> = [
    { label: 'SCOUT', done: Boolean(trained?.scout_sprite), y: s.y - 58, tilt: Math.sign(st.scoutDummy.y - s.y) * 0.12 },
    { label: 'WARD', done: Boolean(trained?.ward_golem), y: s.y - 34, tilt: Math.sign(st.wardLauncher.y - s.y) * 0.12 },
    { label: 'CRITIC', done: Boolean(trained?.critic_wisp), y: s.y - 10, tilt: Math.sign(st.criticPedestal.y - s.y) * 0.12 },
  ];
  ctx.font = '800 11px Georgia, Inter, serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (const arm of arms) {
    ctx.save();
    ctx.translate(s.x, arm.y);
    ctx.rotate(arm.tilt);
    ctx.fillStyle = arm.done ? '#C9A86A' : '#B8864E';
    ctx.strokeStyle = ink;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(-8, -9);
    ctx.lineTo(58, -9);
    ctx.lineTo(70, 0);
    ctx.lineTo(58, 9);
    ctx.lineTo(-8, 9);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = ink;
    ctx.fillText(arm.done ? `${arm.label} ✓` : arm.label, 29, 1);
    ctx.restore();
  }
  ctx.font = '800 12px Georgia, Inter, serif';
  ctx.strokeStyle = ink;
  ctx.lineWidth = 3.8;
  ctx.strokeText('HELPER POSTS', s.x, s.y + 48);
  ctx.fillStyle = PALETTE.parchment;
  ctx.fillText('HELPER POSTS', s.x, s.y + 48);
  ctx.restore();
}

/**
 * Weathered carved stone temple pillar with crisp dark-ink outline, brass brazier rim,
 * glowing engraved shaft rune, moss, trailing ivy, cast shadow, and flickering flame.
 */
function drawCrystalObelisk(
  ctx: CanvasRenderingContext2D,
  pillar: ObstacleCircle,
  isSanctum: boolean,
  time: number,
  reducedMotion: boolean
): void {
  const ink = '#1B1626';
  ctx.save();

  // Soft directional sunlit ground shadow (top-left light -> bottom-right shadow)
  ctx.fillStyle = 'rgba(26, 40, 22, 0.36)';
  ctx.beginPath();
  ctx.ellipse(pillar.x + 8, pillar.y + 13, pillar.r + 7, pillar.r * 0.66, 0.14, 0, Math.PI * 2);
  ctx.fill();

  // Base moss tufts hugging the stone plinth
  ctx.fillStyle = PALETTE.hedgeLeaf;
  ctx.strokeStyle = ink;
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.ellipse(pillar.x - pillar.r * 0.55, pillar.y + pillar.r * 0.48, 8, 4.5, -0.25, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.beginPath();
  ctx.ellipse(pillar.x + pillar.r * 0.52, pillar.y + pillar.r * 0.52, 7, 4, 0.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Base carved sandstone plinth
  ctx.fillStyle = PALETTE.stoneDeep;
  ctx.strokeStyle = ink;
  ctx.lineWidth = 2.6;
  ctx.beginPath();
  for (let i = 0; i < 6; i++) {
    const a = (Math.PI / 3) * i - Math.PI / 6;
    const px = pillar.x + Math.cos(a) * pillar.r;
    const py = pillar.y + Math.sin(a) * pillar.r;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Fluted vertical stone facet lines + glowing engraved front rune on shaft
  ctx.strokeStyle = 'rgba(27, 22, 38, 0.34)';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.moveTo(pillar.x - pillar.r * 0.45, pillar.y - 4);
  ctx.lineTo(pillar.x - pillar.r * 0.45, pillar.y + pillar.r * 0.72);
  ctx.moveTo(pillar.x + pillar.r * 0.45, pillar.y - 4);
  ctx.lineTo(pillar.x + pillar.r * 0.45, pillar.y + pillar.r * 0.72);
  ctx.stroke();

  const runeGlow = reducedMotion ? 0.85 : 0.65 + 0.35 * Math.sin(time * 3.2 + pillar.x * 0.03);
  ctx.fillStyle = isSanctum ? '#FBBF24' : '#5EEAD4';
  ctx.globalAlpha = runeGlow;
  ctx.beginPath();
  ctx.moveTo(pillar.x, pillar.y + 8);
  ctx.lineTo(pillar.x + 4, pillar.y + 13);
  ctx.lineTo(pillar.x, pillar.y + 18);
  ctx.lineTo(pillar.x - 4, pillar.y + 13);
  ctx.closePath();
  ctx.fill();
  ctx.globalAlpha = 1;

  // Raised 2.5D weathered temple stone column cap
  const rInner = pillar.r * 0.8;
  const topY = pillar.y - 9;
  ctx.fillStyle = isSanctum ? PALETTE.marble : PALETTE.stoneHighlight;
  ctx.strokeStyle = ink;
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  for (let i = 0; i < 6; i++) {
    const a = (Math.PI / 3) * i - Math.PI / 6;
    const px = pillar.x + Math.cos(a) * rInner;
    const py = topY + Math.sin(a) * rInner;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Weathered crack etching on column cap
  ctx.strokeStyle = 'rgba(110, 96, 74, 0.5)';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(pillar.x - rInner * 0.55, topY - rInner * 0.2);
  ctx.lineTo(pillar.x - rInner * 0.25, topY - rInner * 0.05);
  ctx.lineTo(pillar.x - rInner * 0.32, topY + rInner * 0.2);
  ctx.stroke();

  // Trailing green ivy vines wrapped around stone edge
  ctx.strokeStyle = '#2B5B35';
  ctx.lineWidth = 3.2;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(pillar.x - rInner * 0.65, topY + rInner * 0.35);
  ctx.quadraticCurveTo(pillar.x - rInner * 0.15, topY + rInner * 0.95, pillar.x + rInner * 0.55, topY + rInner * 0.5);
  ctx.stroke();

  // Layered ivy leaf buds
  ctx.fillStyle = PALETTE.hedgeHighlight;
  ctx.beginPath();
  ctx.arc(pillar.x - rInner * 0.52, topY + rInner * 0.5, 3.6, 0, Math.PI * 2);
  ctx.arc(pillar.x - rInner * 0.05, topY + rInner * 0.72, 3.2, 0, Math.PI * 2);
  ctx.arc(pillar.x + rInner * 0.38, topY + rInner * 0.62, 3.5, 0, Math.PI * 2);
  ctx.fill();

  // Sculpted bronze-and-brass brazier bowl on top of the pillar
  ctx.fillStyle = '#523E2D';
  ctx.strokeStyle = ink;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.ellipse(pillar.x, topY + 1, 10.5, 6.6, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  ctx.strokeStyle = '#C8962E';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.ellipse(pillar.x, topY + 0.5, 9, 5.2, 0, 0, Math.PI * 2);
  ctx.stroke();

  // Glowing ember coals inside bowl
  ctx.fillStyle = '#C84B31';
  ctx.beginPath();
  ctx.ellipse(pillar.x, topY + 0.5, 6.8, 4, 0, 0, Math.PI * 2);
  ctx.fill();

  // Flickering warm torch/brazier flame tongues
  const flicker = reducedMotion ? 0 : Math.sin(time * 11 + pillar.x * 0.1) * 1.6;
  const sway = reducedMotion ? 0 : Math.cos(time * 8.5 + pillar.y * 0.08) * 1.4;
  const flameH = (isSanctum ? 14.5 : 12) + flicker;

  // Outer warm ember-orange flame
  ctx.fillStyle = isSanctum ? '#EA580C' : '#E07A22';
  ctx.beginPath();
  ctx.moveTo(pillar.x - 5.5, topY + 0.5);
  ctx.quadraticCurveTo(pillar.x - 4.5, topY - flameH * 0.55, pillar.x + sway, topY - flameH);
  ctx.quadraticCurveTo(pillar.x + 4.5, topY - flameH * 0.55, pillar.x + 5.5, topY + 0.5);
  ctx.closePath();
  ctx.fill();

  // Inner bright golden-cream flame core
  ctx.fillStyle = '#FEF08A';
  ctx.beginPath();
  ctx.moveTo(pillar.x - 2.8, topY);
  ctx.quadraticCurveTo(pillar.x - 2, topY - flameH * 0.42, pillar.x + sway * 0.6, topY - flameH * 0.66);
  ctx.quadraticCurveTo(pillar.x + 2, topY - flameH * 0.42, pillar.x + 2.8, topY);
  ctx.closePath();
  ctx.fill();

  ctx.restore();
}

function drawArchway(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  unlocked: boolean,
  label: string,
  time: number,
  reducedMotion: boolean
): void {
  const ink = '#1B1626';
  ctx.save();
  const glow = unlocked ? PALETTE.parchment : '#D4C8B4';
  const pulse = reducedMotion ? 1 : 0.93 + 0.07 * Math.sin(time * 3.8);

  // Soft cast shadow under stone archway
  ctx.fillStyle = 'rgba(26, 40, 22, 0.34)';
  ctx.beginPath();
  ctx.ellipse(x + 5, y + 38, 27, 11, 0, 0, Math.PI * 2);
  ctx.fill();

  // Soft radial light pool (radiant emerald-gold when open, subtle warm amber lock aura when locked)
  const auraGrad = ctx.createRadialGradient(x, y, 6, x, y, (unlocked ? 62 : 42) * pulse);
  if (unlocked) {
    auraGrad.addColorStop(0, 'rgba(255, 232, 148, 0.44)');
    auraGrad.addColorStop(0.5, 'rgba(46, 158, 107, 0.24)');
    auraGrad.addColorStop(1, 'rgba(46, 158, 107, 0)');
  } else {
    auraGrad.addColorStop(0, 'rgba(184, 59, 75, 0.2)');
    auraGrad.addColorStop(1, 'rgba(184, 59, 75, 0)');
  }
  ctx.fillStyle = auraGrad;
  ctx.beginPath();
  ctx.arc(x, y, (unlocked ? 62 : 42) * pulse, 0, Math.PI * 2);
  ctx.fill();

  // Stepped carved stone threshold plinth at base
  ctx.fillStyle = PALETTE.stoneDeep;
  ctx.strokeStyle = ink;
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.roundRect(x - 24, y + 29, 48, 11, 4);
  ctx.fill();
  ctx.stroke();

  // Carved sandstone arched gate frame with crisp dark-ink outline
  ctx.fillStyle = unlocked ? PALETTE.stoneWall : '#ABA08A';
  ctx.strokeStyle = ink;
  ctx.lineWidth = 2.6;
  ctx.beginPath();
  ctx.roundRect(x - 21, y - 40, 42, 74, [18, 18, 6, 6]);
  ctx.fill();
  ctx.stroke();

  // Sunlit stone bevel highlight on arch rim
  ctx.strokeStyle = unlocked ? PALETTE.stoneRim : '#CFC5B2';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.roundRect(x - 18, y - 37, 36, 68, [15, 15, 4, 4]);
  ctx.stroke();

  // Brass pillar trim bands on left & right jambs
  ctx.fillStyle = unlocked ? '#D99B26' : '#8A7B61';
  ctx.strokeStyle = ink;
  ctx.lineWidth = 1.4;
  ctx.fillRect(x - 21, y - 10, 7, 5);
  ctx.strokeRect(x - 21, y - 10, 7, 5);
  ctx.fillRect(x + 14, y - 10, 7, 5);
  ctx.strokeRect(x + 14, y - 10, 7, 5);

  // Portal opening interior
  ctx.beginPath();
  ctx.roundRect(x - 12, y - 27, 24, 57, [12, 12, 3, 3]);
  if (unlocked) {
    // Swirling cel-shaded emerald & gold open portal
    const portalGrad = ctx.createLinearGradient(x, y - 27, x, y + 30);
    portalGrad.addColorStop(0, '#1D7A56');
    portalGrad.addColorStop(0.5, '#2E9E6B');
    portalGrad.addColorStop(1, '#5CD69C');
    ctx.fillStyle = portalGrad;
    ctx.fill();
    ctx.strokeStyle = ink;
    ctx.lineWidth = 2;
    ctx.stroke();

    // Luminous inner shimmer band
    ctx.fillStyle = 'rgba(255, 248, 214, 0.72)';
    ctx.beginPath();
    ctx.roundRect(x - 5.5, y - 20, 11, 44, 6);
    ctx.fill();

    // Rising golden portal motes
    if (!reducedMotion) {
      ctx.fillStyle = '#FFFDF5';
      for (let i = 0; i < 4; i++) {
        const py = y + 22 - ((time * 26 + i * 12) % 44);
        const px = x + Math.sin(time * 4.2 + i * 1.9) * 5.5;
        ctx.beginPath();
        ctx.arc(px, py, 1.9, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  } else {
    // Locked Gate: deep shadowed archway + forged dark-iron portcullis bars + riveted brass seal
    ctx.fillStyle = '#312924';
    ctx.fill();
    ctx.strokeStyle = ink;
    ctx.lineWidth = 2;
    ctx.stroke();

    // Forged iron vertical & horizontal portcullis bars
    ctx.strokeStyle = '#6B5E54';
    ctx.lineWidth = 2.2;
    for (const bx of [x - 6, x, x + 6]) {
      ctx.beginPath();
      ctx.moveTo(bx, y - 25);
      ctx.lineTo(bx, y + 29);
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.moveTo(x - 11, y - 8);
    ctx.lineTo(x + 11, y - 8);
    ctx.moveTo(x - 11, y + 12);
    ctx.lineTo(x + 11, y + 12);
    ctx.stroke();

    // Center forged brass lock-seal medallion
    ctx.fillStyle = '#C8962E';
    ctx.strokeStyle = ink;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(x, y + 2, 7.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Glowing crimson lock rune core
    ctx.fillStyle = '#E05263';
    ctx.beginPath();
    ctx.arc(x, y + 2, 3.2, 0, Math.PI * 2);
    ctx.fill();
  }

  // Sculpted brass & antique-gold keystone crown at top of arch
  ctx.fillStyle = unlocked ? '#E6B94D' : '#8A7B61';
  ctx.strokeStyle = ink;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(x, y - 46);
  ctx.lineTo(x + 9.5, y - 36);
  ctx.lineTo(x, y - 26);
  ctx.lineTo(x - 9.5, y - 36);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Glowing engraved keystone gem
  ctx.fillStyle = unlocked ? '#FFF9DB' : '#B83B4B';
  ctx.beginPath();
  ctx.arc(x, y - 36, 3.2, 0, Math.PI * 2);
  ctx.fill();

  ctx.font = '800 12px Georgia, Inter, serif';
  ctx.textAlign = 'center';
  ctx.strokeStyle = ink;
  ctx.lineWidth = 3.8;
  ctx.strokeText(label, x, y + 54);
  ctx.fillStyle = glow;
  ctx.fillText(label, x, y + 54);
  ctx.restore();
}
