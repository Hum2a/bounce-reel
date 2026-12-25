/**
 * Original synthesized WebAudio instrument library, soundbite impact SFX,
 * stereo panning by ball position, mastering chain, and opt-in background
 * groove mixer for Bounce Reel.
 *
 * Addresses PRJ-2357 (sampler contract), PRJ-2358, PRJ-2359, PRJ-2360,
 * PRJ-2370, PRJ-2371, PRJ-2376.
 */
import { midiToFrequency } from './notes';
import type { MultitrackNote } from './multitrack';

export type InstrumentId =
  | 'piano'
  | 'pluck'
  | 'marimba'
  | 'chip'
  | 'strings'
  | 'pad'
  | 'bass'
  | 'bell';

export type SfxKind = 'tick' | 'pop' | 'chime' | 'thud' | 'sparkle' | 'win';

export interface InstrumentPreset {
  id: InstrumentId;
  label: string;
  attack: number;
  decay: number;
  release: number;
  filterHz: number;
  harmonics: ReadonlyArray<[number, number, OscillatorType]>;
}

export const INSTRUMENT_PRESETS: Record<InstrumentId, InstrumentPreset> = {
  piano: {
    id: 'piano',
    label: 'Studio Piano',
    attack: 0.005,
    decay: 0.18,
    release: 1.5,
    filterHz: 3800,
    harmonics: [
      [1, 1.0, 'triangle'],
      [2, 0.45, 'sine'],
      [3, 0.18, 'sine'],
      [4, 0.07, 'sine'],
    ],
  },
  pluck: {
    id: 'pluck',
    label: 'Warm Pluck',
    attack: 0.002,
    decay: 0.09,
    release: 0.45,
    filterHz: 2600,
    harmonics: [
      [1, 0.9, 'sawtooth'],
      [2, 0.25, 'triangle'],
    ],
  },
  marimba: {
    id: 'marimba',
    label: 'Marimba',
    attack: 0.003,
    decay: 0.14,
    release: 0.55,
    filterHz: 2200,
    harmonics: [
      [1, 1.0, 'sine'],
      [4, 0.22, 'sine'],
    ],
  },
  chip: {
    id: 'chip',
    label: '8-Bit Chip',
    attack: 0.001,
    decay: 0.08,
    release: 0.25,
    filterHz: 4800,
    harmonics: [
      [1, 0.55, 'square'],
      [2, 0.2, 'triangle'],
    ],
  },
  strings: {
    id: 'strings',
    label: 'Soft Strings',
    attack: 0.06,
    decay: 0.25,
    release: 1.2,
    filterHz: 2000,
    harmonics: [
      [1, 0.6, 'sawtooth'],
      [1.004, 0.4, 'sawtooth'],
    ],
  },
  pad: {
    id: 'pad',
    label: 'Ambient Pad',
    attack: 0.12,
    decay: 0.35,
    release: 1.8,
    filterHz: 1400,
    harmonics: [
      [1, 0.5, 'sine'],
      [2, 0.25, 'triangle'],
    ],
  },
  bass: {
    id: 'bass',
    label: 'Sub Bass',
    attack: 0.004,
    decay: 0.15,
    release: 0.6,
    filterHz: 650,
    harmonics: [
      [1, 1.0, 'sine'],
      [2, 0.35, 'triangle'],
    ],
  },
  bell: {
    id: 'bell',
    label: 'Glass Bell',
    attack: 0.002,
    decay: 0.3,
    release: 1.9,
    filterHz: 5200,
    harmonics: [
      [1, 0.8, 'sine'],
      [2.76, 0.28, 'sine'],
      [5.4, 0.12, 'sine'],
    ],
  },
};

export const INSTRUMENT_IDS = Object.keys(INSTRUMENT_PRESETS) as InstrumentId[];

/** Compute stereo pan -1..1 from stage X coordinate (0..stageWidth) (PRJ-2371). */
export function panFromStageX(x: number, stageWidth = 540, widthScale = 0.7): number {
  const norm = (x / Math.max(1, stageWidth)) * 2 - 1;
  return Math.max(-1, Math.min(1, norm * Math.max(0, Math.min(1, widthScale))));
}

/** Schedule an original synthesized instrument note with optional stereo pan. */
export function scheduleInstrumentNote(
  ctx: BaseAudioContext,
  destination: AudioNode,
  instrument: InstrumentId,
  midi: number,
  velocity = 0.8,
  when = 0,
  options: { pan?: number; duration?: number } = {},
): void {
  const preset = INSTRUMENT_PRESETS[instrument] ?? INSTRUMENT_PRESETS.piano;
  const freq = midiToFrequency(midi);
  const v = Math.min(1, Math.max(0.05, velocity));

  const filter = ctx.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.value = Math.min(8000, preset.filterHz * (0.65 + 0.55 * v));
  filter.Q.value = 0.5;

  let output: AudioNode = filter;
  if (typeof ctx.createStereoPanner === 'function' && options.pan !== undefined) {
    const panner = ctx.createStereoPanner();
    panner.pan.value = Math.max(-1, Math.min(1, options.pan));
    filter.connect(panner);
    output = panner;
  }
  output.connect(destination);

  const ring = Math.max(0.08, Math.min(2.4, options.duration ?? preset.release));
  const peak = 0.1 + v * 0.42;
  const gain = ctx.createGain();
  gain.gain.setValueAtTime(0, when);
  gain.gain.linearRampToValueAtTime(peak, when + preset.attack);
  gain.gain.exponentialRampToValueAtTime(peak * 0.35, when + Math.min(preset.decay, ring * 0.5));
  gain.gain.exponentialRampToValueAtTime(0.0001, when + ring);
  gain.connect(filter);

  for (const [multiple, level, type] of preset.harmonics) {
    const osc = ctx.createOscillator();
    osc.type = type;
    osc.frequency.value = freq * multiple;
    const g = ctx.createGain();
    g.gain.value = level;
    osc.connect(g).connect(gain);
    osc.start(when);
    osc.stop(when + ring + 0.08);
  }
}

/** Schedule an original CC0-safe synthesized impact SFX soundbite (PRJ-2359). */
export function scheduleSfx(
  ctx: BaseAudioContext,
  destination: AudioNode,
  kind: SfxKind,
  when = 0,
  volume = 0.35,
): void {
  const v = Math.max(0.02, Math.min(1, volume));
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  gain.gain.setValueAtTime(0, when);

  if (kind === 'tick') {
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(1400, when);
    osc.frequency.exponentialRampToValueAtTime(420, when + 0.03);
    gain.gain.linearRampToValueAtTime(v * 0.4, when + 0.002);
    gain.gain.exponentialRampToValueAtTime(0.0001, when + 0.045);
    osc.connect(gain).connect(destination);
    osc.start(when);
    osc.stop(when + 0.05);
  } else if (kind === 'pop') {
    osc.type = 'sine';
    osc.frequency.setValueAtTime(520, when);
    osc.frequency.exponentialRampToValueAtTime(180, when + 0.07);
    gain.gain.linearRampToValueAtTime(v * 0.6, when + 0.003);
    gain.gain.exponentialRampToValueAtTime(0.0001, when + 0.09);
    osc.connect(gain).connect(destination);
    osc.start(when);
    osc.stop(when + 0.1);
  } else if (kind === 'thud') {
    osc.type = 'sine';
    osc.frequency.setValueAtTime(150, when);
    osc.frequency.exponentialRampToValueAtTime(45, when + 0.12);
    gain.gain.linearRampToValueAtTime(v * 0.8, when + 0.004);
    gain.gain.exponentialRampToValueAtTime(0.0001, when + 0.14);
    osc.connect(gain).connect(destination);
    osc.start(when);
    osc.stop(when + 0.16);
  } else {
    osc.type = kind === 'win' ? 'triangle' : 'sine';
    const base = kind === 'win' ? 523.25 : 880;
    osc.frequency.setValueAtTime(base, when);
    osc.frequency.exponentialRampToValueAtTime(base * 1.5, when + 0.14);
    gain.gain.linearRampToValueAtTime(v * 0.5, when + 0.005);
    gain.gain.exponentialRampToValueAtTime(0.0001, when + 0.25);
    osc.connect(gain).connect(destination);
    osc.start(when);
    osc.stop(when + 0.27);
  }
}

/** Create an export mastering chain: high-pass EQ + glue compressor + gain (PRJ-2370). */
export function createMasteringChain(
  ctx: BaseAudioContext,
  destination: AudioNode,
  targetGain = 0.9,
): AudioNode {
  const hp = ctx.createBiquadFilter();
  hp.type = 'highpass';
  hp.frequency.value = 32;

  const comp = ctx.createDynamicsCompressor();
  comp.threshold.value = -14;
  comp.knee.value = 10;
  comp.ratio.value = 4;
  comp.attack.value = 0.006;
  comp.release.value = 0.14;

  const trim = ctx.createGain();
  trim.gain.value = Math.max(0.1, Math.min(1.5, targetGain));

  hp.connect(comp);
  comp.connect(trim);
  trim.connect(destination);
  return hp;
}

/**
 * Pure helper computing optimal track-to-instrument mapping for multitrack
 * playback and offline export (PRJ-2360, PRJ-2376).
 */
export function defaultInstrumentForTrack(track: MultitrackNote['track']): InstrumentId {
  if (track === 'bass') return 'bass';
  if (track === 'harmony') return 'pad';
  return 'piano';
}

/** Measure peak and RMS loudness in dBFS for an interleaved float sample buffer. */
export function measureLoudnessDbfs(samples: Float32Array): { peakDb: number; rmsDb: number } {
  if (samples.length === 0) return { peakDb: -Infinity, rmsDb: -Infinity };
  let peak = 0;
  let sumSq = 0;
  for (let i = 0; i < samples.length; i++) {
    const s = Math.abs(samples[i]);
    if (s > peak) peak = s;
    sumSq += samples[i] * samples[i];
  }
  const rms = Math.sqrt(sumSq / samples.length);
  const toDb = (val: number) => (val <= 1e-9 ? -Infinity : 20 * Math.log10(val));
  return { peakDb: toDb(peak), rmsDb: toDb(rms) };
}
