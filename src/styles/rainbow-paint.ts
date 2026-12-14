/**
 * Rainbow paint: ball paints the arena; colour advances every bounce.
 * Completion satisfaction — empty circle fills with colour bands.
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
  fillBackground,
  hsl,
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
    key: 'paintMode',
    label: 'Paint mode',
    type: 'select',
    options: [
      { value: 'trail', label: 'Trail' },
      { value: 'sectors', label: 'Sectors' },
      { value: 'splats', label: 'Splats' },
    ],
    default: 'trail',
  },
  {
    key: 'brushWidth',
    label: 'Brush width',
    type: 'range',
    min: 8,
    max: 48,
    step: 1,
    default: 22,
  },
  {
    key: 'hueStep',
    label: 'Hue step per bounce',
    type: 'range',
    min: 8,
    max: 60,
    step: 1,
    default: 24,
  },
  {
    key: 'targetFill',
    label: 'Target fill %',
    type: 'range',
    min: 40,
    max: 100,
    step: 5,
    default: 85,
  },
  {
    key: 'endWhenFilled',
    label: 'End when filled',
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

interface TrailSeg {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  hue: number;
  width: number;
}

interface Splat {
  x: number;
  y: number;
  hue: number;
  radius: number;
}

interface Sector {
  angle: number;
  hue: number;
  width: number; // radians
}

/** Coarse occupancy grid for true (non-overlapping) fill coverage. */
const COVER_RES = 64;

class RainbowPaintScene implements StyleScene {
  readonly id = 'rainbow-paint';
  readonly title = 'Rainbow Paint';
  readonly description =
    'The ball paints the arena — watch it fill, colour by colour.';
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
  private simTime = 0;
  private finishAt: number | null = null;
  private lastNote = '';
  private paintMode: 'trail' | 'sectors' | 'splats' = 'trail';
  private brushWidth = 22;
  private hueStep = 24;
  private targetFill = 0.85;
  private endWhenFilled = true;
  private hue = 0;
  private trails: TrailSeg[] = [];
  private splats: Splat[] = [];
  private sectors: Sector[] = [];
  private prevX = 0;
  private prevY = 0;
  private fillEstimate = 0;
  private painted = false;
  /** -1 = empty, else last paint hue. Never shrinks; independent of render buffers. */
  private cover: Float32Array = new Float32Array(COVER_RES * COVER_RES);
  private coverCells = 0;
  private coverFilled = 0;

  reset(opts: StyleResetOpts): void {
    this.song = opts.song;
    this.shared = opts.shared;
    const mode = str(opts.params, 'paintMode', 'trail');
    this.paintMode =
      mode === 'sectors' || mode === 'splats' || mode === 'trail' ? mode : 'trail';
    this.brushWidth = num(opts.params, 'brushWidth', 22);
    this.hueStep = num(opts.params, 'hueStep', 24);
    this.targetFill = num(opts.params, 'targetFill', 85) / 100;
    this.endWhenFilled = bool(opts.params, 'endWhenFilled', true);

    this.circle = {
      cx: STAGE_WIDTH / 2,
      cy: STAGE_HEIGHT / 2 + 30,
      radius: opts.shared.circleRadius,
    };
    this.ball = createBall(this.circle, opts.shared.targetSpeed);
    this.sequencer = new NoteSequencer(opts.song.notes);
    this.ripples = [];
    this.simTime = 0;
    this.finishAt = null;
    this.lastNote = '';
    this.hue = 12;
    this.trails = [];
    this.splats = [];
    this.sectors = [];
    this.prevX = this.ball.x;
    this.prevY = this.ball.y;
    this.fillEstimate = 0;
    this.painted = false;
    this.initCover();
  }

  private initCover(): void {
    this.cover = new Float32Array(COVER_RES * COVER_RES);
    this.cover.fill(-1);
    this.coverCells = 0;
    this.coverFilled = 0;
    const r = this.circle.radius;
    const cell = (r * 2) / COVER_RES;
    for (let j = 0; j < COVER_RES; j++) {
      for (let i = 0; i < COVER_RES; i++) {
        const x = this.circle.cx - r + (i + 0.5) * cell;
        const y = this.circle.cy - r + (j + 0.5) * cell;
        if (Math.hypot(x - this.circle.cx, y - this.circle.cy) <= r) {
          this.coverCells++;
        }
      }
    }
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

  private stampDisc(px: number, py: number, radius: number, hue: number): void {
    const r = this.circle.radius;
    const cell = (r * 2) / COVER_RES;
    const i0 = Math.max(0, Math.floor((px - radius - (this.circle.cx - r)) / cell));
    const i1 = Math.min(
      COVER_RES - 1,
      Math.floor((px + radius - (this.circle.cx - r)) / cell),
    );
    const j0 = Math.max(0, Math.floor((py - radius - (this.circle.cy - r)) / cell));
    const j1 = Math.min(
      COVER_RES - 1,
      Math.floor((py + radius - (this.circle.cy - r)) / cell),
    );
    const r2 = radius * radius;
    for (let j = j0; j <= j1; j++) {
      for (let i = i0; i <= i1; i++) {
        const x = this.circle.cx - r + (i + 0.5) * cell;
        const y = this.circle.cy - r + (j + 0.5) * cell;
        if (Math.hypot(x - this.circle.cx, y - this.circle.cy) > r) continue;
        if ((x - px) * (x - px) + (y - py) * (y - py) > r2) continue;
        const idx = j * COVER_RES + i;
        if (this.cover[idx] < 0) this.coverFilled++;
        this.cover[idx] = hue;
      }
    }
    this.fillEstimate =
      this.coverCells === 0 ? 0 : this.coverFilled / this.coverCells;
  }

  private stampSegment(
    x0: number,
    y0: number,
    x1: number,
    y1: number,
    width: number,
    hue: number,
  ): void {
    const len = Math.hypot(x1 - x0, y1 - y0);
    const steps = Math.max(1, Math.ceil(len / (width * 0.35)));
    for (let s = 0; s <= steps; s++) {
      const t = s / steps;
      this.stampDisc(x0 + (x1 - x0) * t, y0 + (y1 - y0) * t, width * 0.5, hue);
    }
  }

  private stampSector(angle: number, width: number, hue: number): void {
    const r = this.circle.radius;
    const cell = (r * 2) / COVER_RES;
    const half = width / 2;
    for (let j = 0; j < COVER_RES; j++) {
      for (let i = 0; i < COVER_RES; i++) {
        const x = this.circle.cx - r + (i + 0.5) * cell;
        const y = this.circle.cy - r + (j + 0.5) * cell;
        const dx = x - this.circle.cx;
        const dy = y - this.circle.cy;
        const dist = Math.hypot(dx, dy);
        if (dist > r || dist < 1) continue;
        let a = Math.atan2(dy, dx) - angle;
        while (a > Math.PI) a -= Math.PI * 2;
        while (a < -Math.PI) a += Math.PI * 2;
        if (Math.abs(a) > half) continue;
        const idx = j * COVER_RES + i;
        if (this.cover[idx] < 0) this.coverFilled++;
        this.cover[idx] = hue;
      }
    }
    this.fillEstimate =
      this.coverCells === 0 ? 0 : this.coverFilled / this.coverCells;
  }

  private maybeCompleteFill(): void {
    if (
      this.endWhenFilled &&
      !this.painted &&
      this.fillEstimate >= this.targetFill
    ) {
      this.painted = true;
      if (this.finishAt === null) {
        this.finishAt = this.simTime + FINISH_TAIL_SECONDS;
      }
    }
  }

  private paintOnImpact(ix: number, iy: number): void {
    if (this.paintMode === 'splats') {
      const radius = this.brushWidth * (0.9 + (this.splats.length % 5) * 0.08);
      this.splats.push({ x: ix, y: iy, hue: this.hue, radius });
      this.stampDisc(ix, iy, radius, this.hue);
    } else if (this.paintMode === 'sectors') {
      const ang = Math.atan2(iy - this.circle.cy, ix - this.circle.cx);
      const width = (this.brushWidth / this.circle.radius) * 1.1;
      this.sectors.push({ angle: ang, hue: this.hue, width });
      this.stampSector(ang, width, this.hue);
    }
    this.hue += this.hueStep;
    this.maybeCompleteFill();
  }

  step(dt: number): SoundEvent[] {
    if (!this.shared || !this.song) return [];
    if (this.finishAt !== null && this.simTime >= this.finishAt) return [];

    this.simTime += dt;
    this.prevX = this.ball.x;
    this.prevY = this.ball.y;
    const impact = stepPhysics(this.ball, this.circle, this.physicsParams(), dt);

    if (this.paintMode === 'trail') {
      this.trails.push({
        x0: this.prevX,
        y0: this.prevY,
        x1: this.ball.x,
        y1: this.ball.y,
        hue: this.hue,
        width: this.brushWidth,
      });
      this.stampSegment(
        this.prevX,
        this.prevY,
        this.ball.x,
        this.ball.y,
        this.brushWidth,
        this.hue,
      );
      // Render buffer only — coverage lives in `cover` and never shrinks.
      if (this.trails.length > 4000) this.trails.splice(0, this.trails.length - 4000);
      this.maybeCompleteFill();
    }

    if (!impact) return [];

    this.paintOnImpact(impact.x, impact.y);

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
    // Song end finishes the scene even if the fill target was never reached.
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
    const song = this.song;
    fillBackground(ctx, theme);
    if (song) {
      const pct = Math.round(this.fillEstimate * 100);
      drawTitle(ctx, theme, song.title, `Rainbow Paint · ${pct}% filled`);
    }

    // Clip paint to the circle.
    ctx.save();
    ctx.beginPath();
    ctx.arc(this.circle.cx, this.circle.cy, this.circle.radius - 2, 0, Math.PI * 2);
    ctx.clip();

    // Persistent coverage layer (survives trail-buffer caps).
    const r = this.circle.radius;
    const cell = (r * 2) / COVER_RES;
    for (let j = 0; j < COVER_RES; j++) {
      for (let i = 0; i < COVER_RES; i++) {
        const hue = this.cover[j * COVER_RES + i];
        if (hue < 0) continue;
        const x = this.circle.cx - r + i * cell;
        const y = this.circle.cy - r + j * cell;
        ctx.fillStyle = hsl(hue, 82, 56, 0.92);
        ctx.fillRect(x, y, cell + 0.5, cell + 0.5);
      }
    }

    if (this.paintMode === 'sectors') {
      for (const s of this.sectors) {
        ctx.beginPath();
        ctx.moveTo(this.circle.cx, this.circle.cy);
        ctx.arc(
          this.circle.cx,
          this.circle.cy,
          this.circle.radius,
          s.angle - s.width / 2,
          s.angle + s.width / 2,
        );
        ctx.closePath();
        ctx.fillStyle = hsl(s.hue, 80, 55, 0.55);
        ctx.fill();
      }
    } else if (this.paintMode === 'splats') {
      for (const s of this.splats) {
        ctx.beginPath();
        ctx.arc(s.x, s.y, s.radius, 0, Math.PI * 2);
        ctx.fillStyle = hsl(s.hue, 82, 56, 0.55);
        ctx.fill();
      }
    } else {
      for (const t of this.trails) {
        ctx.beginPath();
        ctx.moveTo(t.x0, t.y0);
        ctx.lineTo(t.x1, t.y1);
        ctx.strokeStyle = hsl(t.hue, 82, 56, 0.75);
        ctx.lineWidth = t.width;
        ctx.lineCap = 'round';
        ctx.stroke();
      }
    }
    ctx.restore();

    drawRing(ctx, this.circle, theme);
    this.ripples = drawRipples(ctx, this.ripples, simTime, theme);

    // Ball colour follows the paint hue (style identity), not the shared picker.
    drawBall(ctx, this.ball, hsl(this.hue, 85, 58));

    // Fill % badge.
    const pct = Math.round(this.fillEstimate * 100);
    ctx.textAlign = 'center';
    ctx.font = '700 28px Inter, system-ui, sans-serif';
    ctx.fillStyle = this.painted
      ? hexWithAlpha(theme.ripple, 1)
      : theme.text;
    ctx.fillText(
      this.painted ? 'Fully painted!' : `${pct}%`,
      STAGE_WIDTH / 2,
      STAGE_HEIGHT - 88,
    );

    drawProgressBar(ctx, theme, this.progress().fraction);
  }

  isFinished(): boolean {
    return this.finishAt !== null && this.simTime >= this.finishAt;
  }

  progress(): { label: string; fraction: number } {
    const fill = this.fillEstimate / Math.max(0.01, this.targetFill);
    const noteFrac =
      this.sequencer.total === 0
        ? 0
        : this.sequencer.played / this.sequencer.total;
    return {
      label: this.painted
        ? 'Fully painted!'
        : `${Math.round(this.fillEstimate * 100)}% · Note ${this.sequencer.played}/${this.sequencer.total}`,
      fraction: Math.min(1, Math.max(fill, noteFrac * 0.5)),
    };
  }

  hookText(): string | null {
    return this.painted ? 'Fully painted!' : null;
  }

  lastNoteName(): string {
    return this.lastNote;
  }

  getFillEstimate(): number {
    return this.fillEstimate;
  }

  getBall(): BallState {
    return { ...this.ball };
  }

  getSimTime(): number {
    return this.simTime;
  }
}

export const rainbowPaintStyle: StyleFactory = {
  id: 'rainbow-paint',
  title: 'Rainbow Paint',
  description: 'The ball paints the arena — watch it fill, colour by colour.',
  params: PARAMS,
  create: () => new RainbowPaintScene(),
};

export type { RainbowPaintScene };
