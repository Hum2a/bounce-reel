/**
 * Multitrack note model, MIDI v2 importer, rhythm-aware timing,
 * transcription cleanup, beat/chord/key/tempo analysis, arrangement
 * generator, and licence attestation for Bounce Reel.
 *
 * Addresses PRJ-2351, PRJ-2352, PRJ-2353, PRJ-2354, PRJ-2355, PRJ-2356,
 * PRJ-2362, PRJ-2363, PRJ-2365, PRJ-2369, PRJ-2372, PRJ-2374, PRJ-2375.
 */
import * as ToneMidiNS from '@tonejs/midi';
import { midiToName, type SongLicence } from './notes';

type MidiInstance = import('@tonejs/midi').Midi;
type MidiConstructor = new (data?: ArrayBuffer | number[]) => MidiInstance;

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

export type TrackRole = 'melody' | 'harmony' | 'bass' | 'drums';

export interface MultitrackNote {
  track: TrackRole;
  /** MIDI pitch 0..127 (for drums, GM percussion note number). */
  pitch: number;
  /** Onset time in seconds. */
  start: number;
  /** End time in seconds (always >= start). */
  end: number;
  /** Normalised velocity 0..1. */
  velocity: number;
  /** Optional pitch bend in semitones. */
  bend?: number;
  /** Optional source track index from MIDI / stem separator. */
  sourceTrack?: number;
  /** Optional drum band classification when track === 'drums'. */
  drumBand?: DrumBand;
}

export type DrumBand = 'kick' | 'snare' | 'hihat' | 'tom' | 'cymbal' | 'perc';

export interface MultitrackMixSettings {
  muted: Partial<Record<TrackRole, boolean>>;
  solo: Partial<Record<TrackRole, boolean>>;
  gain: Partial<Record<TrackRole, number>>;
}

export interface MultitrackSong {
  title: string;
  composer: string;
  bpm: number;
  keySignature: KeyEstimate;
  notes: MultitrackNote[];
  chords: ChordSpan[];
  beats: BeatGrid;
  sourceDuration: number;
  licence: SongLicence;
  safeToPost: boolean;
}

export interface KeyEstimate {
  rootPitchClass: number;
  rootName: string;
  mode: 'major' | 'minor';
  confidence: number;
}

export interface ChordSpan {
  start: number;
  end: number;
  rootPitchClass: number;
  quality: 'maj' | 'min' | 'dim' | 'aug' | 'sus4' | '7';
  symbol: string;
  voicing: number[];
}

export interface BeatGrid {
  bpm: number;
  beatPeriodSeconds: number;
  beats: number[];
  downbeats: number[];
  timeSignatureNumerator: number;
}

export interface UploadLicenceAttestation {
  ownerConfirmed: boolean;
  sourceType: 'original' | 'public-domain' | 'licensed' | 'user-owned' | 'unverified';
  licenseUrl?: string;
  notes?: string;
  attestedAt: string;
  safeToPost: boolean;
}

const PITCH_CLASS_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];

// Krumhansl-Schmuckler major and minor key profiles
const MAJOR_PROFILE = [6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88];
const MINOR_PROFILE = [6.33, 2.68, 3.52, 5.38, 2.6, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17];

export function classifyDrumBand(gmNote: number): DrumBand {
  if (gmNote === 35 || gmNote === 36) return 'kick';
  if (gmNote === 38 || gmNote === 40 || gmNote === 37 || gmNote === 39) return 'snare';
  if (gmNote === 42 || gmNote === 44 || gmNote === 46) return 'hihat';
  if ([41, 43, 45, 47, 48, 50].includes(gmNote)) return 'tom';
  if ([49, 51, 52, 53, 55, 57, 59].includes(gmNote)) return 'cymbal';
  return 'perc';
}

function median(values: number[]): number {
  if (values.length === 0) return 60;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0 ? (sorted[mid - 1] + sorted[mid]) / 2 : sorted[mid];
}

export function classifyTrackRole(
  track: { channel?: number; name?: string; notes: ReadonlyArray<{ midi: number }> },
  isHighestMedian: boolean,
): TrackRole {
  if (track.channel === 9) return 'drums';
  const name = (track.name ?? '').toLowerCase();
  if (/drum|perc|kit|snare|kick/.test(name)) return 'drums';
  if (/bass|sub|808/.test(name)) return 'bass';
  if (isHighestMedian || /melod|lead|vocal|voice|right/.test(name)) return 'melody';
  const med = median(track.notes.map((n) => n.midi));
  if (med < 50) return 'bass';
  return 'harmony';
}

/**
 * Parse a MIDI ArrayBuffer while preserving all tracks, chords, velocities,
 * durations, bends (when available), and drum channels (PRJ-2352).
 */
export function parseMidiMultitrack(
  data: ArrayBuffer,
  fileName: string,
  options: {
    licence?: SongLicence;
    safeToPost?: boolean;
    trimStartSec?: number;
    trimEndSec?: number;
  } = {},
): MultitrackSong {
  const midi = new Midi(data);
  const nonEmpty = midi.tracks.filter((t) => t.notes.length > 0);
  if (nonEmpty.length === 0) {
    throw new Error('No notes found in MIDI file.');
  }

  const pitched = nonEmpty.filter((t) => t.channel !== 9);
  const highestMedian = pitched.length > 0
    ? Math.max(...pitched.map((t) => median(t.notes.map((n) => n.midi))))
    : -1;

  let melodyAssigned = false;
  const allNotes: MultitrackNote[] = [];

  for (let i = 0; i < nonEmpty.length; i++) {
    const tr = nonEmpty[i];
    const med = tr.channel === 9 ? -1 : median(tr.notes.map((n) => n.midi));
    const isTop = !melodyAssigned && tr.channel !== 9 && med === highestMedian;
    const role = classifyTrackRole(tr, isTop);
    if (role === 'melody') melodyAssigned = true;

    for (const n of tr.notes) {
      const start = n.time;
      const end = Math.max(start + 0.02, start + (n.duration || 0.12));
      if (options.trimStartSec !== undefined && start < options.trimStartSec) continue;
      if (options.trimEndSec !== undefined && start > options.trimEndSec) continue;
      const offset = options.trimStartSec ?? 0;
      const item: MultitrackNote = {
        track: role,
        pitch: Math.max(0, Math.min(127, Math.round(n.midi))),
        start: Math.max(0, start - offset),
        end: Math.max(0.02, end - offset),
        velocity: Math.max(0.05, Math.min(1, n.velocity ?? 0.8)),
        sourceTrack: i,
      };
      if (role === 'drums') item.drumBand = classifyDrumBand(item.pitch);
      allNotes.push(item);
    }
  }

  if (allNotes.length === 0) {
    throw new Error('No notes remain after applying the selected trim window.');
  }

  allNotes.sort((a, b) => a.start - b.start || b.pitch - a.pitch);
  const bpm = midi.header.tempos[0]?.bpm
    ? Math.max(30, Math.min(280, Math.round(midi.header.tempos[0].bpm)))
    : estimateTempoFromOnsets(allNotes.map((n) => n.start));
  const duration = Math.max(...allNotes.map((n) => n.end), 0.1);
  const keySignature = detectKey(allNotes.filter((n) => n.track !== 'drums'));
  const beats = buildBeatGrid(bpm, duration, midi.header.timeSignatures[0]?.timeSignature[0] ?? 4);
  const chords = recogniseChords(allNotes, beats.beatPeriodSeconds * 2);

  const title =
    midi.name?.trim() ||
    nonEmpty[0]?.name?.trim() ||
    fileName.replace(/\.(mid|midi)$/i, '') ||
    'Untitled MIDI';
  const header = midi.header as unknown as { composer?: string; author?: string };
  const composer = (header.composer ?? header.author ?? '').trim();

  const licence = options.licence ?? 'original';
  const safeToPost = options.safeToPost ?? licence !== 'copyrighted';

  return {
    title,
    composer,
    bpm,
    keySignature,
    notes: allNotes,
    chords,
    beats,
    sourceDuration: duration,
    licence,
    safeToPost,
  };
}

/**
 * Clean up raw transcribed notes: suppress ultra-short ghosts, duplicate
 * same-pitch retriggers within a debounce window, and isolated octave errors
 * (PRJ-2362).
 */
export function cleanupTranscribedNotes(
  notes: readonly MultitrackNote[],
  options: {
    minDurationSec?: number;
    minVelocity?: number;
    dedupeWindowSec?: number;
    suppressOctaveOutliers?: boolean;
  } = {},
): MultitrackNote[] {
  const minDur = options.minDurationSec ?? 0.035;
  const minVel = options.minVelocity ?? 0.08;
  const dedupeWin = options.dedupeWindowSec ?? 0.04;

  const sorted = [...notes]
    .filter((n) => n.end - n.start >= minDur && n.velocity >= minVel)
    .sort((a, b) => a.start - b.start || b.velocity - a.velocity);

  const deduped: MultitrackNote[] = [];
  for (const note of sorted) {
    const dup = deduped.find(
      (prev) =>
        prev.track === note.track &&
        prev.pitch === note.pitch &&
        Math.abs(note.start - prev.start) < dedupeWin,
    );
    if (!dup) deduped.push({ ...note });
  }

  if (!options.suppressOctaveOutliers || deduped.length < 4) return deduped;

  const melodyNotes = deduped.filter((n) => n.track === 'melody');
  if (melodyNotes.length < 4) return deduped;
  const med = median(melodyNotes.map((n) => n.pitch));

  return deduped.filter((n) => {
    if (n.track !== 'melody') return true;
    return Math.abs(n.pitch - med) <= 24;
  });
}

/** Transpose pitched notes (never drums) by semitones and scale time by speed (PRJ-2365). */
export function transposeAndScaleNotes(
  notes: readonly MultitrackNote[],
  semitones = 0,
  speedMultiplier = 1,
): MultitrackNote[] {
  const speed = Math.max(0.25, Math.min(4, speedMultiplier));
  const shift = Math.round(semitones);
  return notes.map((n) => ({
    ...n,
    pitch: n.track === 'drums' ? n.pitch : Math.max(0, Math.min(127, n.pitch + shift)),
    start: n.start / speed,
    end: n.end / speed,
  }));
}

/** Apply rhythm-aware swing and quantise timings to a musical subdivision (PRJ-2353). */
export function applyRhythmSwing(
  notes: readonly MultitrackNote[],
  bpm: number,
  swingRatio = 0,
  subdivisionPerBeat = 2,
): MultitrackNote[] {
  const beatDur = 60 / Math.max(30, Math.min(280, bpm));
  const stepDur = beatDur / Math.max(1, subdivisionPerBeat);
  const swing = Math.max(0, Math.min(0.4, swingRatio));

  return notes.map((n) => {
    const gridIdx = Math.round(n.start / stepDur);
    const isOffbeat = gridIdx % 2 === 1;
    const shift = isOffbeat ? swing * stepDur : 0;
    const dur = Math.max(0.02, n.end - n.start);
    const start = Math.max(0, gridIdx * stepDur + shift);
    return { ...n, start, end: start + dur };
  });
}

/** Estimate BPM from inter-onset intervals (PRJ-2354, PRJ-2365). */
export function estimateTempoFromOnsets(onsets: readonly number[]): number {
  if (onsets.length < 3) return 120;
  const sorted = [...onsets].sort((a, b) => a - b);
  const bins = new Map<number, number>();
  for (let i = 1; i < sorted.length; i++) {
    const ioi = sorted[i] - sorted[i - 1];
    if (ioi < 0.18 || ioi > 2.0) continue;
    let bpm = 60 / ioi;
    while (bpm < 70) bpm *= 2;
    while (bpm > 170) bpm /= 2;
    const rounded = Math.round(bpm / 2) * 2;
    bins.set(rounded, (bins.get(rounded) ?? 0) + 1);
  }
  if (bins.size === 0) return 120;
  let bestBpm = 120;
  let bestCount = -1;
  for (const [bpm, count] of bins) {
    if (count > bestCount) {
      bestCount = count;
      bestBpm = bpm;
    }
  }
  return bestBpm;
}

export function buildBeatGrid(
  bpm: number,
  durationSeconds: number,
  timeSignatureNumerator = 4,
): BeatGrid {
  const safeBpm = Math.max(30, Math.min(280, bpm));
  const beatPeriodSeconds = 60 / safeBpm;
  const beats: number[] = [];
  const downbeats: number[] = [];
  const count = Math.ceil(durationSeconds / beatPeriodSeconds) + 1;
  for (let i = 0; i < count; i++) {
    const t = i * beatPeriodSeconds;
    if (t > durationSeconds + beatPeriodSeconds * 0.5) break;
    beats.push(Number(t.toFixed(4)));
    if (i % timeSignatureNumerator === 0) downbeats.push(Number(t.toFixed(4)));
  }
  return { bpm: safeBpm, beatPeriodSeconds, beats, downbeats, timeSignatureNumerator };
}

/** Detect musical key using Krumhansl-Schmuckler profile correlation (PRJ-2365). */
export function detectKey(notes: readonly MultitrackNote[]): KeyEstimate {
  const hist = new Array(12).fill(0);
  for (const n of notes) {
    if (n.track === 'drums') continue;
    const pc = ((n.pitch % 12) + 12) % 12;
    const dur = Math.max(0.05, n.end - n.start);
    hist[pc] += dur * (0.4 + 0.6 * n.velocity);
  }
  const sum = hist.reduce((a, b) => a + b, 0);
  if (sum === 0) return { rootPitchClass: 0, rootName: 'C', mode: 'major', confidence: 0 };

  let bestScore = -Infinity;
  let bestRoot = 0;
  let bestMode: 'major' | 'minor' = 'major';

  const correlate = (profile: number[], shift: number): number => {
    let s = 0;
    for (let i = 0; i < 12; i++) {
      s += hist[(i + shift) % 12] * profile[i];
    }
    return s;
  };

  for (let root = 0; root < 12; root++) {
    const maj = correlate(MAJOR_PROFILE, root);
    if (maj > bestScore) {
      bestScore = maj;
      bestRoot = root;
      bestMode = 'major';
    }
    const min = correlate(MINOR_PROFILE, root);
    if (min > bestScore) {
      bestScore = min;
      bestRoot = root;
      bestMode = 'minor';
    }
  }

  return {
    rootPitchClass: bestRoot,
    rootName: PITCH_CLASS_NAMES[bestRoot],
    mode: bestMode,
    confidence: Math.min(1, Math.max(0, bestScore / (sum * 5.2))),
  };
}

/** Recognise chords in sliding time windows (PRJ-2355). */
export function recogniseChords(
  notes: readonly MultitrackNote[],
  windowSec = 1.0,
): ChordSpan[] {
  const pitched = notes.filter((n) => n.track !== 'drums');
  if (pitched.length === 0) return [];
  const duration = Math.max(...pitched.map((n) => n.end), windowSec);
  const templates: Array<{ quality: ChordSpan['quality']; intervals: number[]; suffix: string }> = [
    { quality: 'maj', intervals: [0, 4, 7], suffix: '' },
    { quality: 'min', intervals: [0, 3, 7], suffix: 'm' },
    { quality: '7', intervals: [0, 4, 7, 10], suffix: '7' },
    { quality: 'dim', intervals: [0, 3, 6], suffix: 'dim' },
    { quality: 'aug', intervals: [0, 4, 8], suffix: 'aug' },
    { quality: 'sus4', intervals: [0, 5, 7], suffix: 'sus4' },
  ];

  const spans: ChordSpan[] = [];
  for (let start = 0; start < duration; start += windowSec) {
    const end = Math.min(duration, start + windowSec);
    const active = pitched.filter((n) => n.start < end && n.end > start);
    if (active.length === 0) continue;

    const pcs = new Array(12).fill(0);
    for (const n of active) {
      const pc = ((n.pitch % 12) + 12) % 12;
      pcs[pc] += n.velocity * (n.track === 'bass' ? 1.5 : 1);
    }

    let bestScore = -Infinity;
    let bestRoot = 0;
    let bestTpl = templates[0];
    for (let root = 0; root < 12; root++) {
      for (const tpl of templates) {
        let score = 0;
        const set = new Set(tpl.intervals.map((iv) => (root + iv) % 12));
        for (let pc = 0; pc < 12; pc++) {
          score += set.has(pc) ? pcs[pc] : -0.35 * pcs[pc];
        }
        if (score > bestScore) {
          bestScore = score;
          bestRoot = root;
          bestTpl = tpl;
        }
      }
    }

    const voicing = bestTpl.intervals.map((iv) => 48 + ((bestRoot + iv) % 12));
    spans.push({
      start: Number(start.toFixed(3)),
      end: Number(end.toFixed(3)),
      rootPitchClass: bestRoot,
      quality: bestTpl.quality,
      symbol: `${PITCH_CLASS_NAMES[bestRoot]}${bestTpl.suffix}`,
      voicing,
    });
  }
  return spans;
}

/** Filter multitrack notes using mute/solo mixer settings (PRJ-2367). */
export function applyStemMixer(
  notes: readonly MultitrackNote[],
  mix: MultitrackMixSettings,
): MultitrackNote[] {
  const anySolo = Object.values(mix.solo).some(Boolean);
  return notes
    .filter((n) => {
      if (anySolo) return Boolean(mix.solo[n.track]);
      return !mix.muted[n.track];
    })
    .map((n) => {
      const g = mix.gain[n.track] ?? 1;
      return { ...n, velocity: Math.max(0, Math.min(1, n.velocity * g)) };
    });
}

/**
 * Compute note-level transcription precision/recall/F1 against a reference
 * PD/CC melody (PRJ-2363).
 */
export function evaluateTranscriptionMetrics(
  predicted: readonly MultitrackNote[],
  reference: readonly MultitrackNote[],
  onsetToleranceSec = 0.08,
): { precision: number; recall: number; f1: number; matched: number } {
  const used = new Set<number>();
  let matched = 0;
  for (const p of predicted) {
    let bestIdx = -1;
    let bestDiff = Infinity;
    for (let i = 0; i < reference.length; i++) {
      if (used.has(i)) continue;
      const r = reference[i];
      if (r.pitch !== p.pitch) continue;
      const diff = Math.abs(r.start - p.start);
      if (diff <= onsetToleranceSec && diff < bestDiff) {
        bestDiff = diff;
        bestIdx = i;
      }
    }
    if (bestIdx >= 0) {
      used.add(bestIdx);
      matched++;
    }
  }
  const precision = predicted.length === 0 ? 0 : matched / predicted.length;
  const recall = reference.length === 0 ? 0 : matched / reference.length;
  const f1 = precision + recall === 0 ? 0 : (2 * precision * recall) / (precision + recall);
  return { precision, recall, f1, matched };
}

/**
 * Humanise velocities subtly and deterministically so rapid bounces feel
 * expressive rather than robotic (PRJ-2369).
 */
export function humaniseVelocity(
  velocity: number,
  index: number,
  amount = 0.08,
  beatAccent = false,
): number {
  const wave = Math.sin(index * 12.9898) * 43758.5453;
  const pseudo = wave - Math.floor(wave);
  const delta = (pseudo * 2 - 1) * amount + (beatAccent ? 0.08 : 0);
  return Math.max(0.1, Math.min(1, velocity + delta));
}

/**
 * Generate an original, public-safe multitrack chord progression + melody
 * deterministically from a seed (PRJ-2374).
 */
export function generateOriginalArrangement(options: {
  seed: number;
  bpm?: number;
  bars?: number;
  rootPitchClass?: number;
  mode?: 'major' | 'minor';
  title?: string;
}): MultitrackSong {
  let state = (options.seed >>> 0) || 1;
  const rand = () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 0x100000000;
  };
  const bpm = Math.max(60, Math.min(180, options.bpm ?? 116));
  const bars = Math.max(2, Math.min(32, options.bars ?? 8));
  const root = ((options.rootPitchClass ?? Math.floor(rand() * 12)) % 12 + 12) % 12;
  const mode = options.mode ?? (rand() > 0.5 ? 'major' : 'minor');
  const scale = mode === 'major' ? [0, 2, 4, 5, 7, 9, 11] : [0, 2, 3, 5, 7, 8, 10];
  const progression = mode === 'major' ? [0, 4, 5, 3] : [0, 5, 2, 6];
  const beatDur = 60 / bpm;
  const barDur = beatDur * 4;
  const notes: MultitrackNote[] = [];
  const chords: ChordSpan[] = [];

  for (let bar = 0; bar < bars; bar++) {
    const deg = progression[bar % progression.length];
    const barStart = bar * barDur;
    const tri = [0, 2, 4].map((o) => {
      const idx = (deg + o) % scale.length;
      const oct = deg + o >= scale.length ? 12 : 0;
      return 48 + root + scale[idx] + oct;
    });
    notes.push({ track: 'bass', pitch: tri[0] - 12, start: barStart, end: barStart + barDur * 0.9, velocity: 0.78 });
    for (const p of tri) {
      notes.push({ track: 'harmony', pitch: p, start: barStart, end: barStart + barDur * 0.85, velocity: 0.45 });
    }
    chords.push({
      start: barStart,
      end: barStart + barDur,
      rootPitchClass: ((tri[0] % 12) + 12) % 12,
      quality: mode === 'major' && (deg === 0 || deg === 3 || deg === 4) ? 'maj' : 'min',
      symbol: `${PITCH_CLASS_NAMES[tri[0] % 12]}${mode === 'minor' && deg === 0 ? 'm' : ''}`,
      voicing: tri,
    });
    for (let step = 0; step < 4; step++) {
      const toneChoice = tri[Math.floor(rand() * tri.length)] + 12;
      const t = barStart + step * beatDur;
      notes.push({
        track: 'melody',
        pitch: toneChoice,
        start: t,
        end: t + beatDur * 0.75,
        velocity: humaniseVelocity(0.82, bar * 4 + step, 0.08, step === 0),
      });
      if (step === 0 || step === 2) {
        notes.push({ track: 'drums', pitch: 36, drumBand: 'kick', start: t, end: t + 0.1, velocity: 0.8 });
      } else {
        notes.push({ track: 'drums', pitch: 38, drumBand: 'snare', start: t, end: t + 0.1, velocity: 0.65 });
      }
      notes.push({ track: 'drums', pitch: 42, drumBand: 'hihat', start: t + beatDur * 0.5, end: t + beatDur * 0.55, velocity: 0.35 });
    }
  }

  const duration = bars * barDur;
  return {
    title: options.title ?? `Original Groove #${options.seed}`,
    composer: 'Bounce Reel Generator',
    bpm,
    keySignature: { rootPitchClass: root, rootName: PITCH_CLASS_NAMES[root], mode, confidence: 1 },
    notes,
    chords,
    beats: buildBeatGrid(bpm, duration, 4),
    sourceDuration: duration,
    licence: 'original',
    safeToPost: true,
  };
}

/** Validate licence attestation before public posting (PRJ-2375). */
export function validateLicenceAttestation(
  attestation: Omit<UploadLicenceAttestation, 'safeToPost'>,
): UploadLicenceAttestation {
  const safeTypes = new Set(['original', 'public-domain', 'licensed', 'user-owned']);
  const safeToPost = Boolean(attestation.ownerConfirmed && safeTypes.has(attestation.sourceType));
  return { ...attestation, safeToPost };
}

/** Format a compact music-theory HUD string (PRJ-2372). */
export function formatTheoryHud(midi: number | null, key?: KeyEstimate, chord?: string): string {
  const noteText = midi === null ? '—' : midiToName(midi);
  const parts = [noteText];
  if (chord) parts.push(chord);
  if (key && key.confidence > 0.2) parts.push(`${key.rootName} ${key.mode}`);
  return parts.join(' · ');
}
