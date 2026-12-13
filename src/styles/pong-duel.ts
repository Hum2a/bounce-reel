/**
 * Pong duel: two paddles rally a ball; each hit plays a note.
 * Nostalgia + rally tension — will the paddle miss?
 */

import { NoteSequencer, midiToName, type Song } from '../notes';
import { STAGE_HEIGHT, STAGE_WIDTH } from '../physics';
import {
  drawProgressBar,
  drawTitle,
  fillBackground,
  hexWithAlpha,
  shade,
  velocityFromImpactSpeed,
  type Ripple,
  drawRipples,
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
    key: 'paddleSpeed',
    label: 'Paddle speed',
    type: 'range',
    min: 200,
    max: 900,
    step: 20,
    default: 480,
  },
  {
    key: 'aiError',
    label: 'AI error',
    type: 'range',
    min: 0,
    max: 80,
    step: 2,
    default: 28,
  },
  {
    key: 'speedUp',
    label: 'Speed-up per hit',
    type: 'range',
    min: 0,
    max: 40,
    step: 2,
    default: 12,
  },
  {
    key: 'targetScore',
    label: 'Target score',
    type: 'range',
    min: 3,
    max: 15,
    step: 1,
    default: 7,
  },
  {
    key: 'retroPalette',
    label: 'Retro green palette',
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

interface Paddle {
  x: number;
  y: number;
  w: number;
  h: number;
  /** Target y with AI error baked in. */
  targetY: number;
}

class PongDuelScene implements StyleScene {
  readonly id = 'pong-duel';
  readonly title = 'Pong Duel';
  readonly description =
    'Two paddles rally — each hit a note. Will they miss?';
  readonly params = PARAMS;

  private song: Song | null = null;
  private shared: SharedPhysics | null = null;
  private ball = { x: 0, y: 0, vx: 0, vy: 0, radius: 10 };
  private left: Paddle = { x: 36, y: 0, w: 14, h: 90, targetY: 0 };
  private right: Paddle = { x: 0, y: 0, w: 14, h: 90, targetY: 0 };
  private sequencer = new NoteSequencer([]);
  private ripples: Ripple[] = [];
  private trail: Array<{ x: number; y: number }> = [];
  private simTime = 0;
  private finishAt: number | null = null;
  private lastNote = '';
  private scoreL = 0;
  private scoreR = 0;
  private paddleSpeed = 480;
  private aiError = 28;
  private speedUp = 12;
  private targetScore = 7;
  private retro = true;
  private serveDir = 1;
  private baseSpeed = 420;
  private hitCount = 0;
  private rng: Rng = createRng(1);
  private courtTop = 180;
  private courtBottom = STAGE_HEIGHT - 120;
  private servingUntil = 0;

  reset(opts: StyleResetOpts): void {
    this.song = opts.song;
    this.shared = opts.shared;
    this.rng = createRng(opts.seed);
    this.paddleSpeed = num(opts.params, 'paddleSpeed', 480);
    this.aiError = num(opts.params, 'aiError', 28);
    this.speedUp = num(opts.params, 'speedUp', 12);
    this.targetScore = Math.round(num(opts.params, 'targetScore', 7));
    this.retro = bool(opts.params, 'retroPalette', true);
    this.baseSpeed = Math.max(280, opts.shared.targetSpeed * 0.7);

    this.courtTop = 170;
    this.courtBottom = STAGE_HEIGHT - 110;
    const midY = (this.courtTop + this.courtBottom) / 2;
    this.left = { x: 40, y: midY - 45, w: 14, h: 90, targetY: midY };
    this.right = {
      x: STAGE_WIDTH - 54,
      y: midY - 45,
      w: 14,
      h: 90,
      targetY: midY,
    };
    this.scoreL = 0;
    this.scoreR = 0;
    this.hitCount = 0;
    this.serveDir = this.rng() > 0.5 ? 1 : -1;
    this.sequencer = new NoteSequencer(opts.song.notes);
    this.ripples = [];
    this.trail = [];
    this.simTime = 0;
    this.finishAt = null;
    this.lastNote = '';
    this.servingUntil = 0.35;
    this.serve();
  }

  private serve(): void {
    const midY = (this.courtTop + this.courtBottom) / 2;
    const angle = (this.rng() - 0.5) * 0.9;
    const speed = this.baseSpeed;
    this.ball = {
      x: STAGE_WIDTH / 2,
      y: midY + (this.rng() - 0.5) * 40,
      vx: this.serveDir * speed * Math.cos(angle),
      vy: speed * Math.sin(angle),
      radius: 10,
    };
    this.servingUntil = this.simTime + 0.3;
    this.left.targetY = midY + (this.rng() - 0.5) * this.aiError;
    this.right.targetY = midY + (this.rng() - 0.5) * this.aiError;
  }

  private clampPaddle(p: Paddle): void {
    const minY = this.courtTop;
    const maxY = this.courtBottom - p.h;
    p.y = Math.max(minY, Math.min(maxY, p.y));
  }

  private trackPaddle(p: Paddle, dt: number, facingBall: boolean): void {
    if (facingBall) {
      const err = (this.rng() - 0.5) * this.aiError * 0.15;
      p.targetY = this.ball.y + err;
    }
    const cy = p.y + p.h / 2;
    const dy = p.targetY - cy;
    const maxStep = this.paddleSpeed * dt;
    const step = Math.max(-maxStep, Math.min(maxStep, dy));
    p.y += step;
    this.clampPaddle(p);
  }

  private bouncePaddle(p: Paddle, dir: number): SoundEvent | null {
    const withinY =
      this.ball.y + this.ball.radius >= p.y &&
      this.ball.y - this.ball.radius <= p.y + p.h;
    if (!withinY) return null;

    const hittingLeft = dir < 0 && this.ball.vx < 0;
    const hittingRight = dir > 0 && this.ball.vx > 0;
    if (!hittingLeft && !hittingRight) return null;

    const faceX = dir < 0 ? p.x + p.w : p.x;
    const overlap =
      dir < 0
        ? faceX - (this.ball.x - this.ball.radius)
        : this.ball.x + this.ball.radius - faceX;
    if (overlap < 0 || overlap > p.w + this.ball.radius) return null;

    this.ball.x = dir < 0 ? faceX + this.ball.radius : faceX - this.ball.radius;
    const offset = (this.ball.y - (p.y + p.h / 2)) / (p.h / 2);
    const speed =
      Math.hypot(this.ball.vx, this.ball.vy) + this.speedUp;
    const angle = offset * 0.65;
    this.ball.vx = -dir * speed * Math.cos(angle);
    this.ball.vy = speed * Math.sin(angle);
    this.hitCount++;

    // Refresh AI aim with error after a hit.
    const other = dir < 0 ? this.right : this.left;
    other.targetY = this.ball.y + (this.rng() - 0.5) * this.aiError * 2;

    const velocity = velocityFromImpactSpeed(speed);
    if (this.shared?.flash) {
      this.ripples.push({
        x: faceX,
        y: this.ball.y,
        born: this.simTime,
        strength: velocity,
      });
    }

    const note = this.sequencer.next();
    if (note === null) {
      if (this.sequencer.finished && this.finishAt === null) {
        this.finishAt = this.simTime + FINISH_TAIL_SECONDS;
      }
      return null;
    }
    this.lastNote = midiToName(note);
    if (this.sequencer.finished && this.finishAt === null) {
      this.finishAt = this.simTime + FINISH_TAIL_SECONDS;
    }
    return {
      voice: 0,
      velocity,
      x: faceX,
      y: this.ball.y,
      midi: note,
    };
  }

  private wallBounce(): SoundEvent | null {
    let hit = false;
    let iy = this.ball.y;
    if (this.ball.y - this.ball.radius < this.courtTop) {
      this.ball.y = this.courtTop + this.ball.radius;
      this.ball.vy = Math.abs(this.ball.vy);
      hit = true;
      iy = this.courtTop;
    } else if (this.ball.y + this.ball.radius > this.courtBottom) {
      this.ball.y = this.courtBottom - this.ball.radius;
      this.ball.vy = -Math.abs(this.ball.vy);
      hit = true;
      iy = this.courtBottom;
    }
    if (!hit) return null;

    const speed = Math.hypot(this.ball.vx, this.ball.vy);
    const velocity = velocityFromImpactSpeed(speed);
    if (this.shared?.flash) {
      this.ripples.push({
        x: this.ball.x,
        y: iy,
        born: this.simTime,
        strength: velocity * 0.7,
      });
    }
    const note = this.sequencer.next();
    if (note === null) return null;
    this.lastNote = midiToName(note);
    if (this.sequencer.finished && this.finishAt === null) {
      this.finishAt = this.simTime + FINISH_TAIL_SECONDS;
    }
    return {
      voice: 0,
      velocity: velocity * 0.85,
      x: this.ball.x,
      y: iy,
      midi: note,
    };
  }

  private matchOver(): boolean {
    return this.scoreL >= this.targetScore || this.scoreR >= this.targetScore;
  }

  private checkScore(): void {
    if (this.ball.x + this.ball.radius < 0) {
      this.scoreR++;
      this.serveDir = 1;
      if (this.matchOver()) {
        if (this.finishAt === null) {
          this.finishAt = this.simTime + FINISH_TAIL_SECONDS;
        }
        // Hold ball off-court during the finish tail — no extra serves/points.
        this.ball.vx = 0;
        this.ball.vy = 0;
        this.ball.x = STAGE_WIDTH / 2;
        this.ball.y = (this.courtTop + this.courtBottom) / 2;
        return;
      }
      this.serve();
    } else if (this.ball.x - this.ball.radius > STAGE_WIDTH) {
      this.scoreL++;
      this.serveDir = -1;
      if (this.matchOver()) {
        if (this.finishAt === null) {
          this.finishAt = this.simTime + FINISH_TAIL_SECONDS;
        }
        this.ball.vx = 0;
        this.ball.vy = 0;
        this.ball.x = STAGE_WIDTH / 2;
        this.ball.y = (this.courtTop + this.courtBottom) / 2;
        return;
      }
      this.serve();
    }
  }

  step(dt: number): SoundEvent[] {
    if (!this.shared || !this.song) return [];
    if (this.finishAt !== null && this.simTime >= this.finishAt) return [];

    this.simTime += dt;
    const events: SoundEvent[] = [];

    const ballGoingLeft = this.ball.vx < 0;
    this.trackPaddle(this.left, dt, ballGoingLeft);
    this.trackPaddle(this.right, dt, !ballGoingLeft);

    if (this.simTime >= this.servingUntil) {
      this.ball.x += this.ball.vx * dt;
      this.ball.y += this.ball.vy * dt;
    }

    const wall = this.wallBounce();
    if (wall) events.push(wall);

    const leftHit = this.bouncePaddle(this.left, -1);
    if (leftHit) events.push(leftHit);
    const rightHit = this.bouncePaddle(this.right, 1);
    if (rightHit) events.push(rightHit);

    this.checkScore();

    this.trail.push({ x: this.ball.x, y: this.ball.y });
    while (this.trail.length > (this.shared.trailLength || 24)) this.trail.shift();

    return events;
  }

  draw(ctx: CanvasRenderingContext2D, simTime: number, theme: Theme): void {
    const song = this.song;
    if (this.retro) {
      ctx.fillStyle = '#0b140c';
      ctx.fillRect(0, 0, STAGE_WIDTH, STAGE_HEIGHT);
      // Subtle scanline feel.
      ctx.fillStyle = 'rgba(40, 80, 40, 0.08)';
      for (let y = 0; y < STAGE_HEIGHT; y += 4) {
        ctx.fillRect(0, y, STAGE_WIDTH, 1);
      }
    } else {
      fillBackground(ctx, theme);
    }

    const ink = this.retro ? '#7CFF8A' : theme.ring;
    const inkDim = this.retro ? 'rgba(124,255,138,0.35)' : hexWithAlpha(theme.ring, 0.35);
    const textCol = this.retro ? '#9AFFA6' : theme.text;
    const subCol = this.retro ? 'rgba(154,255,166,0.7)' : theme.subtext;

    if (song) {
      ctx.textAlign = 'center';
      ctx.fillStyle = textCol;
      ctx.font = '700 34px Inter, system-ui, sans-serif';
      ctx.fillText(song.title, STAGE_WIDTH / 2, 108, STAGE_WIDTH - 60);
      ctx.fillStyle = subCol;
      ctx.font = '400 21px Inter, system-ui, sans-serif';
      ctx.fillText('Pong Duel', STAGE_WIDTH / 2, 142, STAGE_WIDTH - 60);
    } else {
      drawTitle(ctx, theme, 'Pong Duel', '');
    }

    // Court.
    ctx.strokeStyle = inkDim;
    ctx.lineWidth = 3;
    ctx.strokeRect(
      24,
      this.courtTop - 4,
      STAGE_WIDTH - 48,
      this.courtBottom - this.courtTop + 8,
    );

    // Centre dashed line.
    ctx.setLineDash([10, 12]);
    ctx.beginPath();
    ctx.moveTo(STAGE_WIDTH / 2, this.courtTop);
    ctx.lineTo(STAGE_WIDTH / 2, this.courtBottom);
    ctx.strokeStyle = inkDim;
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.setLineDash([]);

    // Score.
    ctx.fillStyle = textCol;
    ctx.font = '700 56px "Courier New", ui-monospace, monospace';
    ctx.textAlign = 'center';
    ctx.fillText(String(this.scoreL), STAGE_WIDTH / 2 - 70, this.courtTop - 18);
    ctx.fillText(String(this.scoreR), STAGE_WIDTH / 2 + 70, this.courtTop - 18);

    // Trail.
    if (this.shared?.trail !== false && this.trail.length > 1) {
      for (let i = 1; i < this.trail.length; i++) {
        const t = i / this.trail.length;
        ctx.beginPath();
        ctx.moveTo(this.trail[i - 1].x, this.trail[i - 1].y);
        ctx.lineTo(this.trail[i].x, this.trail[i].y);
        ctx.strokeStyle = this.retro
          ? `rgba(124,255,138,${t * 0.45})`
          : hexWithAlpha(theme.ripple, t * 0.45);
        ctx.lineWidth = 2 + t * 6;
        ctx.lineCap = 'round';
        ctx.stroke();
      }
    }

    // Paddles.
    for (const p of [this.left, this.right]) {
      ctx.fillStyle = ink;
      ctx.fillRect(p.x, p.y, p.w, p.h);
      ctx.fillStyle = this.retro ? shade('#7CFF8A', 40) : '#fff';
      ctx.fillRect(p.x, p.y, p.w, 4);
    }

    // Ball.
    ctx.beginPath();
    ctx.arc(this.ball.x, this.ball.y, this.ball.radius, 0, Math.PI * 2);
    ctx.fillStyle = ink;
    ctx.shadowColor = this.retro ? 'rgba(124,255,138,0.7)' : hexWithAlpha(theme.ripple, 0.7);
    ctx.shadowBlur = 18;
    ctx.fill();
    ctx.shadowBlur = 0;

    const ripTheme: Theme = this.retro
      ? {
          ...theme,
          ripple: '#7CFF8A',
        }
      : theme;
    this.ripples = drawRipples(ctx, this.ripples, simTime, ripTheme);

    if (this.scoreL >= this.targetScore || this.scoreR >= this.targetScore) {
      ctx.fillStyle = textCol;
      ctx.font = '700 32px Inter, system-ui, sans-serif';
      ctx.textAlign = 'center';
      const winner = this.scoreL >= this.targetScore ? 'Left wins!' : 'Right wins!';
      ctx.fillText(winner, STAGE_WIDTH / 2, STAGE_HEIGHT - 88);
    }

    drawProgressBar(
      ctx,
      this.retro
        ? { ...theme, ring: '#3a6b40', ripple: '#7CFF8A' }
        : theme,
      this.progress().fraction,
    );
  }

  isFinished(): boolean {
    return this.finishAt !== null && this.simTime >= this.finishAt;
  }

  progress(): { label: string; fraction: number } {
    const scoreFrac =
      Math.max(this.scoreL, this.scoreR) / Math.max(1, this.targetScore);
    const noteFrac =
      this.sequencer.total === 0
        ? 0
        : this.sequencer.played / this.sequencer.total;
    const done =
      this.scoreL >= this.targetScore || this.scoreR >= this.targetScore;
    return {
      label: done
        ? `${this.scoreL}–${this.scoreR} Final`
        : `${this.scoreL}–${this.scoreR} · Note ${this.sequencer.played}/${this.sequencer.total}`,
      fraction: Math.min(1, Math.max(scoreFrac, noteFrac * 0.6)),
    };
  }

  hookText(): string | null {
    if (this.scoreL >= this.targetScore) return 'Left wins!';
    if (this.scoreR >= this.targetScore) return 'Right wins!';
    return null;
  }

  lastNoteName(): string {
    return this.lastNote;
  }

  getScore(): { left: number; right: number } {
    return { left: this.scoreL, right: this.scoreR };
  }

  getHitCount(): number {
    return this.hitCount;
  }

  getSimTime(): number {
    return this.simTime;
  }
}

export const pongDuelStyle: StyleFactory = {
  id: 'pong-duel',
  title: 'Pong Duel',
  description: 'Two paddles rally — each hit a note. Will they miss?',
  params: PARAMS,
  create: () => new PongDuelScene(),
};

export type { PongDuelScene };
