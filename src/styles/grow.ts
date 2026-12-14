/**
 * Grow: ball and/or circle grows on every bounce, with optional rainbow trail.
 */

import { NoteSequencer, midiToName, type Song } from '../notes';
import {
  STAGE_HEIGHT,
  STAGE_WIDTH,
  createBall,
  stepPhysics,
  type BallState,
  type CircleState,
  type PhysicsParams,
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
  velocityFromImpactSpeed,
  type Ripple,
} from './draw';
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
    key: 'variant',
    label: 'Grow what',
    type: 'select',
    options: [
      { value: 'ball', label: 'Ball' },
      { value: 'circle', label: 'Circle' },
      { value: 'both', label: 'Both' },
    ],
    default: 'ball',
  },
  {
    key: 'growth',
    label: 'Growth per bounce',
    type: 'range',
    min: 1,
    max: 12,
    step: 0.5,
    default: 4,
  },
  {
    key: 'maxSize',
    label: 'Max ball radius',
    type: 'range',
    min: 40,
    max: 180,
    step: 2,
    default: 140,
  },
  {
    key: 'hueShift',
    label: 'Hue shift per bounce',
    type: 'range',
    min: 8,
    max: 60,
    step: 1,
    default: 28,
  },
  {
    key: 'burstAtMax',
    label: 'Burst at max size',
    type: 'toggle',
    default: true,
  },
];

function num(params: Record<string, unknown>, key: string, fallback: number): number {
  const v = params[key];
  return typeof v === 'number' && Number.isFinite(v) ? v : fallback;
}

function str(params: Record<string, unknown>, key: string, fallback: string): string {
  const v = params[key];
  return typeof v === 'string' ? v : fallback;
}

function bool(params: Record<string, unknown>, key: string, fallback: boolean): boolean {
  const v = params[key];
  return typeof v === 'boolean' ? v : fallback;
}

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  born: number;
  colour: string;
}

class GrowScene implements StyleScene {
  readonly id = 'grow';
  readonly title = 'Grow';
  readonly description =
    'Each bounce grows the ball (or circle) — rainbow trail, escalating spectacle.';
  readonly params = PARAMS;

  private song: Song | null = null;
  private shared: SharedPhysics | null = null;
  private circle: CircleState = {
    cx: STAGE_WIDTH / 2,
    cy: STAGE_HEIGHT / 2 + 30,
    radius: 216,
  };
  private ball: BallState = createBall(this.circle, 620);
  private sequencer = new NoteSequencer([]);
  private ripples: Ripple[] = [];
  private trail: Array<{ x: number; y: number; colour?: string }> = [];
  private particles: Particle[] = [];
  private simTime = 0;
  private finishAt: number | null = null;
  private lastNote = '';
  private hue = 42;
  private variant: 'ball' | 'circle' | 'both' = 'ball';
  private growth = 4;
  private maxSize = 140;
  private hueShift = 28;
  private burstAtMax = true;
  private bursted = false;
  private impactCount = 0;

  reset(opts: StyleResetOpts): void {
    this.song = opts.song;
    this.shared = opts.shared;
    const variant = str(opts.params, 'variant', 'ball');
    this.variant =
      variant === 'circle' || variant === 'both' || variant === 'ball' ? variant : 'ball';
    this.growth = num(opts.params, 'growth', 4);
    this.maxSize = num(opts.params, 'maxSize', 140);
    this.hueShift = num(opts.params, 'hueShift', 28);
    this.burstAtMax = bool(opts.params, 'burstAtMax', true);

    this.circle = {
      cx: STAGE_WIDTH / 2,
      cy: STAGE_HEIGHT / 2 + 30,
      radius: opts.shared.circleRadius,
    };
    this.ball = createBall(this.circle, opts.shared.targetSpeed);
    this.ball.radius = 18;
    this.sequencer = new NoteSequencer(opts.song.notes);
    this.ripples = [];
    this.trail = [];
    this.particles = [];
    this.simTime = 0;
    this.finishAt = null;
    this.lastNote = '';
    this.hue = 42;
    this.bursted = false;
    this.impactCount = 0;
  }

  private physicsParams(): PhysicsParams {
    const shared = this.shared!;
    return {
      gravity: shared.gravity,
      bounciness: shared.bounciness,
      targetSpeed: shared.targetSpeed,
      shrinking: false,
      shrinkRate: 0,
      minCircleRadius: shared.minCircleRadius,
    };
  }

  private ballColour(): string {
    return hsl(this.hue, 85, 58);
  }

  private applyGrowth(): void {
    const margin = 8;
    if (this.variant === 'ball' || this.variant === 'both') {
      const maxBall = Math.min(this.maxSize, this.circle.radius - margin);
      this.ball.radius = Math.min(maxBall, this.ball.radius + this.growth);
    }
    if (this.variant === 'circle' || this.variant === 'both') {
      const maxCircle = 248;
      this.circle.radius = Math.min(maxCircle, this.circle.radius + this.growth * 0.85);
      // Keep ball inside.
      const maxBall = this.circle.radius - margin;
      if (this.ball.radius > maxBall) this.ball.radius = maxBall;
    }
    this.hue += this.hueShift;
  }

  private maybeBurst(): void {
    if (!this.burstAtMax || this.bursted) return;
    const margin = 8;
    const atMaxBall =
      (this.variant === 'ball' || this.variant === 'both') &&
      this.ball.radius >= Math.min(this.maxSize, this.circle.radius - margin) - 0.5;
    const atMaxCircle =
      (this.variant === 'circle' || this.variant === 'both') &&
      this.circle.radius >= 247.5;
    if (!atMaxBall && !atMaxCircle) return;

    this.bursted = true;
    const colour = this.ballColour();
    for (let i = 0; i < 28; i++) {
      const a = (i / 28) * Math.PI * 2;
      const speed = 120 + (i % 5) * 40;
      this.particles.push({
        x: this.ball.x,
        y: this.ball.y,
        vx: Math.cos(a) * speed,
        vy: Math.sin(a) * speed,
        born: this.simTime,
        colour,
      });
    }
    if (this.finishAt === null) {
      this.finishAt = this.simTime + FINISH_TAIL_SECONDS;
    }
  }

  step(dt: number): SoundEvent[] {
    if (!this.shared || !this.song) return [];
    if (this.finishAt !== null && this.simTime >= this.finishAt) return [];

    this.simTime += dt;

    if (this.bursted) {
      for (const p of this.particles) {
        p.vy += (this.shared.gravity * 0.35) * dt;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
      }
      this.particles = this.particles.filter((p) => this.simTime - p.born < 1.2);
      return [];
    }

    const impact = stepPhysics(this.ball, this.circle, this.physicsParams(), dt);
    this.trail.push({
      x: this.ball.x,
      y: this.ball.y,
      colour: this.ballColour(),
    });
    const maxTrail = this.shared.trailLength;
    while (this.trail.length > maxTrail) this.trail.shift();

    if (!impact) return [];

    this.impactCount++;
    this.applyGrowth();
    this.maybeBurst();

    const note = this.sequencer.next();
    const velocity = velocityFromImpactSpeed(impact.speed);
    if (this.shared.flash) {
      this.ripples.push({
        x: impact.x,
        y: impact.y,
        born: this.simTime,
        strength: velocity,
      });
    }

    if (note === null) {
      if (this.sequencer.finished && this.finishAt === null) {
        this.finishAt = this.simTime + FINISH_TAIL_SECONDS;
      }
      return [];
    }

    this.lastNote = midiToName(note);
    if (this.sequencer.finished && this.finishAt === null) {
      this.finishAt = this.simTime + FINISH_TAIL_SECONDS;
    }

    return [
      {
        voice: 0,
        velocity,
        x: impact.x,
        y: impact.y,
        midi: note,
      },
    ];
  }

  draw(ctx: CanvasRenderingContext2D, simTime: number, theme: Theme): void {
    const shared = this.shared;
    const song = this.song;
    fillBackground(ctx, theme);
    if (song) {
      drawTitle(ctx, theme, song.title, 'Grow · every bounce bigger');
    }

    drawRing(ctx, this.circle, theme);
    this.ripples = drawRipples(ctx, this.ripples, simTime, theme);

    if (shared?.trail !== false) {
      drawTrail(ctx, this.trail, this.ballColour(), this.ball.radius);
    }

    if (!this.bursted) {
      drawBall(ctx, this.ball, this.ballColour());
    }

    for (const p of this.particles) {
      const age = (simTime - p.born) / 1.2;
      ctx.beginPath();
      ctx.arc(p.x, p.y, 5 * (1 - age) + 1.5, 0, Math.PI * 2);
      ctx.fillStyle = hsl(this.hue + age * 40, 85, 58, 1 - age);
      ctx.fill();
    }

    const prog = this.progress();
    drawProgressBar(ctx, theme, prog.fraction);
  }

  isFinished(): boolean {
    return this.finishAt !== null && this.simTime >= this.finishAt;
  }

  progress(): { label: string; fraction: number } {
    const total = this.sequencer.total;
    const played = this.sequencer.played;
    const sizeFrac =
      this.variant === 'circle'
        ? (this.circle.radius - 150) / (248 - 150)
        : (this.ball.radius - 18) / Math.max(1, this.maxSize - 18);
    const noteFrac = total === 0 ? 0 : played / total;
    return {
      label: this.bursted
        ? 'Burst!'
        : `Note ${played} of ${total} · r=${Math.round(this.ball.radius)}`,
      fraction: Math.min(1, Math.max(noteFrac, sizeFrac * 0.9)),
    };
  }

  hookText(): string | null {
    return this.bursted ? 'Burst!' : null;
  }

  lastNoteName(): string {
    return this.lastNote;
  }

  getBall(): BallState {
    return { ...this.ball };
  }

  getCircle(): CircleState {
    return { ...this.circle };
  }

  getImpactCount(): number {
    return this.impactCount;
  }

  getSimTime(): number {
    return this.simTime;
  }
}

export const growStyle: StyleFactory = {
  id: 'grow',
  title: 'Grow',
  description:
    'Each bounce grows the ball (or circle) — rainbow trail, escalating spectacle.',
  params: PARAMS,
  create: () => new GrowScene(),
};

export type { GrowScene };
