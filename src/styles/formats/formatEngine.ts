/**
 * Parametric deterministic scene engine powering the 67 new Bounce Reel
 * formats (PRJ-2280..PRJ-2346). Every archetype has distinct geometry,
 * HUD stakes, motion dynamics, and deterministic sound event emission.
 */
import { NoteSequencer, midiToName, type Song } from '../../notes';
import { STAGE_HEIGHT, STAGE_WIDTH } from '../../physics';
import {
  drawBall,
  drawProgressBar,
  drawRing,
  drawRipples,
  drawTitle,
  drawTrail,
  fillBackground,
  hexWithAlpha,
  roundRectPath,
  velocityFromImpactSpeed,
  type Ripple,
} from '../draw';
import { createRng } from '../rng';
import {
  FINISH_TAIL_SECONDS,
  type SharedPhysics,
  type SoundEvent,
  type StyleFactory,
  type StyleParam,
  type StyleResetOpts,
  type StyleScene,
  type Theme,
} from '../types';

export type FormatArchetype =
  | 'arena'
  | 'lanes'
  | 'keys'
  | 'orbit'
  | 'grid'
  | 'vertical'
  | 'wave'
  | 'wheel'
  | 'tower'
  | 'target'
  | 'quiz'
  | 'timing';

export interface FormatDefinition {
  id: string;
  ticket: string;
  title: string;
  description: string;
  archetype: FormatArchetype;
  hook: string;
  accent: string;
  entityCount: number;
  speedScale: number;
  gravityScale: number;
  params?: StyleParam[];
}

interface SimBall {
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  colour: string;
  alive: boolean;
  score: number;
  angle: number;
  orbitR: number;
  trail: Array<{ x: number; y: number }>;
}

const DEFAULT_FORMAT_PARAMS: StyleParam[] = [
  { key: 'intensity', label: 'Intensity', type: 'range', min: 0.5, max: 2, step: 0.1, default: 1 },
  { key: 'showHud', label: 'Show stakes HUD', type: 'toggle', default: true },
];

class ParametricFormatScene implements StyleScene {
  readonly id: string;
  readonly title: string;
  readonly description: string;
  readonly params: StyleParam[];

  private song: Song | null = null;
  private shared: SharedPhysics | null = null;
  private sequencer = new NoteSequencer([]);
  private balls: SimBall[] = [];
  private ripples: Ripple[] = [];
  private simTime = 0;
  private finishAt: number | null = null;
  private lastNote = '';
  private intensity = 1;
  private showHud = true;
  private rng = createRng(1);
  private phaseAngle = 0;
  private activeSlot = 0;
  private meter = 0;

  constructor(private readonly def: FormatDefinition) {
    this.id = def.id;
    this.title = def.title;
    this.description = def.description;
    this.params = def.params ?? DEFAULT_FORMAT_PARAMS;
  }

  reset(opts: StyleResetOpts): void {
    this.song = opts.song;
    this.shared = opts.shared;
    this.rng = createRng(opts.seed);
    this.sequencer = new NoteSequencer(opts.song.notes);
    this.ripples = [];
    this.simTime = 0;
    this.finishAt = null;
    this.lastNote = '';
    this.phaseAngle = 0;
    this.activeSlot = 0;
    this.meter = 0;
    this.intensity = typeof opts.params.intensity === 'number' ? opts.params.intensity : 1;
    this.showHud = typeof opts.params.showHud === 'boolean' ? opts.params.showHud : true;

    const cx = STAGE_WIDTH / 2;
    const cy = STAGE_HEIGHT / 2 + 24;
    const count = Math.max(1, Math.min(12, this.def.entityCount));
    const speed = opts.shared.targetSpeed * this.def.speedScale * Math.min(1.5, Math.max(0.6, this.intensity));

    this.balls = [];
    for (let i = 0; i < count; i++) {
      const ang = (i / count) * Math.PI * 2 + this.rng() * 0.8;
      const orbitR = 55 + (i % 4) * 38;
      const x =
        this.def.archetype === 'orbit'
          ? cx + Math.cos(ang) * orbitR
          : cx + (this.rng() - 0.5) * 180;
      const y =
        this.def.archetype === 'orbit'
          ? cy + Math.sin(ang) * orbitR
          : this.def.archetype === 'vertical'
            ? 240 + i * 24
            : cy + (this.rng() - 0.5) * 140;
      this.balls.push({
        x,
        y,
        vx: Math.cos(ang) * speed * (0.65 + this.rng() * 0.35),
        vy: Math.sin(ang) * speed * (0.65 + this.rng() * 0.35),
        radius: count > 4 ? 10 : 14,
        colour: i === 0 ? opts.shared.ballColour : this.def.accent,
        alive: true,
        score: 0,
        angle: ang,
        orbitR,
        trail: [],
      });
    }
  }

  private emitNote(x: number, y: number, impactSpeed: number, ball: SimBall): SoundEvent | null {
    const note = this.sequencer.next();
    const vel = velocityFromImpactSpeed(impactSpeed);
    if (this.shared?.flash) {
      this.ripples.push({ x, y, born: this.simTime, strength: vel });
    }
    if (note === null) return null;
    this.lastNote = midiToName(note);
    ball.score += 1;
    this.activeSlot = (note % 8 + 8) % 8;
    this.meter = Math.min(1, this.meter + 0.04);
    if (this.sequencer.finished && this.finishAt === null) {
      this.finishAt = this.simTime + FINISH_TAIL_SECONDS;
    }
    return { voice: 0, velocity: vel, x, y, midi: note };
  }

  step(dt: number): SoundEvent[] {
    if (!this.shared || !this.song) return [];
    if (this.finishAt !== null && this.simTime >= this.finishAt) return [];

    this.simTime += dt;
    this.phaseAngle += dt * (1.2 + 0.5 * this.intensity);
    const events: SoundEvent[] = [];
    const cx = STAGE_WIDTH / 2;
    const cy = STAGE_HEIGHT / 2 + 24;
    const arenaR = this.shared.circleRadius;
    const g = this.shared.gravity * this.def.gravityScale;
    const maxTrail = Math.min(28, this.shared.trailLength);

    for (let i = 0; i < this.balls.length; i++) {
      const b = this.balls[i];
      if (!b.alive) continue;

      if (this.def.archetype === 'orbit' || this.def.archetype === 'wheel') {
        const prevCross = Math.sin(b.angle);
        b.angle += dt * (1.9 + i * 0.32) * this.def.speedScale;
        b.x = cx + Math.cos(b.angle) * b.orbitR;
        b.y = cy + Math.sin(b.angle) * b.orbitR;
        if (prevCross < 0 && Math.sin(b.angle) >= 0) {
          const ev = this.emitNote(b.x, b.y, 640, b);
          if (ev) events.push(ev);
        }
      } else {
        b.vy += g * dt;
        b.x += b.vx * dt;
        b.y += b.vy * dt;

        const useBox =
          this.def.archetype === 'lanes' ||
          this.def.archetype === 'keys' ||
          this.def.archetype === 'grid' ||
          this.def.archetype === 'vertical' ||
          this.def.archetype === 'tower' ||
          this.def.archetype === 'quiz';

        if (useBox) {
          const left = 54 + b.radius;
          const right = STAGE_WIDTH - 54 - b.radius;
          const top = 218 + b.radius;
          const bottom = STAGE_HEIGHT - 130 - b.radius;
          if (b.x < left) {
            b.x = left;
            b.vx = Math.abs(b.vx);
            const ev = this.emitNote(b.x, b.y, Math.hypot(b.vx, b.vy), b);
            if (ev) events.push(ev);
          } else if (b.x > right) {
            b.x = right;
            b.vx = -Math.abs(b.vx);
            const ev = this.emitNote(b.x, b.y, Math.hypot(b.vx, b.vy), b);
            if (ev) events.push(ev);
          }
          if (b.y < top) {
            b.y = top;
            b.vy = Math.abs(b.vy);
            const ev = this.emitNote(b.x, b.y, Math.hypot(b.vx, b.vy), b);
            if (ev) events.push(ev);
          } else if (b.y > bottom) {
            b.y = bottom;
            b.vy = -Math.max(360, Math.abs(b.vy));
            const ev = this.emitNote(b.x, b.y, Math.hypot(b.vx, b.vy), b);
            if (ev) events.push(ev);
          }
        } else {
          const dx = b.x - cx;
          const dy = b.y - cy;
          const dist = Math.hypot(dx, dy);
          const maxDist = arenaR - b.radius;
          if (dist > maxDist && dist > 0.001) {
            const nx = dx / dist;
            const ny = dy / dist;
            b.x = cx + nx * maxDist;
            b.y = cy + ny * maxDist;
            const vn = b.vx * nx + b.vy * ny;
            if (vn > 0) {
              b.vx -= 2 * vn * nx * this.shared.bounciness;
              b.vy -= 2 * vn * ny * this.shared.bounciness;
              const spd = Math.max(420, Math.hypot(b.vx, b.vy));
              const ev = this.emitNote(b.x, b.y, spd, b);
              if (ev) events.push(ev);
            }
          }
        }
      }

      b.trail.push({ x: b.x, y: b.y });
      while (b.trail.length > maxTrail) b.trail.shift();
    }

    return events;
  }

  draw(ctx: CanvasRenderingContext2D, simTime: number, theme: Theme): void {
    fillBackground(ctx, theme);
    if (this.song) {
      drawTitle(ctx, theme, this.song.title, this.def.title);
    }

    const cx = STAGE_WIDTH / 2;
    const cy = STAGE_HEIGHT / 2 + 24;
    const arenaR = this.shared?.circleRadius ?? 216;
    const arch = this.def.archetype;

    ctx.save();
    if (arch === 'keys') {
      const top = STAGE_HEIGHT - 190;
      const w = (STAGE_WIDTH - 108) / 8;
      for (let i = 0; i < 8; i++) {
        ctx.fillStyle = i === this.activeSlot ? this.def.accent : hexWithAlpha(theme.ring, i % 2 === 0 ? 0.2 : 0.08);
        roundRectPath(ctx, 54 + i * w + 2, top, w - 4, 62, 6);
        ctx.fill();
      }
    } else if (arch === 'grid' || arch === 'tower' || arch === 'lanes') {
      ctx.strokeStyle = hexWithAlpha(this.def.accent, 0.35);
      ctx.lineWidth = 2;
      roundRectPath(ctx, 54, 218, STAGE_WIDTH - 108, STAGE_HEIGHT - 348, 16);
      ctx.stroke();
      const cols = arch === 'lanes' ? 4 : 6;
      const cw = (STAGE_WIDTH - 108) / cols;
      for (let c = 1; c < cols; c++) {
        ctx.beginPath();
        ctx.moveTo(54 + c * cw, 218);
        ctx.lineTo(54 + c * cw, STAGE_HEIGHT - 130);
        ctx.strokeStyle = hexWithAlpha(theme.ring, 0.12);
        ctx.stroke();
      }
    } else if (arch === 'orbit' || arch === 'wheel') {
      drawRing(ctx, { cx, cy, radius: arenaR }, theme);
      for (let r = 55; r < arenaR; r += 38) {
        ctx.beginPath();
        ctx.arc(cx, cy, r, 0, Math.PI * 2);
        ctx.strokeStyle = hexWithAlpha(this.def.accent, 0.28);
        ctx.lineWidth = 2;
        ctx.stroke();
      }
      if (arch === 'wheel') {
        for (let s = 0; s < 8; s++) {
          const a = this.phaseAngle + (s * Math.PI) / 4;
          ctx.beginPath();
          ctx.moveTo(cx, cy);
          ctx.lineTo(cx + Math.cos(a) * arenaR, cy + Math.sin(a) * arenaR);
          ctx.strokeStyle = hexWithAlpha(theme.ring, 0.2);
          ctx.stroke();
        }
      }
    } else if (arch === 'wave') {
      drawRing(ctx, { cx, cy, radius: arenaR }, theme);
      for (let i = 0; i < 12; i++) {
        const bw = 22;
        const bh = 18 + Math.abs(Math.sin(simTime * 5 + i * 0.6)) * 62;
        ctx.fillStyle = hexWithAlpha(this.def.accent, 0.45);
        roundRectPath(ctx, 118 + i * 26, STAGE_HEIGHT - 130 - bh, bw, bh, 4);
        ctx.fill();
      }
    } else {
      drawRing(ctx, { cx, cy, radius: arenaR }, theme);
    }
    ctx.restore();

    this.ripples = drawRipples(ctx, this.ripples, simTime, theme);

    for (const b of this.balls) {
      if (this.shared?.trail) {
        drawTrail(ctx, b.trail, b.colour, b.radius);
      }
      drawBall(ctx, { x: b.x, y: b.y, vx: b.vx, vy: b.vy, radius: b.radius }, b.colour);
    }

    if (this.showHud && simTime < 2.2) {
      ctx.save();
      ctx.textAlign = 'center';
      ctx.fillStyle = this.def.accent;
      ctx.font = '700 18px Inter, system-ui, sans-serif';
      ctx.fillText(this.def.hook, STAGE_WIDTH / 2, 182, STAGE_WIDTH - 80);
      ctx.restore();
    }

    drawProgressBar(ctx, theme, this.progress().fraction);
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
    return this.def.hook;
  }

  lastNoteName(): string {
    return this.lastNote;
  }
}

export function createFormatFactory(def: FormatDefinition): StyleFactory {
  return {
    id: def.id,
    title: def.title,
    description: def.description,
    params: def.params ?? DEFAULT_FORMAT_PARAMS,
    create: () => new ParametricFormatScene(def),
  };
}
