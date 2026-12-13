/**
 * Multiply: every wall bounce spawns a new ball. Exponential chaos —
 * calm start turns into a screen full of cascading notes.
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
  drawRing,
  drawRipples,
  drawTitle,
  drawTrail,
  fillBackground,
  hsl,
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
    key: 'spawnOnWall',
    label: 'Spawn on wall hit',
    type: 'toggle',
    default: true,
  },
  {
    key: 'spawnOnBall',
    label: 'Spawn on ball–ball hit',
    type: 'toggle',
    default: false,
  },
  {
    key: 'maxBalls',
    label: 'Max balls',
    type: 'range',
    min: 8,
    max: 256,
    step: 8,
    default: 64,
  },
  {
    key: 'ballSize',
    label: 'Ball radius',
    type: 'range',
    min: 8,
    max: 28,
    step: 1,
    default: 14,
  },
  {
    key: 'noteThrottleMs',
    label: 'Note throttle (ms)',
    type: 'range',
    min: 0,
    max: 80,
    step: 5,
    default: 30,
  },
  {
    key: 'harmony',
    label: 'Harmony on extra balls',
    type: 'toggle',
    default: true,
  },
];

const PALETTE = [0, 28, 48, 160, 200, 280, 320];

function num(params: Record<string, unknown>, key: string, fallback: number): number {
  const v = params[key];
  return typeof v === 'number' && Number.isFinite(v) ? v : fallback;
}

function bool(params: Record<string, unknown>, key: string, fallback: boolean): boolean {
  const v = params[key];
  return typeof v === 'boolean' ? v : fallback;
}

interface MulBall {
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  hue: number;
  /** Frames of spawn immunity so new copies don't immediately re-collide. */
  cool: number;
}

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  born: number;
  hue: number;
}

class MultiplyScene implements StyleScene {
  readonly id = 'multiply';
  readonly title = 'Multiply';
  readonly description =
    'Every bounce spawns a new ball — calm start, cascading chaos.';
  readonly params = PARAMS;

  private song: Song | null = null;
  private shared: SharedPhysics | null = null;
  private cx = STAGE_WIDTH / 2;
  private cy = STAGE_HEIGHT / 2 + 30;
  private circleRadius = 216;
  private balls: MulBall[] = [];
  private sequencer = new NoteSequencer([]);
  private ripples: Ripple[] = [];
  private particles: Particle[] = [];
  private simTime = 0;
  private finishAt: number | null = null;
  private lastNote = '';
  private lastNoteTime = -Infinity;
  private spawnOnWall = true;
  private spawnOnBall = false;
  private maxBalls = 64;
  private ballSize = 14;
  private noteThrottle = 0.03;
  private harmony = true;
  private overflowed = false;
  private rng: Rng = createRng(1);
  private impactCount = 0;
  private trails: Map<number, Array<{ x: number; y: number; colour?: string }>> =
    new Map();

  reset(opts: StyleResetOpts): void {
    this.song = opts.song;
    this.shared = opts.shared;
    this.rng = createRng(opts.seed);
    this.spawnOnWall = bool(opts.params, 'spawnOnWall', true);
    this.spawnOnBall = bool(opts.params, 'spawnOnBall', false);
    this.maxBalls = Math.round(num(opts.params, 'maxBalls', 64));
    this.ballSize = num(opts.params, 'ballSize', 14);
    this.noteThrottle = num(opts.params, 'noteThrottleMs', 30) / 1000;
    this.harmony = bool(opts.params, 'harmony', true);

    this.cx = STAGE_WIDTH / 2;
    this.cy = STAGE_HEIGHT / 2 + 30;
    this.circleRadius = opts.shared.circleRadius;
    const seed = createBall(
      { cx: this.cx, cy: this.cy, radius: this.circleRadius },
      opts.shared.targetSpeed,
    );
    this.balls = [
      {
        x: seed.x,
        y: seed.y,
        vx: seed.vx,
        vy: seed.vy,
        radius: this.ballSize,
        hue: PALETTE[0],
        cool: 0,
      },
    ];
    this.sequencer = new NoteSequencer(opts.song.notes);
    this.ripples = [];
    this.particles = [];
    this.trails = new Map();
    this.simTime = 0;
    this.finishAt = null;
    this.lastNote = '';
    this.lastNoteTime = -Infinity;
    this.overflowed = false;
    this.impactCount = 0;
  }

  private colourFor(hue: number): string {
    return hsl(hue, 82, 58);
  }

  private emitNote(
    events: SoundEvent[],
    x: number,
    y: number,
    speed: number,
    ballIndex: number,
  ): void {
    if (this.simTime - this.lastNoteTime < this.noteThrottle) return;
    const note = this.sequencer.next();
    if (note === null) {
      if (this.sequencer.finished && this.finishAt === null) {
        this.finishAt = this.simTime + FINISH_TAIL_SECONDS;
      }
      return;
    }
    this.lastNoteTime = this.simTime;
    this.lastNote = midiToName(note);
    const velocity = velocityFromImpactSpeed(speed);
    events.push({ voice: 0, velocity, x, y, midi: note });

    // Extra balls map onto a third above the melody note.
    if (this.harmony && ballIndex > 0 && this.balls.length > 1) {
      events.push({
        voice: 1,
        velocity: velocity * 0.65,
        x,
        y,
        midi: note + 4,
      });
    }

    if (this.sequencer.finished && this.finishAt === null) {
      this.finishAt = this.simTime + FINISH_TAIL_SECONDS;
    }
  }

  private trySpawn(parent: MulBall, nx: number, ny: number): void {
    if (this.balls.length >= this.maxBalls) {
      if (!this.overflowed) {
        this.overflowed = true;
        for (let i = 0; i < 36; i++) {
          const a = (i / 36) * Math.PI * 2;
          const sp = 180 + (i % 6) * 35;
          this.particles.push({
            x: parent.x,
            y: parent.y,
            vx: Math.cos(a) * sp,
            vy: Math.sin(a) * sp,
            born: this.simTime,
            hue: parent.hue + i * 10,
          });
        }
        if (this.finishAt === null) {
          this.finishAt = this.simTime + FINISH_TAIL_SECONDS;
        }
      }
      return;
    }
    const angleJitter = (this.rng() - 0.5) * 0.7;
    const cos = Math.cos(angleJitter);
    const sin = Math.sin(angleJitter);
    const tx = nx * cos - ny * sin;
    const ty = nx * sin + ny * cos;
    const speed = Math.hypot(parent.vx, parent.vy) || this.shared!.targetSpeed;
    const hue = PALETTE[this.balls.length % PALETTE.length];
    this.balls.push({
      x: parent.x - tx * (parent.radius + 2),
      y: parent.y - ty * (parent.radius + 2),
      vx: -tx * speed * 0.95,
      vy: -ty * speed * 0.95,
      radius: this.ballSize,
      hue,
      cool: 8,
    });
  }

  private resolveBallBall(): Array<{
    ax: number;
    ay: number;
    speed: number;
    ai: number;
    bi: number;
  }> {
    const hits: Array<{
      ax: number;
      ay: number;
      speed: number;
      ai: number;
      bi: number;
    }> = [];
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

        // Equal-mass elastic collision along the contact normal.
        const dvx = a.vx - b.vx;
        const dvy = a.vy - b.vy;
        const vn = dvx * nx + dvy * ny;
        if (vn <= 0) continue;
        a.vx -= vn * nx;
        a.vy -= vn * ny;
        b.vx += vn * nx;
        b.vy += vn * ny;
        a.cool = 2;
        b.cool = 2;
        hits.push({
          ax: (a.x + b.x) / 2,
          ay: (a.y + b.y) / 2,
          speed: vn,
          ai: i,
          bi: j,
        });
      }
    }
    return hits;
  }

  step(dt: number): SoundEvent[] {
    if (!this.shared || !this.song) return [];
    if (this.finishAt !== null && this.simTime >= this.finishAt) return [];

    this.simTime += dt;
    const events: SoundEvent[] = [];
    const shared = this.shared;
    const g = shared.gravity;
    const restitution = Math.min(1, Math.max(0, shared.bounciness));

    if (shared.shrinking && this.circleRadius > shared.minCircleRadius) {
      this.circleRadius = Math.max(
        shared.minCircleRadius,
        this.circleRadius - shared.shrinkRate * dt,
      );
    }

    if (this.overflowed) {
      for (const p of this.particles) {
        p.vy += g * 0.3 * dt;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
      }
      this.particles = this.particles.filter((p) => this.simTime - p.born < 1.4);
      return events;
    }

    for (let bi = 0; bi < this.balls.length; bi++) {
      const ball = this.balls[bi];
      if (ball.cool > 0) ball.cool--;
      ball.vy += g * dt;
      ball.x += ball.vx * dt;
      ball.y += ball.vy * dt;

      if (shared.trail) {
        let trail = this.trails.get(bi);
        if (!trail) {
          trail = [];
          this.trails.set(bi, trail);
        }
        trail.push({
          x: ball.x,
          y: ball.y,
          colour: this.colourFor(ball.hue),
        });
        const maxTrail = Math.max(8, Math.floor(shared.trailLength / 2));
        while (trail.length > maxTrail) trail.shift();
      }

      const dx = ball.x - this.cx;
      const dy = ball.y - this.cy;
      const dist = Math.hypot(dx, dy);
      const maxDist = this.circleRadius - ball.radius;
      if (dist > maxDist && dist > 0) {
        const nx = dx / dist;
        const ny = dy / dist;
        ball.x = this.cx + nx * maxDist;
        ball.y = this.cy + ny * maxDist;
        const vn = ball.vx * nx + ball.vy * ny;
        if (vn > 0) {
          ball.vx -= (1 + restitution) * vn * nx;
          ball.vy -= (1 + restitution) * vn * ny;
          const current = speedOf(ball as BallState);
          if (current > 0) {
            const eased = current + (shared.targetSpeed - current) * 0.35;
            const clamped = Math.min(
              shared.targetSpeed * 1.5,
              Math.max(shared.targetSpeed * 0.5, eased),
            );
            ball.vx = (ball.vx / current) * clamped;
            ball.vy = (ball.vy / current) * clamped;
          }

          const ix = this.cx + nx * this.circleRadius;
          const iy = this.cy + ny * this.circleRadius;
          this.impactCount++;
          if (shared.flash) {
            this.ripples.push({
              x: ix,
              y: iy,
              born: this.simTime,
              strength: velocityFromImpactSpeed(vn),
            });
          }
          this.emitNote(events, ix, iy, vn, bi);
          if (this.spawnOnWall) this.trySpawn(ball, nx, ny);
        }
      }
    }

    const ballHits = this.resolveBallBall();
    for (const hit of ballHits) {
      this.impactCount++;
      if (shared.flash) {
        this.ripples.push({
          x: hit.ax,
          y: hit.ay,
          born: this.simTime,
          strength: velocityFromImpactSpeed(hit.speed),
        });
      }
      // Prefer the higher index so seed↔copy collisions still trigger harmony.
      this.emitNote(events, hit.ax, hit.ay, hit.speed, Math.max(hit.ai, hit.bi));
      if (this.spawnOnBall) {
        const parent = this.balls[hit.ai];
        if (parent) {
          const dx = this.balls[hit.bi].x - parent.x;
          const dy = this.balls[hit.bi].y - parent.y;
          const d = Math.hypot(dx, dy) || 1;
          this.trySpawn(parent, dx / d, dy / d);
        }
      }
    }

    return events;
  }

  draw(ctx: CanvasRenderingContext2D, simTime: number, theme: Theme): void {
    const song = this.song;
    fillBackground(ctx, theme);
    if (song) {
      drawTitle(ctx, theme, song.title, `Multiply · ${this.balls.length} balls`);
    }

    drawRing(
      ctx,
      { cx: this.cx, cy: this.cy, radius: this.circleRadius },
      theme,
    );
    this.ripples = drawRipples(ctx, this.ripples, simTime, theme);

    if (this.shared?.trail) {
      for (let bi = 0; bi < this.balls.length; bi++) {
        const trail = this.trails.get(bi);
        const ball = this.balls[bi];
        if (trail && ball) {
          drawTrail(ctx, trail, this.colourFor(ball.hue), ball.radius);
        }
      }
    }

    for (const ball of this.balls) {
      drawBall(
        ctx,
        {
          x: ball.x,
          y: ball.y,
          vx: ball.vx,
          vy: ball.vy,
          radius: ball.radius,
        },
        this.colourFor(ball.hue),
      );
    }

    for (const p of this.particles) {
      const age = (simTime - p.born) / 1.4;
      ctx.beginPath();
      ctx.arc(p.x, p.y, 6 * (1 - age) + 1, 0, Math.PI * 2);
      ctx.fillStyle = hsl(p.hue, 85, 60, 1 - age);
      ctx.fill();
    }

    if (this.overflowed) {
      ctx.fillStyle = hexWithAlpha(theme.ripple, 0.12);
      ctx.fillRect(0, 0, STAGE_WIDTH, STAGE_HEIGHT);
    }

    drawProgressBar(ctx, theme, this.progress().fraction);
  }

  isFinished(): boolean {
    return this.finishAt !== null && this.simTime >= this.finishAt;
  }

  progress(): { label: string; fraction: number } {
    const noteFrac =
      this.sequencer.total === 0
        ? 0
        : this.sequencer.played / this.sequencer.total;
    const ballFrac = this.balls.length / Math.max(1, this.maxBalls);
    return {
      label: this.overflowed
        ? 'Overflow!'
        : `${this.balls.length}/${this.maxBalls} · Note ${this.sequencer.played}/${this.sequencer.total}`,
      fraction: Math.min(1, Math.max(noteFrac, ballFrac)),
    };
  }

  hookText(): string | null {
    if (this.overflowed) return 'Overflow!';
    if (this.balls.length >= this.maxBalls * 0.6) {
      return `How many balls? ${this.balls.length}`;
    }
    return null;
  }

  lastNoteName(): string {
    return this.lastNote;
  }

  getBallCount(): number {
    return this.balls.length;
  }

  getImpactCount(): number {
    return this.impactCount;
  }

  getSimTime(): number {
    return this.simTime;
  }
}

export const multiplyStyle: StyleFactory = {
  id: 'multiply',
  title: 'Multiply',
  description: 'Every bounce spawns a new ball — calm start, cascading chaos.',
  params: PARAMS,
  create: () => new MultiplyScene(),
};

export type { MultiplyScene };
