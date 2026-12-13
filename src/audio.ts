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

/** How long a note rings after its onset (seconds). */
export const PIANO_NOTE_DURATION = 1.7;

/**
 * Schedule one piano note onto any AudioContext / OfflineAudioContext.
 * `when` is an absolute context time in seconds.
 */
export function schedulePianoNote(
  ctx: BaseAudioContext,
  destination: AudioNode,
  midi: number,
  velocity = 0.8,
  when = 0,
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
  gain.gain.setValueAtTime(0, when);
  gain.gain.linearRampToValueAtTime(peak, when + 0.005);
  gain.gain.exponentialRampToValueAtTime(peak * 0.35, when + 0.18);
  gain.gain.exponentialRampToValueAtTime(0.0001, when + 1.6);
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
    osc.stop(when + PIANO_NOTE_DURATION);
  }
}

/**
 * Render bounce melody notes into an AudioBuffer via OfflineAudioContext.
 * Background music is intentionally never mixed in here.
 */
export async function renderMelodyOffline(
  notes: ReadonlyArray<{ time: number; midi: number; velocity: number }>,
  durationSeconds: number,
  options: { sampleRate?: number; volume?: number } = {},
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
  master.connect(offline.destination);

  for (const note of notes) {
    schedulePianoNote(offline, master, note.midi, note.velocity, note.time);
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
}
