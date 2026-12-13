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

  it('ships the Christmas pack carols', () => {
    const ids = BUILT_IN_SONGS.map((s) => s.id);
    expect(ids).toContain('jingle-bells');
    expect(ids).toContain('deck-the-halls');
    expect(ids).toContain('silent-night');
  });

  it('Jingle Bells starts E E E and ends on C', () => {
    const song = BUILT_IN_SONGS.find((s) => s.id === 'jingle-bells')!;
    expect(song.notes.slice(0, 3)).toEqual([76, 76, 76]);
    expect(song.notes[song.notes.length - 1]).toBe(72);
    expect(song.notes).toHaveLength(50);
  });

  it('Deck the Halls walks down G F E D C and ends on C', () => {
    const song = BUILT_IN_SONGS.find((s) => s.id === 'deck-the-halls')!;
    expect(song.notes.slice(0, 5)).toEqual([67, 65, 64, 62, 60]);
    expect(song.notes[song.notes.length - 1]).toBe(60);
    expect(song.notes).toHaveLength(68);
  });

  it('Silent Night starts G A G E and ends on C', () => {
    const song = BUILT_IN_SONGS.find((s) => s.id === 'silent-night')!;
    expect(song.notes.slice(0, 4)).toEqual([67, 69, 67, 64]);
    expect(song.notes[song.notes.length - 1]).toBe(72);
    expect(song.notes).toHaveLength(46);
  });

  it('each carol plays note by note to completion via the sequencer', () => {
    for (const id of ['jingle-bells', 'deck-the-halls', 'silent-night']) {
      const song = BUILT_IN_SONGS.find((s) => s.id === id)!;
      const seq = new NoteSequencer(song.notes);
      const played: number[] = [];
      let note: number | null;
      while ((note = seq.next()) !== null) played.push(note);
      expect(played).toEqual(song.notes);
      expect(seq.finished).toBe(true);
    }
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
