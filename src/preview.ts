/**
 * Tune auditioning: plays a song's notes at the tempo it was transcribed
 * from, so you can judge whether a sequence is worth keeping before
 * bouncing it. Playback never affects the bounce run — bounces still set
 * their own tempo.
 */
import type { PianoSynth } from './audio';
import type { Song } from './notes';

/** Small gap before the first note so the attack is never clipped. */
const LEAD_IN = 0.08;
/** Spacing for hand-encoded tunes that carry no source timing. */
export const FALLBACK_NOTE_SECONDS = 0.28;
/** Longest a single audition note rings, so fast passages stay legible. */
const MAX_RING = 1.2;
/** Notes always audibly trigger, even on extremely short segments. */
const MIN_RING = 0.22;

export interface AuditionNote {
  midi: number;
  /** Seconds from the first note. */
  at: number;
  /** Seconds the note was held in the source recording. */
  held: number;
}

export interface AuditionTimeline {
  notes: AuditionNote[];
  /** Seconds from the first note to the last note's release. */
  length: number;
  /** True when timings came from the transcription, not the fallback. */
  fromSource: boolean;
}

export interface AuditionHandle {
  length: number;
  fromSource: boolean;
  /** Stop early (also fires the timeline's `onEnd`). */
  stop: () => void;
}

/** How long a note of the given held length should ring for. */
export function ringSeconds(held: number): number {
  return Math.min(MAX_RING, Math.max(MIN_RING, held * 1.6));
}

function hasSourceTiming(song: Song): boolean {
  const count = song.notes.length;
  if (song.startsMs?.length !== count || song.durationsMs?.length !== count) return false;
  // Onsets must strictly increase, otherwise the sequence is malformed.
  for (let i = 1; i < count; i += 1) {
    if (!(song.startsMs![i] > song.startsMs![i - 1])) return false;
  }
  return true;
}

/**
 * Lay out one audition. Songs with source timing play at the original
 * tempo (gaps included); everything else falls back to an even pulse.
 */
export function buildAuditionTimeline(song: Song): AuditionTimeline {
  const fromSource = hasSourceTiming(song);
  const starts = song.startsMs;
  const held = song.durationsMs;

  const notes: AuditionNote[] = song.notes.map((midi, index) =>
    fromSource
      ? { midi, at: starts![index] / 1000, held: held![index] / 1000 }
      : { midi, at: index * FALLBACK_NOTE_SECONDS, held: FALLBACK_NOTE_SECONDS * 0.9 },
  );

  const last = notes[notes.length - 1];
  return {
    notes,
    length: last ? last.at + ringSeconds(last.held) : 0,
    fromSource,
  };
}

/**
 * Schedule an audition on the shared piano synth. Notes are laid out on
 * the audio clock up front, so timing does not drift with frame rate.
 */
export function playAudition(
  synth: PianoSynth,
  song: Song,
  options: { onEnd?: () => void } = {},
): AuditionHandle {
  const timeline = buildAuditionTimeline(song);
  const bus = timeline.notes.length > 0 ? synth.createNoteBus() : null;
  const startAt = synth.currentTime + LEAD_IN;

  for (const note of timeline.notes) {
    synth.scheduleNote(note.midi, 0.72, startAt + note.at, {
      bus,
      release: ringSeconds(note.held),
    });
  }

  let done = false;
  let timer: ReturnType<typeof setTimeout> | undefined;

  const silence = () => {
    if (!bus) return;
    const now = synth.currentTime;
    bus.gain.cancelScheduledValues(now);
    bus.gain.setValueAtTime(bus.gain.value, now);
    bus.gain.linearRampToValueAtTime(0, now + 0.04);
    setTimeout(() => bus.disconnect(), 220);
  };

  const finish = () => {
    if (done) return;
    done = true;
    if (timer !== undefined) clearTimeout(timer);
    silence();
    options.onEnd?.();
  };

  if (timeline.notes.length === 0) {
    options.onEnd?.();
    return { length: 0, fromSource: timeline.fromSource, stop: () => {} };
  }

  timer = setTimeout(finish, (timeline.length + LEAD_IN) * 1000);

  return {
    length: timeline.length,
    fromSource: timeline.fromSource,
    stop: finish,
  };
}
