/**
 * Re-export MIDI helpers for the headless CLI (Node loads the TS source).
 * Same flattening as the UI upload path — do not reimplement here.
 */
export {
  ONSET_WINDOW_SECONDS,
  pickMelodyTrack,
  flattenTrack,
  flattenTracks,
  parseMidiFile,
  applyMidiDisplayOverrides,
  base64ToArrayBuffer,
  parseMidiBase64,
} from '../src/midi.ts';
