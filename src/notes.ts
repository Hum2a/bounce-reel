/**
 * Note sequencing: one wall impact = the next note of the song.
 * Notes are MIDI numbers (60 = middle C). Bounces drive timing while
 * playing, so the bounce engine ignores durations; `startsMs` and
 * `durationsMs` only exist so the tune can be auditioned at the tempo
 * it was transcribed from.
 */

import { PERSONA_SONGS } from './persona-songs';
import { PUBLIC_DOMAIN_SONGS } from './public-domain-songs';

export type SongLicence = 'public-domain' | 'original' | 'copyrighted';

export interface Song {
  id: string;
  title: string;
  composer: string;
  /** Optional picker group; songs without one fall under "Built-in tunes". */
  group?: string;
  notes: number[];
  /** How the composition may be used when posting exports. */
  licence: SongLicence;
  /** Rights holder when licence is copyrighted (e.g. Atlus / SEGA). */
  rightsHolder?: string;
  /** True only when safe for public Shorts / Reels / TikTok posts. */
  safeToPost: boolean;
  /** Onset of each note in ms from the excerpt start (optional). */
  startsMs?: number[];
  /** How long each note was held in the source, in ms (optional). */
  durationsMs?: number[];
}

/** Catalogue row for automation (no note arrays). */
export interface SongCatalogueEntry {
  id: string;
  title: string;
  composer: string;
  group: string;
  noteCount: number;
  licence: SongLicence;
  rightsHolder?: string;
  safeToPost: boolean;
}

const NOTE_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];

export function midiToName(midi: number): string {
  const name = NOTE_NAMES[((midi % 12) + 12) % 12];
  const octave = Math.floor(midi / 12) - 1;
  return `${name}${octave}`;
}

export function midiToFrequency(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

/**
 * Hands out notes one impact at a time and reports progress.
 * Once the last note has been played, `next()` returns null and
 * `finished` is true — further impacts stay silent.
 */
export class NoteSequencer {
  private index = 0;

  constructor(private readonly notes: readonly number[]) {}

  get total(): number {
    return this.notes.length;
  }

  /** How many notes have been played so far. */
  get played(): number {
    return this.index;
  }

  get finished(): boolean {
    return this.index >= this.notes.length;
  }

  /** The note the next impact will play, without consuming it. */
  peek(): number | null {
    return this.finished ? null : this.notes[this.index];
  }

  /** Consume and return the next note, or null when the song is over. */
  next(): number | null {
    if (this.finished) return null;
    return this.notes[this.index++];
  }

  reset(): void {
    this.index = 0;
  }
}

const PERSONA_AS_SONGS: Song[] = PERSONA_SONGS.map((song) => ({
  ...song,
  licence: 'copyrighted' as const,
  rightsHolder: 'Atlus / SEGA',
  safeToPost: false,
}));

/** All built-in tunes: public-domain first, then Persona (not safe to post). */
export const BUILT_IN_SONGS: Song[] = [...PUBLIC_DOMAIN_SONGS, ...PERSONA_AS_SONGS];

/** Songs marked safe for public posting (public-domain / original only). */
export const SAFE_TO_POST_SONGS: Song[] = BUILT_IN_SONGS.filter((s) => s.safeToPost);

export function getSongById(id: string): Song | undefined {
  return BUILT_IN_SONGS.find((s) => s.id === id);
}

export function requireSongById(id: string): Song {
  const song = getSongById(id);
  if (!song) {
    const ids = BUILT_IN_SONGS.map((s) => s.id).join(', ');
    throw new Error(`Unknown song id "${id}". Valid ids: ${ids}`);
  }
  return song;
}

export interface ListSongsOptions {
  /** When true, only return songs with safeToPost. */
  safeOnly?: boolean;
}

/** Machine-readable catalogue for automation (no MIDI arrays). */
export function listSongs(options: ListSongsOptions = {}): SongCatalogueEntry[] {
  const source = options.safeOnly ? SAFE_TO_POST_SONGS : BUILT_IN_SONGS;
  return source.map((song) => ({
    id: song.id,
    title: song.title,
    composer: song.composer,
    group: song.group ?? 'Built-in tunes',
    noteCount: song.notes.length,
    licence: song.licence,
    rightsHolder: song.rightsHolder,
    safeToPost: song.safeToPost,
  }));
}

/** Default tune for UI / URL export when none is specified — always safe. */
export function defaultSong(): Song {
  return SAFE_TO_POST_SONGS[0] ?? PUBLIC_DOMAIN_SONGS[0];
}
