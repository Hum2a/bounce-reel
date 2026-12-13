/**
 * Gravity flip: gravity rotates every N bounces or every T sim-seconds.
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
  hexWithAlpha,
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
    key: 'flipTrigger',
    label: 'Flip trigger',
    type: 'select',
    options: [
      { value: 'impacts', label: 'Every N impacts' },
      { value: 'time', label: 'Every T seconds' },
      { value: 'impact', label: 'On every impact' },
    ],
    default: 'impacts',
  },
  {
    key: 'flipEvery',
    label: 'N impacts / T seconds',
    type: 'range',
    min: 1,
    max: 12,
    step: 1,
    default: 4,
  },
  {
    key: 'flipAngle',
    label: 'Flip angle (degrees)',
    type: 'select',
    options: [
      { value: '90', label: '90°' },
      { value: '180', label: '180°' },
    ],
    default: '90',
  },
  {
    key: 'showIndicator',
    label: 'Show gravity arrow',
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

class GravityFlipScene implements StyleScene {
  readonly id = 'gravity-flip';
  readonly title = 'Gravity Flip';
  readonly description =
    'Gravity rotates on a schedule — the ball suddenly falls “up”.';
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
  private trail: Array<{ x: number; y: number }> = [];
  private simTime = 0;
  private finishAt: number | null = null;
  private lastNote = '';
  /** Gravity direction in radians (0 = +X, π/2 = +Y down). */
  private gravityAngle = Math.PI / 2;
  private flipTrigger: 'impacts' | 'time' | 'impact' = 'impacts';
  private flipEvery = 4;
  private flipAngleRad = Math.PI / 2;
  private showIndicator = true;
  private impactsSinceFlip = 0;
  private lastFlipTime = 0;
  private flashUntil = 0;
  private whooshQueued = false;

  reset(opts: StyleResetOpts): void {
    this.song = opts.song;
    this.shared = opts.shared;
    const trigger = str(opts.params, 'flipTrigger', 'impacts');
    this.flipTrigger =
      trigger === 'time' || trigger === 'impact' || trigger === 'impacts'
        ? trigger
        : 'impacts';
    this.flipEvery = num(opts.params, 'flipEvery', 4);
    const angleDeg = Number(str(opts.params, 'flipAngle', '90'));
    this.flipAngleRad = ((Number.isFinite(angleDeg) ? angleDeg : 90) * Math.PI) / 180;
    this.showIndicator = bool(opts.params, 'showIndicator', true);

    this.circle = {
      cx: STAGE_WIDTH / 2,
      cy: STAGE_HEIGHT / 2 + 30,
      radius: opts.shared.circleRadius,
    };
    this.ball = createBall(this.circle, opts.shared.targetSpeed);
    this.sequencer = new NoteSequencer(opts.song.notes);
    this.ripples = [];
    this.trail = [];
    this.simTime = 0;
    this.finishAt = null;
    this.lastNote = '';
    this.gravityAngle = Math.PI / 2;
    this.impactsSinceFlip = 0;
    this.lastFlipTime = 0;
    this.flashUntil = 0;
    this.whooshQueued = false;
  }

  private physicsParams(): PhysicsParams {
    const shared = this.shared!;
    const g = shared.gravity;
    return {
      gravity: g,
      gravityX: Math.cos(this.gravityAngle) * g,
      gravityY: Math.sin(this.gravityAngle) * g,
      bounciness: shared.bounciness,
      targetSpeed: shared.targetSpeed,
      shrinking: shared.shrinking,
      shrinkRate: shared.shrinkRate,
      minCircleRadius: shared.minCircleRadius,
    };
  }

  private flip(): void {
    this.gravityAngle += this.flipAngleRad;
    this.impactsSinceFlip = 0;
    this.lastFlipTime = this.simTime;
    this.flashUntil = this.simTime + 0.22;
    this.whooshQueued = true;
  }

  private maybeFlipOnSchedule(): void {
    if (this.flipTrigger === 'time') {
      if (this.simTime - this.lastFlipTime >= this.flipEvery) {
        this.flip();
      }
    }
  }

  private maybeFlipOnImpact(): void {
    if (this.flipTrigger === 'impact') {
      this.flip();
      return;
    }
    if (this.flipTrigger === 'impacts') {
      this.impactsSinceFlip++;
      if (this.impactsSinceFlip >= this.flipEvery) this.flip();
    }
  }

  step(dt: number): SoundEvent[] {
    if (!this.shared || !this.song) return [];
    if (this.finishAt !== null && this.simTime >= this.finishAt) return [];

    this.simTime += dt;
    this.maybeFlipOnSchedule();

    const impact = stepPhysics(this.ball, this.circle, this.physicsParams(), dt);
    this.trail.push({ x: this.ball.x, y: this.ball.y });
    const maxTrail = this.shared.trailLength;
    while (this.trail.length > maxTrail) this.trail.shift();

    const events: SoundEvent[] = [];

    if (this.whooshQueued) {
      this.whooshQueued = false;
      // Soft accent without consuming a melody note.
      events.push({
        voice: 0,
        velocity: 0.35,
        x: this.ball.x,
        y: this.ball.y,
        // no midi — silent/visual whoosh; host may skip
      });
    }

    if (!impact) return events;

    this.maybeFlipOnImpact();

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

    if (note === null) return events;

    this.lastNote = midiToName(note);
    if (this.sequencer.finished && this.finishAt === null) {
      this.finishAt = this.simTime + FINISH_TAIL_SECONDS;
    }

    events.push({
      voice: 0,
      velocity,
      x: impact.x,
      y: impact.y,
      midi: note,
    });
    return events;
  }

  draw(ctx: CanvasRenderingContext2D, simTime: number, theme: Theme): void {
    const shared = this.shared;
    const song = this.song;

    // Tint background along gravity direction.
    const gx = Math.cos(this.gravityAngle);
    const gy = Math.sin(this.gravityAngle);
    const gradient = ctx.createLinearGradient(
      STAGE_WIDTH / 2 - gx * 400,
      STAGE_HEIGHT / 2 - gy * 400,
      STAGE_WIDTH / 2 + gx * 400,
      STAGE_HEIGHT / 2 + gy * 400,
    );
    gradient.addColorStop(0, theme.background[0]);
    gradient.addColorStop(1, theme.background[1]);
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, STAGE_WIDTH, STAGE_HEIGHT);

    if (this.flashUntil > simTime) {
      const a = (this.flashUntil - simTime) / 0.22;
      ctx.fillStyle = hexWithAlpha(theme.ripple, a * 0.28);
      ctx.fillRect(0, 0, STAGE_WIDTH, STAGE_HEIGHT);
    }

    if (song) {
      drawTitle(ctx, theme, song.title, 'Gravity Flip');
    }

    drawRing(ctx, this.circle, theme);

    if (this.showIndicator) {
      const ax = this.circle.cx;
      const ay = this.circle.cy;
      const len = 54;
      const ex = ax + gx * len;
      const ey = ay + gy * len;
      ctx.beginPath();
      ctx.moveTo(ax - gx * 18, ay - gy * 18);
      ctx.lineTo(ex, ey);
      ctx.strokeStyle = hexWithAlpha(theme.ripple, 0.9);
      ctx.lineWidth = 4;
      ctx.lineCap = 'round';
      ctx.stroke();
      // Arrow head.
      const hx = -gy;
      const hy = gx;
      ctx.beginPath();
      ctx.moveTo(ex, ey);
      ctx.lineTo(ex - gx * 14 + hx * 8, ey - gy * 14 + hy * 8);
      ctx.lineTo(ex - gx * 14 - hx * 8, ey - gy * 14 - hy * 8);
      ctx.closePath();
      ctx.fillStyle = hexWithAlpha(theme.ripple, 0.9);
      ctx.fill();
    }

    this.ripples = drawRipples(ctx, this.ripples, simTime, theme);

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
    const total = this.sequencer.total;
    const played = this.sequencer.played;
    return {
      label: `Note ${played} of ${total}`,
      fraction: total === 0 ? 0 : played / total,
    };
  }

  hookText(): string | null {
    return null;
  }

  lastNoteName(): string {
    return this.lastNote;
  }

  getGravityAngle(): number {
    return this.gravityAngle;
  }

  getBall(): BallState {
    return { ...this.ball };
  }

  getSimTime(): number {
    return this.simTime;
  }
}

export const gravityFlipStyle: StyleFactory = {
  id: 'gravity-flip',
  title: 'Gravity Flip',
  description: 'Gravity rotates on a schedule — the ball suddenly falls “up”.',
  params: PARAMS,
  create: () => new GravityFlipScene(),
};

export type { GravityFlipScene };
