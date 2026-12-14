import { describe, expect, it } from 'vitest';
import {
  BUILT_IN_SONGS,
  NoteSequencer,
  SAFE_TO_POST_SONGS,
  defaultSong,
  getSongById,
  listSongs,
  midiToFrequency,
  midiToName,
  requireSongById,
} from './notes';
import { PERSONA_SONGS } from './persona-songs';
import { PUBLIC_DOMAIN_SONGS } from './public-domain-songs';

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
  it('ships many public-domain tunes plus Persona sequences', () => {
    expect(PUBLIC_DOMAIN_SONGS.length).toBeGreaterThanOrEqual(20);
    expect(BUILT_IN_SONGS.length).toBe(PUBLIC_DOMAIN_SONGS.length + PERSONA_SONGS.length);
    const ids = BUILT_IN_SONGS.map((s) => s.id);
    expect(ids).toContain('fur-elise');
    expect(ids).toContain('ode-to-joy');
    expect(ids).toContain('twinkle');
    expect(ids).toContain('canon');
    expect(ids).toContain('mountain-king');
    expect(ids).toContain('bumblebee');
    expect(ids).toContain('korobeiniki');
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('every tune has licence, safeToPost, playable length and valid MIDI', () => {
    for (const song of BUILT_IN_SONGS) {
      expect(song.licence, song.id).toMatch(/^(public-domain|original|copyrighted)$/);
      expect(typeof song.safeToPost, song.id).toBe('boolean');
      expect(song.notes.length, song.id).toBeGreaterThanOrEqual(24);
      for (const note of song.notes) {
        expect(note).toBeGreaterThanOrEqual(21);
        expect(note).toBeLessThanOrEqual(108);
      }
    }
  });

  it('marks every public-domain tune safe to post', () => {
    for (const song of PUBLIC_DOMAIN_SONGS) {
      expect(song.licence, song.id).toBe('public-domain');
      expect(song.safeToPost, song.id).toBe(true);
    }
    expect(SAFE_TO_POST_SONGS.length).toBe(PUBLIC_DOMAIN_SONGS.length);
  });

  it('never marks a Persona song as safe to post', () => {
    for (const draft of PERSONA_SONGS) {
      const song = getSongById(draft.id)!;
      expect(song, draft.id).toBeTruthy();
      expect(song.licence, draft.id).toBe('copyrighted');
      expect(song.rightsHolder, draft.id).toBe('Atlus / SEGA');
      expect(song.safeToPost, draft.id).toBe(false);
    }
  });

  it('defaults to a safe public-domain song', () => {
    const song = defaultSong();
    expect(song.safeToPost).toBe(true);
    expect(song.licence).toBe('public-domain');
    expect(song.id).toBe('fur-elise');
  });

  it('Für Elise starts E5 D#5 E5', () => {
    const furElise = BUILT_IN_SONGS.find((s) => s.id === 'fur-elise')!;
    expect(furElise.notes.slice(0, 3)).toEqual([76, 75, 76]);
  });

  it('Mountain King starts on B3 A#3 B3', () => {
    expect(requireSongById('mountain-king').notes.slice(0, 3)).toEqual([59, 58, 59]);
  });

  it('Korobeiniki starts E5 B4 C5 D5', () => {
    expect(requireSongById('korobeiniki').notes.slice(0, 4)).toEqual([76, 71, 72, 74]);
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
    expect(song.licence).toBe('public-domain');
    expect(song.safeToPost).toBe(true);
  });

  it('Deck the Halls walks down G F E D C and ends on C', () => {
    const song = BUILT_IN_SONGS.find((s) => s.id === 'deck-the-halls')!;
    expect(song.notes.slice(0, 5)).toEqual([67, 65, 64, 62, 60]);
    expect(song.notes[song.notes.length - 1]).toBe(60);
    expect(song.notes).toHaveLength(68);
    expect(song.licence).toBe('public-domain');
    expect(song.safeToPost).toBe(true);
  });

  it('Silent Night starts G A G E and ends on C', () => {
    const song = BUILT_IN_SONGS.find((s) => s.id === 'silent-night')!;
    expect(song.notes.slice(0, 4)).toEqual([67, 69, 67, 64]);
    expect(song.notes[song.notes.length - 1]).toBe(72);
    expect(song.notes).toHaveLength(46);
    expect(song.licence).toBe('public-domain');
    expect(song.safeToPost).toBe(true);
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

  it('listSongs supports safeOnly filter', () => {
    const all = listSongs();
    const safe = listSongs({ safeOnly: true });
    expect(all.length).toBe(BUILT_IN_SONGS.length);
    expect(safe.length).toBe(SAFE_TO_POST_SONGS.length);
    expect(safe.every((s) => s.safeToPost)).toBe(true);
    expect(all.some((s) => !s.safeToPost)).toBe(true);
    expect(safe[0]).toMatchObject({
      id: 'fur-elise',
      licence: 'public-domain',
      noteCount: expect.any(Number),
    });
    expect(safe.map((s) => s.id)).toEqual(
      expect.arrayContaining(['jingle-bells', 'deck-the-halls', 'silent-night']),
    );
  });

  it('requireSongById lists valid ids on failure', () => {
    expect(() => requireSongById('not-a-song')).toThrow(/Unknown song id/);
    expect(() => requireSongById('not-a-song')).toThrow(/mountain-king/);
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
