/**
 * Framework-agnostic style timeline.
 *
 * Steps any StyleScene at a fixed physics substep, records every SoundEvent
 * with its exact sim time, and tags the video frame that will show it.
 * Preview and export share this path so A/V stay locked regardless of UI
 * framework (vanilla today, React later).
 */
import type { Song } from '../notes';
import {
  FINISH_TAIL_SECONDS,
  defaultStyleParams,
  styleRegistry,
  type SharedPhysics,
  type SoundEvent,
  type StyleFactory,
  type StyleScene,
  type Theme,
} from '../styles';

/** Must match the live loop in the host shell. */
export const PHYSICS_SUBSTEP = 1 / 240;

/** Default export / verification frame rate. */
export const EXPORT_FPS = 30;

export const MAX_TIMELINE_SECONDS = 20 * 60;

export interface TimedSoundEvent extends SoundEvent {
  /** Exact simulation time of this event (seconds from reset). */
  time: number;
  /** Video frame that paints the scene after the step that produced it. */
  frameIndex: number;
}

export interface StyleTimelineOptions {
  /** Registered style id, or a factory instance. */
  style: string | StyleFactory;
  seed: number;
  song: Song;
  /** Style-specific params (merged over factory defaults). */
  params?: Record<string, unknown>;
  shared: SharedPhysics;
  fps?: number;
  maxSeconds?: number;
}

export interface StyleTimeline {
  styleId: string;
  seed: number;
  fps: number;
  duration: number;
  frameCount: number;
  /** All sound events with midi and silent accents, in time order. */
  events: TimedSoundEvent[];
  /** Events that carry a MIDI note (drive offline audio). */
  notes: TimedSoundEvent[];
}

/**
 * Run a fresh StyleScene to completion (or maxSeconds) and return the
 * deterministic sound schedule. Pure: no canvas, no Web Audio.
 */
export function buildStyleTimeline(options: StyleTimelineOptions): StyleTimeline {
  const factory =
    typeof options.style === 'string'
      ? styleRegistry.get(options.style)
      : options.style;
  const fps = options.fps ?? EXPORT_FPS;
  const maxSeconds = options.maxSeconds ?? MAX_TIMELINE_SECONDS;
  const frameDt = 1 / fps;

  const scene = factory.create();
  scene.reset({
    seed: options.seed,
    song: options.song,
    params: { ...defaultStyleParams(factory), ...options.params },
    shared: options.shared,
  });

  const events: TimedSoundEvent[] = [];
  let simTime = 0;
  let frameIndex = 0;
  let accumulator = 0;

  // Frame 0 is the reset pose; then advance one presentation frame at a time.
  while (simTime < maxSeconds) {
    if (scene.isFinished() && accumulator < PHYSICS_SUBSTEP) break;

    accumulator += frameDt;
    const targetFrame = frameIndex + 1;

    while (accumulator >= PHYSICS_SUBSTEP - 1e-15) {
      const stepEvents = scene.step(PHYSICS_SUBSTEP);
      simTime += PHYSICS_SUBSTEP;
      accumulator -= PHYSICS_SUBSTEP;
      for (const ev of stepEvents) {
        events.push({ ...ev, time: simTime, frameIndex: targetFrame });
      }
      if (scene.isFinished() && accumulator < PHYSICS_SUBSTEP) break;
    }

    frameIndex = targetFrame;
    const presentTime = frameIndex / fps;
    if (scene.isFinished() && presentTime >= simTime - PHYSICS_SUBSTEP) {
      // Allow the finish tail already baked into the scene's isFinished().
      if (accumulator < PHYSICS_SUBSTEP) break;
    }
  }

  // Ensure we captured at least through finish: some styles finish mid-frame.
  const lastEventTime = events.length > 0 ? events[events.length - 1].time : 0;
  const duration = Math.max(frameIndex / fps, lastEventTime, simTime);

  const notes = events.filter((e) => e.midi !== undefined);
  return {
    styleId: factory.id,
    seed: options.seed,
    fps,
    duration,
    frameCount: frameIndex + 1, // including the initial pose conceptually
    events,
    notes,
  };
}

/**
 * Offset between an audio note-on and its impact frame presentation time.
 * In sync ⇒ |offset| < 1/fps.
 */
export function audioVisualOffsetSeconds(note: TimedSoundEvent, fps: number): number {
  return note.time - note.frameIndex / fps;
}

export function notesAlignedToFrames(
  notes: readonly TimedSoundEvent[],
  fps: number,
): boolean {
  const frameDur = 1 / fps;
  return notes.every((n) => Math.abs(audioVisualOffsetSeconds(n, fps)) < frameDur + 1e-9);
}

/**
 * Re-create a scene and step it while invoking `onFrame` after each
 * presentation frame. Used by the encoder so draw() sees the same state
 * the schedule was built from (same seed → identical).
 */
export function forEachStyleFrame(
  options: StyleTimelineOptions & { theme: Theme },
  onFrame: (info: {
    frameIndex: number;
    simTime: number;
    scene: StyleScene;
    eventsThisFrame: TimedSoundEvent[];
    finished: boolean;
  }) => void | Promise<void>,
): Promise<StyleTimeline> {
  const factory =
    typeof options.style === 'string'
      ? styleRegistry.get(options.style)
      : options.style;
  const fps = options.fps ?? EXPORT_FPS;
  const maxSeconds = options.maxSeconds ?? MAX_TIMELINE_SECONDS;
  const frameDt = 1 / fps;

  const scene = factory.create();
  scene.reset({
    seed: options.seed,
    song: options.song,
    params: { ...defaultStyleParams(factory), ...options.params },
    shared: options.shared,
  });

  const events: TimedSoundEvent[] = [];
  let simTime = 0;
  let frameIndex = 0;
  let accumulator = 0;

  const run = async (): Promise<StyleTimeline> => {
    // Initial frame at t=0
    await onFrame({
      frameIndex: 0,
      simTime: 0,
      scene,
      eventsThisFrame: [],
      finished: scene.isFinished(),
    });

    while (simTime < maxSeconds) {
      if (scene.isFinished() && accumulator < PHYSICS_SUBSTEP) break;

      accumulator += frameDt;
      const targetFrame = frameIndex + 1;
      const eventsThisFrame: TimedSoundEvent[] = [];

      while (accumulator >= PHYSICS_SUBSTEP - 1e-15) {
        const stepEvents = scene.step(PHYSICS_SUBSTEP);
        simTime += PHYSICS_SUBSTEP;
        accumulator -= PHYSICS_SUBSTEP;
        for (const ev of stepEvents) {
          const timed: TimedSoundEvent = { ...ev, time: simTime, frameIndex: targetFrame };
          events.push(timed);
          eventsThisFrame.push(timed);
        }
        if (scene.isFinished() && accumulator < PHYSICS_SUBSTEP) break;
      }

      frameIndex = targetFrame;
      await onFrame({
        frameIndex,
        simTime: frameIndex / fps,
        scene,
        eventsThisFrame,
        finished: scene.isFinished(),
      });

      if (scene.isFinished() && accumulator < PHYSICS_SUBSTEP) break;
    }

    const notes = events.filter((e) => e.midi !== undefined);
    const lastEventTime = events.length > 0 ? events[events.length - 1].time : 0;
    return {
      styleId: factory.id,
      seed: options.seed,
      fps,
      duration: Math.max(frameIndex / fps, lastEventTime, simTime),
      frameCount: frameIndex + 1,
      events,
      notes,
    };
  };

  return run();
}

/** @deprecated alias — finish tail lives on each style via FINISH_TAIL_SECONDS */
export { FINISH_TAIL_SECONDS };
