/**
 * Pluggable style/scene contracts for Bounce Reel.
 * Scenes are framework-agnostic and deterministic from a seed;
 * they take time only from the fixed-step simulation clock.
 */

import type { Song } from '../notes';
import { STAGE_HEIGHT, STAGE_WIDTH } from '../physics';

export interface StyleParam {
  key: string;
  label: string;
  type: 'range' | 'toggle' | 'select' | 'color' | 'text';
  min?: number;
  max?: number;
  step?: number;
  options?: { value: string; label: string }[];
  default: number | boolean | string;
}

export interface SoundEvent {
  /** Which sequencer/voice this event consumes a note from. Default 0. */
  voice?: number;
  /** 0..1, from impact speed. */
  velocity: number;
  x: number;
  y: number;
  /**
   * MIDI note to play. When omitted the host may still treat the event as a
   * silent accent (e.g. gap pass). Styles that own a sequencer should set this.
   */
  midi?: number;
}

/** Shared look/physics knobs from the host shell. */
export interface SharedPhysics {
  gravity: number;
  bounciness: number;
  targetSpeed: number;
  circleRadius: number;
  shrinking: boolean;
  shrinkRate: number;
  minCircleRadius: number;
  ballColour: string;
  trail: boolean;
  trailLength: number;
  flash: boolean;
}

export interface Theme {
  background: [string, string];
  ring: string;
  ringGlow: string;
  text: string;
  subtext: string;
  ripple: string;
}

export interface StyleResetOpts {
  seed: number;
  song: Song;
  params: Record<string, unknown>;
  shared: SharedPhysics;
}

export interface StyleScene {
  readonly id: string;
  readonly title: string;
  readonly description: string;
  readonly params: StyleParam[];
  /** Seeded reset; must be deterministic so preview and export match. */
  reset(opts: StyleResetOpts): void;
  /** Advance by a fixed dt (1/240 s). Return sound events produced this step. */
  step(dt: number): SoundEvent[];
  /** Draw in logical 540×960 coordinates; time comes from sim time. */
  draw(ctx: CanvasRenderingContext2D, simTime: number, theme: Theme): void;
  /** Run ends (song finished + tail, escape happened, winner decided…). */
  isFinished(): boolean;
  /** Optional progress for the HUD/progress bar. */
  progress?(): { label: string; fraction: number };
  /** Optional on-screen title/hook text override. */
  hookText?(): string | null;
  /** Last note name for the HUD (optional). */
  lastNoteName?(): string;
}

export interface StyleFactory {
  readonly id: string;
  readonly title: string;
  readonly description: string;
  readonly params: StyleParam[];
  create(): StyleScene;
}

export interface StyleRegistry {
  list(): StyleFactory[];
  get(id: string): StyleFactory;
  defaultId(): string;
}

export { STAGE_WIDTH, STAGE_HEIGHT };

/** Tail after the last musical event before isFinished() flips true. */
export const FINISH_TAIL_SECONDS = 1.6;
