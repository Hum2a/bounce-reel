/**
 * Note sequencing: one wall impact = the next note of the song.
 * Notes are MIDI numbers (60 = middle C). Bounces drive timing while
 * playing, so the bounce engine ignores durations; `startsMs` and
 * `durationsMs` only exist so the tune can be auditioned at the tempo
 * it was transcribed from.
 */

import { PERSONA_SONGS } from './persona-songs';

export interface Song {
  id: string;
  title: string;
  composer: string;
  /** Optional picker group; songs without one fall under "Built-in tunes". */
  group?: string;
  notes: number[];
  /** Onset of each note in ms from the excerpt start (optional). */
  startsMs?: number[];
  /** How long each note was held in the source, in ms (optional). */
  durationsMs?: number[];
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

// Built-in tunes are all public domain, encoded by hand as MIDI numbers.

const FUR_ELISE: Song = {
  id: 'fur-elise',
  title: 'Für Elise (opening)',
  composer: 'Beethoven',
  notes: [
    76, 75, 76, 75, 76, 71, 74, 72, // E5 D#5 E5 D#5 E5 B4 D5 C5
    69, 60, 64, 69, 71, // A4, C4 E4 A4, B4
    64, 68, 71, 72, // E4 G#4 B4, C5
    64, 76, 75, 76, 75, 76, 71, 74, 72, // E4, then the opening again
    69, 60, 64, 69, 71,
    64, 72, 71, 69, // E4 C5 B4 A4
  ],
};

const ODE_TO_JOY: Song = {
  id: 'ode-to-joy',
  title: 'Ode to Joy',
  composer: 'Beethoven',
  notes: [
    64, 64, 65, 67, 67, 65, 64, 62, // E E F G G F E D
    60, 60, 62, 64, 64, 62, 62, // C C D E E D D
    64, 64, 65, 67, 67, 65, 64, 62,
    60, 60, 62, 64, 62, 60, 60, // C C D E D C C
    62, 62, 64, 60, 62, 64, 65, 64, 60, // D D E C D E F E C
    62, 64, 65, 64, 62, 60, 62, 55, // D E F E D C D G3
    64, 64, 65, 67, 67, 65, 64, 62,
    60, 60, 62, 64, 62, 60, 60,
  ],
};

const TWINKLE: Song = {
  id: 'twinkle',
  title: 'Twinkle Twinkle Little Star',
  composer: 'Traditional',
  notes: [
    60, 60, 67, 67, 69, 69, 67, // C C G G A A G
    65, 65, 64, 64, 62, 62, 60, // F F E E D D C
    67, 67, 65, 65, 64, 64, 62, // G G F F E E D
    67, 67, 65, 65, 64, 64, 62,
    60, 60, 67, 67, 69, 69, 67,
    65, 65, 64, 64, 62, 62, 60,
  ],
};

const CANON: Song = {
  id: 'canon',
  title: 'Canon in D (melody)',
  composer: 'Pachelbel',
  notes: [
    78, 76, 74, 73, 71, 69, 71, 73, // F#5 E5 D5 C#5 B4 A4 B4 C#5
    74, 73, 71, 69, 67, 66, 67, 64, // D5 C#5 B4 A4 G4 F#4 G4 E4
    66, 64, 62, 61, 59, 57, 59, 61, // F#4 E4 D4 C#4 B3 A3 B3 C#4
    62, 61, 59, 57, 55, 54, 55, 52, // D4 C#4 B3 A3 G3 F#3 G3 E3
    74, 66, 69, 66, 71, 66, 69, 66, // D5 F#4 A4 F#4 B4 F#4 A4 F#4
    74, 66, 69, 66, 73, 66, 69, 66, // D5 F#4 A4 F#4 C#5 F#4 A4 F#4
  ],
};

const GREENSLEEVES: Song = {
  id: 'greensleeves',
  title: 'Greensleeves',
  composer: 'Traditional',
  notes: [
    69, 72, 74, 76, 77, 76, 74, 71, // A4 C5 D5 E5 F5 E5 D5 B4
    67, 69, 71, 72, 69, // G4 A4 B4 C5 A4
    69, 68, 69, 71, 68, 64, // A4 G#4 A4 B4 G#4 E4
    69, 72, 74, 76, 77, 76, 74, 71,
    67, 69, 71, 72, 71, 69, 68, 66, 68, 69, // ... B4 A4 G#4 F#4 G#4 A4
  ],
};

export const BUILT_IN_SONGS: Song[] = [
  FUR_ELISE,
  ODE_TO_JOY,
  TWINKLE,
  CANON,
  GREENSLEEVES,
  ...PERSONA_SONGS,
];
