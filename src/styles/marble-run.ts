/**
 * Marble run: numbered marbles race down a seeded vertical course of
 * ramps, pegs and spinning bars. Camera follows the leader; obstacle
 * hits drive the melody (leader-only or all).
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
  shade,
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

const MARBLE_RADIUS = 12;
const PEG_RADIUS = 9;
const HIT_SPEED_MIN = 40;
const WALL_PAD = 28;

const PARAMS: StyleParam[] = [
  {
    key: 'marbleCount',
    label: 'Marble count',
    type: 'range',
    min: 2,
    max: 6,
    step: 1,
    default: 4,
  },
  {
    key: 'courseLength',
    label: 'Course length',
    type: 'range',
    min: 2,
    max: 5,
    step: 0.25,
    default: 3,
  },
  {
    key: 'obstacleDensity',
    label: 'Obstacle density',
    type: 'range',
    min: 0.4,
    max: 1.2,
    step: 0.05,
    default: 0.8,
  },
  {
    key: 'cameraMode',
    label: 'Camera',
    type: 'select',
    options: [
      { value: 'follow-leader', label: 'Follow leader' },
      { value: 'follow-pack', label: 'Follow pack' },
    ],
    default: 'follow-leader',
  },
  {
    key: 'noteSource',
    label: 'Note source',
    type: 'select',
    options: [
      { value: 'leader', label: 'Leader only' },
      { value: 'all', label: 'All marbles' },
    ],
    default: 'leader',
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

interface Marble {
  id: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  colour: string;
  finished: boolean;
  finishOrder: number;
}

interface Segment {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

interface Peg {
  x: number;
  y: number;
  radius: number;
}

interface Spinner {
  cx: number;
  cy: number;
  halfLen: number;
  angle: number;
  omega: number;
}

interface HitInfo {
  marbleIndex: number;
  x: number;
  y: number;
  speed: number;
}

function marbleColour(index: number, total: number): string {
  const hue = (index / Math.max(1, total)) * 300 + 12;
  return hsl(hue, 78, 58);
}

function closestPointOnSegment(
  px: number,
  py: number,
  seg: Segment,
): { x: number; y: number; t: number } {
  const dx = seg.x2 - seg.x1;
  const dy = seg.y2 - seg.y1;
  const lenSq = dx * dx + dy * dy;
  if (lenSq < 1e-8) return { x: seg.x1, y: seg.y1, t: 0 };
  let t = ((px - seg.x1) * dx + (py - seg.y1) * dy) / lenSq;
  t = Math.max(0, Math.min(1, t));
  return { x: seg.x1 + t * dx, y: seg.y1 + t * dy, t };
}

function reflectVelocity(
  marble: Marble,
  nx: number,
  ny: number,
  restitution: number,
  surfaceVx = 0,
  surfaceVy = 0,
): number {
  const rvx = marble.vx - surfaceVx;
  const rvy = marble.vy - surfaceVy;
  const vn = rvx * nx + rvy * ny;
  if (vn >= 0) return 0;
  marble.vx -= (1 + restitution) * vn * nx;
  marble.vy -= (1 + restitution) * vn * ny;
  // Light friction along the tangent (keep some slide).
  const tx = -ny;
  const ty = nx;
  const vt = (marble.vx - surfaceVx) * tx + (marble.vy - surfaceVy) * ty;
  marble.vx -= vt * tx * 0.04;
  marble.vy -= vt * ty * 0.04;
  // Nudge downhill when nearly resting on a slope so races don't stall.
  if (Math.hypot(marble.vx, marble.vy) < 55 && Math.abs(nx) > 0.08) {
    // Prefer the tangent whose y component is positive (down the screen).
    let sx = -ny;
    let sy = nx;
    if (sy < 0) {
      sx = -sx;
      sy = -sy;
    }
    marble.vx += sx * 28;
    marble.vy += sy * 28;
  }
  return -vn;
}

function collideMarbleMarble(a: Marble, b: Marble, restitution: number): void {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const dist = Math.hypot(dx, dy);
  const minDist = a.radius + b.radius;
  if (dist < 1e-6 || dist >= minDist) return;

  const nx = dx / dist;
  const ny = dy / dist;
  const overlap = minDist - dist;
  // Equal-mass positional separation.
  a.x -= nx * overlap * 0.5;
  a.y -= ny * overlap * 0.5;
  b.x += nx * overlap * 0.5;
  b.y += ny * overlap * 0.5;

  const rvx = a.vx - b.vx;
  const rvy = a.vy - b.vy;
  // n points a→b; approaching balls have positive relative normal velocity.
  const vn = rvx * nx + rvy * ny;
  if (vn <= 0) return;
  const impulse = ((1 + restitution) * vn) / 2;
  a.vx -= impulse * nx;
  a.vy -= impulse * ny;
  b.vx += impulse * nx;
  b.vy += impulse * ny;
}

class MarbleRunScene implements StyleScene {
  readonly id = 'marble-run';
  readonly title = 'Marble Run';
  readonly description =
    'Marbles race a tall course of ramps, pegs and spinners — camera on the leader.';
  readonly params = PARAMS;

  private song: Song | null = null;
  private shared: SharedPhysics | null = null;
  private sequencer = new NoteSequencer([]);
  private ripples: Ripple[] = [];
  private simTime = 0;
  private finishAt: number | null = null;
  private lastNote = '';
  private marbles: Marble[] = [];
  private segments: Segment[] = [];
  private pegs: Peg[] = [];
  private spinners: Spinner[] = [];
  private worldHeight = STAGE_HEIGHT * 3;
  private finishY = 0;
  private cameraY = 0;
  private cameraMode: 'follow-leader' | 'follow-pack' = 'follow-leader';
  private noteSource: 'leader' | 'all' = 'leader';
  private winnerId: number | null = null;
  private finishCount = 0;
  private hook: string | null = null;
  private rng: Rng = createRng(1);

  reset(opts: StyleResetOpts): void {
    this.song = opts.song;
    this.shared = opts.shared;
    this.rng = createRng(opts.seed);

    const marbleCount = Math.round(Math.min(6, Math.max(2, num(opts.params, 'marbleCount', 4))));
    const courseLength = Math.min(5, Math.max(2, num(opts.params, 'courseLength', 3)));
    const density = Math.min(1.2, Math.max(0.4, num(opts.params, 'obstacleDensity', 0.8)));
    const cam = str(opts.params, 'cameraMode', 'follow-leader');
    this.cameraMode = cam === 'follow-pack' ? 'follow-pack' : 'follow-leader';
    const ns = str(opts.params, 'noteSource', 'leader');
    this.noteSource = ns === 'all' ? 'all' : 'leader';

    this.worldHeight = STAGE_HEIGHT * courseLength;
    this.finishY = this.worldHeight - 70;
    this.generateCourse(density);

    this.marbles = [];
    const startY = 90;
    const spread = Math.min(STAGE_WIDTH - 2 * WALL_PAD - 40, marbleCount * 36);
    const left = STAGE_WIDTH / 2 - spread / 2;
    for (let i = 0; i < marbleCount; i++) {
      const t = marbleCount === 1 ? 0.5 : i / (marbleCount - 1);
      this.marbles.push({
        id: i + 1,
        x: left + t * spread + rngFloat(this.rng, -4, 4),
        y: startY + rngFloat(this.rng, -6, 6),
        vx: rngFloat(this.rng, -40, 40),
        vy: rngFloat(this.rng, 20, 60),
        radius: MARBLE_RADIUS,
        colour: marbleColour(i, marbleCount),
        finished: false,
        finishOrder: 0,
      });
    }

    this.sequencer = new NoteSequencer(opts.song.notes);
    this.ripples = [];
    this.simTime = 0;
    this.finishAt = null;
    this.lastNote = '';
    this.cameraY = 0;
    this.winnerId = null;
    this.finishCount = 0;
    this.hook = null;
  }

  private generateCourse(density: number): void {
    this.segments = [];
    this.pegs = [];
    this.spinners = [];

    // Side walls as tall segments.
    this.segments.push(
      { x1: WALL_PAD, y1: 0, x2: WALL_PAD, y2: this.worldHeight },
      {
        x1: STAGE_WIDTH - WALL_PAD,
        y1: 0,
        x2: STAGE_WIDTH - WALL_PAD,
        y2: this.worldHeight,
      },
    );

    // Finish platform / podium ledge.
    this.segments.push({
      x1: WALL_PAD + 10,
      y1: this.finishY + 18,
      x2: STAGE_WIDTH - WALL_PAD - 10,
      y2: this.finishY + 18,
    });

    const band = 110 / density;
    let y = 160;
    let side = 0; // 0 = left high, 1 = right high
    let bandIndex = 0;

    while (y < this.finishY - 140) {
      const roll = this.rng();
      if (roll < 0.55) {
        // Alternating ramp — keep a clear minimum slope so marbles don't stall.
        const span = rngFloat(this.rng, 150, 240);
        const drop = rngFloat(this.rng, 55, 95);
        if (side === 0) {
          const x1 = WALL_PAD + 18;
          const x2 = Math.min(STAGE_WIDTH - WALL_PAD - 50, x1 + span);
          this.segments.push({ x1, y1: y, x2, y2: y + drop });
        } else {
          const x2 = STAGE_WIDTH - WALL_PAD - 18;
          const x1 = Math.max(WALL_PAD + 50, x2 - span);
          this.segments.push({ x1, y1: y + drop, x2, y2: y });
        }
        side = 1 - side;
      } else if (roll < 0.82) {
        // Peg cluster.
        const count = Math.round(rngFloat(this.rng, 2, 2 + 3 * density));
        const cx = rngFloat(this.rng, WALL_PAD + 70, STAGE_WIDTH - WALL_PAD - 70);
        for (let i = 0; i < count; i++) {
          this.pegs.push({
            x: cx + rngFloat(this.rng, -55, 55),
            y: y + rngFloat(this.rng, -20, 40),
            radius: PEG_RADIUS,
          });
        }
      } else {
        // Spinner.
        this.spinners.push({
          cx: rngFloat(this.rng, WALL_PAD + 90, STAGE_WIDTH - WALL_PAD - 90),
          cy: y + rngFloat(this.rng, 0, 30),
          halfLen: rngFloat(this.rng, 48, 78),
          angle: this.rng() * Math.PI * 2,
          omega: (this.rng() > 0.5 ? 1 : -1) * rngFloat(this.rng, 1.2, 2.8),
        });
      }

      // Occasional funnel guides near mid-course.
      if (bandIndex % 4 === 3) {
        const mid = STAGE_WIDTH / 2;
        const gap = rngFloat(this.rng, 70, 110);
        this.segments.push(
          {
            x1: WALL_PAD + 12,
            y1: y + 50,
            x2: mid - gap / 2,
            y2: y + 90,
          },
          {
            x1: STAGE_WIDTH - WALL_PAD - 12,
            y1: y + 50,
            x2: mid + gap / 2,
            y2: y + 90,
          },
        );
      }

      y += band + rngFloat(this.rng, -12, 18);
      bandIndex++;
    }
  }

  private leaderIndex(): number {
    // Keep the camera on the winner once decided (including finish tail).
    if (this.winnerId !== null) {
      const idx = this.marbles.findIndex((m) => m.id === this.winnerId);
      if (idx >= 0) return idx;
    }
    let best = 0;
    let bestY = -Infinity;
    for (let i = 0; i < this.marbles.length; i++) {
      const m = this.marbles[i];
      if (m.finished) continue;
      if (m.y > bestY) {
        bestY = m.y;
        best = i;
      }
    }
    return bestY === -Infinity ? 0 : best;
  }

  private packFocusY(): number {
    const active = this.marbles.filter((m) => !m.finished);
    if (active.length === 0) {
      return this.marbles.reduce((s, m) => s + m.y, 0) / Math.max(1, this.marbles.length);
    }
    return active.reduce((s, m) => s + m.y, 0) / active.length;
  }

  private updateCamera(): void {
    const focusY =
      this.cameraMode === 'follow-pack'
        ? this.packFocusY()
        : this.marbles[this.leaderIndex()]?.y ?? 0;
    // Leader ~40% down the viewport.
    const desired = focusY - STAGE_HEIGHT * 0.4;
    // Keep finish line / podium inside the visible course area.
    const maxCam = Math.max(0, this.finishY - STAGE_HEIGHT * 0.4);
    this.cameraY = Math.max(0, Math.min(maxCam, desired));
  }

  private spinnerSegment(s: Spinner): Segment {
    const c = Math.cos(s.angle);
    const sn = Math.sin(s.angle);
    return {
      x1: s.cx - c * s.halfLen,
      y1: s.cy - sn * s.halfLen,
      x2: s.cx + c * s.halfLen,
      y2: s.cy + sn * s.halfLen,
    };
  }

  private collideSegment(
    marble: Marble,
    seg: Segment,
    restitution: number,
    surfaceVx = 0,
    surfaceVy = 0,
  ): HitInfo | null {
    const closest = closestPointOnSegment(marble.x, marble.y, seg);
    const dx = marble.x - closest.x;
    const dy = marble.y - closest.y;
    const dist = Math.hypot(dx, dy);
    if (dist >= marble.radius || dist < 1e-8) return null;

    const nx = dx / dist;
    const ny = dy / dist;
    const penetration = marble.radius - dist;
    marble.x += nx * penetration;
    marble.y += ny * penetration;
    const speed = reflectVelocity(marble, nx, ny, restitution, surfaceVx, surfaceVy);
    if (speed < HIT_SPEED_MIN) return null;
    return {
      marbleIndex: -1,
      x: closest.x,
      y: closest.y,
      speed,
    };
  }

  private collidePeg(marble: Marble, peg: Peg, restitution: number): HitInfo | null {
    const dx = marble.x - peg.x;
    const dy = marble.y - peg.y;
    const dist = Math.hypot(dx, dy);
    const minDist = marble.radius + peg.radius;
    if (dist >= minDist || dist < 1e-8) return null;

    const nx = dx / dist;
    const ny = dy / dist;
    const penetration = minDist - dist;
    marble.x += nx * penetration;
    marble.y += ny * penetration;
    const speed = reflectVelocity(marble, nx, ny, restitution);
    if (speed < HIT_SPEED_MIN) return null;
    return {
      marbleIndex: -1,
      x: peg.x + nx * peg.radius,
      y: peg.y + ny * peg.radius,
      speed,
    };
  }

  private clampSpeed(marble: Marble, maxSpeed: number): void {
    const sp = Math.hypot(marble.vx, marble.vy);
    if (sp > maxSpeed) {
      const s = maxSpeed / sp;
      marble.vx *= s;
      marble.vy *= s;
    }
  }

  private playHit(
    events: SoundEvent[],
    hit: HitInfo,
    leaderIdx: number,
  ): void {
    const isLeader = hit.marbleIndex === leaderIdx;
    const allowNote =
      this.noteSource === 'all' || (this.noteSource === 'leader' && isLeader);
    if (!allowNote) return;

    const velocity = velocityFromImpactSpeed(hit.speed);
    if (this.shared?.flash) {
      this.ripples.push({
        x: hit.x,
        y: hit.y,
        born: this.simTime,
        strength: velocity,
      });
    }

    const note = this.sequencer.next();
    if (note === null) {
      if (this.sequencer.finished && this.finishAt === null && this.winnerId !== null) {
        this.finishAt = this.simTime + FINISH_TAIL_SECONDS;
      }
      return;
    }
    this.lastNote = midiToName(note);
    events.push({
      voice: 0,
      velocity,
      x: hit.x,
      y: hit.y,
      midi: note,
    });
    if (this.sequencer.finished && this.finishAt === null) {
      // Prefer finishing after a winner; otherwise wait for finish-line.
      if (this.winnerId !== null) {
        this.finishAt = this.simTime + FINISH_TAIL_SECONDS;
      }
    }
  }

  step(dt: number): SoundEvent[] {
    if (!this.shared || !this.song) return [];
    if (this.finishAt !== null && this.simTime >= this.finishAt) return [];

    this.simTime += dt;
    const events: SoundEvent[] = [];
    const shared = this.shared;
    const restitution = Math.min(1, Math.max(0.55, shared.bounciness));
    const gravity = shared.gravity;
    const maxSpeed = shared.targetSpeed * 1.35;
    const leaderIdx = this.leaderIndex();

    for (const spinner of this.spinners) {
      spinner.angle += spinner.omega * dt;
    }

    for (let i = 0; i < this.marbles.length; i++) {
      const m = this.marbles[i];
      if (m.finished) continue;

      m.vy += gravity * dt;
      m.x += m.vx * dt;
      m.y += m.vy * dt;

      // Soft side bounds inside walls.
      const minX = WALL_PAD + m.radius;
      const maxX = STAGE_WIDTH - WALL_PAD - m.radius;
      if (m.x < minX) {
        m.x = minX;
        m.vx = Math.abs(m.vx) * restitution;
      } else if (m.x > maxX) {
        m.x = maxX;
        m.vx = -Math.abs(m.vx) * restitution;
      }

      for (const seg of this.segments) {
        const hit = this.collideSegment(m, seg, restitution);
        if (hit) {
          hit.marbleIndex = i;
          this.playHit(events, hit, leaderIdx);
        }
      }

      for (const peg of this.pegs) {
        const hit = this.collidePeg(m, peg, restitution);
        if (hit) {
          hit.marbleIndex = i;
          this.playHit(events, hit, leaderIdx);
        }
      }

      for (const spinner of this.spinners) {
        const seg = this.spinnerSegment(spinner);
        // Surface velocity from rotation at contact approximation (centre).
        const rx = m.x - spinner.cx;
        const ry = m.y - spinner.cy;
        const svx = -spinner.omega * ry;
        const svy = spinner.omega * rx;
        const hit = this.collideSegment(m, seg, restitution * 0.95, svx * 0.35, svy * 0.35);
        if (hit) {
          hit.marbleIndex = i;
          this.playHit(events, hit, leaderIdx);
        }
      }

      this.clampSpeed(m, maxSpeed);

      if (!m.finished && m.y + m.radius >= this.finishY) {
        m.finished = true;
        this.finishCount += 1;
        m.finishOrder = this.finishCount;
        m.vy *= 0.2;
        m.vx *= 0.4;
        m.y = this.finishY - m.radius;
        if (this.winnerId === null) {
          this.winnerId = m.id;
          this.hook = `#${m.id} wins!`;
          this.finishAt = this.simTime + FINISH_TAIL_SECONDS;
        }
      }
    }

    // Marble–marble collisions (a few passes for stability).
    for (let pass = 0; pass < 3; pass++) {
      for (let i = 0; i < this.marbles.length; i++) {
        for (let j = i + 1; j < this.marbles.length; j++) {
          const a = this.marbles[i];
          const b = this.marbles[j];
          if (a.finished || b.finished) continue;
          collideMarbleMarble(a, b, restitution * 0.9);
        }
      }
    }

    this.updateCamera();

    // Song ended after winner → ensure finish.
    if (
      this.sequencer.finished &&
      this.winnerId !== null &&
      this.finishAt === null
    ) {
      this.finishAt = this.simTime + FINISH_TAIL_SECONDS;
    }

    return events;
  }

  draw(ctx: CanvasRenderingContext2D, simTime: number, theme: Theme): void {
    const song = this.song;
    fillBackground(ctx, theme);

    const hook = this.hookText();
    if (hook) {
      drawTitle(ctx, theme, hook, song?.title ?? 'Marble Run');
    } else if (song) {
      drawTitle(ctx, theme, song.title, 'Marble Run');
    }

    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 150, STAGE_WIDTH, STAGE_HEIGHT - 220);
    ctx.clip();
    ctx.translate(0, -this.cameraY);

    // Track backdrop stripes.
    const stripeH = 80;
    const startStripe = Math.floor(this.cameraY / stripeH) * stripeH;
    for (let y = startStripe; y < this.cameraY + STAGE_HEIGHT; y += stripeH) {
      ctx.fillStyle = hexWithAlpha(theme.ring, y % (stripeH * 2) === 0 ? 0.06 : 0.02);
      ctx.fillRect(WALL_PAD, y, STAGE_WIDTH - WALL_PAD * 2, stripeH);
    }

    // Side rails.
    ctx.strokeStyle = hexWithAlpha(theme.ring, 0.55);
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.moveTo(WALL_PAD, 0);
    ctx.lineTo(WALL_PAD, this.worldHeight);
    ctx.moveTo(STAGE_WIDTH - WALL_PAD, 0);
    ctx.lineTo(STAGE_WIDTH - WALL_PAD, this.worldHeight);
    ctx.stroke();

    // Ramps (skip the two wall segments).
    ctx.strokeStyle = theme.ring;
    ctx.lineWidth = 5;
    ctx.lineCap = 'round';
    for (let i = 2; i < this.segments.length; i++) {
      const s = this.segments[i];
      ctx.beginPath();
      ctx.moveTo(s.x1, s.y1);
      ctx.lineTo(s.x2, s.y2);
      ctx.stroke();
      ctx.strokeStyle = theme.ringGlow;
      ctx.lineWidth = 10;
      ctx.globalAlpha = 0.25;
      ctx.stroke();
      ctx.globalAlpha = 1;
      ctx.strokeStyle = theme.ring;
      ctx.lineWidth = 5;
    }

    // Pegs.
    for (const peg of this.pegs) {
      ctx.beginPath();
      ctx.arc(peg.x, peg.y, peg.radius, 0, Math.PI * 2);
      ctx.fillStyle = shade(theme.ripple, -20);
      ctx.fill();
      ctx.strokeStyle = hexWithAlpha(theme.ring, 0.7);
      ctx.lineWidth = 2;
      ctx.stroke();
    }

    // Spinners.
    for (const spinner of this.spinners) {
      const seg = this.spinnerSegment(spinner);
      ctx.beginPath();
      ctx.moveTo(seg.x1, seg.y1);
      ctx.lineTo(seg.x2, seg.y2);
      ctx.strokeStyle = hsl(28, 85, 55);
      ctx.lineWidth = 7;
      ctx.lineCap = 'round';
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(spinner.cx, spinner.cy, 6, 0, Math.PI * 2);
      ctx.fillStyle = hsl(28, 90, 45);
      ctx.fill();
    }

    // Finish line / podium.
    ctx.fillStyle = hexWithAlpha(theme.ripple, 0.35);
    ctx.fillRect(WALL_PAD + 8, this.finishY - 4, STAGE_WIDTH - WALL_PAD * 2 - 16, 8);
    ctx.strokeStyle = theme.ripple;
    ctx.lineWidth = 2;
    ctx.setLineDash([10, 8]);
    ctx.beginPath();
    ctx.moveTo(WALL_PAD + 8, this.finishY);
    ctx.lineTo(STAGE_WIDTH - WALL_PAD - 8, this.finishY);
    ctx.stroke();
    ctx.setLineDash([]);

    // Podium blocks under finish.
    const podiumY = this.finishY + 22;
    const mid = STAGE_WIDTH / 2;
    const blocks = [
      { x: mid - 70, h: 36, label: '2' },
      { x: mid - 22, h: 54, label: '1' },
      { x: mid + 26, h: 28, label: '3' },
    ];
    for (const b of blocks) {
      ctx.fillStyle = hexWithAlpha(theme.ring, 0.35);
      ctx.fillRect(b.x, podiumY + (54 - b.h), 44, b.h);
      ctx.fillStyle = theme.subtext;
      ctx.font = '700 16px Inter, system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(b.label, b.x + 22, podiumY + 54 - 8);
    }

    // World-space ripples.
    this.ripples = drawRipples(ctx, this.ripples, simTime, theme);

    // Marbles with numbers.
    for (const m of this.marbles) {
      drawBall(ctx, m, m.colour);
      ctx.fillStyle = '#1a1a1a';
      ctx.font = `700 ${Math.round(m.radius * 1.1)}px Inter, system-ui, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(String(m.id), m.x, m.y + 1);
      ctx.textBaseline = 'alphabetic';
    }

    ctx.restore();

    // Mini progress / depth meter on the right.
    const meterX = STAGE_WIDTH - 18;
    const meterTop = 180;
    const meterH = STAGE_HEIGHT - 280;
    ctx.fillStyle = hexWithAlpha(theme.ring, 0.2);
    ctx.fillRect(meterX - 3, meterTop, 6, meterH);
    const leader = this.marbles[this.leaderIndex()];
    if (leader) {
      const frac = Math.min(1, Math.max(0, leader.y / this.worldHeight));
      ctx.beginPath();
      ctx.arc(meterX, meterTop + frac * meterH, 5, 0, Math.PI * 2);
      ctx.fillStyle = leader.colour;
      ctx.fill();
    }

    const prog = this.progress();
    drawProgressBar(ctx, theme, prog.fraction);
  }

  isFinished(): boolean {
    return this.finishAt !== null && this.simTime >= this.finishAt;
  }

  progress(): { label: string; fraction: number } {
    const leader = this.marbles[this.leaderIndex()];
    const courseFrac = leader
      ? Math.min(1, Math.max(0, leader.y / this.finishY))
      : 0;
    const noteFrac =
      this.sequencer.total === 0 ? 0 : this.sequencer.played / this.sequencer.total;
    const fraction = this.winnerId !== null ? 1 : Math.max(courseFrac * 0.9, noteFrac * 0.5);
    return {
      label:
        this.winnerId !== null
          ? `#${this.winnerId} wins · ${this.finishCount} finished`
          : `Leader #${leader?.id ?? '-'} · Note ${this.sequencer.played}/${this.sequencer.total}`,
      fraction,
    };
  }

  hookText(): string | null {
    return this.hook;
  }

  lastNoteName(): string {
    return this.lastNote;
  }

  getLeaderIndex(): number {
    return this.leaderIndex();
  }

  getFinishCount(): number {
    return this.finishCount;
  }

  getSimTime(): number {
    return this.simTime;
  }

  getMarbles(): ReadonlyArray<Readonly<Marble>> {
    return this.marbles;
  }

  getWorldHeight(): number {
    return this.worldHeight;
  }
}

export const marbleRunStyle: StyleFactory = {
  id: 'marble-run',
  title: 'Marble Run',
  description:
    'Marbles race a tall course of ramps, pegs and spinners — camera on the leader.',
  params: PARAMS,
  create: () => new MarbleRunScene(),
};

export type { MarbleRunScene };
