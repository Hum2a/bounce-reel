/**
 * Harmony: several colourful balls weave patterns inside a circle or polygon.
 * Wall hits play melody / thirds / sixths / bass from a single note stream;
 * ball–ball collisions add soft bass accents.
 */

import { NoteSequencer, midiToName, type Song } from '../notes';
import {
  STAGE_HEIGHT,
  STAGE_WIDTH,
  speedOf,
  type BallState,
} from '../physics';
import {
  drawBall,
  drawProgressBar,
  drawRing,
  drawRipples,
  drawTitle,
  drawTrail,
  fillBackground,
  hexWithAlpha,
  velocityFromImpactSpeed,
  type Ripple,
} from './draw';
import { createRng, type Rng } from './rng';
import type {
  SharedPhysics,
  SoundEvent,
  StyleFactory,
  StyleParam,
  StyleResetOpts,
  StyleScene,
  Theme,
} from './types';
import { FINISH_TAIL_SECONDS } from './types';

const PARAMS: StyleParam[] = [
  {
    key: 'ballCount',
    label: 'Ball count',
    type: 'range',
    min: 2,
    max: 6,
    step: 1,
    default: 4,
  },
  {
    key: 'container',
    label: 'Container',
    type: 'select',
    options: [
      { value: 'circle', label: 'Circle' },
      { value: 'hexagon', label: 'Hexagon' },
      { value: 'octagon', label: 'Octagon' },
    ],
    default: 'circle',
  },
  {
    key: 'ballCollisions',
    label: 'Ball–ball collisions',
    type: 'toggle',
    default: true,
  },
  {
    key: 'voiceMode',
    label: 'Voice mode',
    type: 'select',
    options: [
      { value: 'melody-harmony-bass', label: 'Melody / harmony / bass' },
      { value: 'all-melody', label: 'All melody' },
      { value: 'thirds', label: 'Stacked thirds' },
    ],
    default: 'melody-harmony-bass',
  },
  {
    key: 'trail',
    label: 'Trails',
    type: 'toggle',
    default: true,
  },
];

/** Distinct hues that read well against dark/light gradients at phone size. */
const PALETTE = [8, 38, 168, 210, 280, 320];

type ContainerShape = 'circle' | 'hexagon' | 'octagon';
type VoiceMode = 'melody-harmony-bass' | 'all-melody' | 'thirds';

interface HarmBall {
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  hue: number;
  cool: number;
  trail: Array<{ x: number; y: number; colour?: string }>;
}

interface Vertex {
  x: number;
  y: number;
}

function num(params: Record<string, unknown>, key: string, fallback: number): number {
  const v = params[key];
  return typeof v === 'number' && Number.isFinite(v) ? v : fallback;
}

function bool(params: Record<string, unknown>, key: string, fallback: boolean): boolean {
  const v = params[key];
  return typeof v === 'boolean' ? v : fallback;
}

function str(params: Record<string, unknown>, key: string, fallback: string): string {
  const v = params[key];
  return typeof v === 'string' ? v : fallback;
}

/** Convert HSL to `#rrggbb` for draw helpers that only parse hex. */
function hslToHex(h: number, s: number, l: number): string {
  const hue = ((h % 360) + 360) % 360;
  const sat = Math.min(100, Math.max(0, s)) / 100;
  const lit = Math.min(100, Math.max(0, l)) / 100;
  const a = sat * Math.min(lit, 1 - lit);
  const f = (n: number) => {
    const k = (n + hue / 30) % 12;
    const color = lit - a * Math.max(Math.min(k - 3, 9 - k, 1), -1);
    return Math.round(255 * color)
      .toString(16)
      .padStart(2, '0');
  };
  return `#${f(0)}${f(8)}${f(4)}`;
}

function polygonVertices(
  cx: number,
  cy: number,
  radius: number,
  sides: number,
  angle = -Math.PI / 2,
): Vertex[] {
  const verts: Vertex[] = [];
  for (let i = 0; i < sides; i++) {
    const a = angle + (i / sides) * Math.PI * 2;
    verts.push({
      x: cx + Math.cos(a) * radius,
      y: cy + Math.sin(a) * radius,
    });
  }
  return verts;
}

function closestOnSegment(
  px: number,
  py: number,
  ax: number,
  ay: number,
  bx: number,
  by: number,
): { x: number; y: number } {
  const abx = bx - ax;
  const aby = by - ay;
  const len2 = abx * abx + aby * aby;
  if (len2 === 0) return { x: ax, y: ay };
  let t = ((px - ax) * abx + (py - ay) * aby) / len2;
  t = Math.max(0, Math.min(1, t));
  return { x: ax + abx * t, y: ay + aby * t };
}

function outwardNormal(
  a: Vertex,
  b: Vertex,
  cx: number,
  cy: number,
): { nx: number; ny: number } {
  const ex = b.x - a.x;
  const ey = b.y - a.y;
  const len = Math.hypot(ex, ey) || 1;
  let nx = ey / len;
  let ny = -ex / len;
  const mx = (a.x + b.x) / 2;
  const my = (a.y + b.y) / 2;
  if (nx * (mx - cx) + ny * (my - cy) < 0) {
    nx = -nx;
    ny = -ny;
  }
  return { nx, ny };
}

class HarmonyScene implements StyleScene {
  readonly id = 'harmony';
  readonly title = 'Harmony';
  readonly description =
    'Colourful balls weave patterns — melody, thirds, sixths and bass from every bounce.';
  readonly params = PARAMS;

  private song: Song | null = null;
  private shared: SharedPhysics | null = null;
  private cx = STAGE_WIDTH / 2;
  private cy = STAGE_HEIGHT / 2 + 30;
  private containerRadius = 216;
  private container: ContainerShape = 'circle';
  private ballCollisions = true;
  private voiceMode: VoiceMode = 'melody-harmony-bass';
  private showTrails = true;
  private balls: HarmBall[] = [];
  private sequencer = new NoteSequencer([]);
  private ripples: Ripple[] = [];
  private simTime = 0;
  private finishAt: number | null = null;
  private lastNote = '';
  private lastMidi: number | null = null;
  private rng: Rng = createRng(1);
  private accentCooldown = 0;

  reset(opts: StyleResetOpts): void {
    this.song = opts.song;
    this.shared = opts.shared;
    this.rng = createRng(opts.seed);

    const count = Math.max(2, Math.min(6, Math.round(num(opts.params, 'ballCount', 4))));
    const containerRaw = str(opts.params, 'container', 'circle');
    this.container =
      containerRaw === 'hexagon' || containerRaw === 'octagon' ? containerRaw : 'circle';
    this.ballCollisions = bool(opts.params, 'ballCollisions', true);
    const voiceRaw = str(opts.params, 'voiceMode', 'melody-harmony-bass');
    this.voiceMode =
      voiceRaw === 'all-melody' || voiceRaw === 'thirds'
        ? voiceRaw
        : 'melody-harmony-bass';
    this.showTrails = bool(opts.params, 'trail', true);

    this.cx = STAGE_WIDTH / 2;
    this.cy = STAGE_HEIGHT / 2 + 30;
    this.containerRadius = opts.shared.circleRadius;

    const radius = Math.max(12, 22 - (count - 2) * 1.5);
    const speed = opts.shared.targetSpeed;
    this.balls = [];
    for (let i = 0; i < count; i++) {
      const ang = (i / count) * Math.PI * 2 + this.rng() * 0.35;
      const orbit = this.containerRadius * (0.28 + this.rng() * 0.22);
      const launch = ang + Math.PI * 0.5 + (this.rng() - 0.5) * 0.8;
      const sp = speed * (0.85 + this.rng() * 0.3);
      this.balls.push({
        x: this.cx + Math.cos(ang) * orbit,
        y: this.cy + Math.sin(ang) * orbit * 0.9,
        vx: Math.cos(launch) * sp,
        vy: Math.sin(launch) * sp * 0.55,
        radius,
        hue: PALETTE[i % PALETTE.length],
        cool: 0,
        trail: [],
      });
    }

    this.sequencer = new NoteSequencer(opts.song.notes);
    this.ripples = [];
    this.simTime = 0;
    this.finishAt = null;
    this.lastNote = '';
    this.lastMidi = null;
    this.accentCooldown = 0;
  }

  /** Hex so drawTrail/drawBall (hex-only parsers) stay colourful. */
  private colourFor(hue: number): string {
    return hslToHex(hue, 78, 58);
  }

  private sides(): number {
    if (this.container === 'hexagon') return 6;
    if (this.container === 'octagon') return 8;
    return 0;
  }

  private midiForBall(base: number, ballIndex: number): { midi: number; voice: number } {
    if (this.voiceMode === 'all-melody') {
      return { midi: base, voice: 0 };
    }
    if (this.voiceMode === 'thirds') {
      const offset = (ballIndex % 3) * 4;
      return { midi: base + offset, voice: ballIndex % 3 };
    }
    // melody-harmony-bass
    if (ballIndex === 0) return { midi: base, voice: 0 };
    if (ballIndex === 1) return { midi: base + 4, voice: 1 };
    if (ballIndex === 2) return { midi: base + 9, voice: 2 };
    return { midi: base - 12, voice: 3 };
  }

  private clampSpeed(ball: HarmBall): void {
    const shared = this.shared!;
    const current = speedOf(ball as BallState);
    if (current <= 0) return;
    const eased = current + (shared.targetSpeed - current) * 0.35;
    const clamped = Math.min(
      shared.targetSpeed * 1.5,
      Math.max(shared.targetSpeed * 0.45, eased),
    );
    ball.vx = (ball.vx / current) * clamped;
    ball.vy = (ball.vy / current) * clamped;
  }

  private emitWallNote(
    events: SoundEvent[],
    ballIndex: number,
    x: number,
    y: number,
    speed: number,
  ): void {
    const note = this.sequencer.next();
    if (note === null) {
      if (this.sequencer.finished && this.finishAt === null) {
        this.finishAt = this.simTime + FINISH_TAIL_SECONDS;
      }
      return;
    }
    this.lastMidi = note;
    const mapped = this.midiForBall(note, ballIndex);
    this.lastNote = midiToName(mapped.midi);
    const velocity = velocityFromImpactSpeed(speed);
    events.push({
      voice: mapped.voice,
      velocity,
      x,
      y,
      midi: mapped.midi,
    });
    if (this.sequencer.finished && this.finishAt === null) {
      this.finishAt = this.simTime + FINISH_TAIL_SECONDS;
    }
  }

  private emitBallAccent(
    events: SoundEvent[],
    x: number,
    y: number,
    speed: number,
  ): void {
    if (this.accentCooldown > 0) return;
    const peek = this.sequencer.peek() ?? this.lastMidi;
    if (peek === null) return;
    this.accentCooldown = 0.08;
    const velocity = velocityFromImpactSpeed(speed) * 0.45;
    events.push({
      voice: 3,
      velocity,
      x,
      y,
      midi: peek - 12,
    });
  }

  private resolveCircleWall(ball: HarmBall): {
    x: number;
    y: number;
    speed: number;
  } | null {
    const shared = this.shared!;
    const restitution = Math.min(1, Math.max(0, shared.bounciness));
    const dx = ball.x - this.cx;
    const dy = ball.y - this.cy;
    const dist = Math.hypot(dx, dy);
    const maxDist = this.containerRadius - ball.radius;
    if (dist <= maxDist || dist === 0) return null;

    const nx = dx / dist;
    const ny = dy / dist;
    ball.x = this.cx + nx * maxDist;
    ball.y = this.cy + ny * maxDist;
    const vn = ball.vx * nx + ball.vy * ny;
    if (vn <= 0) return null;

    ball.vx -= (1 + restitution) * vn * nx;
    ball.vy -= (1 + restitution) * vn * ny;
    this.clampSpeed(ball);
    return {
      x: this.cx + nx * this.containerRadius,
      y: this.cy + ny * this.containerRadius,
      speed: vn,
    };
  }

  private resolvePolygonWall(ball: HarmBall): {
    x: number;
    y: number;
    speed: number;
  } | null {
    const shared = this.shared!;
    const restitution = Math.min(1, Math.max(0, shared.bounciness));
    const verts = polygonVertices(this.cx, this.cy, this.containerRadius, this.sides());

    let bestPen = 0;
    let hitNx = 0;
    let hitNy = 0;
    let hitX = 0;
    let hitY = 0;

    for (let i = 0; i < verts.length; i++) {
      const a = verts[i];
      const b = verts[(i + 1) % verts.length];
      const closest = closestOnSegment(ball.x, ball.y, a.x, a.y, b.x, b.y);
      const dist = Math.hypot(ball.x - closest.x, ball.y - closest.y);
      const { nx, ny } = outwardNormal(a, b, this.cx, this.cy);
      const signed =
        (ball.x - closest.x) * nx + (ball.y - closest.y) * ny;
      const penetration = ball.radius + signed;
      if (penetration <= 0) continue;
      if (dist > ball.radius + 2 && signed <= 0) continue;
      if (penetration > bestPen) {
        bestPen = penetration;
        hitNx = nx;
        hitNy = ny;
        hitX = closest.x;
        hitY = closest.y;
      }
    }

    if (bestPen <= 0) return null;

    ball.x -= hitNx * (bestPen + 0.5);
    ball.y -= hitNy * (bestPen + 0.5);
    const vn = ball.vx * hitNx + ball.vy * hitNy;
    if (vn <= 0) return null;

    ball.vx -= (1 + restitution) * vn * hitNx;
    ball.vy -= (1 + restitution) * vn * hitNy;
    this.clampSpeed(ball);
    return { x: hitX, y: hitY, speed: vn };
  }

  private resolveBallBall(): Array<{
    ax: number;
    ay: number;
    speed: number;
  }> {
    const hits: Array<{ ax: number; ay: number; speed: number }> = [];
    for (let i = 0; i < this.balls.length; i++) {
      for (let j = i + 1; j < this.balls.length; j++) {
        const a = this.balls[i];
        const b = this.balls[j];
        if (a.cool > 0 || b.cool > 0) continue;
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const dist = Math.hypot(dx, dy);
        const minDist = a.radius + b.radius;
        if (dist === 0 || dist >= minDist) continue;

        const nx = dx / dist;
        const ny = dy / dist;
        const overlap = minDist - dist;
        a.x -= nx * overlap * 0.5;
        a.y -= ny * overlap * 0.5;
        b.x += nx * overlap * 0.5;
        b.y += ny * overlap * 0.5;

        const dvx = a.vx - b.vx;
        const dvy = a.vy - b.vy;
        const vn = dvx * nx + dvy * ny;
        if (vn <= 0) continue;
        a.vx -= vn * nx;
        a.vy -= vn * ny;
        b.vx += vn * nx;
        b.vy += vn * ny;
        a.cool = 3;
        b.cool = 3;
        hits.push({
          ax: (a.x + b.x) / 2,
          ay: (a.y + b.y) / 2,
          speed: vn,
        });
      }
    }
    return hits;
  }

  step(dt: number): SoundEvent[] {
    if (!this.shared || !this.song) return [];
    if (this.finishAt !== null && this.simTime >= this.finishAt) return [];

    this.simTime += dt;
    if (this.accentCooldown > 0) this.accentCooldown -= dt;

    const events: SoundEvent[] = [];
    const shared = this.shared;
    const g = shared.gravity;
    const maxTrail = shared.trailLength;

    for (let i = 0; i < this.balls.length; i++) {
      const ball = this.balls[i];
      if (ball.cool > 0) ball.cool--;
      ball.vy += g * dt;
      ball.x += ball.vx * dt;
      ball.y += ball.vy * dt;

      const hit =
        this.container === 'circle'
          ? this.resolveCircleWall(ball)
          : this.resolvePolygonWall(ball);

      if (hit) {
        const velocity = velocityFromImpactSpeed(hit.speed);
        if (shared.flash) {
          this.ripples.push({
            x: hit.x,
            y: hit.y,
            born: this.simTime,
            strength: velocity,
          });
        }
        this.emitWallNote(events, i, hit.x, hit.y, hit.speed);
      }

      if (this.showTrails) {
        ball.trail.push({
          x: ball.x,
          y: ball.y,
          colour: this.colourFor(ball.hue),
        });
        while (ball.trail.length > maxTrail) ball.trail.shift();
      }
    }

    if (this.ballCollisions) {
      const ballHits = this.resolveBallBall();
      for (const hit of ballHits) {
        if (shared.flash) {
          this.ripples.push({
            x: hit.ax,
            y: hit.ay,
            born: this.simTime,
            strength: velocityFromImpactSpeed(hit.speed) * 0.6,
          });
        }
        this.emitBallAccent(events, hit.ax, hit.ay, hit.speed);
      }
    }

    return events;
  }

  draw(ctx: CanvasRenderingContext2D, simTime: number, theme: Theme): void {
    const song = this.song;
    fillBackground(ctx, theme);
    if (song) {
      drawTitle(ctx, theme, song.title, `Harmony · ${this.balls.length} voices`);
    }

    if (this.container === 'circle') {
      drawRing(
        ctx,
        { cx: this.cx, cy: this.cy, radius: this.containerRadius },
        theme,
      );
    } else {
      const verts = polygonVertices(
        this.cx,
        this.cy,
        this.containerRadius,
        this.sides(),
      );
      ctx.beginPath();
      ctx.moveTo(verts[0].x, verts[0].y);
      for (let i = 1; i < verts.length; i++) {
        ctx.lineTo(verts[i].x, verts[i].y);
      }
      ctx.closePath();
      ctx.strokeStyle = theme.ringGlow;
      ctx.lineWidth = 14;
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(verts[0].x, verts[0].y);
      for (let i = 1; i < verts.length; i++) {
        ctx.lineTo(verts[i].x, verts[i].y);
      }
      ctx.closePath();
      ctx.strokeStyle = theme.ring;
      ctx.lineWidth = 5;
      ctx.stroke();
    }

    this.ripples = drawRipples(ctx, this.ripples, simTime, theme);

    for (const ball of this.balls) {
      const colour = this.colourFor(ball.hue);
      if (this.showTrails && this.shared?.trail !== false) {
        drawTrail(ctx, ball.trail, colour, ball.radius);
      }
      drawBall(
        ctx,
        {
          x: ball.x,
          y: ball.y,
          vx: ball.vx,
          vy: ball.vy,
          radius: ball.radius,
        },
        colour,
      );
    }

    // Soft aura behind the arena for depth on tall phone frames.
    ctx.beginPath();
    ctx.arc(this.cx, this.cy, this.containerRadius * 0.15, 0, Math.PI * 2);
    ctx.fillStyle = hexWithAlpha(theme.ripple, 0.06);
    ctx.fill();

    drawProgressBar(ctx, theme, this.progress().fraction);
  }

  isFinished(): boolean {
    return this.finishAt !== null && this.simTime >= this.finishAt;
  }

  progress(): { label: string; fraction: number } {
    const total = this.sequencer.total;
    const played = this.sequencer.played;
    return {
      label: `Note ${played} of ${total}`,
      fraction: total === 0 ? 0 : played / total,
    };
  }

  hookText(): string | null {
    return 'Weaving chords';
  }

  lastNoteName(): string {
    return this.lastNote;
  }

  getBallCount(): number {
    return this.balls.length;
  }

  getSimTime(): number {
    return this.simTime;
  }
}

export const harmonyStyle: StyleFactory = {
  id: 'harmony',
  title: 'Harmony',
  description:
    'Colourful balls weave patterns — melody, thirds, sixths and bass from every bounce.',
  params: PARAMS,
  create: () => new HarmonyScene(),
};

export type { HarmonyScene };
