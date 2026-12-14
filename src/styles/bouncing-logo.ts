/**
 * Bouncing logo/text: our own word bounces around the frame.
 * Everyone waits for the corner hit.
 */

import { NoteSequencer, midiToName, type Song } from '../notes';
import { STAGE_HEIGHT, STAGE_WIDTH } from '../physics';
import {
  drawProgressBar,
  drawTitle,
  fillBackground,
  hexWithAlpha,
  hsl,
  velocityFromImpactSpeed,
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
    key: 'text',
    label: 'Text',
    type: 'text',
    default: 'BOUNCE',
  },
  {
    key: 'speed',
    label: 'Speed',
    type: 'range',
    min: 120,
    max: 520,
    step: 10,
    default: 260,
  },
  {
    key: 'angle',
    label: 'Launch angle (deg)',
    type: 'range',
    min: 15,
    max: 75,
    step: 1,
    default: 32,
  },
  {
    key: 'hueStep',
    label: 'Colour cycle step',
    type: 'range',
    min: 20,
    max: 90,
    step: 1,
    default: 47,
  },
  {
    key: 'cornerTolerance',
    label: 'Corner tolerance (px)',
    type: 'range',
    min: 2,
    max: 18,
    step: 1,
    default: 8,
  },
  {
    key: 'trail',
    label: 'Fading trail',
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

interface TrailGlyph {
  x: number;
  y: number;
  hue: number;
  born: number;
}

class BouncingLogoScene implements StyleScene {
  readonly id = 'bouncing-logo';
  readonly title = 'Bouncing Logo';
  readonly description =
    'Our word bounces the frame — wait for the corner hit.';
  readonly params = PARAMS;

  private song: Song | null = null;
  private shared: SharedPhysics | null = null;
  private text = 'BOUNCE';
  private x = 120;
  private y = 300;
  private vx = 200;
  private vy = 160;
  private w = 180;
  private h = 48;
  private hue = 40;
  private hueStep = 47;
  private cornerTol = 8;
  private showTrail = true;
  private sequencer = new NoteSequencer([]);
  private simTime = 0;
  private finishAt: number | null = null;
  private lastNote = '';
  private trail: TrailGlyph[] = [];
  private cornerCount = 0;
  private flashUntil = 0;
  private shakeUntil = 0;
  private burstParticles: Array<{
    x: number;
    y: number;
    vx: number;
    vy: number;
    born: number;
    hue: number;
  }> = [];
  private margin = 28;
  private topMargin = 160;
  private bottomMargin = 100;

  reset(opts: StyleResetOpts): void {
    this.song = opts.song;
    this.shared = opts.shared;
    const rng = createRng(opts.seed);
    const raw = str(opts.params, 'text', 'BOUNCE').trim().slice(0, 18);
    this.text = raw.length > 0 ? raw : 'BOUNCE';
    const speed = num(opts.params, 'speed', 260);
    const angleDeg = num(opts.params, 'angle', 32);
    this.hueStep = num(opts.params, 'hueStep', 47);
    this.cornerTol = num(opts.params, 'cornerTolerance', 8);
    this.showTrail = bool(opts.params, 'trail', true);

    // Collision box matches the rendered fillText maxWidth exactly.
    this.h = 52;
    const maxW = STAGE_WIDTH - this.margin * 2;
    this.w = Math.max(100, Math.min(maxW, this.text.length * 34 + 24));
    this.x = this.margin + rng() * (STAGE_WIDTH - this.w - this.margin * 2);
    this.y =
      this.topMargin +
      rng() * (STAGE_HEIGHT - this.h - this.topMargin - this.bottomMargin);
    const ang = (angleDeg * Math.PI) / 180;
    const dirX = rng() > 0.5 ? 1 : -1;
    const dirY = rng() > 0.5 ? 1 : -1;
    this.vx = Math.cos(ang) * speed * dirX;
    this.vy = Math.sin(ang) * speed * dirY;
    this.hue = Math.floor(rng() * 360);

    this.sequencer = new NoteSequencer(opts.song.notes);
    this.simTime = 0;
    this.finishAt = null;
    this.lastNote = '';
    this.trail = [];
    this.cornerCount = 0;
    this.flashUntil = 0;
    this.shakeUntil = 0;
    this.burstParticles = [];
  }

  private emitMelody(
    events: SoundEvent[],
    ix: number,
    iy: number,
    speed: number,
  ): void {
    const note = this.sequencer.next();
    if (note === null) {
      if (this.sequencer.finished && this.finishAt === null) {
        this.finishAt = this.simTime + FINISH_TAIL_SECONDS;
      }
      return;
    }
    this.lastNote = midiToName(note);
    const velocity = velocityFromImpactSpeed(speed);
    events.push({ voice: 0, velocity, x: ix, y: iy, midi: note });
    if (this.sequencer.finished && this.finishAt === null) {
      this.finishAt = this.simTime + FINISH_TAIL_SECONDS;
    }
  }

  private emitCornerChord(
    events: SoundEvent[],
    ix: number,
    iy: number,
    speed: number,
  ): void {
    const root = this.sequencer.next();
    if (root === null) {
      if (this.sequencer.finished && this.finishAt === null) {
        this.finishAt = this.simTime + FINISH_TAIL_SECONDS;
      }
      return;
    }
    this.lastNote = midiToName(root);
    const velocity = Math.min(1, velocityFromImpactSpeed(speed) + 0.2);
    // Root + fifth + octave.
    events.push({ voice: 0, velocity, x: ix, y: iy, midi: root });
    events.push({ voice: 1, velocity: velocity * 0.85, x: ix, y: iy, midi: root + 7 });
    events.push({ voice: 2, velocity: velocity * 0.75, x: ix, y: iy, midi: root + 12 });
    if (this.sequencer.finished && this.finishAt === null) {
      this.finishAt = this.simTime + FINISH_TAIL_SECONDS;
    }
  }

  private triggerCorner(ix: number, iy: number): void {
    this.cornerCount++;
    this.flashUntil = this.simTime + 0.35;
    this.shakeUntil = this.simTime + 0.28;
    for (let i = 0; i < 24; i++) {
      const a = (i / 24) * Math.PI * 2;
      const sp = 140 + (i % 5) * 40;
      this.burstParticles.push({
        x: ix,
        y: iy,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp,
        born: this.simTime,
        hue: this.hue + i * 12,
      });
    }
  }

  step(dt: number): SoundEvent[] {
    if (!this.shared || !this.song) return [];
    if (this.finishAt !== null && this.simTime >= this.finishAt) return [];

    this.simTime += dt;
    const events: SoundEvent[] = [];

    this.x += this.vx * dt;
    this.y += this.vy * dt;

    const minX = this.margin;
    const maxX = STAGE_WIDTH - this.margin - this.w;
    const minY = this.topMargin;
    const maxY = STAGE_HEIGHT - this.bottomMargin - this.h;

    let hitX = false;
    let hitY = false;
    let ix = this.x + this.w / 2;
    let iy = this.y + this.h / 2;

    if (this.x <= minX) {
      this.x = minX;
      this.vx = Math.abs(this.vx);
      hitX = true;
      ix = minX;
    } else if (this.x >= maxX) {
      this.x = maxX;
      this.vx = -Math.abs(this.vx);
      hitX = true;
      ix = maxX + this.w;
    }

    if (this.y <= minY) {
      this.y = minY;
      this.vy = Math.abs(this.vy);
      hitY = true;
      iy = minY;
    } else if (this.y >= maxY) {
      this.y = maxY;
      this.vy = -Math.abs(this.vy);
      hitY = true;
      iy = maxY + this.h;
    }

    if (hitX || hitY) {
      const speed = Math.hypot(this.vx, this.vy);
      this.hue += this.hueStep;

      // Corner: both axes hit within tolerance of a corner of the travel box.
      const nearLeft = this.x <= minX + this.cornerTol;
      const nearRight = this.x >= maxX - this.cornerTol;
      const nearTop = this.y <= minY + this.cornerTol;
      const nearBottom = this.y >= maxY - this.cornerTol;
      const isCorner =
        hitX &&
        hitY &&
        (nearLeft || nearRight) &&
        (nearTop || nearBottom);

      // Also treat near-simultaneous axis hits: if one axis just bounced and
      // the other is within cornerTol of an edge.
      const softCorner =
        !isCorner &&
        ((hitX && (nearTop || nearBottom)) || (hitY && (nearLeft || nearRight)));

      if (isCorner || softCorner) {
        this.triggerCorner(ix, iy);
        this.emitCornerChord(events, ix, iy, speed);
      } else {
        this.emitMelody(events, ix, iy, speed);
      }
    }

    if (this.showTrail) {
      this.trail.push({
        x: this.x,
        y: this.y,
        hue: this.hue,
        born: this.simTime,
      });
      this.trail = this.trail.filter((t) => this.simTime - t.born < 0.85);
    }

    for (const p of this.burstParticles) {
      p.x += p.vx * dt;
      p.y += p.vy * dt;
    }
    this.burstParticles = this.burstParticles.filter(
      (p) => this.simTime - p.born < 0.7,
    );

    return events;
  }

  draw(ctx: CanvasRenderingContext2D, simTime: number, theme: Theme): void {
    const song = this.song;
    fillBackground(ctx, theme);
    if (song) {
      drawTitle(
        ctx,
        theme,
        song.title,
        this.cornerCount > 0
          ? `Corner hits: ${this.cornerCount}`
          : 'Wait for the corner…',
      );
    }

    let shakeX = 0;
    let shakeY = 0;
    if (this.shakeUntil > simTime) {
      const t = (this.shakeUntil - simTime) / 0.28;
      shakeX = Math.sin(simTime * 90) * 10 * t;
      shakeY = Math.cos(simTime * 70) * 8 * t;
    }
    ctx.save();
    ctx.translate(shakeX, shakeY);

    if (this.flashUntil > simTime) {
      const a = (this.flashUntil - simTime) / 0.35;
      ctx.fillStyle = hsl(this.hue, 90, 60, a * 0.35);
      ctx.fillRect(0, 0, STAGE_WIDTH, STAGE_HEIGHT);
    }

    // Fading trail of the text.
    if (this.showTrail) {
      for (const t of this.trail) {
        const age = (simTime - t.born) / 0.85;
        ctx.font = '800 42px Inter, system-ui, sans-serif';
        ctx.textAlign = 'left';
        ctx.textBaseline = 'top';
        ctx.fillStyle = hsl(t.hue, 80, 58, (1 - age) * 0.35);
        ctx.fillText(this.text, t.x, t.y, this.w);
      }
    }

    for (const p of this.burstParticles) {
      const age = (simTime - p.born) / 0.7;
      ctx.beginPath();
      ctx.arc(p.x, p.y, 5 * (1 - age) + 1.5, 0, Math.PI * 2);
      ctx.fillStyle = hsl(p.hue, 90, 60, 1 - age);
      ctx.fill();
    }

    // Main logo.
    const colour = hsl(this.hue, 85, 58);
    ctx.font = '800 48px Inter, system-ui, sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.shadowColor = hexWithAlpha(colour, 0.7);
    ctx.shadowBlur = 22;
    ctx.fillStyle = colour;
    ctx.fillText(this.text, this.x, this.y + this.h / 2, this.w);
    ctx.shadowBlur = 0;

    // Soft underline bar for presence (same width as collision box).
    ctx.fillStyle = hsl(this.hue, 70, 45, 0.55);
    ctx.fillRect(this.x, this.y + this.h - 6, this.w * 0.85, 4);

    ctx.restore();
    drawProgressBar(ctx, theme, this.progress().fraction);
  }

  isFinished(): boolean {
    return this.finishAt !== null && this.simTime >= this.finishAt;
  }

  progress(): { label: string; fraction: number } {
    const total = this.sequencer.total;
    const played = this.sequencer.played;
    return {
      label:
        this.cornerCount > 0
          ? `Corners ${this.cornerCount} · Note ${played}/${total}`
          : `Note ${played} of ${total}`,
      fraction: total === 0 ? 0 : played / total,
    };
  }

  hookText(): string | null {
    if (this.flashUntil > this.simTime) return 'CORNER!';
    return 'Wait for the corner…';
  }

  lastNoteName(): string {
    return this.lastNote;
  }

  getCornerCount(): number {
    return this.cornerCount;
  }

  getSimTime(): number {
    return this.simTime;
  }

  getText(): string {
    return this.text;
  }
}

export const bouncingLogoStyle: StyleFactory = {
  id: 'bouncing-logo',
  title: 'Bouncing Logo',
  description: 'Our word bounces the frame — wait for the corner hit.',
  params: PARAMS,
  create: () => new BouncingLogoScene(),
};

export type { BouncingLogoScene };
