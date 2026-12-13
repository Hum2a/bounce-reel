/**
 * Ring Escape: ball tries to slip through gaps in spinning rings.
 * Wall impacts play notes; passing a gap is silent (soft visual spark).
 */

import { NoteSequencer, midiToName, type Song } from '../notes';
import {
  STAGE_HEIGHT,
  STAGE_WIDTH,
  createBall,
  speedOf,
  type BallState,
} from '../physics';
import {
  drawBall,
  drawProgressBar,
  drawRipples,
  drawTitle,
  drawTrail,
  fillBackground,
  hexWithAlpha,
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
    key: 'ringCount',
    label: 'Ring count',
    type: 'range',
    min: 1,
    max: 3,
    step: 1,
    default: 2,
  },
  {
    key: 'gapWidth',
    label: 'Gap width (degrees)',
    type: 'range',
    min: 18,
    max: 70,
    step: 1,
    default: 28,
  },
  {
    key: 'gapsPerRing',
    label: 'Gaps per ring',
    type: 'range',
    min: 1,
    max: 3,
    step: 1,
    default: 1,
  },
  {
    key: 'spinSpeed',
    label: 'Spin speed (rad/s)',
    type: 'range',
    min: 0.2,
    max: 2.4,
    step: 0.05,
    default: 1.05,
  },
  {
    key: 'growGap',
    label: 'Grow gap over time',
    type: 'toggle',
    default: false,
  },
];

interface Ring {
  radius: number;
  /** Current rotation of gap centre 0, radians. */
  angle: number;
  /** Spin direction: +1 or -1. */
  direction: number;
  cleared: boolean;
}

interface Spark {
  x: number;
  y: number;
  born: number;
}

function num(params: Record<string, unknown>, key: string, fallback: number): number {
  const v = params[key];
  return typeof v === 'number' && Number.isFinite(v) ? v : fallback;
}

function bool(params: Record<string, unknown>, key: string, fallback: boolean): boolean {
  const v = params[key];
  return typeof v === 'boolean' ? v : fallback;
}

/** Normalize angle to [0, 2π). */
function normAngle(a: number): number {
  const twoPi = Math.PI * 2;
  let x = a % twoPi;
  if (x < 0) x += twoPi;
  return x;
}

/** Smallest absolute difference between two angles. */
function angleDelta(a: number, b: number): number {
  let d = normAngle(a) - normAngle(b);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return Math.abs(d);
}

function gapHalfWidthRad(
  baseDeg: number,
  growGap: boolean,
  simTime: number,
  clearedCount: number,
): number {
  let deg = baseDeg;
  if (growGap) deg += Math.min(24, simTime * 1.2 + clearedCount * 4);
  return (deg * Math.PI) / 180 / 2;
}

class RingEscapeScene implements StyleScene {
  readonly id = 'ring-escape';
  readonly title = 'Ring Escape';
  readonly description =
    'Will it escape? Slip through gaps in spinning rings — every wall hit is a note.';
  readonly params = PARAMS;

  private song: Song | null = null;
  private shared: SharedPhysics | null = null;
  private ball: BallState = {
    x: STAGE_WIDTH / 2,
    y: STAGE_HEIGHT / 2,
    vx: 0,
    vy: 0,
    radius: 22,
  };
  private rings: Ring[] = [];
  private sequencer = new NoteSequencer([]);
  private ripples: Ripple[] = [];
  private sparks: Spark[] = [];
  private trail: Array<{ x: number; y: number }> = [];
  private simTime = 0;
  private finishAt: number | null = null;
  private escaped = false;
  private lastNote = '';
  private cx = STAGE_WIDTH / 2;
  private cy = STAGE_HEIGHT / 2 + 30;
  private gapWidthDeg = 36;
  private gapsPerRing = 1;
  private spinSpeed = 0.85;
  private growGap = false;
  private burstUntil = 0;

  reset(opts: StyleResetOpts): void {
    this.song = opts.song;
    this.shared = opts.shared;
    const rng = createRng(opts.seed);
    this.gapWidthDeg = num(opts.params, 'gapWidth', 36);
    this.gapsPerRing = Math.round(num(opts.params, 'gapsPerRing', 1));
    this.spinSpeed = num(opts.params, 'spinSpeed', 0.85);
    this.growGap = bool(opts.params, 'growGap', false);
    const ringCount = Math.round(num(opts.params, 'ringCount', 2));

    this.cx = STAGE_WIDTH / 2;
    this.cy = STAGE_HEIGHT / 2 + 30;
    const outer = opts.shared.circleRadius;
    const spacing = Math.max(36, (outer - 70) / Math.max(1, ringCount));

    this.rings = [];
    for (let i = 0; i < ringCount; i++) {
      this.rings.push({
        radius: outer - i * spacing,
        angle: rng() * Math.PI * 2,
        direction: i % 2 === 0 ? 1 : -1,
        cleared: false,
      });
    }
    // Innermost first for clearing order (ball starts inside).
    this.rings.sort((a, b) => a.radius - b.radius);

    const innermost = this.rings[0];
    this.ball = createBall(
      { cx: this.cx, cy: this.cy, radius: innermost.radius },
      opts.shared.targetSpeed,
    );

    this.sequencer = new NoteSequencer(opts.song.notes);
    this.ripples = [];
    this.sparks = [];
    this.trail = [];
    this.simTime = 0;
    this.finishAt = null;
    this.escaped = false;
    this.lastNote = '';
    this.burstUntil = 0;
  }

  private activeRings(): Ring[] {
    return this.rings.filter((r) => !r.cleared);
  }

  private gapsForRing(ring: Ring): number[] {
    const gaps: number[] = [];
    for (let g = 0; g < this.gapsPerRing; g++) {
      gaps.push(normAngle(ring.angle + (g * Math.PI * 2) / this.gapsPerRing));
    }
    return gaps;
  }

  private inGap(ring: Ring, contactAngle: number): boolean {
    const half = gapHalfWidthRad(
      this.gapWidthDeg,
      this.growGap,
      this.simTime,
      this.rings.filter((r) => r.cleared).length,
    );
    return this.gapsForRing(ring).some((gap) => angleDelta(contactAngle, gap) <= half);
  }

  private nearMiss(ring: Ring, contactAngle: number): boolean {
    const half = gapHalfWidthRad(
      this.gapWidthDeg,
      this.growGap,
      this.simTime,
      this.rings.filter((r) => r.cleared).length,
    );
    const nearest = Math.min(
      ...this.gapsForRing(ring).map((gap) => angleDelta(contactAngle, gap)),
    );
    return nearest > half && nearest < half + 0.22;
  }

  step(dt: number): SoundEvent[] {
    if (!this.shared || !this.song) return [];
    if (this.finishAt !== null && this.simTime >= this.finishAt) return [];

    this.simTime += dt;
    const events: SoundEvent[] = [];
    const shared = this.shared;

    for (const ring of this.rings) {
      if (!ring.cleared) {
        ring.angle = normAngle(ring.angle + ring.direction * this.spinSpeed * dt);
      }
    }

    // Free-fall once fully escaped.
    if (this.escaped) {
      this.ball.vy += shared.gravity * dt;
      this.ball.x += this.ball.vx * dt;
      this.ball.y += this.ball.vy * dt;
      this.trail.push({ x: this.ball.x, y: this.ball.y });
      while (this.trail.length > shared.trailLength) this.trail.shift();
      if (this.ball.y > STAGE_HEIGHT + 80 && this.finishAt === null) {
        this.finishAt = this.simTime + 0.4;
      }
      return events;
    }

    this.ball.vy += shared.gravity * dt;
    this.ball.x += this.ball.vx * dt;
    this.ball.y += this.ball.vy * dt;

    const active = this.activeRings();
    // Constrain against the innermost uncleared ring (ball starts inside).
    const ring = active[0];
    if (!ring) {
      this.escaped = true;
      this.burstUntil = this.simTime + 0.55;
      if (this.finishAt === null) {
        this.finishAt = this.simTime + FINISH_TAIL_SECONDS;
      }
      return events;
    }

    const dx = this.ball.x - this.cx;
    const dy = this.ball.y - this.cy;
    const dist = Math.hypot(dx, dy);
    const maxDist = ring.radius - this.ball.radius;

    if (dist > maxDist && dist > 0) {
      const nx = dx / dist;
      const ny = dy / dist;
      const contactAngle = Math.atan2(ny, nx);

      if (this.inGap(ring, contactAngle)) {
        // Pass through: mark cleared once the ball centre is outside the ring.
        if (dist > ring.radius) {
          ring.cleared = true;
          this.sparks.push({
            x: this.cx + Math.cos(contactAngle) * ring.radius,
            y: this.cy + Math.sin(contactAngle) * ring.radius,
            born: this.simTime,
          });
          if (this.activeRings().length === 0) {
            this.escaped = true;
            this.burstUntil = this.simTime + 0.55;
            if (this.finishAt === null) {
              this.finishAt = this.simTime + FINISH_TAIL_SECONDS;
            }
          }
        }
      } else {
        // Solid wall bounce.
        this.ball.x = this.cx + nx * maxDist;
        this.ball.y = this.cy + ny * maxDist;
        const vn = this.ball.vx * nx + this.ball.vy * ny;
        if (vn > 0) {
          const restitution = Math.min(1, Math.max(0, shared.bounciness));
          this.ball.vx -= (1 + restitution) * vn * nx;
          this.ball.vy -= (1 + restitution) * vn * ny;
          const current = speedOf(this.ball);
          if (current > 0) {
            const eased = current + (shared.targetSpeed - current) * 0.45;
            const clamped = Math.min(
              shared.targetSpeed * 1.6,
              Math.max(shared.targetSpeed * 0.55, eased),
            );
            this.ball.vx = (this.ball.vx / current) * clamped;
            this.ball.vy = (this.ball.vy / current) * clamped;
          }

          const impactX = this.cx + nx * ring.radius;
          const impactY = this.cy + ny * ring.radius;
          const velocity = velocityFromImpactSpeed(vn);
          if (shared.flash) {
            this.ripples.push({
              x: impactX,
              y: impactY,
              born: this.simTime,
              strength: velocity,
            });
          }
          if (this.nearMiss(ring, contactAngle)) {
            this.sparks.push({ x: impactX, y: impactY, born: this.simTime });
          }

          const note = this.sequencer.next();
          if (note !== null) {
            this.lastNote = midiToName(note);
            events.push({
              voice: 0,
              velocity,
              x: impactX,
              y: impactY,
              midi: note,
            });
            if (this.sequencer.finished && this.finishAt === null) {
              this.finishAt = this.simTime + FINISH_TAIL_SECONDS;
            }
          }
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
    const hook = this.hookText();
    if (hook) {
      drawTitle(ctx, theme, hook, song?.title ?? 'Ring Escape');
    } else if (song) {
      drawTitle(ctx, theme, song.title, song.composer);
    }

    const cleared = this.rings.filter((r) => r.cleared).length;
    for (const ring of this.rings) {
      if (ring.cleared) continue;
      const half = gapHalfWidthRad(this.gapWidthDeg, this.growGap, simTime, cleared);
      const gaps = this.gapsForRing(ring);
      // Draw ring as arcs between gaps.
      const segments: Array<[number, number]> = [];
      const sorted = [...gaps].sort((a, b) => a - b);
      for (let i = 0; i < sorted.length; i++) {
        const gapStart = sorted[i];
        const nextGap = sorted[(i + 1) % sorted.length];
        const solidStart = gapStart + half;
        let solidEnd = nextGap - half;
        if (i === sorted.length - 1) solidEnd += Math.PI * 2;
        if (solidEnd > solidStart) segments.push([solidStart, solidEnd]);
      }

      for (const [a0, a1] of segments) {
        ctx.beginPath();
        ctx.arc(this.cx, this.cy, ring.radius, a0, a1);
        ctx.strokeStyle = theme.ringGlow;
        ctx.lineWidth = 14;
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(this.cx, this.cy, ring.radius, a0, a1);
        ctx.strokeStyle = theme.ring;
        ctx.lineWidth = 5;
        ctx.stroke();
      }

      // Gap edge glow.
      for (const gap of gaps) {
        for (const edge of [gap - half, gap + half]) {
          const ex = this.cx + Math.cos(edge) * ring.radius;
          const ey = this.cy + Math.sin(edge) * ring.radius;
          ctx.beginPath();
          ctx.arc(ex, ey, 7, 0, Math.PI * 2);
          ctx.fillStyle = hexWithAlpha(theme.ripple, 0.85);
          ctx.fill();
        }
      }
    }

    this.ripples = drawRipples(ctx, this.ripples, simTime, theme);
    this.sparks = this.sparks.filter((s) => simTime - s.born < 0.35);
    for (const spark of this.sparks) {
      const age = (simTime - spark.born) / 0.35;
      ctx.beginPath();
      ctx.arc(spark.x, spark.y, 4 + age * 10, 0, Math.PI * 2);
      ctx.fillStyle = hexWithAlpha(theme.ripple, 1 - age);
      ctx.fill();
    }

    if (this.burstUntil > simTime) {
      const t = 1 - (this.burstUntil - simTime) / 0.55;
      ctx.beginPath();
      ctx.arc(this.ball.x, this.ball.y, 20 + t * 90, 0, Math.PI * 2);
      ctx.strokeStyle = hexWithAlpha(theme.ripple, 1 - t);
      ctx.lineWidth = 6 * (1 - t);
      ctx.stroke();
    }

    if (shared?.trail) {
      drawTrail(ctx, this.trail, shared.ballColour, this.ball.radius);
    }
    drawBall(ctx, this.ball, shared?.ballColour ?? '#ffd166');

    const prog = this.progress();
    drawProgressBar(ctx, theme, prog.fraction);
  }

  isFinished(): boolean {
    return this.finishAt !== null && this.simTime >= this.finishAt;
  }

  progress(): { label: string; fraction: number } {
    const ringsDone = this.rings.filter((r) => r.cleared).length;
    const ringFrac = this.rings.length === 0 ? 1 : ringsDone / this.rings.length;
    const noteFrac =
      this.sequencer.total === 0 ? 0 : this.sequencer.played / this.sequencer.total;
    // Prefer escape progress; fall back to song progress if still trapped.
    const fraction = this.escaped ? 1 : Math.max(ringFrac * 0.85, noteFrac * 0.5);
    return {
      label: this.escaped
        ? 'Escaped!'
        : `Ring ${Math.min(ringsDone + 1, this.rings.length)}/${this.rings.length} · Note ${this.sequencer.played}/${this.sequencer.total}`,
      fraction,
    };
  }

  hookText(): string | null {
    if (this.escaped) return 'Escaped!';
    return 'Will it escape?';
  }

  lastNoteName(): string {
    return this.lastNote;
  }

  getBall(): BallState {
    return { ...this.ball };
  }

  getRings(): ReadonlyArray<Readonly<Ring>> {
    return this.rings;
  }

  getSimTime(): number {
    return this.simTime;
  }

  hasEscaped(): boolean {
    return this.escaped;
  }
}

export const ringEscapeStyle: StyleFactory = {
  id: 'ring-escape',
  title: 'Ring Escape',
  description:
    'Will it escape? Slip through gaps in spinning rings — every wall hit is a note.',
  params: PARAMS,
  create: () => new RingEscapeScene(),
};

export type { RingEscapeScene };
