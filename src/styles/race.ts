/**
 * Race: two or more balls compete — first to finish wins.
 * Variants: pegs (shared vertical peg field) or rings (mini ring-escape lanes).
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
  drawRipples,
  drawTitle,
  drawTrail,
  fillBackground,
  hexWithAlpha,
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
    key: 'racerCount',
    label: 'Racers',
    type: 'range',
    min: 2,
    max: 4,
    step: 1,
    default: 2,
  },
  {
    key: 'variant',
    label: 'Race type',
    type: 'select',
    options: [
      { value: 'pegs', label: 'Peg drop' },
      { value: 'rings', label: 'Ring escape' },
    ],
    default: 'pegs',
  },
  {
    key: 'nameA',
    label: 'Name A',
    type: 'text',
    default: 'AURA',
  },
  {
    key: 'nameB',
    label: 'Name B',
    type: 'text',
    default: 'NOVA',
  },
  {
    key: 'colourA',
    label: 'Colour A',
    type: 'color',
    default: '#ff6b6b',
  },
  {
    key: 'colourB',
    label: 'Colour B',
    type: 'color',
    default: '#4ecdc4',
  },
  {
    key: 'speedSpread',
    label: 'Speed spread',
    type: 'range',
    min: 0,
    max: 0.25,
    step: 0.01,
    default: 0.08,
  },
];

type RaceVariant = 'pegs' | 'rings';

const EXTRA_NAMES = ['LUX', 'ZEN'] as const;
const EXTRA_COLOURS = ['#f7b731', '#a55eea'] as const;

interface Peg {
  x: number;
  y: number;
  radius: number;
}

interface RaceRing {
  radius: number;
  angle: number;
  direction: number;
  gapHalf: number;
  cleared: boolean;
}

interface Racer {
  index: number;
  name: string;
  colour: string;
  ball: BallState;
  trail: Array<{ x: number; y: number; colour?: string }>;
  /** For pegs: 0..1 based on y descent. For rings: rings cleared / total. */
  progress: number;
  finished: boolean;
  /** Pegs lane centre X (or rings arena centre). */
  cx: number;
  cy: number;
  /** Rings variant only. */
  rings: RaceRing[];
  /** Speed multiplier from seed spread (fair initial conditions). */
  speedMul: number;
}

interface LaneBounds {
  left: number;
  right: number;
  top: number;
  bottom: number;
}

function num(params: Record<string, unknown>, key: string, fallback: number): number {
  const v = params[key];
  return typeof v === 'number' && Number.isFinite(v) ? v : fallback;
}

function str(params: Record<string, unknown>, key: string, fallback: string): string {
  const v = params[key];
  return typeof v === 'string' ? v : fallback;
}

function normAngle(a: number): number {
  const twoPi = Math.PI * 2;
  let x = a % twoPi;
  if (x < 0) x += twoPi;
  return x;
}

function angleDelta(a: number, b: number): number {
  let d = normAngle(a) - normAngle(b);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return Math.abs(d);
}

class RaceScene implements StyleScene {
  readonly id = 'race';
  readonly title = 'Race';
  readonly description =
    'Pick a side — first ball to finish wins. Peg drop or ring escape.';
  readonly params = PARAMS;

  private song: Song | null = null;
  private shared: SharedPhysics | null = null;
  private sequencer = new NoteSequencer([]);
  private ripples: Ripple[] = [];
  private racers: Racer[] = [];
  private pegs: Peg[] = [];
  private variant: RaceVariant = 'pegs';
  private simTime = 0;
  private finishAt: number | null = null;
  private winnerIndex: number | null = null;
  private lastNote = '';
  private lane: LaneBounds = { left: 40, right: 500, top: 180, bottom: 880 };
  private pegFinishY = 860;

  reset(opts: StyleResetOpts): void {
    this.song = opts.song;
    this.shared = opts.shared;
    const rng = createRng(opts.seed);

    const count = Math.max(2, Math.min(4, Math.round(num(opts.params, 'racerCount', 2))));
    const variantRaw = str(opts.params, 'variant', 'pegs');
    this.variant = variantRaw === 'rings' ? 'rings' : 'pegs';
    const speedSpread = Math.max(0, Math.min(0.25, num(opts.params, 'speedSpread', 0.08)));

    const names = [
      str(opts.params, 'nameA', 'AURA') || 'AURA',
      str(opts.params, 'nameB', 'NOVA') || 'NOVA',
      EXTRA_NAMES[0],
      EXTRA_NAMES[1],
    ];
    const colours = [
      str(opts.params, 'colourA', '#ff6b6b') || '#ff6b6b',
      str(opts.params, 'colourB', '#4ecdc4') || '#4ecdc4',
      EXTRA_COLOURS[0],
      EXTRA_COLOURS[1],
    ];

    this.sequencer = new NoteSequencer(opts.song.notes);
    this.ripples = [];
    this.simTime = 0;
    this.finishAt = null;
    this.winnerIndex = null;
    this.lastNote = '';
    this.pegs = [];
    this.racers = [];

    if (this.variant === 'pegs') {
      this.setupPegs(opts, rng, count, names, colours, speedSpread);
    } else {
      this.setupRings(opts, rng, count, names, colours, speedSpread);
    }
  }

  private setupPegs(
    opts: StyleResetOpts,
    rng: Rng,
    count: number,
    names: string[],
    colours: string[],
    speedSpread: number,
  ): void {
    this.lane = { left: 48, right: STAGE_WIDTH - 48, top: 190, bottom: 900 };
    this.pegFinishY = this.lane.bottom - 20;
    const shared = opts.shared;
    const width = this.lane.right - this.lane.left;
    const pegR = 9;
    const cols = 7;
    const rows = 11;
    const xStep = width / (cols + 1);
    const yStep = (this.lane.bottom - this.lane.top - 80) / (rows + 1);

    for (let row = 0; row < rows; row++) {
      const offset = row % 2 === 0 ? 0 : xStep * 0.5;
      const colsThis = row % 2 === 0 ? cols : cols - 1;
      for (let col = 0; col < colsThis; col++) {
        const x = this.lane.left + xStep + col * xStep + offset;
        const y = this.lane.top + 50 + row * yStep + (rng() - 0.5) * 6;
        this.pegs.push({ x, y, radius: pegR });
      }
    }

    const startY = this.lane.top + 18;
    const spacing = width / (count + 1);
    for (let i = 0; i < count; i++) {
      const speedMul = 1 + (rng() * 2 - 1) * speedSpread;
      const lateral = (rng() - 0.5) * 28;
      const cx = this.lane.left + spacing * (i + 1) + lateral;
      const ball: BallState = {
        x: cx,
        y: startY,
        vx: (rng() - 0.5) * 40,
        vy: shared.targetSpeed * 0.22 * speedMul,
        radius: 16,
      };
      this.racers.push({
        index: i,
        name: names[i],
        colour: colours[i],
        ball,
        trail: [],
        progress: 0,
        finished: false,
        cx,
        cy: (this.lane.top + this.lane.bottom) / 2,
        rings: [],
        speedMul,
      });
    }
  }

  private setupRings(
    opts: StyleResetOpts,
    rng: Rng,
    count: number,
    names: string[],
    colours: string[],
    speedSpread: number,
  ): void {
    const shared = opts.shared;
    // Stack arenas vertically in the tall 540×960 frame.
    const marginTop = 175;
    const marginBottom = 70;
    const available = STAGE_HEIGHT - marginTop - marginBottom;
    const slotH = available / count;
    const ringRadius = Math.min(88, slotH * 0.38, STAGE_WIDTH * 0.28);

    for (let i = 0; i < count; i++) {
      const speedMul = 1 + (rng() * 2 - 1) * speedSpread;
      const cx = STAGE_WIDTH / 2 + (rng() - 0.5) * 12;
      const cy = marginTop + slotH * (i + 0.5);
      const ringCount = 2;
      const rings: RaceRing[] = [];
      for (let r = 0; r < ringCount; r++) {
        rings.push({
          radius: ringRadius - r * (ringRadius * 0.38),
          angle: rng() * Math.PI * 2,
          direction: (i + r) % 2 === 0 ? 1 : -1,
          gapHalf: ((22 + rng() * 10) * Math.PI) / 180 / 2,
          cleared: false,
        });
      }
      rings.sort((a, b) => a.radius - b.radius);

      const innermost = rings[0];
      const startAngle = 0.55 + rng() * 0.4;
      const speed = shared.targetSpeed * 0.85 * speedMul;
      const ball: BallState = {
        x: cx - innermost.radius * 0.4,
        y: cy - innermost.radius * 0.45,
        vx: Math.cos(startAngle) * speed,
        vy: Math.sin(startAngle) * speed * 0.35,
        radius: 14,
      };

      this.racers.push({
        index: i,
        name: names[i],
        colour: colours[i],
        ball,
        trail: [],
        progress: 0,
        finished: false,
        cx,
        cy,
        rings,
        speedMul,
      });
    }
  }

  private resolvePegCollision(ball: BallState, peg: Peg, shared: SharedPhysics): number | null {
    const dx = ball.x - peg.x;
    const dy = ball.y - peg.y;
    const dist = Math.hypot(dx, dy);
    const minDist = ball.radius + peg.radius;
    if (dist >= minDist || dist === 0) return null;

    const nx = dx / dist;
    const ny = dy / dist;
    ball.x = peg.x + nx * minDist;
    ball.y = peg.y + ny * minDist;
    const vn = ball.vx * nx + ball.vy * ny;
    if (vn >= 0) return null;

    const restitution = Math.min(1, Math.max(0.55, shared.bounciness));
    ball.vx -= (1 + restitution) * vn * nx;
    ball.vy -= (1 + restitution) * vn * ny;
    // Keep some downward bias so the race progresses.
    if (ball.vy < 40) ball.vy = 40 + Math.abs(vn) * 0.15;
    const current = speedOf(ball);
    const target = shared.targetSpeed * 0.55;
    if (current > 0 && current > target * 1.8) {
      const scale = (target * 1.8) / current;
      ball.vx *= scale;
      ball.vy *= scale;
    }
    return Math.abs(vn);
  }

  private stepPegs(dt: number, events: SoundEvent[]): void {
    const shared = this.shared!;
    for (const racer of this.racers) {
      if (racer.finished) {
        racer.ball.vy += shared.gravity * dt;
        racer.ball.x += racer.ball.vx * dt;
        racer.ball.y += racer.ball.vy * dt;
        continue;
      }

      racer.ball.vy += shared.gravity * dt;
      racer.ball.x += racer.ball.vx * dt;
      racer.ball.y += racer.ball.vy * dt;

      // Side walls of the shared arena.
      const left = this.lane.left + racer.ball.radius;
      const right = this.lane.right - racer.ball.radius;
      if (racer.ball.x < left) {
        racer.ball.x = left;
        const impactSpeed = Math.abs(racer.ball.vx);
        racer.ball.vx = impactSpeed * shared.bounciness;
        this.emitImpact(events, racer, racer.ball.x, racer.ball.y, impactSpeed);
      } else if (racer.ball.x > right) {
        racer.ball.x = right;
        const impactSpeed = Math.abs(racer.ball.vx);
        racer.ball.vx = -impactSpeed * shared.bounciness;
        this.emitImpact(events, racer, racer.ball.x, racer.ball.y, impactSpeed);
      }

      // Top bounce (soft).
      const top = this.lane.top + racer.ball.radius;
      if (racer.ball.y < top) {
        racer.ball.y = top;
        if (racer.ball.vy < 0) racer.ball.vy = -racer.ball.vy * 0.4;
      }

      for (const peg of this.pegs) {
        const impactSpeed = this.resolvePegCollision(racer.ball, peg, shared);
        if (impactSpeed !== null && impactSpeed > 30) {
          this.emitImpact(events, racer, peg.x, peg.y, impactSpeed);
        }
      }

      const travel = this.pegFinishY - this.lane.top;
      racer.progress = Math.min(
        1,
        Math.max(0, (racer.ball.y - this.lane.top) / travel),
      );

      if (racer.ball.y >= this.pegFinishY) {
        racer.finished = true;
        racer.progress = 1;
        if (this.winnerIndex === null) {
          this.winnerIndex = racer.index;
          if (this.finishAt === null) {
            this.finishAt = this.simTime + FINISH_TAIL_SECONDS;
          }
        }
      }

      racer.trail.push({
        x: racer.ball.x,
        y: racer.ball.y,
        colour: racer.colour,
      });
      while (racer.trail.length > shared.trailLength) racer.trail.shift();
    }
  }

  private stepRings(dt: number, events: SoundEvent[]): void {
    const shared = this.shared!;
    const spinSpeed = 0.95;

    for (const racer of this.racers) {
      for (const ring of racer.rings) {
        if (!ring.cleared) {
          ring.angle = normAngle(ring.angle + ring.direction * spinSpeed * racer.speedMul * dt);
        }
      }

      if (racer.finished) {
        racer.ball.vy += shared.gravity * dt;
        racer.ball.x += racer.ball.vx * dt;
        racer.ball.y += racer.ball.vy * dt;
        continue;
      }

      racer.ball.vy += shared.gravity * dt;
      racer.ball.x += racer.ball.vx * dt;
      racer.ball.y += racer.ball.vy * dt;

      const active = racer.rings.filter((r) => !r.cleared);
      const ring = active[0];
      if (!ring) {
        racer.finished = true;
        racer.progress = 1;
        if (this.winnerIndex === null) {
          this.winnerIndex = racer.index;
          if (this.finishAt === null) {
            this.finishAt = this.simTime + FINISH_TAIL_SECONDS;
          }
        }
        continue;
      }

      const dx = racer.ball.x - racer.cx;
      const dy = racer.ball.y - racer.cy;
      const dist = Math.hypot(dx, dy);
      const maxDist = ring.radius - racer.ball.radius;

      if (dist > maxDist && dist > 0) {
        const nx = dx / dist;
        const ny = dy / dist;
        const contactAngle = Math.atan2(ny, nx);
        const inGap = angleDelta(contactAngle, ring.angle) <= ring.gapHalf;

        if (inGap) {
          if (dist > ring.radius) {
            ring.cleared = true;
            const cleared = racer.rings.filter((r) => r.cleared).length;
            racer.progress = cleared / racer.rings.length;
            if (racer.rings.every((r) => r.cleared)) {
              racer.finished = true;
              racer.progress = 1;
              if (this.winnerIndex === null) {
                this.winnerIndex = racer.index;
                if (this.finishAt === null) {
                  this.finishAt = this.simTime + FINISH_TAIL_SECONDS;
                }
              }
            }
          }
        } else {
          racer.ball.x = racer.cx + nx * maxDist;
          racer.ball.y = racer.cy + ny * maxDist;
          const vn = racer.ball.vx * nx + racer.ball.vy * ny;
          if (vn > 0) {
            const restitution = Math.min(1, Math.max(0, shared.bounciness));
            racer.ball.vx -= (1 + restitution) * vn * nx;
            racer.ball.vy -= (1 + restitution) * vn * ny;
            const current = speedOf(racer.ball);
            const target = shared.targetSpeed * racer.speedMul;
            if (current > 0) {
              const eased = current + (target - current) * 0.45;
              const clamped = Math.min(target * 1.6, Math.max(target * 0.55, eased));
              racer.ball.vx = (racer.ball.vx / current) * clamped;
              racer.ball.vy = (racer.ball.vy / current) * clamped;
            }
            if (vn > 30) {
              const impactX = racer.cx + nx * ring.radius;
              const impactY = racer.cy + ny * ring.radius;
              this.emitImpact(events, racer, impactX, impactY, vn);
            }
          }
        }
      }

      const cleared = racer.rings.filter((r) => r.cleared).length;
      if (!racer.finished) {
        racer.progress = cleared / Math.max(1, racer.rings.length);
      }

      racer.trail.push({
        x: racer.ball.x,
        y: racer.ball.y,
        colour: racer.colour,
      });
      while (racer.trail.length > shared.trailLength) racer.trail.shift();
    }
  }

  private emitImpact(
    events: SoundEvent[],
    racer: Racer,
    x: number,
    y: number,
    impactSpeed: number,
  ): void {
    const shared = this.shared;
    const velocity = velocityFromImpactSpeed(impactSpeed);
    if (shared?.flash) {
      this.ripples.push({
        x,
        y,
        born: this.simTime,
        strength: velocity,
      });
    }
    // Shared melody: any racer hit advances the sequencer.
    const note = this.sequencer.next();
    if (note !== null) {
      this.lastNote = midiToName(note);
      events.push({
        voice: racer.index,
        velocity,
        x,
        y,
        midi: note,
      });
    }
  }

  step(dt: number): SoundEvent[] {
    if (!this.shared || !this.song) return [];
    if (this.finishAt !== null && this.simTime >= this.finishAt) return [];

    this.simTime += dt;
    const events: SoundEvent[] = [];

    if (this.variant === 'pegs') {
      this.stepPegs(dt, events);
    } else {
      this.stepRings(dt, events);
    }

    // Soft finish if song ends and someone is clearly ahead after long run.
    if (
      this.sequencer.finished &&
      this.winnerIndex === null &&
      this.finishAt === null &&
      this.simTime > 45
    ) {
      let best = 0;
      let bestIdx = 0;
      for (const r of this.racers) {
        if (r.progress > best) {
          best = r.progress;
          bestIdx = r.index;
        }
      }
      this.winnerIndex = bestIdx;
      this.racers[bestIdx].finished = true;
      this.finishAt = this.simTime + FINISH_TAIL_SECONDS;
    }

    return events;
  }

  draw(ctx: CanvasRenderingContext2D, simTime: number, theme: Theme): void {
    const shared = this.shared;
    const song = this.song;
    fillBackground(ctx, theme);

    const hook = this.hookText();
    if (hook) {
      drawTitle(ctx, theme, hook, song?.title ?? 'Race');
    } else if (song) {
      drawTitle(ctx, theme, song.title, song.composer);
    }

    if (this.variant === 'pegs') {
      this.drawPegArena(ctx, theme);
    } else {
      this.drawRingArenas(ctx, theme);
    }

    this.ripples = drawRipples(ctx, this.ripples, simTime, theme);

    for (const racer of this.racers) {
      if (shared?.trail) {
        drawTrail(ctx, racer.trail, racer.colour, racer.ball.radius);
      }
      drawBall(ctx, racer.ball, racer.colour);
      // Name label near ball.
      ctx.textAlign = 'center';
      ctx.font = '700 13px Inter, system-ui, sans-serif';
      ctx.fillStyle = hexWithAlpha(racer.colour, 0.95);
      ctx.fillText(racer.name, racer.ball.x, racer.ball.y - racer.ball.radius - 10);
    }

    this.drawRacerBars(ctx, theme);

    if (this.winnerIndex !== null) {
      const winner = this.racers[this.winnerIndex];
      if (winner) {
        ctx.textAlign = 'center';
        ctx.font = '800 42px Inter, system-ui, sans-serif';
        ctx.fillStyle = hexWithAlpha(winner.colour, 0.95);
        ctx.fillText(`${winner.name} WINS!`, STAGE_WIDTH / 2, STAGE_HEIGHT / 2 - 20);
        ctx.font = '600 18px Inter, system-ui, sans-serif';
        ctx.fillStyle = theme.subtext;
        ctx.fillText('Near-photo finish', STAGE_WIDTH / 2, STAGE_HEIGHT / 2 + 18);
      }
    }

    const prog = this.progress();
    drawProgressBar(ctx, theme, prog.fraction);
  }

  private drawPegArena(ctx: CanvasRenderingContext2D, theme: Theme): void {
    const { left, right, top, bottom } = this.lane;
    // Soft lane trough.
    ctx.fillStyle = hexWithAlpha(theme.ring, 0.08);
    ctx.fillRect(left, top, right - left, bottom - top);

    ctx.strokeStyle = hexWithAlpha(theme.ring, 0.45);
    ctx.lineWidth = 3;
    ctx.strokeRect(left, top, right - left, bottom - top);

    // Finish line.
    ctx.setLineDash([8, 6]);
    ctx.beginPath();
    ctx.moveTo(left, this.pegFinishY);
    ctx.lineTo(right, this.pegFinishY);
    ctx.strokeStyle = hexWithAlpha(theme.ripple, 0.7);
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.setLineDash([]);

    for (const peg of this.pegs) {
      const g = ctx.createRadialGradient(
        peg.x - 2,
        peg.y - 2,
        1,
        peg.x,
        peg.y,
        peg.radius,
      );
      g.addColorStop(0, shade(theme.ring, 40));
      g.addColorStop(1, shade(theme.ring, -30));
      ctx.beginPath();
      ctx.arc(peg.x, peg.y, peg.radius, 0, Math.PI * 2);
      ctx.fillStyle = g;
      ctx.fill();
    }
  }

  private drawRingArenas(ctx: CanvasRenderingContext2D, theme: Theme): void {
    for (const racer of this.racers) {
      // Subtle arena plate.
      ctx.beginPath();
      const outer = racer.rings[racer.rings.length - 1]?.radius ?? 80;
      ctx.arc(racer.cx, racer.cy, outer + 18, 0, Math.PI * 2);
      ctx.fillStyle = hexWithAlpha(racer.colour, 0.06);
      ctx.fill();

      ctx.textAlign = 'center';
      ctx.font = '700 14px Inter, system-ui, sans-serif';
      ctx.fillStyle = hexWithAlpha(racer.colour, 0.85);
      ctx.fillText(racer.name, racer.cx, racer.cy - outer - 22);

      for (const ring of racer.rings) {
        if (ring.cleared) continue;
        const gap = ring.angle;
        const half = ring.gapHalf;
        const a0 = gap + half;
        const a1 = gap - half + Math.PI * 2;

        ctx.beginPath();
        ctx.arc(racer.cx, racer.cy, ring.radius, a0, a1);
        ctx.strokeStyle = hexWithAlpha(racer.colour, 0.35);
        ctx.lineWidth = 12;
        ctx.stroke();

        ctx.beginPath();
        ctx.arc(racer.cx, racer.cy, ring.radius, a0, a1);
        ctx.strokeStyle = hexWithAlpha(racer.colour, 0.9);
        ctx.lineWidth = 4;
        ctx.stroke();

        // Gap edge dots.
        for (const edge of [gap - half, gap + half]) {
          const ex = racer.cx + Math.cos(edge) * ring.radius;
          const ey = racer.cy + Math.sin(edge) * ring.radius;
          ctx.beginPath();
          ctx.arc(ex, ey, 5, 0, Math.PI * 2);
          ctx.fillStyle = hexWithAlpha(theme.ripple, 0.85);
          ctx.fill();
        }
      }
    }
  }

  private drawRacerBars(ctx: CanvasRenderingContext2D, _theme: Theme): void {
    const barW = STAGE_WIDTH - 96;
    const startX = 48;
    const baseY = 158;
    const rowH = 14;
    for (let i = 0; i < this.racers.length; i++) {
      const r = this.racers[i];
      const y = baseY + i * (rowH + 6);
      ctx.fillStyle = hexWithAlpha(r.colour, 0.18);
      ctx.fillRect(startX, y, barW, rowH);
      ctx.fillStyle = hexWithAlpha(r.colour, 0.85);
      ctx.fillRect(startX, y, barW * Math.min(1, Math.max(0, r.progress)), rowH);
      ctx.fillStyle = '#ffffff';
      ctx.font = '600 11px Inter, system-ui, sans-serif';
      ctx.textAlign = 'left';
      ctx.fillText(r.name, startX + 6, y + 10);
    }
  }

  isFinished(): boolean {
    return this.finishAt !== null && this.simTime >= this.finishAt;
  }

  progress(): { label: string; fraction: number } {
    const maxProg = this.racers.reduce((m, r) => Math.max(m, r.progress), 0);
    const winner =
      this.winnerIndex !== null ? this.racers[this.winnerIndex]?.name : null;
    return {
      label: winner
        ? `${winner} wins!`
        : `Race · Note ${this.sequencer.played}/${this.sequencer.total}`,
      fraction: this.winnerIndex !== null ? 1 : maxProg,
    };
  }

  hookText(): string | null {
    if (this.winnerIndex !== null) {
      const winner = this.racers[this.winnerIndex];
      return winner ? `${winner.name} WINS!` : 'FINISH!';
    }
    return 'Pick a side!';
  }

  lastNoteName(): string {
    return this.lastNote;
  }

  getWinnerIndex(): number | null {
    return this.winnerIndex;
  }

  getProgresses(): number[] {
    return this.racers.map((r) => r.progress);
  }

  getSimTime(): number {
    return this.simTime;
  }
}

export const raceStyle: StyleFactory = {
  id: 'race',
  title: 'Race',
  description:
    'Pick a side — first ball to finish wins. Peg drop or ring escape.',
  params: PARAMS,
  create: () => new RaceScene(),
};

export type { RaceScene };
