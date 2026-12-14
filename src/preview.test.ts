import { describe, expect, it } from 'vitest';
import {
  FALLBACK_NOTE_SECONDS,
  buildAuditionTimeline,
  ringSeconds,
} from './preview';
import type { Song } from './notes';
import { PERSONA_SONGS } from './persona-songs';

function song(overrides: Partial<Song> = {}): Song {
  return {
    id: 'test',
    title: 'Test',
    composer: '',
    notes: [60, 62, 64],
    licence: 'original',
    safeToPost: true,
    ...overrides,
  };
}

describe('audition timeline', () => {
  it('plays at the transcribed tempo when source timing exists', () => {
    const timeline = buildAuditionTimeline(
      song({ startsMs: [0, 500, 1250], durationsMs: [420, 300, 600] }),
    );
    expect(timeline.fromSource).toBe(true);
    expect(timeline.notes.map((n) => n.at)).toEqual([0, 0.5, 1.25]);
    expect(timeline.notes.map((n) => n.held)).toEqual([0.42, 0.3, 0.6]);
    expect(timeline.length).toBeCloseTo(1.25 + ringSeconds(0.6), 5);
  });

  it('falls back to an even pulse for tunes without timing', () => {
    const timeline = buildAuditionTimeline(song());
    expect(timeline.fromSource).toBe(false);
    expect(timeline.notes.map((n) => n.at)).toEqual([
      0,
      FALLBACK_NOTE_SECONDS,
      FALLBACK_NOTE_SECONDS * 2,
    ]);
  });

  it('ignores malformed or mismatched timing instead of drifting', () => {
    const backwards = buildAuditionTimeline(
      song({ startsMs: [0, 900, 400], durationsMs: [300, 300, 300] }),
    );
    expect(backwards.fromSource).toBe(false);

    const short = buildAuditionTimeline(song({ startsMs: [0, 500], durationsMs: [300] }));
    expect(short.fromSource).toBe(false);
    expect(short.notes).toHaveLength(3);
  });

  it('handles an empty song without scheduling anything', () => {
    const timeline = buildAuditionTimeline(song({ notes: [] }));
    expect(timeline.notes).toEqual([]);
    expect(timeline.length).toBe(0);
  });

  it('keeps every audition note audible but short enough to stay clear', () => {
    expect(ringSeconds(0.001)).toBeGreaterThanOrEqual(0.22);
    expect(ringSeconds(5)).toBeLessThanOrEqual(1.2);
    expect(ringSeconds(0.3)).toBeCloseTo(0.48, 5);
  });
});

describe('Persona 5 source timing', () => {
  it('carries a monotonic onset and a duration for every note', () => {
    for (const track of PERSONA_SONGS) {
      const count = track.notes.length;
      expect(track.startsMs, track.id).toHaveLength(count);
      expect(track.durationsMs, track.id).toHaveLength(count);
      expect(track.startsMs![0], track.id).toBe(0);
      for (let i = 1; i < count; i += 1) {
        expect(track.startsMs![i], `${track.id}[${i}]`).toBeGreaterThan(track.startsMs![i - 1]);
      }
      for (const duration of track.durationsMs!) {
        expect(duration).toBeGreaterThan(0);
      }
      expect(
        buildAuditionTimeline({ ...track, licence: 'copyrighted', safeToPost: false }).fromSource,
        track.id,
      ).toBe(true);
    }
  });
});
