/**
 * Breaker: each hit chips a wall segment until it shatters and the ball escapes.
 * Nested rings optional; materials (wood/glass/stone) are procedural colour looks.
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
  shade,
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
    key: 'wallHp',
    label: 'Wall HP per segment',
    type: 'range',
    min: 2,
    max: 12,
    step: 1,
    default: 5,
  },
  {
    key: 'damageMode',
    label: 'Damage mode',
    type: 'select',
    options: [
      { value: 'fixed', label: 'Fixed (1 per hit)' },
      { value: 'speed', label: 'By impact speed' },
    ],
    default: 'speed',
  },
  {
    key: 'segmentCount',
    label: 'Segments',
    type: 'range',
    min: 6,
    max: 16,
    step: 1,
    default: 10,
  },
  {
    key: 'nestedWalls',
    label: 'Nested walls',
    type: 'range',
    min: 1,
    max: 2,
    step: 1,
    default: 1,
  },
  {
    key: 'material',
    label: 'Material',
    type: 'select',
    options: [
      { value: 'wood', label: 'Wood' },
      { value: 'glass', label: 'Glass' },
      { value: 'stone', label: 'Stone' },
    ],
    default: 'glass',
  },
];

type Material = 'wood' | 'glass' | 'stone';
type DamageMode = 'fixed' | 'speed';

interface MaterialPalette {
  fill: string;
  edge: string;
  glow: string;
  crack: string;
  shard: string;
}

const MATERIALS: Record<Material, MaterialPalette> = {
  wood: {
    fill: '#8b5a2b',
    edge: '#5c3a1a',
    glow: '#c4a484',
    crack: '#2a1810',
    shard: '#a67c52',
  },
  glass: {
    fill: '#7ec8e3',
    edge: '#3a9bb8',
    glow: '#c8f0ff',
    crack: '#e8f7ff',
    shard: '#b8e6f5',
  },
  stone: {
    fill: '#7a7f88',
    edge: '#4a4e56',
    glow: '#a8adb8',
    crack: '#2c2e33',
    shard: '#9a9fa8',
  },
};

interface Segment {
  /** Segment index around the ring [0, segmentCount). */
  index: number;
  hp: number;
  maxHp: number;
  broken: boolean;
}

interface Wall {
  radius: number;
  segments: Segment[];
  cleared: boolean;
}

interface Crack {
  x: number;
  y: number;
  angle: number;
  length: number;
  born: number;
}

interface Shard {
  x: number;
  y: number;
  vx: number;
  vy: number;
  rot: number;
  rotSpeed: number;
  size: number;
  born: number;
  colour: string;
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

function segmentIndexForAngle(angle: number, count: number): number {
  const a = normAngle(angle);
  const slot = (a / (Math.PI * 2)) * count;
  return Math.min(count - 1, Math.floor(slot));
}

function segmentArc(index: number, count: number): { start: number; end: number } {
  const span = (Math.PI * 2) / count;
  return { start: index * span, end: (index + 1) * span };
}

class BreakerScene implements StyleScene {
  readonly id = 'breaker';
  readonly title = 'Breaker';
  readonly description =
    'Chip the wall until a segment shatters — then slip through and escape.';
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
  private walls: Wall[] = [];
  private sequencer = new NoteSequencer([]);
  private ripples: Ripple[] = [];
  private cracks: Crack[] = [];
  private shards: Shard[] = [];
  private trail: Array<{ x: number; y: number }> = [];
  private simTime = 0;
  private finishAt: number | null = null;
  private escaped = false;
  private lastNote = '';
  private cx = STAGE_WIDTH / 2;
  private cy = STAGE_HEIGHT / 2 + 30;
  private wallHp = 5;
  private damageMode: DamageMode = 'speed';
  private segmentCount = 10;
  private material: Material = 'glass';
  private palette: MaterialPalette = MATERIALS.glass;
  private brokenCount = 0;
  private burstUntil = 0;
  private seedRng = createRng(1);

  reset(opts: StyleResetOpts): void {
    this.song = opts.song;
    this.shared = opts.shared;
    const rng = createRng(opts.seed);
    this.seedRng = rng;

    this.wallHp = Math.round(num(opts.params, 'wallHp', 5));
    const mode = str(opts.params, 'damageMode', 'speed');
    this.damageMode = mode === 'fixed' ? 'fixed' : 'speed';
    this.segmentCount = Math.max(
      6,
      Math.min(16, Math.round(num(opts.params, 'segmentCount', 10))),
    );
    const nested = Math.round(num(opts.params, 'nestedWalls', 1));
    const mat = str(opts.params, 'material', 'glass');
    this.material =
      mat === 'wood' || mat === 'stone' || mat === 'glass' ? mat : 'glass';
    this.palette = MATERIALS[this.material];

    this.cx = STAGE_WIDTH / 2;
    this.cy = STAGE_HEIGHT / 2 + 30;
    const outer = opts.shared.circleRadius;
    const wallCount = Math.max(1, Math.min(2, nested));
    const spacing = Math.max(48, (outer - 80) / Math.max(1, wallCount));

    this.walls = [];
    for (let w = 0; w < wallCount; w++) {
      const segments: Segment[] = [];
      for (let i = 0; i < this.segmentCount; i++) {
        segments.push({
          index: i,
          hp: this.wallHp,
          maxHp: this.wallHp,
          broken: false,
        });
      }
      this.walls.push({
        radius: outer - w * spacing,
        segments,
        cleared: false,
      });
    }
    // Innermost first (ball starts inside).
    this.walls.sort((a, b) => a.radius - b.radius);

    const innermost = this.walls[0];
    this.ball = createBall(
      { cx: this.cx, cy: this.cy, radius: innermost.radius },
      opts.shared.targetSpeed,
    );

    this.sequencer = new NoteSequencer(opts.song.notes);
    this.ripples = [];
    this.cracks = [];
    this.shards = [];
    this.trail = [];
    this.simTime = 0;
    this.finishAt = null;
    this.escaped = false;
    this.lastNote = '';
    this.brokenCount = 0;
    this.burstUntil = 0;
  }

  private activeWall(): Wall | undefined {
    return this.walls.find((w) => !w.cleared);
  }

  private damageForImpact(impactSpeed: number): number {
    if (this.damageMode === 'fixed') return 1;
    // Speed mode: ~0.6–2.2 HP depending on impact.
    return Math.min(2.2, Math.max(0.6, impactSpeed / 420));
  }

  private spawnShards(
    wall: Wall,
    seg: Segment,
    contactAngle: number,
    rng: () => number,
  ): void {
    const { start, end } = segmentArc(seg.index, this.segmentCount);
    const mid = (start + end) / 2;
    const count = 5 + Math.floor(rng() * 5);
    for (let i = 0; i < count; i++) {
      const a = start + rng() * (end - start);
      const r = wall.radius + (rng() - 0.5) * 8;
      const outward = a + (rng() - 0.5) * 0.4;
      const speed = 120 + rng() * 280;
      this.shards.push({
        x: this.cx + Math.cos(a) * r,
        y: this.cy + Math.sin(a) * r,
        vx: Math.cos(outward) * speed + Math.cos(contactAngle) * 40,
        vy: Math.sin(outward) * speed + Math.sin(contactAngle) * 40 - 40,
        rot: rng() * Math.PI * 2,
        rotSpeed: (rng() - 0.5) * 8,
        size: 4 + rng() * 9,
        born: this.simTime,
        colour: i % 2 === 0 ? this.palette.shard : shade(this.palette.shard, -20),
      });
    }
    // Extra crack burst at the break.
    for (let i = 0; i < 4; i++) {
      this.cracks.push({
        x: this.cx + Math.cos(mid) * wall.radius,
        y: this.cy + Math.sin(mid) * wall.radius,
        angle: mid + (rng() - 0.5) * 1.2,
        length: 10 + rng() * 22,
        born: this.simTime,
      });
    }
  }

  step(dt: number): SoundEvent[] {
    if (!this.shared || !this.song) return [];
    if (this.finishAt !== null && this.simTime >= this.finishAt) return [];

    this.simTime += dt;
    const events: SoundEvent[] = [];
    const shared = this.shared;

    // Advance shards.
    for (const shard of this.shards) {
      shard.vy += shared.gravity * 0.55 * dt;
      shard.x += shard.vx * dt;
      shard.y += shard.vy * dt;
      shard.rot += shard.rotSpeed * dt;
    }
    this.shards = this.shards.filter((s) => this.simTime - s.born < 1.4);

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

    const wall = this.activeWall();
    if (!wall) {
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
    const maxDist = wall.radius - this.ball.radius;

    if (dist > maxDist && dist > 0) {
      const nx = dx / dist;
      const ny = dy / dist;
      const contactAngle = Math.atan2(ny, nx);
      const segIdx = segmentIndexForAngle(contactAngle, this.segmentCount);
      const seg = wall.segments[segIdx];

      if (seg.broken) {
        // Pass through open segment like a gap.
        if (dist > wall.radius) {
          wall.cleared = true;
          if (this.activeWall() === undefined) {
            this.escaped = true;
            this.burstUntil = this.simTime + 0.55;
            if (this.finishAt === null) {
              this.finishAt = this.simTime + FINISH_TAIL_SECONDS;
            }
          }
        }
      } else {
        // Solid segment bounce + damage.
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

          const impactX = this.cx + nx * wall.radius;
          const impactY = this.cy + ny * wall.radius;
          const velocity = velocityFromImpactSpeed(vn);
          if (shared.flash) {
            this.ripples.push({
              x: impactX,
              y: impactY,
              born: this.simTime,
              strength: velocity,
            });
          }

          // Accumulate crack lines near the hit.
          const crackRng = this.seedRng;
          this.cracks.push({
            x: impactX + (crackRng() - 0.5) * 10,
            y: impactY + (crackRng() - 0.5) * 10,
            angle: contactAngle + (crackRng() - 0.5) * 0.9,
            length: 8 + crackRng() * 18 * (1 - seg.hp / seg.maxHp + 0.25),
            born: this.simTime,
          });
          while (this.cracks.length > 80) this.cracks.shift();

          const dmg = this.damageForImpact(vn);
          seg.hp = Math.max(0, seg.hp - dmg);
          let justBroke = false;
          if (seg.hp <= 0 && !seg.broken) {
            seg.broken = true;
            seg.hp = 0;
            justBroke = true;
            this.brokenCount += 1;
            this.spawnShards(wall, seg, contactAngle, crackRng);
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
            if (justBroke) {
              // Crash accent: discordant lower note, loud, alternate voice.
              events.push({
                voice: 1,
                velocity: 1,
                x: impactX,
                y: impactY,
                midi: note - 7,
              });
            }
            if (this.sequencer.finished && this.finishAt === null && !this.escaped) {
              this.finishAt = this.simTime + FINISH_TAIL_SECONDS;
            }
          } else if (justBroke) {
            events.push({
              voice: 1,
              velocity: 1,
              x: impactX,
              y: impactY,
              midi: 36,
            });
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
      drawTitle(ctx, theme, hook, song?.title ?? 'Breaker');
    } else if (song) {
      drawTitle(ctx, theme, song.title, song.composer);
    }

    const pal = this.palette;

    for (const wall of this.walls) {
      if (wall.cleared) continue;
      for (const seg of wall.segments) {
        if (seg.broken) continue;
        const { start, end } = segmentArc(seg.index, this.segmentCount);
        const health = seg.maxHp <= 0 ? 0 : seg.hp / seg.maxHp;
        const alpha = 0.35 + health * 0.55;

        // Soft glow behind the segment.
        ctx.beginPath();
        ctx.arc(this.cx, this.cy, wall.radius, start + 0.01, end - 0.01);
        ctx.strokeStyle = hexWithAlpha(pal.glow, alpha * 0.55);
        ctx.lineWidth = 16;
        ctx.lineCap = 'butt';
        ctx.stroke();

        // Main material stroke; glass gets a thinner brighter edge.
        ctx.beginPath();
        ctx.arc(this.cx, this.cy, wall.radius, start + 0.01, end - 0.01);
        if (this.material === 'glass') {
          ctx.strokeStyle = hexWithAlpha(pal.fill, 0.45 + health * 0.4);
          ctx.lineWidth = 7;
        } else if (this.material === 'wood') {
          ctx.strokeStyle = hexWithAlpha(pal.fill, 0.75 + health * 0.2);
          ctx.lineWidth = 11;
        } else {
          ctx.strokeStyle = hexWithAlpha(pal.fill, 0.7 + health * 0.25);
          ctx.lineWidth = 12;
        }
        ctx.stroke();

        ctx.beginPath();
        ctx.arc(this.cx, this.cy, wall.radius, start + 0.01, end - 0.01);
        ctx.strokeStyle = hexWithAlpha(pal.edge, 0.55 + health * 0.35);
        ctx.lineWidth = this.material === 'glass' ? 2.5 : 4;
        ctx.stroke();

        // Wood grain ticks.
        if (this.material === 'wood') {
          const ticks = 3;
          for (let t = 1; t <= ticks; t++) {
            const a = start + ((end - start) * t) / (ticks + 1);
            const ix = this.cx + Math.cos(a) * (wall.radius - 5);
            const ox = this.cx + Math.cos(a) * (wall.radius + 5);
            const iy = this.cy + Math.sin(a) * (wall.radius - 5);
            const oy = this.cy + Math.sin(a) * (wall.radius + 5);
            ctx.beginPath();
            ctx.moveTo(ix, iy);
            ctx.lineTo(ox, oy);
            ctx.strokeStyle = hexWithAlpha(pal.edge, 0.35);
            ctx.lineWidth = 1.5;
            ctx.stroke();
          }
        }
      }

      // Broken segment edge markers.
      for (const seg of wall.segments) {
        if (!seg.broken) continue;
        const { start, end } = segmentArc(seg.index, this.segmentCount);
        for (const edge of [start, end]) {
          const ex = this.cx + Math.cos(edge) * wall.radius;
          const ey = this.cy + Math.sin(edge) * wall.radius;
          ctx.beginPath();
          ctx.arc(ex, ey, 6, 0, Math.PI * 2);
          ctx.fillStyle = hexWithAlpha(pal.glow, 0.9);
          ctx.fill();
        }
      }
    }

    // Cracks.
    for (const crack of this.cracks) {
      const age = Math.min(1, (simTime - crack.born) / 8);
      const fade = 0.85 - age * 0.35;
      const x2 = crack.x + Math.cos(crack.angle) * crack.length;
      const y2 = crack.y + Math.sin(crack.angle) * crack.length;
      ctx.beginPath();
      ctx.moveTo(crack.x, crack.y);
      ctx.lineTo(x2, y2);
      // Branch.
      const bx = crack.x + Math.cos(crack.angle + 0.55) * crack.length * 0.45;
      const by = crack.y + Math.sin(crack.angle + 0.55) * crack.length * 0.45;
      ctx.moveTo(crack.x + (x2 - crack.x) * 0.4, crack.y + (y2 - crack.y) * 0.4);
      ctx.lineTo(bx, by);
      ctx.strokeStyle = hexWithAlpha(pal.crack, fade);
      ctx.lineWidth = 1.6;
      ctx.stroke();
    }

    // Shards.
    for (const shard of this.shards) {
      const age = (simTime - shard.born) / 1.4;
      if (age >= 1) continue;
      ctx.save();
      ctx.translate(shard.x, shard.y);
      ctx.rotate(shard.rot);
      ctx.beginPath();
      ctx.moveTo(0, -shard.size);
      ctx.lineTo(shard.size * 0.7, shard.size * 0.5);
      ctx.lineTo(-shard.size * 0.55, shard.size * 0.45);
      ctx.closePath();
      ctx.fillStyle = hexWithAlpha(shard.colour, 1 - age);
      ctx.fill();
      ctx.restore();
    }

    this.ripples = drawRipples(ctx, this.ripples, simTime, theme);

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
    const totalSegs = this.walls.reduce((n, w) => n + w.segments.length, 0);
    const brokenFrac = totalSegs === 0 ? 0 : this.brokenCount / totalSegs;
    const wallsDone = this.walls.filter((w) => w.cleared).length;
    const wallFrac = this.walls.length === 0 ? 1 : wallsDone / this.walls.length;
    const noteFrac =
      this.sequencer.total === 0 ? 0 : this.sequencer.played / this.sequencer.total;
    const fraction = this.escaped
      ? 1
      : Math.max(wallFrac * 0.7 + brokenFrac * 0.25, noteFrac * 0.4);
    return {
      label: this.escaped
        ? 'Escaped!'
        : `Broken ${this.brokenCount}/${totalSegs} · Note ${this.sequencer.played}/${this.sequencer.total}`,
      fraction,
    };
  }

  hookText(): string | null {
    if (this.escaped) return 'ESCAPED!';
    return 'Chip the wall…';
  }

  lastNoteName(): string {
    return this.lastNote;
  }

  getBrokenSegments(): number {
    return this.brokenCount;
  }

  getEscaped(): boolean {
    return this.escaped;
  }

  getBall(): BallState {
    return { ...this.ball };
  }

  getSimTime(): number {
    return this.simTime;
  }
}

export const breakerStyle: StyleFactory = {
  id: 'breaker',
  title: 'Breaker',
  description:
    'Chip the wall until a segment shatters — then slip through and escape.',
  params: PARAMS,
  create: () => new BreakerScene(),
};

export type { BreakerScene };
