/**
 * WebAudio synthesized piano-ish tone. No audio files, no samples —
 * a few harmonics with a fast attack and exponential decay, through a
 * gentle low-pass filter and compressor so fast bounces don't clip.
 *
 * Graph: piano master → compressor → speakers
 *                    ↘ MediaStreamDestination (live tap / legacy)
 *         speakersBus → compressor → speakers only (background music)
 *
 * Offline exports use `schedulePianoNote` on an OfflineAudioContext so
 * note-ons land at exact StyleScene sound-event times.
 */
import { midiToFrequency } from './notes';
import {
  createMasteringChain,
  scheduleInstrumentNote,
  type InstrumentId,
} from './instruments';

/** How long a note rings after its onset (seconds). */
export const PIANO_NOTE_DURATION = 1.7;

/**
 * Schedule one piano note onto any AudioContext / OfflineAudioContext.
 * `when` is an absolute context time in seconds. `release` shortens the
 * decay tail so fast audition passages stay legible instead of blurring.
 */
export function schedulePianoNote(
  ctx: BaseAudioContext,
  destination: AudioNode,
  midi: number,
  velocity = 0.8,
  when = 0,
  release = 1.6,
): void {
  const frequency = midiToFrequency(midi);
  const v = Math.min(1, Math.max(0.05, velocity));

  const filter = ctx.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.value = 1200 + v * 3200;
  filter.Q.value = 0.4;
  filter.connect(destination);

  const gain = ctx.createGain();
  const peak = 0.12 + v * 0.5;
  const ring = Math.min(PIANO_NOTE_DURATION, Math.max(0.12, release));
  gain.gain.setValueAtTime(0, when);
  gain.gain.linearRampToValueAtTime(peak, when + 0.005);
  gain.gain.exponentialRampToValueAtTime(peak * 0.35, when + Math.min(0.18, ring * 0.5));
  gain.gain.exponentialRampToValueAtTime(0.0001, when + ring);
  gain.connect(filter);

  const harmonics: Array<[number, number, OscillatorType]> = [
    [1, 1, 'triangle'],
    [2, 0.45, 'sine'],
    [3, 0.18, 'sine'],
    [4, 0.07, 'sine'],
  ];
  for (const [multiple, level, type] of harmonics) {
    const osc = ctx.createOscillator();
    osc.type = type;
    osc.frequency.value = frequency * multiple;
    const oscGain = ctx.createGain();
    oscGain.gain.value = level;
    osc.connect(oscGain).connect(gain);
    osc.start(when);
    osc.stop(when + ring + 0.1);
  }
}

/**
 * Render bounce melody notes into an AudioBuffer via OfflineAudioContext.
 * Background music is intentionally never mixed in here.
 */
export async function renderMelodyOffline(
  notes: ReadonlyArray<{ time: number; midi: number; velocity: number; pan?: number }>,
  durationSeconds: number,
  options: {
    sampleRate?: number;
    volume?: number;
    instrument?: InstrumentId;
    mastering?: boolean;
  } = {},
): Promise<AudioBuffer> {
  const sampleRate = options.sampleRate ?? 48_000;
  const volume = options.volume ?? 0.8;
  const length = Math.max(1, Math.ceil(durationSeconds * sampleRate));

  const OfflineCtor =
    typeof OfflineAudioContext !== 'undefined'
      ? OfflineAudioContext
      : (globalThis as unknown as { OfflineAudioContext: typeof OfflineAudioContext })
          .OfflineAudioContext;
  if (!OfflineCtor) {
    throw new Error('OfflineAudioContext is not available in this environment.');
  }

  const offline = new OfflineCtor(2, length, sampleRate);
  const master = offline.createGain();
  master.gain.value = volume;
  const outputNode: AudioNode = options.mastering
    ? createMasteringChain(offline, offline.destination, 1.0)
    : offline.destination;
  master.connect(outputNode);

  for (const note of notes) {
    if (options.instrument && options.instrument !== 'piano') {
      scheduleInstrumentNote(offline, master, options.instrument, note.midi, note.velocity, note.time, {
        pan: note.pan,
      });
    } else if (note.pan !== undefined) {
      scheduleInstrumentNote(offline, master, 'piano', note.midi, note.velocity, note.time, {
        pan: note.pan,
      });
    } else {
      schedulePianoNote(offline, master, note.midi, note.velocity, note.time);
    }
  }

  return offline.startRendering();
}

export class PianoSynth {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private speakersBus: GainNode | null = null;
  private streamDestination: MediaStreamAudioDestinationNode | null = null;
  private volume = 0.8;
  private muted = false;

  /** Must be called from a user gesture at least once. */
  ensureContext(): AudioContext {
    if (!this.ctx) {
      const Ctor =
        window.AudioContext ??
        (window as unknown as { webkitAudioContext: typeof AudioContext })
          .webkitAudioContext;
      this.ctx = new Ctor();

      const compressor = this.ctx.createDynamicsCompressor();
      compressor.threshold.value = -18;
      compressor.ratio.value = 6;
      compressor.connect(this.ctx.destination);

      this.master = this.ctx.createGain();
      this.master.connect(compressor);

      this.streamDestination = this.ctx.createMediaStreamDestination();
      this.master.connect(this.streamDestination);

      this.speakersBus = this.ctx.createGain();
      this.speakersBus.gain.value = 1;
      this.speakersBus.connect(compressor);

      this.applyVolume();
    }
    if (this.ctx.state === 'suspended') void this.ctx.resume();
    return this.ctx;
  }

  get audioStream(): MediaStream | null {
    return this.streamDestination?.stream ?? null;
  }

  /**
   * Connect background music here. It reaches the speakers via the
   * compressor but never the export MediaStream / offline renderer.
   */
  get speakersInput(): GainNode | null {
    return this.speakersBus;
  }

  setVolume(volume: number): void {
    this.volume = Math.min(1, Math.max(0, volume));
    this.applyVolume();
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    this.applyVolume();
  }

  private applyVolume(): void {
    if (this.master && this.ctx) {
      this.master.gain.setTargetAtTime(
        this.muted ? 0 : this.volume,
        this.ctx.currentTime,
        0.02,
      );
    }
  }

  playNote(midi: number, velocity = 0.8): void {
    const ctx = this.ensureContext();
    if (!this.master) return;
    schedulePianoNote(ctx, this.master, midi, velocity, ctx.currentTime);
  }

  /** Current audio-clock time, or 0 before the context exists. */
  get currentTime(): number {
    return this.ctx?.currentTime ?? 0;
  }

  /**
   * A gain node feeding the piano master, for passages that need to be
   * silenced early (song auditions). Disconnect it to stop everything
   * that was scheduled through it. Honours volume and mute.
   */
  createNoteBus(): GainNode | null {
    const ctx = this.ensureContext();
    if (!this.master) return null;
    const bus = ctx.createGain();
    bus.connect(this.master);
    return bus;
  }

  /**
   * Schedule one note at an absolute context time on an optional bus.
   * Used by auditions, which lay out a whole phrase up front.
   */
  scheduleNote(
    midi: number,
    velocity: number,
    when: number,
    options: { bus?: AudioNode | null; release?: number } = {},
  ): void {
    const ctx = this.ensureContext();
    const target = options.bus ?? this.master;
    if (!target) return;
    schedulePianoNote(ctx, target, midi, velocity, when, options.release);
  }
}
