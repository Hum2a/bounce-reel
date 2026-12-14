/**
 * Spinning polygon: ball inside a rotating regular N-gon.
 * Hypnotic geometry — rotating walls make trajectories unpredictable.
 */

import { NoteSequencer, midiToName, type Song } from '../notes';
import { STAGE_HEIGHT, STAGE_WIDTH, speedOf, type BallState } from '../physics';
import {
  drawBall,
  drawProgressBar,
  drawRipples,
  drawTitle,
  drawTrail,
  fillBackground,
  hexWithAlpha,
  hsl,
  velocityFromImpactSpeed,
  type Ripple,
} from './draw';
import { createRng } from './rng';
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
    key: 'sides',
    label: 'Sides',
    type: 'range',
    min: 3,
    max: 12,
    step: 1,
    default: 6,
  },
  {
    key: 'rotationSpeed',
    label: 'Rotation (rad/s)',
    type: 'range',
    min: 0.15,
    max: 2.2,
    step: 0.05,
    default: 0.75,
  },
  {
    key: 'useGravity',
    label: 'Gravity',
    type: 'toggle',
    default: true,
  },
  {
    key: 'addSideEvery',
    label: 'Add side every N bounces (0=off)',
    type: 'range',
    min: 0,
    max: 24,
    step: 1,
    default: 0,
  },
  {
    key: 'edgeHues',
    label: 'Hue per edge',
    type: 'toggle',
    default: true,
  },
];

function num(params: Record<string, unknown>, key: string, fallback: number): number {
  const v = params[key];
  return typeof v === 'number' && Number.isFinite(v) ? v : fallback;
}

function bool(params: Record<string, unknown>, key: string, fallback: boolean): boolean {
  const v = params[key];
  return typeof v === 'boolean' ? v : fallback;
}

interface Vertex {
  x: number;
  y: number;
}

interface EdgeFlash {
  edge: number;
  born: number;
  strength: number;
}

function polygonVertices(
  cx: number,
  cy: number,
  radius: number,
  sides: number,
  angle: number,
): Vertex[] {
  const verts: Vertex[] = [];
  for (let i = 0; i < sides; i++) {
    const a = angle + (i / sides) * Math.PI * 2 - Math.PI / 2;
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
): { x: number; y: number; t: number } {
  const abx = bx - ax;
  const aby = by - ay;
  const len2 = abx * abx + aby * aby;
  if (len2 === 0) return { x: ax, y: ay, t: 0 };
  let t = ((px - ax) * abx + (py - ay) * aby) / len2;
  t = Math.max(0, Math.min(1, t));
  return { x: ax + abx * t, y: ay + aby * t, t };
}

class SpinningPolygonScene implements StyleScene {
  readonly id = 'spinning-polygon';
  readonly title = 'Spinning Polygon';
  readonly description =
    'Ball inside a rotating polygon — hypnotic edges, irregular rhythm.';
  readonly params = PARAMS;

  private song: Song | null = null;
  private shared: SharedPhysics | null = null;
  private ball: BallState = {
    x: STAGE_WIDTH / 2,
    y: STAGE_HEIGHT / 2,
    vx: 0,
    vy: 0,
    radius: 20,
  };
  private cx = STAGE_WIDTH / 2;
  private cy = STAGE_HEIGHT / 2 + 30;
  private polyRadius = 210;
  private sides = 6;
  private angle = 0;
  private rotationSpeed = 0.75;
  private useGravity = true;
  private addSideEvery = 0;
  private edgeHues = true;
  private sequencer = new NoteSequencer([]);
  private ripples: Ripple[] = [];
  private edgeFlashes: EdgeFlash[] = [];
  private trail: Array<{ x: number; y: number }> = [];
  private simTime = 0;
  private finishAt: number | null = null;
  private lastNote = '';
  private impacts = 0;

  reset(opts: StyleResetOpts): void {
    this.song = opts.song;
    this.shared = opts.shared;
    const rng = createRng(opts.seed);
    this.sides = Math.max(3, Math.min(12, Math.round(num(opts.params, 'sides', 6))));
    this.rotationSpeed = num(opts.params, 'rotationSpeed', 0.75);
    this.useGravity = bool(opts.params, 'useGravity', true);
    this.addSideEvery = Math.round(num(opts.params, 'addSideEvery', 0));
    this.edgeHues = bool(opts.params, 'edgeHues', true);
    this.angle = rng() * Math.PI * 2;
    this.cx = STAGE_WIDTH / 2;
    this.cy = STAGE_HEIGHT / 2 + 30;
    this.polyRadius = opts.shared.circleRadius * 0.98;

    const speed = opts.shared.targetSpeed;
    const launch = 0.55 + rng() * 0.4;
    this.ball = {
      x: this.cx - this.polyRadius * 0.2,
      y: this.cy - this.polyRadius * 0.15,
      vx: Math.cos(launch) * speed,
      vy: Math.sin(launch) * speed * 0.4,
      radius: 20,
    };

    this.sequencer = new NoteSequencer(opts.song.notes);
    this.ripples = [];
    this.edgeFlashes = [];
    this.trail = [];
    this.simTime = 0;
    this.finishAt = null;
    this.lastNote = '';
    this.impacts = 0;
  }

  private verts(): Vertex[] {
    return polygonVertices(this.cx, this.cy, this.polyRadius, this.sides, this.angle);
  }

  /** Outward unit normal for edge a→b (away from polygon centre). */
  private outwardNormal(a: Vertex, b: Vertex): { nx: number; ny: number } {
    const ex = b.x - a.x;
    const ey = b.y - a.y;
    const len = Math.hypot(ex, ey) || 1;
    let nx = ey / len;
    let ny = -ex / len;
    const mx = (a.x + b.x) / 2;
    const my = (a.y + b.y) / 2;
    if (nx * (mx - this.cx) + ny * (my - this.cy) < 0) {
      nx = -nx;
      ny = -ny;
    }
    return { nx, ny };
  }

  private wallVelocityAt(x: number, y: number): { vx: number; vy: number } {
    const rx = x - this.cx;
    const ry = y - this.cy;
    const w = this.rotationSpeed;
    return { vx: -w * ry, vy: w * rx };
  }

  step(dt: number): SoundEvent[] {
    if (!this.shared || !this.song) return [];
    if (this.finishAt !== null && this.simTime >= this.finishAt) return [];

    this.simTime += dt;
    const events: SoundEvent[] = [];
    const shared = this.shared;
    const restitution = Math.min(1, Math.max(0, shared.bounciness));

    this.angle += this.rotationSpeed * dt;

    if (this.useGravity) {
      this.ball.vy += shared.gravity * dt;
    }
    this.ball.x += this.ball.vx * dt;
    this.ball.y += this.ball.vy * dt;

    const verts = this.verts();
    let bestPen = 0;
    let hitNx = 0;
    let hitNy = 0;
    let hitX = 0;
    let hitY = 0;
    let hitEdge = 0;
    let hitWallVx = 0;
    let hitWallVy = 0;

    for (let i = 0; i < verts.length; i++) {
      const a = verts[i];
      const b = verts[(i + 1) % verts.length];
      const closest = closestOnSegment(this.ball.x, this.ball.y, a.x, a.y, b.x, b.y);
      const dx = this.ball.x - closest.x;
      const dy = this.ball.y - closest.y;
      const dist = Math.hypot(dx, dy);
      if (dist >= this.ball.radius || dist === 0) continue;

      // Edge interior: outward edge normal. Endpoints (corners): normal from
      // ball toward the vertex (true contact normal) so correction can't leave
      // the ball outside near corners. Outward = toward exterior / into wall.
      const atEndpoint = closest.t <= 1e-6 || closest.t >= 1 - 1e-6;
      let nx: number;
      let ny: number;
      if (atEndpoint) {
        nx = -dx / dist;
        ny = -dy / dist;
      } else {
        ({ nx, ny } = this.outwardNormal(a, b));
      }

      const penetration = this.ball.radius - dist;
      if (penetration <= 0) continue;

      if (penetration > bestPen) {
        bestPen = penetration;
        hitNx = nx;
        hitNy = ny;
        hitX = closest.x;
        hitY = closest.y;
        hitEdge = i;
        const wv = this.wallVelocityAt(closest.x, closest.y);
        hitWallVx = wv.vx;
        hitWallVy = wv.vy;
      }
    }

    if (bestPen > 0) {
      const relVx = this.ball.vx - hitWallVx;
      const relVy = this.ball.vy - hitWallVy;
      const vn = relVx * hitNx + relVy * hitNy;

      // Push back inside along contact normal (outward from wall).
      this.ball.x -= hitNx * (bestPen + 0.5);
      this.ball.y -= hitNy * (bestPen + 0.5);

      if (vn > 0) {
        this.ball.vx -= (1 + restitution) * vn * hitNx;
        this.ball.vy -= (1 + restitution) * vn * hitNy;
        // Tangential kick from rotating wall.
        this.ball.vx += hitWallVx * 0.4;
        this.ball.vy += hitWallVy * 0.4;

        const current = speedOf(this.ball);
        if (current > 0) {
          const eased = current + (shared.targetSpeed - current) * 0.4;
          const clamped = Math.min(
            shared.targetSpeed * 1.55,
            Math.max(shared.targetSpeed * 0.5, eased),
          );
          this.ball.vx = (this.ball.vx / current) * clamped;
          this.ball.vy = (this.ball.vy / current) * clamped;
        }

        this.impacts++;
        const velocity = velocityFromImpactSpeed(vn);
        if (shared.flash) {
          this.ripples.push({
            x: hitX,
            y: hitY,
            born: this.simTime,
            strength: velocity,
          });
        }
        this.edgeFlashes.push({
          edge: hitEdge,
          born: this.simTime,
          strength: velocity,
        });

        if (this.addSideEvery > 0 && this.impacts % this.addSideEvery === 0) {
          if (this.sides < 12) this.sides++;
        }

        const note = this.sequencer.next();
        if (note !== null) {
          this.lastNote = midiToName(note);
          events.push({
            voice: 0,
            velocity,
            x: hitX,
            y: hitY,
            midi: note,
          });
        }
        if (this.sequencer.finished && this.finishAt === null) {
          this.finishAt = this.simTime + FINISH_TAIL_SECONDS;
        }
      }
    }

    this.trail.push({ x: this.ball.x, y: this.ball.y });
    while (this.trail.length > shared.trailLength) this.trail.shift();
    return events;
  }

  draw(ctx: CanvasRenderingContext2D, simTime: number, theme: Theme): void {
    const shared = this.shared;
    const song = this.song;
    fillBackground(ctx, theme);
    if (song) {
      drawTitle(ctx, theme, song.title, `${this.sides}-gon · spinning`);
    }

    const verts = this.verts();
    this.edgeFlashes = this.edgeFlashes.filter((f) => simTime - f.born < 0.4);

    ctx.beginPath();
    ctx.moveTo(verts[0].x, verts[0].y);
    for (let i = 1; i < verts.length; i++) ctx.lineTo(verts[i].x, verts[i].y);
    ctx.closePath();
    ctx.strokeStyle = theme.ringGlow;
    ctx.lineWidth = 14;
    ctx.stroke();

    for (let i = 0; i < verts.length; i++) {
      const a = verts[i];
      const b = verts[(i + 1) % verts.length];
      const flash = this.edgeFlashes.find((f) => f.edge === i);
      const hue = this.edgeHues ? (i * 360) / this.sides : 0;
      let colour = this.edgeHues ? hsl(hue, 75, 62) : theme.ring;
      if (flash) {
        const age = (simTime - flash.born) / 0.4;
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
        ctx.strokeStyle = this.edgeHues
          ? hsl(hue, 90, 70, (1 - age) * 0.9)
          : hexWithAlpha(theme.ripple, (1 - age) * 0.9);
        ctx.lineWidth = 10 * (1 - age) + 3;
        ctx.stroke();
        colour = hsl(hue, 90, 70 + (1 - age) * 12);
      }
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.strokeStyle = colour;
      ctx.lineWidth = 5;
      ctx.lineCap = 'round';
      ctx.stroke();
    }

    this.ripples = drawRipples(ctx, this.ripples, simTime, theme);
    if (shared?.trail) {
      drawTrail(ctx, this.trail, shared.ballColour, this.ball.radius);
    }
    drawBall(ctx, this.ball, shared?.ballColour ?? '#ffd166');
    drawProgressBar(ctx, theme, this.progress().fraction);
  }

  isFinished(): boolean {
    return this.finishAt !== null && this.simTime >= this.finishAt;
  }

  progress(): { label: string; fraction: number } {
    const total = this.sequencer.total;
    const played = this.sequencer.played;
    return {
      label: `Note ${played} of ${total} · ${this.sides} sides`,
      fraction: total === 0 ? 0 : played / total,
    };
  }

  hookText(): string | null {
    return null;
  }

  lastNoteName(): string {
    return this.lastNote;
  }

  getSides(): number {
    return this.sides;
  }

  getBall(): BallState {
    return { ...this.ball };
  }

  getImpactCount(): number {
    return this.impacts;
  }

  getSimTime(): number {
    return this.simTime;
  }
}

export const spinningPolygonStyle: StyleFactory = {
  id: 'spinning-polygon',
  title: 'Spinning Polygon',
  description:
    'Ball inside a rotating polygon — hypnotic edges, irregular rhythm.',
  params: PARAMS,
  create: () => new SpinningPolygonScene(),
};

export type { SpinningPolygonScene };
