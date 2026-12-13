import { describe, expect, it } from 'vitest';
import { PERSONA_SONGS } from './persona-songs';
import { BUILT_IN_SONGS } from './notes';

describe('Persona 5 sequence table', () => {
  it('contains every transcribed track with unique ids', () => {
    expect(PERSONA_SONGS).toHaveLength(37);
    const ids = PERSONA_SONGS.map((song) => song.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('keeps notes playable: integers, sane range, no repeats', () => {
    for (const song of PERSONA_SONGS) {
      expect(song.title.length, song.id).toBeGreaterThan(0);
      expect(song.group, song.id).toBe('Persona 5');
      expect(song.notes.length, song.id).toBeGreaterThanOrEqual(30);
      expect(song.notes.length, song.id).toBeLessThanOrEqual(72);
      for (const [index, note] of song.notes.entries()) {
        expect(Number.isInteger(note), `${song.id}[${index}]`).toBe(true);
        expect(note, `${song.id}[${index}]`).toBeGreaterThanOrEqual(40);
        expect(note, `${song.id}[${index}]`).toBeLessThanOrEqual(90);
        if (index > 0) expect(note, `${song.id}[${index}]`).not.toBe(song.notes[index - 1]);
      }
    }
  });

  it('is reachable from the built-in song picker', () => {
    const ids = new Set(BUILT_IN_SONGS.map((song) => song.id));
    for (const song of PERSONA_SONGS) expect(ids.has(song.id), song.id).toBe(true);
  });

  it('is never marked safe to post', () => {
    for (const draft of PERSONA_SONGS) {
      const song = BUILT_IN_SONGS.find((s) => s.id === draft.id)!;
      expect(song.safeToPost, draft.id).toBe(false);
      expect(song.licence, draft.id).toBe('copyrighted');
    }
  });
});
