import { describe, expect, it } from 'vitest';
import { Midi } from '@tonejs/midi';
import {
  flattenTrack,
  flattenTracks,
  parseMidiFile,
  pickMelodyTrack,
  type RawTrack,
} from './midi';

describe('flattenTrack', () => {
  it('collapses chords to their top note, one note per onset', () => {
    const notes = [
      { midi: 60, time: 0 }, { midi: 64, time: 0 }, { midi: 67, time: 0 }, // C major chord
      { midi: 62, time: 0.5 }, { midi: 65, time: 0.5 },
      { midi: 69, time: 1.0 },
    ];
    expect(flattenTrack(notes)).toEqual([67, 65, 69]);
  });

  it('keeps repeated notes at separate onsets', () => {
    const notes = [
      { midi: 60, time: 0 },
      { midi: 60, time: 0.5 },
      { midi: 60, time: 1.0 },
    ];
    expect(flattenTrack(notes)).toEqual([60, 60, 60]);
  });

  it('sorts by onset regardless of input order', () => {
    const notes = [
      { midi: 67, time: 1.0 },
      { midi: 60, time: 0 },
      { midi: 64, time: 0.5 },
    ];
    expect(flattenTrack(notes)).toEqual([60, 64, 67]);
  });

  it('groups near-simultaneous notes (humanised chords) into one onset', () => {
    const notes = [
      { midi: 60, time: 0.0 },
      { midi: 67, time: 0.012 }, // 12ms late, still the same chord
      { midi: 64, time: 0.4 },
    ];
    expect(flattenTrack(notes)).toEqual([67, 64]);
  });

  it('returns an empty melody for an empty track', () => {
    expect(flattenTrack([])).toEqual([]);
  });
});

describe('pickMelodyTrack / flattenTracks', () => {
  const bass: RawTrack = {
    channel: 0,
    notes: [
      { midi: 36, time: 0 }, { midi: 43, time: 0.5 },
      { midi: 41, time: 1.0 }, { midi: 43, time: 1.5 },
    ],
  };
  const melody: RawTrack = {
    channel: 1,
    notes: [
      { midi: 72, time: 0 }, { midi: 76, time: 0.5 },
      { midi: 79, time: 1.0 }, { midi: 76, time: 1.5 },
    ],
  };
  const drums: RawTrack = {
    channel: 9,
    notes: [{ midi: 99, time: 0 }, { midi: 99, time: 0.5 }],
  };

  it('picks the highest track as the melody, ignoring percussion', () => {
    expect(pickMelodyTrack([bass, melody, drums])).toBe(melody);
    expect(flattenTracks([bass, melody, drums])).toEqual([72, 76, 79, 76]);
  });

  it('returns nothing when no track has notes', () => {
    expect(pickMelodyTrack([{ notes: [] }])).toBeNull();
    expect(flattenTracks([{ notes: [] }])).toEqual([]);
  });
});

describe('parseMidiFile (synthetic fixture)', () => {
  it('parses a generated .mid file and flattens its chords', () => {
    // Build a real MIDI file in memory: a chord track + a bass track.
    const midi = new Midi();
    midi.name = 'Synthetic Test Tune';
    const chords = midi.addTrack();
    chords.name = 'Melody';
    // C major chord, then F major chord, then a single A.
    for (const note of [60, 64, 67]) {
      chords.addNote({ midi: note, time: 0, duration: 0.4 });
    }
    for (const note of [65, 69, 72]) {
      chords.addNote({ midi: note, time: 0.5, duration: 0.4 });
    }
    chords.addNote({ midi: 69, time: 1.0, duration: 0.4 });
    const bassTrack = midi.addTrack();
    bassTrack.addNote({ midi: 36, time: 0, duration: 0.9 });
    bassTrack.addNote({ midi: 41, time: 0.5, duration: 0.9 });

    const bytes = midi.toArray();
    const buffer = bytes.buffer.slice(
      bytes.byteOffset,
      bytes.byteOffset + bytes.byteLength,
    ) as ArrayBuffer;

    const parsed = parseMidiFile(buffer, 'whatever.mid');
    expect(parsed.title).toBe('Synthetic Test Tune');
    expect(parsed.composer).toBe(''); // no fake "Uploaded MIDI" placeholder
    expect(parsed.notes).toEqual([67, 72, 69]); // top note of each chord
    expect(parsed.trackCount).toBe(2);
    expect(parsed.sourceNoteCount).toBe(7);
  });

  it('falls back to the file name for the display title', () => {
    const midi = new Midi();
    const track = midi.addTrack();
    track.addNote({ midi: 60, time: 0, duration: 0.4 });
    const bytes = midi.toArray();
    const buffer = bytes.buffer.slice(
      bytes.byteOffset,
      bytes.byteOffset + bytes.byteLength,
    ) as ArrayBuffer;
    const parsed = parseMidiFile(buffer, 'my-cool-riff.mid');
    expect(parsed.title).toBe('my-cool-riff');
    expect(parsed.composer).toBe('');
  });

  it('throws a friendly error for a file with no notes', () => {
    const midi = new Midi();
    midi.addTrack();
    const bytes = midi.toArray();
    const buffer = bytes.buffer.slice(
      bytes.byteOffset,
      bytes.byteOffset + bytes.byteLength,
    ) as ArrayBuffer;
    expect(() => parseMidiFile(buffer, 'empty.mid')).toThrow(/No melody notes/);
  });
});
