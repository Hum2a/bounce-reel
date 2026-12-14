/**
 * Musical plinko: balls drop through a staggered peg grid.
 * Peg hits play melody notes (or pentatonic scale by column);
 * landing in a bin plays a bass accent and bumps a counter.
 */

import { NoteSequencer, midiToName, type Song } from '../notes';
import { STAGE_HEIGHT, STAGE_WIDTH, speedOf, type BallState } from '../physics';
import {
  drawBall,
  drawProgressBar,
  drawRipples,
  drawTitle,
  fillBackground,
  hexWithAlpha,
  hsl,
  shade,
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
    key: 'rows',
    label: 'Peg rows',
    type: 'range',
    min: 5,
    max: 12,
    step: 1,
    default: 8,
  },
  {
    key: 'pegSpacing',
    label: 'Peg spacing',
    type: 'range',
    min: 36,
    max: 70,
    step: 1,
    default: 48,
  },
  {
    key: 'ballsPerDrop',
    label: 'Balls per drop',
    type: 'range',
    min: 1,
    max: 3,
    step: 1,
    default: 1,
  },
  {
    key: 'dropInterval',
    label: 'Drop interval (s)',
    type: 'range',
    min: 0.4,
    max: 2.5,
    step: 0.1,
    default: 1.0,
  },
  {
    key: 'noteMode',
    label: 'Note mode',
    type: 'select',
    options: [
      { value: 'melody', label: 'Melody' },
      { value: 'scale', label: 'Scale by column' },
    ],
    default: 'melody',
  },
  {
    key: 'pegRestitution',
    label: 'Peg bounce',
    type: 'range',
    min: 0.4,
    max: 0.95,
    step: 0.01,
    default: 0.72,
  },
];

/** Major pentatonic degrees relative to a root (C4 = 60). */
const PENTATONIC = [0, 2, 4, 7, 9];

const WALL_MARGIN = 28;
const BIN_ZONE = 140;
const PEG_RADIUS = 7;
const BALL_RADIUS = 11;
const BALL_HUES = [18, 42, 195, 265, 320];

type NoteMode = 'melody' | 'scale';

interface Peg {
  x: number;
  y: number;
  flashBorn: number;
  col: number;
}

interface PlinkoBall {
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  hue: number;
  cool: number;
  landed: boolean;
  binIndex: number;
}

interface Bin {
  x0: number;
  x1: number;
  count: number;
  flashBorn: number;
}

function num(params: Record<string, unknown>, key: string, fallback: number): number {
  const v = params[key];
  return typeof v === 'number' && Number.isFinite(v) ? v : fallback;
}

function str(params: Record<string, unknown>, key: string, fallback: string): string {
  const v = params[key];
  return typeof v === 'string' ? v : fallback;
}

class PlinkoScene implements StyleScene {
  readonly id = 'plinko';
  readonly title = 'Plinko';
  readonly description =
    'Balls cascade through pegs — each plink is a note, bins catch the bass.';
  readonly params = PARAMS;

  private song: Song | null = null;
  private shared: SharedPhysics | null = null;
  private pegs: Peg[] = [];
  private balls: PlinkoBall[] = [];
  private bins: Bin[] = [];
  private sequencer = new NoteSequencer([]);
  private ripples: Ripple[] = [];
  private simTime = 0;
  private finishAt: number | null = null;
  private lastNote = '';
  private lastMidi: number | null = null;
  private rng: Rng = createRng(1);
  private rows = 8;
  private pegSpacing = 48;
  private ballsPerDrop = 1;
  private dropInterval = 1;
  private noteMode: NoteMode = 'melody';
  private pegRestitution = 0.72;
  private nextDropAt = 0;
  private pegHitCount = 0;
  private landedCount = 0;
  private scaleRoot = 60;
  private dropIndex = 0;
  private wallLeft = WALL_MARGIN;
  private wallRight = STAGE_WIDTH - WALL_MARGIN;
  private binTop = STAGE_HEIGHT - BIN_ZONE;
  private pegTop = 170;
  private stoppedSpawning = false;

  reset(opts: StyleResetOpts): void {
    this.song = opts.song;
    this.shared = opts.shared;
    this.rng = createRng(opts.seed);

    this.rows = Math.max(5, Math.min(12, Math.round(num(opts.params, 'rows', 8))));
    this.pegSpacing = Math.max(36, Math.min(70, num(opts.params, 'pegSpacing', 48)));
    this.ballsPerDrop = Math.max(
      1,
      Math.min(3, Math.round(num(opts.params, 'ballsPerDrop', 1))),
    );
    this.dropInterval = num(opts.params, 'dropInterval', 1.0);
    const modeRaw = str(opts.params, 'noteMode', 'melody');
    this.noteMode = modeRaw === 'scale' ? 'scale' : 'melody';
    this.pegRestitution = num(opts.params, 'pegRestitution', 0.72);

    this.wallLeft = WALL_MARGIN;
    this.wallRight = STAGE_WIDTH - WALL_MARGIN;
    this.binTop = STAGE_HEIGHT - BIN_ZONE;
    this.pegTop = 168;

    this.buildPegs();
    this.buildBins();

    const first = opts.song.notes[0] ?? 60;
    this.scaleRoot = first - ((first - 60 + 1200) % 12);

    this.sequencer = new NoteSequencer(opts.song.notes);
    this.balls = [];
    this.ripples = [];
    this.simTime = 0;
    this.finishAt = null;
    this.lastNote = '';
    this.lastMidi = null;
    this.nextDropAt = 0.15;
    this.pegHitCount = 0;
    this.landedCount = 0;
    this.dropIndex = 0;
    this.stoppedSpawning = false;
  }

  private buildPegs(): void {
    this.pegs = [];
    const spacing = this.pegSpacing;
    const usable = this.wallRight - this.wallLeft;
    const pegBottom = this.binTop - 36;

    for (let row = 0; row < this.rows; row++) {
      const y = this.pegTop + (row / Math.max(1, this.rows - 1)) * (pegBottom - this.pegTop);
      const staggered = row % 2 === 1;
      const cols = staggered
        ? Math.floor(usable / spacing)
        : Math.floor(usable / spacing) + 1;
      const rowWidth = (cols - 1) * spacing;
      const startX = this.wallLeft + (usable - rowWidth) / 2;
      for (let c = 0; c < cols; c++) {
        this.pegs.push({
          x: startX + c * spacing,
          y,
          flashBorn: -Infinity,
          col: c + (staggered ? 1 : 0),
        });
      }
    }
  }

  private buildBins(): void {
    // One more bin than the densest peg row tends to produce.
    const spacing = this.pegSpacing;
    const usable = this.wallRight - this.wallLeft;
    const binCount = Math.max(5, Math.floor(usable / spacing) + 1);
    const width = usable / binCount;
    this.bins = [];
    for (let i = 0; i < binCount; i++) {
      this.bins.push({
        x0: this.wallLeft + i * width,
        x1: this.wallLeft + (i + 1) * width,
        count: 0,
        flashBorn: -Infinity,
      });
    }
  }

  private spawnBall(): void {
    const mid = (this.wallLeft + this.wallRight) / 2;
    const jitter = (this.rng() - 0.5) * this.pegSpacing * 1.4;
    const hue = BALL_HUES[this.dropIndex % BALL_HUES.length];
    this.dropIndex++;
    this.balls.push({
      x: mid + jitter,
      y: 118 + this.rng() * 10,
      vx: (this.rng() - 0.5) * 40,
      vy: 40 + this.rng() * 30,
      radius: BALL_RADIUS,
      hue,
      cool: 0,
      landed: false,
      binIndex: -1,
    });
  }

  private maybeDrop(): void {
    if (this.stoppedSpawning) return;
    if (this.sequencer.finished) {
      this.stoppedSpawning = true;
      return;
    }
    if (this.simTime < this.nextDropAt) return;
    for (let i = 0; i < this.ballsPerDrop; i++) {
      this.spawnBall();
    }
    this.nextDropAt = this.simTime + this.dropInterval;
  }

  private midiForPeg(peg: Peg): number | null {
    if (this.noteMode === 'scale') {
      // Still consume a song slot so scale mode finishes with the melody length.
      const consumed = this.sequencer.next();
      if (consumed === null) return null;
      const degree = PENTATONIC[peg.col % PENTATONIC.length];
      const octave = Math.floor(peg.col / PENTATONIC.length) % 2;
      return this.scaleRoot + degree + octave * 12;
    }
    return this.sequencer.next();
  }

  private bassForLanding(binIndex: number): number {
    if (this.noteMode === 'scale') {
      return this.scaleRoot - 12 + PENTATONIC[binIndex % PENTATONIC.length];
    }
    const peek = this.sequencer.peek() ?? this.lastMidi ?? this.scaleRoot;
    return peek - 12;
  }

  private resolveWalls(ball: PlinkoBall): void {
    const restitution = Math.min(1, Math.max(0, this.shared!.bounciness * 0.85));
    if (ball.x - ball.radius < this.wallLeft) {
      ball.x = this.wallLeft + ball.radius;
      if (ball.vx < 0) ball.vx = -ball.vx * restitution;
    } else if (ball.x + ball.radius > this.wallRight) {
      ball.x = this.wallRight - ball.radius;
      if (ball.vx > 0) ball.vx = -ball.vx * restitution;
    }
  }

  private resolvePeg(
    ball: PlinkoBall,
    peg: Peg,
  ): { speed: number } | null {
    const dx = ball.x - peg.x;
    const dy = ball.y - peg.y;
    const dist = Math.hypot(dx, dy);
    const minDist = ball.radius + PEG_RADIUS;
    if (dist === 0 || dist >= minDist) return null;

    const nx = dx / dist;
    const ny = dy / dist;
    const overlap = minDist - dist;
    ball.x += nx * overlap;
    ball.y += ny * overlap;

    const vn = ball.vx * nx + ball.vy * ny;
    if (vn >= 0) return null;

    const rest = this.pegRestitution;
    ball.vx -= (1 + rest) * vn * nx;
    ball.vy -= (1 + rest) * vn * ny;
    // Tiny tangential nudge so paths diverge (deterministic via ball cool seed).
    ball.vx += ny * 12;
    ball.vy -= nx * 12;
    ball.cool = 2;
    return { speed: Math.abs(vn) };
  }

  private landBall(ball: PlinkoBall): number {
    let binIndex = 0;
    for (let i = 0; i < this.bins.length; i++) {
      if (ball.x >= this.bins[i].x0 && ball.x < this.bins[i].x1) {
        binIndex = i;
        break;
      }
      if (i === this.bins.length - 1) binIndex = i;
    }
    // Clamp into bin centre slightly so it settles.
    const bin = this.bins[binIndex];
    ball.x = Math.min(bin.x1 - ball.radius, Math.max(bin.x0 + ball.radius, ball.x));
    ball.y = Math.min(STAGE_HEIGHT - 28 - ball.radius, ball.y);
    ball.vx *= 0.2;
    ball.vy = 0;
    ball.landed = true;
    ball.binIndex = binIndex;
    bin.count++;
    bin.flashBorn = this.simTime;
    this.landedCount++;
    return binIndex;
  }

  private tryFinish(): void {
    if (this.finishAt !== null) return;
    if (this.sequencer.finished) {
      const active = this.balls.some((b) => !b.landed);
      if (!active && this.stoppedSpawning) {
        this.finishAt = this.simTime + FINISH_TAIL_SECONDS;
      } else if (this.simTime > 4 && this.landedCount >= 3) {
        // Song done and enough landings — allow a short hang then finish.
        this.finishAt = this.simTime + FINISH_TAIL_SECONDS;
        this.stoppedSpawning = true;
      }
    }
  }

  step(dt: number): SoundEvent[] {
    if (!this.shared || !this.song) return [];
    if (this.finishAt !== null && this.simTime >= this.finishAt) return [];

    this.simTime += dt;
    const events: SoundEvent[] = [];
    const shared = this.shared;
    const g = shared.gravity;

    this.maybeDrop();

    // If nothing is in flight and song still going, ensure drops continue.
    if (
      !this.stoppedSpawning &&
      !this.sequencer.finished &&
      this.balls.every((b) => b.landed) &&
      this.simTime >= this.nextDropAt
    ) {
      this.maybeDrop();
    }

    for (const ball of this.balls) {
      if (ball.landed) continue;
      if (ball.cool > 0) ball.cool--;

      ball.vy += g * dt;
      ball.x += ball.vx * dt;
      ball.y += ball.vy * dt;

      // Soft speed cap so balls don't tunnel through pegs.
      const spd = speedOf(ball as BallState);
      if (spd > shared.targetSpeed * 1.35) {
        const scale = (shared.targetSpeed * 1.35) / spd;
        ball.vx *= scale;
        ball.vy *= scale;
      }

      this.resolveWalls(ball);

      if (ball.cool === 0) {
        for (const peg of this.pegs) {
          const hit = this.resolvePeg(ball, peg);
          if (!hit) continue;

          this.pegHitCount++;
          peg.flashBorn = this.simTime;
          const velocity = velocityFromImpactSpeed(hit.speed);

          if (shared.flash) {
            this.ripples.push({
              x: peg.x,
              y: peg.y,
              born: this.simTime,
              strength: velocity,
            });
          }

          const midi = this.midiForPeg(peg);
          if (midi !== null) {
            this.lastMidi = midi;
            this.lastNote = midiToName(midi);
            events.push({
              voice: 0,
              velocity,
              x: peg.x,
              y: peg.y,
              midi,
            });
          }

          if (this.sequencer.finished && this.finishAt === null) {
            this.stoppedSpawning = true;
          }
          break; // one peg collision per ball per step
        }
      }

      // Bin floor / sensors.
      if (ball.y + ball.radius >= this.binTop + 8) {
        // Bounce lightly off bin dividers.
        for (let i = 1; i < this.bins.length; i++) {
          const dividerX = this.bins[i].x0;
          if (Math.abs(ball.x - dividerX) < ball.radius + 2) {
            if (ball.x < dividerX && ball.vx > 0) ball.vx = -Math.abs(ball.vx) * 0.55;
            if (ball.x >= dividerX && ball.vx < 0) ball.vx = Math.abs(ball.vx) * 0.55;
            ball.x =
              ball.x < dividerX
                ? dividerX - ball.radius - 1
                : dividerX + ball.radius + 1;
          }
        }

        if (ball.y + ball.radius >= STAGE_HEIGHT - 72) {
          const binIndex = this.landBall(ball);
          const bass = this.bassForLanding(binIndex);
          this.lastNote = midiToName(bass);
          events.push({
            voice: 3,
            velocity: 0.55,
            x: ball.x,
            y: ball.y,
            midi: bass,
          });
          this.bins[binIndex].flashBorn = this.simTime;
        }
      }
    }

    this.tryFinish();
    if (this.sequencer.finished && this.finishAt === null && this.stoppedSpawning) {
      const active = this.balls.some((b) => !b.landed);
      if (!active) {
        this.finishAt = this.simTime + FINISH_TAIL_SECONDS;
      }
    }

    return events;
  }

  draw(ctx: CanvasRenderingContext2D, simTime: number, theme: Theme): void {
    const song = this.song;
    fillBackground(ctx, theme);
    if (song) {
      drawTitle(ctx, theme, song.title, 'Musical Plinko');
    }

    // Side walls
    ctx.fillStyle = hexWithAlpha(theme.ring, 0.55);
    ctx.fillRect(this.wallLeft - 6, 100, 6, this.binTop - 100);
    ctx.fillRect(this.wallRight, 100, 6, this.binTop - 100);

    // Pegs
    for (const peg of this.pegs) {
      const flashAge = simTime - peg.flashBorn;
      const flashing = flashAge >= 0 && flashAge < 0.22;
      const r = PEG_RADIUS + (flashing ? 2.5 * (1 - flashAge / 0.22) : 0);
      ctx.beginPath();
      ctx.arc(peg.x, peg.y, r, 0, Math.PI * 2);
      if (flashing) {
        ctx.fillStyle = hsl(48, 95, 70, 1 - flashAge / 0.22);
        ctx.shadowColor = hsl(48, 90, 60, 0.8);
        ctx.shadowBlur = 14;
      } else {
        ctx.fillStyle = shade(theme.ring, 20);
        ctx.shadowBlur = 0;
      }
      ctx.fill();
      ctx.shadowBlur = 0;
      ctx.beginPath();
      ctx.arc(peg.x - 1.5, peg.y - 1.5, r * 0.35, 0, Math.PI * 2);
      ctx.fillStyle = hexWithAlpha('#ffffff', flashing ? 0.85 : 0.35);
      ctx.fill();
    }

    this.ripples = drawRipples(ctx, this.ripples, simTime, theme, 0.45);

    // Bins
    for (let i = 0; i < this.bins.length; i++) {
      const bin = this.bins[i];
      const flashAge = simTime - bin.flashBorn;
      const lit = flashAge >= 0 && flashAge < 0.4;
      const hue = 200 + i * 18;

      ctx.fillStyle = lit
        ? hsl(hue, 70, 42, 0.55)
        : hexWithAlpha(theme.ring, 0.18);
      ctx.fillRect(bin.x0 + 1, this.binTop, bin.x1 - bin.x0 - 2, STAGE_HEIGHT - this.binTop - 72);

      // Divider
      if (i > 0) {
        ctx.fillStyle = theme.ring;
        ctx.fillRect(bin.x0 - 1.5, this.binTop, 3, STAGE_HEIGHT - this.binTop - 72);
      }

      ctx.textAlign = 'center';
      ctx.fillStyle = lit ? theme.text : theme.subtext;
      ctx.font = '700 22px Inter, system-ui, sans-serif';
      ctx.fillText(
        String(bin.count),
        (bin.x0 + bin.x1) / 2,
        STAGE_HEIGHT - 78,
      );
    }

    // Floor line
    ctx.fillStyle = theme.ring;
    ctx.fillRect(this.wallLeft - 6, STAGE_HEIGHT - 72, this.wallRight - this.wallLeft + 12, 4);

    // Drop chute hint
    ctx.strokeStyle = hexWithAlpha(theme.ripple, 0.35);
    ctx.lineWidth = 2;
    ctx.setLineDash([6, 6]);
    ctx.beginPath();
    ctx.moveTo(STAGE_WIDTH / 2 - this.pegSpacing * 0.8, 108);
    ctx.lineTo(STAGE_WIDTH / 2 + this.pegSpacing * 0.8, 108);
    ctx.stroke();
    ctx.setLineDash([]);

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
        hsl(ball.hue, 82, 58),
      );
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
    const landTarget = Math.max(6, Math.ceil(this.sequencer.total / 8));
    const landFrac = Math.min(1, this.landedCount / landTarget);
    return {
      label: `${this.landedCount} landed · Note ${this.sequencer.played}/${this.sequencer.total}`,
      fraction: Math.min(1, Math.max(noteFrac, landFrac * 0.5)),
    };
  }

  hookText(): string | null {
    return 'Where will it land?';
  }

  lastNoteName(): string {
    return this.lastNote;
  }

  getPegHitCount(): number {
    return this.pegHitCount;
  }

  getLandedCount(): number {
    return this.landedCount;
  }

  getSimTime(): number {
    return this.simTime;
  }

  getBallCount(): number {
    return this.balls.length;
  }
}

export const plinkoStyle: StyleFactory = {
  id: 'plinko',
  title: 'Plinko',
  description:
    'Balls cascade through pegs — each plink is a note, bins catch the bass.',
  params: PARAMS,
  create: () => new PlinkoScene(),
};

export type { PlinkoScene };
