/**
 * Classic style: one ball bouncing inside a circle.
 * Behaviour matches the original Bounce Reel v1 (including shrinking circle).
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
  fillBackground,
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
import { drawRunnerBackground, drawRunnerTint } from './runnerBackground';

import {
  createNotePopup,
  drawHookBanner,
  drawNotePopups,
  selectHookText,
  type NotePopup,
} from './reelPolish';

const PARAMS: StyleParam[] = [
  {
    key: 'background',
    label: 'Background',
    type: 'select',
    options: [
      { value: 'theme', label: 'Theme gradient' },
      { value: 'runner', label: 'Endless runner' },
    ],
    default: 'theme',
  },
  {
    key: 'runnerSpeed',
    label: 'Runner speed',
    type: 'range',
    min: 0.25,
    max: 2.5,
    step: 0.05,
    default: 1,
  },
  {
    key: 'runnerTint',
    label: 'Runner tint',
    type: 'range',
    min: 0,
    max: 1.5,
    step: 0.05,
    default: 1,
  },
];

class ClassicScene implements StyleScene {
  readonly id = 'classic';
  readonly title = 'Classic';
  readonly description = 'One ball in a circle — every wall hit plays the next note.';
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
  private popups: NotePopup[] = [];
  private trail: Array<{ x: number; y: number }> = [];
  private simTime = 0;
  private finishAt: number | null = null;
  private lastNote = '';
  private seed = 1;
  private styleParams: Record<string, unknown> = {};

  reset(opts: StyleResetOpts): void {
    this.seed = opts.seed;
    this.styleParams = opts.params;
    this.song = opts.song;
    this.shared = opts.shared;
    this.circle = {
      cx: STAGE_WIDTH / 2,
      cy: STAGE_HEIGHT / 2 + 30,
      radius: opts.shared.circleRadius,
    };
    this.ball = createBall(this.circle, opts.shared.targetSpeed);
    this.sequencer = new NoteSequencer(opts.song.notes);
    this.ripples = [];
    this.popups = [];
    this.trail = [];
    this.simTime = 0;
    this.finishAt = null;
    this.lastNote = '';
  }

  private physicsParams(): PhysicsParams {
    const shared = this.shared!;
    return {
      gravity: shared.gravity,
      bounciness: shared.bounciness,
      targetSpeed: shared.targetSpeed,
      shrinking: shared.shrinking,
      shrinkRate: shared.shrinkRate,
      minCircleRadius: shared.minCircleRadius,
    };
  }

  step(dt: number): SoundEvent[] {
    if (!this.shared || !this.song) return [];
    if (this.finishAt !== null && this.simTime >= this.finishAt) return [];

    this.simTime += dt;
    const impact = stepPhysics(this.ball, this.circle, this.physicsParams(), dt);
    this.trail.push({ x: this.ball.x, y: this.ball.y });
    const maxTrail = this.shared.trailLength;
    while (this.trail.length > maxTrail) this.trail.shift();

    if (!impact) return [];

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

    if (note === null) return [];

    this.lastNote = midiToName(note);
    this.popups.push(createNotePopup(impact.x, impact.y, note, this.simTime));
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
    const shared = this.shared;
    const song = this.song;
    if (this.styleParams.background === 'runner') {
      drawRunnerBackground(ctx, simTime, {
        seed: this.seed,
        speed: typeof this.styleParams.runnerSpeed === 'number' ? this.styleParams.runnerSpeed : 1,
      });
      drawRunnerTint(
        ctx,
        typeof this.styleParams.runnerTint === 'number' ? this.styleParams.runnerTint : 1,
      );
    } else {
      fillBackground(ctx, theme);
    }
    if (song) {
      drawTitle(ctx, theme, song.title, song.composer);
    }

    const hook = this.hookText();
    if (hook) {
      drawHookBanner(ctx, hook, simTime, theme);
    }

    drawRing(ctx, this.circle, theme);
    this.ripples = drawRipples(ctx, this.ripples, simTime, theme);
    this.popups = drawNotePopups(ctx, this.popups, simTime);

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
    return selectHookText(this.id, this.seed);
  }

  lastNoteName(): string {
    return this.lastNote;
  }

  /** Test/helper access. */
  getBall(): BallState {
    return { ...this.ball };
  }

  getCircle(): CircleState {
    return { ...this.circle };
  }

  getSimTime(): number {
    return this.simTime;
  }
}

export const classicStyle: StyleFactory = {
  id: 'classic',
  title: 'Classic',
  description: 'One ball in a circle — every wall hit plays the next note.',
  params: PARAMS,
  create: () => new ClassicScene(),
};

export type { ClassicScene };
