/**
 * Merge: Suika-like — matching balls fuse into bigger tiers inside a bowl.
 * Merges drive the melody; wall hits play soft percussion accents.
 */

import { NoteSequencer, midiToName, type Song } from '../notes';
import { STAGE_HEIGHT, STAGE_WIDTH } from '../physics';
import {
  drawBall,
  drawProgressBar,
  drawRipples,
  drawTitle,
  fillBackground,
  hexWithAlpha,
  hsl,
  velocityFromImpactSpeed,
  type Ripple,
} from './draw';
import { createRng, rngFloat, type Rng } from './rng';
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
    key: 'dropInterval',
    label: 'Drop interval (s)',
    type: 'range',
    min: 0.35,
    max: 2,
    step: 0.05,
    default: 0.85,
  },
  {
    key: 'tierCount',
    label: 'Tier count',
    type: 'range',
    min: 4,
    max: 8,
    step: 1,
    default: 6,
  },
  {
    key: 'bowlSize',
    label: 'Bowl size',
    type: 'range',
    min: 0.7,
    max: 1.0,
    step: 0.02,
    default: 0.92,
  },
  {
    key: 'gravityScale',
    label: 'Gravity scale',
    type: 'range',
    min: 0.5,
    max: 1.5,
    step: 0.05,
    default: 1.0,
  },
  {
    key: 'showLabels',
    label: 'Show tier labels',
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

function tierRadius(tier: number): number {
  return 14 + tier * 6;
}

function tierColour(tier: number, maxTier: number): string {
  const hue = (tier / Math.max(1, maxTier)) * 300 + 8;
  return hsl(hue, 78, 56);
}

interface MergeBall {
  id: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  tier: number;
  radius: number;
  cooling: number;
  colour: string;
}

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  born: number;
  colour: string;
}

class MergeScene implements StyleScene {
  readonly id = 'merge';
  readonly title = 'Merge';
  readonly description =
    'Matching balls fuse into bigger tiers — chain reactions in a bowl.';
  readonly params = PARAMS;

  private song: Song | null = null;
  private shared: SharedPhysics | null = null;
  private sequencer = new NoteSequencer([]);
  private ripples: Ripple[] = [];
  private particles: Particle[] = [];
  private balls: MergeBall[] = [];
  private simTime = 0;
  private finishAt: number | null = null;
  private lastNote = '';
  private rng: Rng = createRng(1);
  private dropInterval = 0.85;
  private tierCount = 6;
  private bowlSize = 0.92;
  private gravityScale = 1;
  private showLabels = true;
  private nextDropAt = 0.4;
  private nextPreviewTier = 1;
  private mergeCount = 0;
  private maxTierPresent = 0;
  private nextId = 1;
  private lastMergeX: number | null = null;
  private lastWallHitAt = -10;
  private overflowed = false;
  private celebratedMax = false;
  private hook: string | null = null;

  private bowlLeft = 40;
  private bowlRight = STAGE_WIDTH - 40;
  private bowlBottom = STAGE_HEIGHT - 120;
  private bowlTop = 200;
  private dangerY = 210;

  reset(opts: StyleResetOpts): void {
    this.song = opts.song;
    this.shared = opts.shared;
    this.rng = createRng(opts.seed);

    this.dropInterval = Math.min(2, Math.max(0.35, num(opts.params, 'dropInterval', 0.85)));
    this.tierCount = Math.round(Math.min(8, Math.max(4, num(opts.params, 'tierCount', 6))));
    this.bowlSize = Math.min(1, Math.max(0.7, num(opts.params, 'bowlSize', 0.92)));
    this.gravityScale = Math.min(1.5, Math.max(0.5, num(opts.params, 'gravityScale', 1)));
    this.showLabels = bool(opts.params, 'showLabels', true);

    const bowlW = STAGE_WIDTH * this.bowlSize;
    this.bowlLeft = (STAGE_WIDTH - bowlW) / 2;
    this.bowlRight = this.bowlLeft + bowlW;
    this.bowlBottom = STAGE_HEIGHT - 110;
    this.bowlTop = 190;
    this.dangerY = this.bowlTop + 28;

    this.sequencer = new NoteSequencer(opts.song.notes);
    this.ripples = [];
    this.particles = [];
    this.balls = [];
    this.simTime = 0;
    this.finishAt = null;
    this.lastNote = '';
    this.nextDropAt = 0.35;
    this.nextPreviewTier = this.randomDropTier();
    this.mergeCount = 0;
    this.maxTierPresent = 0;
    this.nextId = 1;
    this.lastMergeX = null;
    this.lastWallHitAt = -10;
    this.overflowed = false;
    this.celebratedMax = false;
    this.hook = null;
  }

  private randomDropTier(): number {
    // Bias toward small tiers so the bowl fills gradually.
    const r = this.rng();
    const maxSpawn = Math.min(3, this.tierCount - 1);
    if (r < 0.55) return 1;
    if (r < 0.85) return Math.min(2, maxSpawn);
    return maxSpawn;
  }

  private spawnBall(tier: number, x: number, y: number, cooling = 0.25): MergeBall {
    const radius = tierRadius(tier);
    const ball: MergeBall = {
      id: this.nextId++,
      x,
      y,
      vx: rngFloat(this.rng, -20, 20),
      vy: 0,
      tier,
      radius,
      cooling,
      colour: tierColour(tier, this.tierCount),
    };
    this.balls.push(ball);
    this.maxTierPresent = Math.max(this.maxTierPresent, tier);
    return ball;
  }

  private emitPop(x: number, y: number, colour: string, tier: number): void {
    const n = 10 + tier * 2;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + this.rng() * 0.2;
      const speed = 80 + this.rng() * 140 + tier * 12;
      this.particles.push({
        x,
        y,
        vx: Math.cos(a) * speed,
        vy: Math.sin(a) * speed - 40,
        born: this.simTime,
        colour,
      });
    }
    if (this.shared?.flash) {
      this.ripples.push({
        x,
        y,
        born: this.simTime,
        strength: Math.min(1, 0.4 + tier * 0.08),
      });
    }
  }

  private resolveBallBall(iterations: number): void {
    const restitution = Math.min(0.35, Math.max(0.05, (this.shared?.bounciness ?? 0.9) * 0.25));
    for (let iter = 0; iter < iterations; iter++) {
      for (let i = 0; i < this.balls.length; i++) {
        for (let j = i + 1; j < this.balls.length; j++) {
          const a = this.balls[i];
          const b = this.balls[j];
          const dx = b.x - a.x;
          const dy = b.y - a.y;
          const dist = Math.hypot(dx, dy);
          const minDist = a.radius + b.radius;
          if (dist >= minDist || dist < 1e-8) continue;

          const nx = dx / dist;
          const ny = dy / dist;
          const overlap = minDist - dist;
          // Mass ~ area.
          const ma = a.radius * a.radius;
          const mb = b.radius * b.radius;
          const inv = 1 / (ma + mb);
          a.x -= nx * overlap * mb * inv;
          a.y -= ny * overlap * mb * inv;
          b.x += nx * overlap * ma * inv;
          b.y += ny * overlap * ma * inv;

          const rvx = a.vx - b.vx;
          const rvy = a.vy - b.vy;
          // n points a→b; approaching balls have vn > 0.
          const vn = rvx * nx + rvy * ny;
          if (vn > 0) {
            const impulse = ((1 + restitution) * vn) / (1 / ma + 1 / mb);
            a.vx -= (impulse / ma) * nx;
            a.vy -= (impulse / ma) * ny;
            b.vx += (impulse / mb) * nx;
            b.vy += (impulse / mb) * ny;
          }
        }
      }
    }
  }

  private resolveWalls(events: SoundEvent[]): void {
    const left = this.bowlLeft;
    const right = this.bowlRight;
    const bottom = this.bowlBottom;
    const restitution = 0.25;
    const friction = 0.92;

    for (const b of this.balls) {
      let wallHit = false;
      let hitX = b.x;
      let hitY = b.y;
      let hitSpeed = 0;

      // Left wall.
      if (b.x - b.radius < left) {
        const pen = left - (b.x - b.radius);
        b.x += pen;
        if (b.vx < 0) {
          hitSpeed = Math.max(hitSpeed, -b.vx);
          b.vx = -b.vx * restitution;
          wallHit = true;
          hitX = left;
          hitY = b.y;
        }
        b.vy *= friction;
      }
      // Right wall.
      if (b.x + b.radius > right) {
        const pen = b.x + b.radius - right;
        b.x -= pen;
        if (b.vx > 0) {
          hitSpeed = Math.max(hitSpeed, b.vx);
          b.vx = -b.vx * restitution;
          wallHit = true;
          hitX = right;
          hitY = b.y;
        }
        b.vy *= friction;
      }
      // Flat bottom.
      if (b.y + b.radius > bottom) {
        const pen = b.y + b.radius - bottom;
        b.y -= pen;
        if (b.vy > 0) {
          hitSpeed = Math.max(hitSpeed, b.vy);
          b.vy = -b.vy * restitution;
          wallHit = true;
          hitX = b.x;
          hitY = bottom;
        }
        b.vx *= friction;
        if (Math.abs(b.vy) < 18) b.vy = 0;
      }

      if (wallHit && hitSpeed > 90 && this.simTime - this.lastWallHitAt > 0.14) {
        this.lastWallHitAt = this.simTime;
        const peek = this.sequencer.peek() ?? 48;
        const midi = Math.max(36, peek - 12);
        events.push({
          voice: 1,
          velocity: Math.min(0.45, velocityFromImpactSpeed(hitSpeed) * 0.35),
          x: hitX,
          y: hitY,
          midi,
        });
      }
    }
  }

  private tryMerges(events: SoundEvent[]): void {
    let merged = true;
    while (merged) {
      merged = false;
      outer: for (let i = 0; i < this.balls.length; i++) {
        for (let j = i + 1; j < this.balls.length; j++) {
          const a = this.balls[i];
          const b = this.balls[j];
          if (a.tier !== b.tier) continue;
          if (a.cooling > 0 || b.cooling > 0) continue;
          const dist = Math.hypot(b.x - a.x, b.y - a.y);
          if (dist > a.radius + b.radius + 1.5) continue;

          const mx = (a.x + b.x) / 2;
          const my = (a.y + b.y) / 2;
          const nextTier = a.tier + 1;
          const colour = a.colour;
          this.emitPop(mx, my, colour, a.tier);
          this.balls.splice(j, 1);
          this.balls.splice(i, 1);
          this.mergeCount += 1;
          this.lastMergeX = mx;
          merged = true;

          const note = this.sequencer.next();
          if (note !== null) {
            this.lastNote = midiToName(note);
            events.push({
              voice: 0,
              velocity: Math.min(1, 0.45 + a.tier * 0.08),
              x: mx,
              y: my,
              midi: note,
            });
            if (this.sequencer.finished && this.finishAt === null) {
              this.finishAt = this.simTime + FINISH_TAIL_SECONDS;
              this.hook = this.hook ?? 'Song complete';
            }
          } else if (this.sequencer.finished && this.finishAt === null) {
            this.finishAt = this.simTime + FINISH_TAIL_SECONDS;
          }

          if (nextTier <= this.tierCount) {
            this.spawnBall(nextTier, mx, my, 0.35);
            if (nextTier === this.tierCount && !this.celebratedMax) {
              this.celebratedMax = true;
              this.hook = `Tier ${this.tierCount}!`;
              if (this.finishAt === null) {
                this.finishAt = this.simTime + Math.min(FINISH_TAIL_SECONDS, 1.1);
              }
            }
          } else {
            // Cap: visual pop already emitted; no higher ball.
            this.maxTierPresent = Math.max(this.maxTierPresent, this.tierCount);
            if (!this.celebratedMax) {
              this.celebratedMax = true;
              this.hook = `Tier ${this.tierCount}!`;
              if (this.finishAt === null) {
                this.finishAt = this.simTime + Math.min(FINISH_TAIL_SECONDS, 1.1);
              }
            }
          }
          break outer;
        }
      }
    }
  }

  private dropNext(): void {
    const margin = tierRadius(this.nextPreviewTier) + 4;
    let x: number;
    if (this.lastMergeX !== null && this.rng() < 0.35) {
      x = this.lastMergeX + rngFloat(this.rng, -30, 30);
    } else {
      x = rngFloat(this.rng, this.bowlLeft + margin, this.bowlRight - margin);
    }
    x = Math.max(this.bowlLeft + margin, Math.min(this.bowlRight - margin, x));
    const y = this.bowlTop + margin + 4;
    this.spawnBall(this.nextPreviewTier, x, y, 0.2);
    this.nextPreviewTier = this.randomDropTier();
    this.nextDropAt = this.simTime + this.dropInterval;
  }

  private checkOverflow(): void {
    for (const b of this.balls) {
      if (b.cooling > 0.05) continue;
      if (b.y - b.radius < this.dangerY && Math.abs(b.vy) < 40 && Math.abs(b.vx) < 40) {
        // Settled above danger line → overflow.
        this.overflowed = true;
        this.hook = 'Overflow!';
        if (this.finishAt === null) {
          this.finishAt = this.simTime + 0.9;
        }
        return;
      }
    }
  }

  step(dt: number): SoundEvent[] {
    if (!this.shared || !this.song) return [];
    if (this.finishAt !== null && this.simTime >= this.finishAt) return [];

    this.simTime += dt;
    const events: SoundEvent[] = [];
    const gravity = this.shared.gravity * this.gravityScale;

    for (const b of this.balls) {
      if (b.cooling > 0) b.cooling = Math.max(0, b.cooling - dt);
      b.vy += gravity * dt;
      b.vx *= 0.999;
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      // Soft speed clamp for stacking stability.
      const sp = Math.hypot(b.vx, b.vy);
      const maxSp = this.shared.targetSpeed * 0.85;
      if (sp > maxSp) {
        b.vx = (b.vx / sp) * maxSp;
        b.vy = (b.vy / sp) * maxSp;
      }
    }

    this.resolveBallBall(6);
    this.resolveWalls(events);
    this.tryMerges(events);

    if (!this.overflowed && this.finishAt === null && this.simTime >= this.nextDropAt) {
      this.dropNext();
    }

    if (!this.overflowed) this.checkOverflow();

    for (const p of this.particles) {
      p.vy += gravity * 0.35 * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
    }
    this.particles = this.particles.filter((p) => this.simTime - p.born < 0.7);

    return events;
  }

  draw(ctx: CanvasRenderingContext2D, simTime: number, theme: Theme): void {
    const song = this.song;
    fillBackground(ctx, theme);

    const hook = this.hookText();
    if (hook) {
      drawTitle(ctx, theme, hook, song?.title ?? 'Merge');
    } else if (song) {
      drawTitle(ctx, theme, song.title, 'Merge');
    }

    // Next-ball preview.
    const previewR = tierRadius(this.nextPreviewTier);
    const previewX = STAGE_WIDTH / 2;
    const previewY = 168;
    ctx.fillStyle = theme.subtext;
    ctx.font = '500 14px Inter, system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('next', previewX, previewY - previewR - 10);
    drawBall(
      ctx,
      { x: previewX, y: previewY, vx: 0, vy: 0, radius: previewR * 0.85 },
      tierColour(this.nextPreviewTier, this.tierCount),
    );
    if (this.showLabels) {
      ctx.fillStyle = '#1a1a1a';
      ctx.font = `700 ${Math.round(previewR * 0.7)}px Inter, system-ui, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(String(this.nextPreviewTier), previewX, previewY + 1);
      ctx.textBaseline = 'alphabetic';
    }

    // Bowl: U-shape (walls + bottom).
    const left = this.bowlLeft;
    const right = this.bowlRight;
    const bottom = this.bowlBottom;
    const top = this.bowlTop;

    ctx.beginPath();
    ctx.moveTo(left, top);
    ctx.lineTo(left, bottom);
    ctx.lineTo(right, bottom);
    ctx.lineTo(right, top);
    ctx.strokeStyle = theme.ringGlow;
    ctx.lineWidth = 14;
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(left, top);
    ctx.lineTo(left, bottom);
    ctx.lineTo(right, bottom);
    ctx.lineTo(right, top);
    ctx.strokeStyle = theme.ring;
    ctx.lineWidth = 5;
    ctx.stroke();

    // Inner floor tint.
    ctx.fillStyle = hexWithAlpha(theme.ring, 0.08);
    ctx.fillRect(left, top, right - left, bottom - top);

    // Danger line.
    ctx.strokeStyle = hexWithAlpha(theme.ripple, this.overflowed ? 0.9 : 0.35);
    ctx.lineWidth = 2;
    ctx.setLineDash([6, 6]);
    ctx.beginPath();
    ctx.moveTo(left + 8, this.dangerY);
    ctx.lineTo(right - 8, this.dangerY);
    ctx.stroke();
    ctx.setLineDash([]);

    this.ripples = drawRipples(ctx, this.ripples, simTime, theme);

    for (const b of this.balls) {
      drawBall(ctx, b, b.colour);
      if (this.showLabels) {
        ctx.fillStyle = '#1a1a1a';
        const size = Math.max(11, Math.round(b.radius * 0.85));
        ctx.font = `700 ${size}px Inter, system-ui, sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(String(b.tier), b.x, b.y + 1);
        ctx.textBaseline = 'alphabetic';
      }
    }

    for (const p of this.particles) {
      const age = (simTime - p.born) / 0.7;
      ctx.beginPath();
      ctx.arc(p.x, p.y, 4 * (1 - age) + 1.2, 0, Math.PI * 2);
      ctx.globalAlpha = Math.max(0, 1 - age);
      ctx.fillStyle = p.colour;
      ctx.fill();
      ctx.globalAlpha = 1;
    }

    const prog = this.progress();
    drawProgressBar(ctx, theme, prog.fraction);
  }

  isFinished(): boolean {
    return this.finishAt !== null && this.simTime >= this.finishAt;
  }

  progress(): { label: string; fraction: number } {
    const noteFrac =
      this.sequencer.total === 0 ? 0 : this.sequencer.played / this.sequencer.total;
    const tierFrac = this.maxTierPresent / Math.max(1, this.tierCount);
    if (this.overflowed) {
      return { label: 'Overflow!', fraction: 1 };
    }
    return {
      label: `Merges ${this.mergeCount} · Tier ${this.maxTierPresent}/${this.tierCount} · Note ${this.sequencer.played}/${this.sequencer.total}`,
      fraction: Math.min(1, Math.max(noteFrac, tierFrac * 0.85)),
    };
  }

  hookText(): string | null {
    return this.hook;
  }

  lastNoteName(): string {
    return this.lastNote;
  }

  getMergeCount(): number {
    return this.mergeCount;
  }

  getMaxTierPresent(): number {
    return this.maxTierPresent;
  }

  getSimTime(): number {
    return this.simTime;
  }

  getBalls(): ReadonlyArray<Readonly<MergeBall>> {
    return this.balls;
  }
}

export const mergeStyle: StyleFactory = {
  id: 'merge',
  title: 'Merge',
  description:
    'Matching balls fuse into bigger tiers — chain reactions in a bowl.',
  params: PARAMS,
  create: () => new MergeScene(),
};

export type { MergeScene };
