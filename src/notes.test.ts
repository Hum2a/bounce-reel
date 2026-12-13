import { describe, expect, it } from 'vitest';
import { BUILT_IN_SONGS, NoteSequencer, midiToFrequency, midiToName } from './notes';

describe('NoteSequencer', () => {
  it('plays exactly one note per impact, in order', () => {
    const seq = new NoteSequencer([60, 64, 67]);
    expect(seq.peek()).toBe(60);
    expect(seq.next()).toBe(60);
    expect(seq.played).toBe(1);
    expect(seq.next()).toBe(64);
    expect(seq.next()).toBe(67);
    expect(seq.played).toBe(3);
  });

  it('ends cleanly: further impacts are silent', () => {
    const seq = new NoteSequencer([60]);
    expect(seq.finished).toBe(false);
    expect(seq.next()).toBe(60);
    expect(seq.finished).toBe(true);
    expect(seq.next()).toBeNull();
    expect(seq.next()).toBeNull();
    expect(seq.peek()).toBeNull();
    expect(seq.played).toBe(1);
  });

  it('resets for a replay', () => {
    const seq = new NoteSequencer([60, 62]);
    seq.next();
    seq.next();
    seq.reset();
    expect(seq.finished).toBe(false);
    expect(seq.next()).toBe(60);
  });

  it('handles an empty song', () => {
    const seq = new NoteSequencer([]);
    expect(seq.total).toBe(0);
    expect(seq.finished).toBe(true);
    expect(seq.next()).toBeNull();
  });
});

describe('built-in songs', () => {
  it('ships at least four public-domain tunes', () => {
    expect(BUILT_IN_SONGS.length).toBeGreaterThanOrEqual(4);
    const ids = BUILT_IN_SONGS.map((s) => s.id);
    expect(ids).toContain('fur-elise');
    expect(ids).toContain('ode-to-joy');
    expect(ids).toContain('twinkle');
    expect(ids).toContain('canon');
  });

  it('every tune has a playable length and valid MIDI notes', () => {
    for (const song of BUILT_IN_SONGS) {
      expect(song.notes.length).toBeGreaterThanOrEqual(24);
      for (const note of song.notes) {
        expect(note).toBeGreaterThanOrEqual(21);
        expect(note).toBeLessThanOrEqual(108);
      }
    }
  });

  it('Für Elise starts E5 D#5 E5', () => {
    const furElise = BUILT_IN_SONGS.find((s) => s.id === 'fur-elise')!;
    expect(furElise.notes.slice(0, 3)).toEqual([76, 75, 76]);
  });
});

describe('midi helpers', () => {
  it('names notes', () => {
    expect(midiToName(60)).toBe('C4');
    expect(midiToName(69)).toBe('A4');
    expect(midiToName(75)).toBe('D#5');
  });

  it('converts to frequency (A4 = 440Hz)', () => {
    expect(midiToFrequency(69)).toBeCloseTo(440);
    expect(midiToFrequency(81)).toBeCloseTo(880);
  });
});
