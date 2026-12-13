/**
 * Note sequencing: one wall impact = the next note of the song.
 * Notes are MIDI numbers (60 = middle C). Bounces drive timing,
 * so sequences carry no durations.
 */

export interface Song {
  id: string;
  title: string;
  composer: string;
  notes: number[];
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

// Christmas pack: public-domain carols, hand-encoded like the tunes above.

const JINGLE_BELLS: Song = {
  id: 'jingle-bells',
  title: 'Jingle Bells (chorus)',
  composer: 'James Pierpont, 1857',
  notes: [
    76, 76, 76, 76, 76, 76, // E E E, E E E
    76, 79, 72, 74, 76, // E G C D E
    77, 77, 77, 77, 77, 76, 76, 76, 76, 76, // F F F F F E E E E E
    74, 74, 76, 74, 79, // D D E D G
    76, 76, 76, 76, 76, 76,
    76, 79, 72, 74, 76,
    77, 77, 77, 77, 77, 76, 76, 76, // F F F F F E E E
    79, 79, 77, 74, 72, // G G F D C
  ],
};

const DECK_THE_HALLS: Song = {
  id: 'deck-the-halls',
  title: 'Deck the Halls',
  composer: 'Traditional Welsh (Nos Galan)',
  notes: [
    67, 65, 64, 62, 60, 62, 64, 60, // G F E D C D E C
    62, 64, 65, 62, 64, 62, 60, 59, 60, // fa la la la la, la la la la
    67, 65, 64, 62, 60, 62, 64, 60,
    62, 64, 65, 62, 64, 62, 60, 59, 60,
    62, 64, 65, 62, 64, 65, 67, 62, // Don we now our gay apparel
    64, 66, 67, 69, 71, 72, 71, 69, 67, // fa la la, la la la, la la la
    67, 65, 64, 62, 60, 62, 64, 60,
    69, 69, 69, 69, 67, 65, 64, 62, 60, // fa la la la la, la la la la
  ],
};

const SILENT_NIGHT: Song = {
  id: 'silent-night',
  title: 'Silent Night',
  composer: 'Gruber / Mohr, 1818',
  notes: [
    67, 69, 67, 64, 67, 69, 67, 64, // G A G E, G A G E
    74, 74, 71, 72, 72, 67, // D D B, C C G
    69, 69, 72, 71, 69, 67, 69, 67, 64, // A A C B A G A G E
    69, 69, 72, 71, 69, 67, 69, 67, 64,
    74, 74, 77, 74, 71, 72, 76, // D D F D B C E
    72, 67, 64, 67, 65, 74, 72, // C G E G F D C
  ],
};

export const BUILT_IN_SONGS: Song[] = [
  FUR_ELISE,
  ODE_TO_JOY,
  TWINKLE,
  CANON,
  GREENSLEEVES,
  JINGLE_BELLS,
  DECK_THE_HALLS,
  SILENT_NIGHT,
];
