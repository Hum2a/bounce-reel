/**
 * MIDI import.
 *
 * Parsing uses @tonejs/midi (maintained, handles tempo maps, running
 * status, track metadata) rather than a hand-rolled parser. Playback
 * here is tempo-agnostic — bounces drive timing, not the MIDI clock —
 * so we only need note pitches in onset order.
 *
 * Flattening rule: pick the melody track, group notes that start at
 * (nearly) the same moment, and keep only the top note of each group,
 * so one bounce always plays exactly one note.
 */
import * as ToneMidiNS from '@tonejs/midi';

type MidiInstance = import('@tonejs/midi').Midi;
type MidiConstructor = new (data?: ArrayBuffer | number[]) => MidiInstance;

/**
 * Resolve the Midi class across Vite/browser (named ESM export) and Node CLI
 * (CJS default export via --experimental-strip-types).
 */
function getMidiConstructor(): MidiConstructor {
  const ns = ToneMidiNS as {
    Midi?: MidiConstructor;
    default?: MidiConstructor | { Midi?: MidiConstructor };
  };
  if (typeof ns.Midi === 'function') return ns.Midi;
  const d = ns.default;
  if (typeof d === 'function') return d;
  if (d && typeof d.Midi === 'function') return d.Midi;
  throw new Error('Unable to load Midi from @tonejs/midi');
}

const Midi = getMidiConstructor();

export interface RawNote {
  midi: number;
  /** Onset time in seconds. */
  time: number;
}

export interface RawTrack {
  notes: RawNote[];
  /** MIDI channel, if known. Channel 9 is percussion and is skipped. */
  channel?: number;
  name?: string;
}

/** Notes starting within this window count as one chord/onset. */
export const ONSET_WINDOW_SECONDS = 0.03;

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0
    ? (sorted[mid - 1] + sorted[mid]) / 2
    : sorted[mid];
}

/**
 * Choose the track most likely to carry the melody: the non-percussion
 * track with the highest median pitch (melodies sit on top), breaking
 * ties towards the track with more notes.
 */
export function pickMelodyTrack(tracks: readonly RawTrack[]): RawTrack | null {
  const candidates = tracks.filter(
    (t) => t.notes.length > 0 && t.channel !== 9,
  );
  if (candidates.length === 0) return null;

  return candidates.reduce((best, track) => {
    const bestMedian = median(best.notes.map((n) => n.midi));
    const trackMedian = median(track.notes.map((n) => n.midi));
    if (trackMedian > bestMedian) return track;
    if (trackMedian === bestMedian && track.notes.length > best.notes.length) {
      return track;
    }
    return best;
  });
}

/**
 * Flatten a track to one note per onset: chords collapse to their top
 * note. Repeated notes at separate onsets are kept — the ball plays
 * them again, just like a pianist would.
 */
export function flattenTrack(notes: readonly RawNote[]): number[] {
  const sorted = [...notes].sort((a, b) => a.time - b.time || b.midi - a.midi);
  const flattened: number[] = [];
  let groupStart = -Infinity;
  let groupTop = -Infinity;

  const flush = () => {
    if (groupTop !== -Infinity) flattened.push(groupTop);
  };

  for (const note of sorted) {
    if (note.time - groupStart > ONSET_WINDOW_SECONDS) {
      flush();
      groupStart = note.time;
      groupTop = note.midi;
    } else {
      groupTop = Math.max(groupTop, note.midi);
    }
  }
  flush();
  return flattened;
}

/** Flatten a whole file's tracks down to a single melody line. */
export function flattenTracks(tracks: readonly RawTrack[]): number[] {
  const melody = pickMelodyTrack(tracks);
  return melody ? flattenTrack(melody.notes) : [];
}

export interface ParsedMidiSong {
  /** Display title for the stage / export (never a generic placeholder). */
  title: string;
  /**
   * Optional subtitle. Empty when the file has no composer/author metadata —
   * callers should not invent "Uploaded MIDI".
   */
  composer: string;
  notes: number[];
  trackCount: number;
  /** Notes in the chosen melody track before chord flattening. */
  sourceNoteCount: number;
}

/** Parse .mid bytes (browser or Node) and extract the melody line. */
export function parseMidiFile(data: ArrayBuffer, fileName: string): ParsedMidiSong {
  const midi = new Midi(data);
  const tracks: RawTrack[] = midi.tracks.map((track) => ({
    name: track.name,
    channel: track.channel,
    notes: track.notes.map((n) => ({ midi: n.midi, time: n.time })),
  }));

  const melody = pickMelodyTrack(tracks);
  const notes = melody ? flattenTrack(melody.notes) : [];
  if (notes.length === 0) {
    throw new Error('No melody notes found in that MIDI file.');
  }

  const title =
    midi.name?.trim() ||
    melody?.name?.trim() ||
    fileName.replace(/\.(mid|midi)$/i, '') ||
    'Untitled MIDI';

  const header = midi.header as unknown as { composer?: string; author?: string };
  const composer = (header.composer ?? header.author ?? '').trim();

  return {
    title,
    composer,
    notes,
    trackCount: tracks.filter((t) => t.notes.length > 0).length,
    sourceNoteCount: melody?.notes.length ?? 0,
  };
}

export interface MidiDisplayOverrides {
  /** When set and non-empty after trim, replaces the parsed title. */
  title?: string;
  /**
   * When provided (including empty string), replaces the parsed composer.
   * Omit to keep MIDI metadata / empty composer.
   */
  composer?: string;
}

/** Apply explicit title/composer overrides without inventing placeholders. */
export function applyMidiDisplayOverrides(
  parsed: ParsedMidiSong,
  overrides: MidiDisplayOverrides = {},
): ParsedMidiSong {
  const title = overrides.title?.trim() || parsed.title;
  const composer =
    overrides.composer !== undefined ? overrides.composer.trim() : parsed.composer;
  return { ...parsed, title, composer };
}

/** Decode standard base64 into an ArrayBuffer (Node Buffer or browser atob). */
export function base64ToArrayBuffer(base64: string): ArrayBuffer {
  const cleaned = base64.replace(/\s/g, '');
  if (typeof globalThis.Buffer !== 'undefined') {
    const buf = globalThis.Buffer.from(cleaned, 'base64');
    return buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
  }
  const bin = globalThis.atob(cleaned);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes.buffer;
}

/**
 * Parse a MIDI file from base64 (automation hook). Same flattening as
 * {@link parseMidiFile} / UI upload.
 */
export function parseMidiBase64(
  base64: string,
  options: MidiDisplayOverrides & { fileName?: string } = {},
): ParsedMidiSong {
  const parsed = parseMidiFile(
    base64ToArrayBuffer(base64),
    options.fileName ?? 'upload.mid',
  );
  return applyMidiDisplayOverrides(parsed, options);
}
