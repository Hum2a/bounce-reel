/**
 * Original procedural endless-runner background.
 *
 * Ported from the offline sample renderer: a three-lane track rushing
 * toward the camera, generic trains, coin arcs, barriers, a sunset city
 * and a little cap-wearing runner, all drawn with canvas primitives.
 * No third-party game assets, characters or names.
 *
 * Deterministic: layout comes from the scene seed and motion only from
 * sim time, so preview and the frame-stepped export render identically.
 * Drawn in logical 540x960 stage coordinates, behind a transparent
 * colour layer (see drawRunnerTint).
 */

import { STAGE_HEIGHT, STAGE_WIDTH } from '../physics';
import { createRng } from './rng';

export interface RunnerBackgroundOptions {
  seed: number;
  /** Motion multiplier; 1 matches the approved sample. */
  speed?: number;
}

const W = STAGE_WIDTH;
const H = STAGE_HEIGHT;
const HORIZON = 452;

type Rgb = [number, number, number];

function lerp(a: Rgb, b: Rgb, k: number): Rgb {
  return [
    Math.round(a[0] + (b[0] - a[0]) * k),
    Math.round(a[1] + (b[1] - a[1]) * k),
    Math.round(a[2] + (b[2] - a[2]) * k),
  ];
}

function rgba(c: Rgb, a = 1): string {
  return `rgba(${c[0]},${c[1]},${c[2]},${a})`;
}

const depthY = (k: number) => HORIZON + (H - HORIZON) * Math.pow(k, 1.75);
const trackHalf = (k: number) => 34 + 330 * Math.pow(k, 1.75);
const frac = (n: number) => n - Math.floor(n);

interface Building {
  side: number;
  offset: number;
  width: number;
  height: number;
  colour: number;
  windowSeed: number;
}

const BUILDING_COLOURS: Rgb[] = [
  [52, 44, 92],
  [66, 48, 104],
  [44, 58, 102],
  [84, 52, 96],
  [58, 66, 112],
];

function layout(seed: number) {
  const rng = createRng(seed * 7919 + 20261226);
  const buildings: Building[] = [];
  for (const side of [-1, 1]) {
    for (let i = 0; i < 14; i++) {
      buildings.push({
        side,
        offset: i / 14 + rng() * 0.02,
        width: 0.7 + rng() * 0.55,
        height: 0.55 + rng() * 0.8,
        colour: Math.floor(rng() * BUILDING_COLOURS.length),
        windowSeed: Math.floor(rng() * 1_000_000),
      });
    }
  }
  const clouds = Array.from({ length: 9 }, () => ({
    x: rng() * W,
    y: 36 + rng() * 264,
    scale: 0.6 + rng() * 0.9,
    speed: 4 + rng() * 7,
  }));
  const stars = Array.from({ length: 70 }, () => ({
    x: rng() * W,
    y: rng() * 300,
    r: 0.7 + rng() * 1.2,
  }));
  return { buildings, clouds, stars };
}

function poly(ctx: CanvasRenderingContext2D, pts: Array<[number, number]>, fill: string) {
  ctx.beginPath();
  pts.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)));
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
}

function rect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  fill: string,
) {
  ctx.fillStyle = fill;
  ctx.fillRect(x, y, w, h);
}

function ellipse(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  fill: string,
) {
  ctx.beginPath();
  ctx.ellipse(cx, cy, Math.max(0.1, rx), Math.max(0.1, ry), 0, 0, Math.PI * 2);
  ctx.fillStyle = fill;
  ctx.fill();
}

function line(
  ctx: CanvasRenderingContext2D,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  stroke: string,
  width: number,
) {
  ctx.beginPath();
  ctx.moveTo(x0, y0);
  ctx.lineTo(x1, y1);
  ctx.strokeStyle = stroke;
  ctx.lineWidth = Math.max(0.5, width);
  ctx.lineCap = 'round';
  ctx.stroke();
}

function roundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
  fill: string,
) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
}

function drawTrain(
  ctx: CanvasRenderingContext2D,
  lane: number,
  k: number,
  body: Rgb,
  stripe: Rgb,
) {
  if (k <= 0.02 || k > 1.25) return;
  const near = Math.min(k, 1);
  const yBottom = depthY(near) + Math.max(0, k - 1) * 620;
  const scale = 0.1 + 1.55 * Math.pow(k, 2.1);
  const cx = W / 2 + lane * trackHalf(near) * 0.66 * (0.55 + 0.45 * k);
  const w = 118 * scale;
  const h = 150 * scale;
  const x0 = cx - w / 2;
  const x1 = cx + w / 2;
  const y1 = yBottom;
  const y0 = yBottom - h;
  const side = 26 * scale * (lane < 0 ? 1 : -1);
  const innerX = lane < 0 ? x1 : x0;
  poly(
    ctx,
    [
      [innerX, y0 + 8 * scale],
      [innerX + side, y0 - 14 * scale],
      [innerX + side, y1 - 26 * scale],
      [innerX, y1],
    ],
    rgba(lerp(body, [0, 0, 0], 0.28)),
  );
  poly(
    ctx,
    [
      [x0, y0 + 8 * scale],
      [x0 + side, y0 - 14 * scale],
      [x1 + side, y0 - 14 * scale],
      [x1, y0 + 8 * scale],
    ],
    rgba(lerp(body, [255, 255, 255], 0.22)),
  );
  roundRect(ctx, x0, y0, w, h, 10 * scale, rgba(body));
  rect(ctx, x0, y0 + h * 0.6, w, h * 0.1, rgba(stripe));
  roundRect(ctx, x0 + w * 0.12, y0 + h * 0.1, w * 0.76, h * 0.24, 6 * scale, 'rgb(24,34,58)');
  for (const sgn of [-1, 1]) {
    const wx = cx + sgn * w * 0.27;
    roundRect(ctx, wx - w * 0.13, y0 + h * 0.4, w * 0.26, h * 0.14, 4 * scale, 'rgb(38,54,84)');
    const hx = cx + sgn * w * 0.3;
    const hy = y0 + h * 0.82;
    const r = (4 + 7 * k) * scale;
    ellipse(ctx, hx, hy, r * 2.1, r * 2.1, 'rgba(255,226,150,0.27)');
    ellipse(ctx, hx, hy, r, r, 'rgb(255,240,190)');
  }
  rect(ctx, x0 + w * 0.06, y1 - 10 * scale, w * 0.88, 10 * scale, 'rgb(30,30,40)');
}

export function drawRunnerBackground(
  ctx: CanvasRenderingContext2D,
  simTime: number,
  options: RunnerBackgroundOptions,
): void {
  const speed = options.speed ?? 1;
  const now = simTime * speed;
  const { buildings, clouds, stars } = layout(options.seed);

  // Sunset sky.
  const sky = ctx.createLinearGradient(0, 0, 0, H);
  sky.addColorStop(0, 'rgb(38,32,86)');
  sky.addColorStop(0.28, 'rgb(112,55,130)');
  sky.addColorStop(0.45, 'rgb(238,116,92)');
  sky.addColorStop(0.52, 'rgb(250,178,106)');
  sky.addColorStop(1, 'rgb(250,178,106)');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, W, H);

  stars.forEach((star, i) => {
    const alpha = Math.max(0.08, (90 + 80 * Math.sin(now * 2 + i)) / 255);
    ellipse(ctx, star.x, star.y, star.r, star.r, `rgba(255,255,255,${alpha})`);
  });
  ellipse(ctx, W / 2, HORIZON, 118, 118, 'rgba(255,190,110,0.24)');
  ellipse(ctx, W / 2, HORIZON, 74, 74, 'rgb(255,214,140)');

  for (const cloud of clouds) {
    const cx = frac((cloud.x + now * cloud.speed) / (W + 220)) * (W + 220) - 110;
    for (const [ox, oy, rr] of [
      [-34, 4, 22],
      [0, -6, 30],
      [36, 5, 24],
    ] as const) {
      ellipse(
        ctx,
        cx + ox * cloud.scale,
        cloud.y + oy * cloud.scale,
        rr * cloud.scale,
        rr * 0.55 * cloud.scale,
        'rgba(255,214,196,0.65)',
      );
    }
  }

  // Distant skyline (fixed silhouette).
  const skylineRng = createRng(7);
  for (let x = -10; x < W + 10; ) {
    const bw = 22 + skylineRng() * 26;
    const bh = 36 + skylineRng() * 84;
    rect(ctx, x, HORIZON - bh, bw, bh, 'rgba(74,52,104,0.78)');
    x += bw + 3;
  }

  // Ground and grass verges.
  rect(ctx, 0, HORIZON, W, H - HORIZON, 'rgb(46,52,66)');
  poly(
    ctx,
    [
      [0, HORIZON],
      [W / 2 - trackHalf(0), HORIZON],
      [W / 2 - trackHalf(1), H],
      [0, H],
    ],
    'rgb(56,84,70)',
  );
  poly(
    ctx,
    [
      [W, HORIZON],
      [W / 2 + trackHalf(0), HORIZON],
      [W / 2 + trackHalf(1), H],
      [W, H],
    ],
    'rgb(56,84,70)',
  );

  // Platform blocks rushing past.
  for (const side of [-1, 1]) {
    for (let i = 0; i < 16; i++) {
      const k = frac(i / 16 + now * 0.55);
      const y = depthY(k);
      const x = W / 2 + side * (trackHalf(k) + 14 + 90 * k);
      const w = 10 + 54 * k;
      const h = 8 + 64 * k;
      rect(ctx, Math.min(x, x + side * w), y - h, w, h, i % 2 ? 'rgb(78,84,100)' : 'rgb(96,102,118)');
      rect(ctx, Math.min(x, x + side * w), y - h, w, Math.max(2, 7 * k), 'rgb(240,196,84)');
    }
  }

  // City buildings with lit windows, parallax on both sides.
  for (const building of buildings) {
    const k = frac(building.offset + now * 0.16);
    if (k < 0.04) continue;
    const yBottom = depthY(k);
    const scale = Math.pow(k, 1.6);
    const edge = W / 2 + building.side * (trackHalf(k) + 70 + 190 * k);
    const w = (46 + 120 * scale) * building.width;
    const h = (70 + 330 * scale) * building.height;
    const x0 = building.side > 0 ? edge : edge - w;
    const y0 = yBottom - h;
    const colour = BUILDING_COLOURS[building.colour];
    rect(ctx, x0, y0, w, h, rgba(colour));
    rect(ctx, x0, y0, w, Math.max(2, 6 * scale), rgba(lerp(colour, [255, 255, 255], 0.18)));
    if (k > 0.18) {
      const windowRng = createRng(building.windowSeed);
      const cols = Math.max(2, Math.floor(w / 26));
      const rows = Math.max(3, Math.floor(h / 34));
      for (let row = 0; row < rows; row++) {
        for (let col = 0; col < cols; col++) {
          if (windowRng() < 0.42) {
            rect(
              ctx,
              x0 + 6 + (col * (w - 12)) / cols,
              y0 + 10 + (row * (h - 18)) / rows,
              Math.max(2, 7 * scale),
              Math.max(2, 9 * scale),
              'rgba(255,214,140,0.84)',
            );
          }
        }
      }
    }
  }

  // Track bed, sleepers and rails.
  poly(
    ctx,
    [
      [W / 2 - trackHalf(0), HORIZON],
      [W / 2 + trackHalf(0), HORIZON],
      [W / 2 + trackHalf(1), H],
      [W / 2 - trackHalf(1), H],
    ],
    'rgb(64,60,72)',
  );
  for (let i = 0; i < 30; i++) {
    const k = frac(i / 30 + now * 0.85);
    const y = depthY(k);
    const thickness = 1.5 + 13 * k * k;
    rect(ctx, W / 2 - trackHalf(k), y - thickness, trackHalf(k) * 2, thickness, i % 2 ? 'rgb(80,62,50)' : 'rgb(92,72,58)');
  }
  for (const laneFrac of [-1, -1 / 3, 1 / 3, 1]) {
    line(ctx, W / 2 + laneFrac * trackHalf(0), HORIZON, W / 2 + laneFrac * trackHalf(1), H, 'rgb(196,204,218)', 2.2);
    line(ctx, W / 2 + laneFrac * trackHalf(0), HORIZON, W / 2 + laneFrac * trackHalf(1), H, 'rgb(120,128,146)', 1);
  }

  // Coin arcs.
  for (const [lane, phase] of [
    [-1, 0.1],
    [0, 0.45],
    [1, 0.75],
    [0, 0.9],
    [-1, 0.62],
  ] as const) {
    for (let j = 0; j < 6; j++) {
      const k = frac(phase + j * 0.028 + now * 0.85);
      if (k < 0.05) continue;
      const y = depthY(k) - (26 + 86 * k) - Math.sin((j / 5) * Math.PI) * (10 + 30 * k);
      const cx = W / 2 + lane * trackHalf(k) * 0.66;
      const r = 2.5 + 13 * k;
      const squash = 0.35 + 0.65 * Math.abs(Math.sin(now * 6 + j));
      ellipse(ctx, cx, y, r * squash, r, 'rgb(255,205,64)');
      ellipse(ctx, cx, y, r * squash * 0.55, r * 0.55, 'rgb(255,232,150)');
    }
  }

  // Barriers and ramps.
  for (const [lane, phase, kind] of [
    [0, 0.22, 'barrier'],
    [-1, 0.55, 'ramp'],
    [1, 0.38, 'barrier'],
    [0, 0.8, 'ramp'],
  ] as const) {
    const k = frac(phase + now * 0.85);
    if (k < 0.06 || k > 0.99) continue;
    const yBottom = depthY(k);
    const cx = W / 2 + lane * trackHalf(k) * 0.66;
    const w = 16 + 120 * k;
    const h = 10 + 74 * k;
    if (kind === 'barrier') {
      for (let s = 0; s < 4; s++) {
        rect(ctx, cx - w / 2 + (s * w) / 4, yBottom - h, w / 4, h * 0.28, s % 2 ? 'rgb(245,245,245)' : 'rgb(238,84,70)');
      }
      for (const sgn of [-1, 1]) {
        rect(ctx, cx + sgn * w * 0.42 - 3 * k, yBottom - h * 0.72, 6 * k, h * 0.72, 'rgb(70,70,84)');
      }
    } else {
      poly(
        ctx,
        [
          [cx - w / 2, yBottom],
          [cx + w / 2, yBottom],
          [cx + w / 2, yBottom - h * 0.8],
          [cx - w / 2, yBottom - h * 0.25],
        ],
        'rgb(240,164,60)',
      );
      line(ctx, cx - w / 2, yBottom - h * 0.25, cx + w / 2, yBottom - h * 0.8, 'rgb(255,220,150)', Math.max(1, 4 * k));
    }
  }

  // Generic trains passing on the side lanes.
  drawTrain(ctx, -1, frac(now * 0.14 + 0.15) * 1.3, [38, 132, 196], [255, 196, 64]);
  drawTrain(ctx, 1, frac(now * 0.14 + 0.78) * 1.3, [214, 84, 92], [255, 240, 210]);
  drawTrain(ctx, -1, frac(now * 0.14 + 1.02) * 1.3, [64, 176, 140], [255, 255, 255]);

  // Original little runner: lane-switching and bobbing at the bottom.
  const rx = W / 2 + Math.sin(now * 0.9) * 118;
  const ry = 872 - Math.abs(Math.sin(now * 9)) * 10;
  const swing = Math.sin(now * 9) * 20;
  ellipse(ctx, rx, 927, 34, 9, 'rgba(0,0,0,0.35)');
  line(ctx, rx - 6, ry + 34, rx - 12 + swing, ry + 62, 'rgb(32,36,58)', 11);
  line(ctx, rx + 6, ry + 34, rx + 12 - swing, ry + 62, 'rgb(32,36,58)', 11);
  line(ctx, rx - 14, ry - 2, rx - 30 - swing * 0.7, ry + 24, 'rgb(244,164,92)', 9);
  line(ctx, rx + 14, ry - 2, rx + 30 + swing * 0.7, ry + 24, 'rgb(244,164,92)', 9);
  roundRect(ctx, rx - 19, ry - 26, 38, 64, 14, 'rgb(238,92,84)');
  rect(ctx, rx - 19, ry + 8, 38, 10, 'rgb(255,240,210)');
  ellipse(ctx, rx, ry - 42, 16, 16, 'rgb(244,190,140)');
  poly(
    ctx,
    [
      [rx - 17, ry - 50],
      [rx + 17, ry - 50],
      [rx + 30, ry - 40],
      [rx - 17, ry - 40],
    ],
    'rgb(38,132,196)',
  );
  ellipse(ctx, rx, ry - 55, 17, 11, 'rgb(38,132,196)');

  // Speed lines at the edges.
  for (let i = 0; i < 10; i++) {
    const k = frac(i / 10 + now * 1.7);
    const y = 120 + k * 760;
    for (const side of [-1, 1]) {
      const x = W / 2 + side * (196 + 64 * k);
      line(ctx, x, y, x + side * 8, y + 34 + 70 * k, `rgba(255,255,255,${0.27 * k})`, 2);
    }
  }
}

/**
 * Transparent colour layer over the runner world: teal at the top to
 * deep purple at the bottom, stronger toward the edges, so the ball
 * and ring stay readable while the background shows through.
 * `opacity` 0..1 scales the whole layer (sample used ~0.16-0.47).
 */
export function drawRunnerTint(ctx: CanvasRenderingContext2D, opacity = 1): void {
  const gradient = ctx.createLinearGradient(0, 0, 0, H);
  gradient.addColorStop(0, `rgba(8,70,84,${0.16 * opacity})`);
  gradient.addColorStop(1, `rgba(24,14,62,${0.29 * opacity})`);
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, W, H);

  const edge = ctx.createLinearGradient(0, 0, W, 0);
  edge.addColorStop(0, `rgba(24,14,62,${0.18 * opacity})`);
  edge.addColorStop(0.5, 'rgba(24,14,62,0)');
  edge.addColorStop(1, `rgba(24,14,62,${0.18 * opacity})`);
  ctx.fillStyle = edge;
  ctx.fillRect(0, 0, W, H);
}
