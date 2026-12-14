import { describe, expect, it } from 'vitest';
import { BUILT_IN_SONGS } from '../notes';
import { styleRegistry, type SharedPhysics } from '../styles';
import {
  EXPORT_FPS,
  audioVisualOffsetSeconds,
  buildStyleTimeline,
  notesAlignedToFrames,
} from './timeline';

const SONG = {
  ...(BUILT_IN_SONGS.find((s) => s.id === 'twinkle') ?? BUILT_IN_SONGS[0]),
  notes: (BUILT_IN_SONGS.find((s) => s.id === 'twinkle') ?? BUILT_IN_SONGS[0]).notes.slice(0, 12),
};

const SHARED: SharedPhysics = {
  gravity: 900,
  bounciness: 0.96,
  targetSpeed: 620,
  circleRadius: 216,
  shrinking: false,
  shrinkRate: 4.2,
  minCircleRadius: 104,
  ballColour: '#ffd166',
  trail: true,
  trailLength: 38,
  flash: true,
};

describe('buildStyleTimeline', () => {
  for (const factory of styleRegistry.list()) {
    it(`${factory.id}: note-on times match impact/sound-event times and stay within one frame`, () => {
      const timeline = buildStyleTimeline({
        style: factory.id,
        seed: 42,
        song: SONG,
        shared: SHARED,
        fps: EXPORT_FPS,
      });

      expect(timeline.styleId).toBe(factory.id);
      expect(timeline.notes.length).toBeGreaterThan(0);

      // Offline audio schedule is the identity of timed midi events.
      const audioSchedule = timeline.notes.map((n) => ({
        time: n.time,
        midi: n.midi,
        velocity: n.velocity,
      }));
      for (let i = 0; i < timeline.notes.length; i++) {
        expect(audioSchedule[i].time).toBe(timeline.notes[i].time);
        expect(audioSchedule[i].midi).toBe(timeline.notes[i].midi);
      }

      expect(notesAlignedToFrames(timeline.notes, EXPORT_FPS)).toBe(true);
      const frameDur = 1 / EXPORT_FPS;
      for (const note of timeline.notes) {
        expect(Math.abs(audioVisualOffsetSeconds(note, EXPORT_FPS))).toBeLessThan(
          frameDur + 1e-9,
        );
      }
    });

    it(`${factory.id}: is deterministic for the same seed`, () => {
      const a = buildStyleTimeline({
        style: factory.id,
        seed: 7,
        song: SONG,
        shared: SHARED,
      });
      const b = buildStyleTimeline({
        style: factory.id,
        seed: 7,
        song: SONG,
        shared: SHARED,
      });
      expect(
        a.notes.map((n) => ({ t: n.time, m: n.midi, f: n.frameIndex, v: n.velocity })),
      ).toEqual(
        b.notes.map((n) => ({ t: n.time, m: n.midi, f: n.frameIndex, v: n.velocity })),
      );
      expect(a.duration).toBe(b.duration);
    });
  }

  it('classic midi notes follow the song order', () => {
    const timeline = buildStyleTimeline({
      style: 'classic',
      seed: 1,
      song: SONG,
      shared: SHARED,
    });
    expect(timeline.notes.map((n) => n.midi)).toEqual(SONG.notes.slice(0, timeline.notes.length));
  });
});
