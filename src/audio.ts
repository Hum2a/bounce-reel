/**
 * WebAudio synthesized piano-ish tone. No audio files, no samples —
 * a few harmonics with a fast attack and exponential decay, through a
 * gentle low-pass filter and compressor so fast bounces don't clip.
 *
 * Graph: piano master → compressor → speakers
 *                    ↘ MediaStreamDestination (exports)
 *         speakersBus → compressor → speakers only (background music)
 */
import { midiToFrequency } from './notes';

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

      // Parallel tap so exports can record the same piano audio the user hears.
      this.streamDestination = this.ctx.createMediaStreamDestination();
      this.master.connect(this.streamDestination);

      // Speakers-only bus for background music (intentionally not exported).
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
   * compressor but never the export MediaStream.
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

  /**
   * Play one note. `velocity` is 0..1, derived from impact speed:
   * harder hits are louder and a touch brighter.
   */
  playNote(midi: number, velocity = 0.8): void {
    const ctx = this.ensureContext();
    if (!this.master) return;
    const now = ctx.currentTime;
    const frequency = midiToFrequency(midi);
    const v = Math.min(1, Math.max(0.05, velocity));

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 1200 + v * 3200;
    filter.Q.value = 0.4;
    filter.connect(this.master);

    const gain = ctx.createGain();
    const peak = 0.12 + v * 0.5;
    gain.gain.setValueAtTime(0, now);
    gain.gain.linearRampToValueAtTime(peak, now + 0.005);
    gain.gain.exponentialRampToValueAtTime(peak * 0.35, now + 0.18);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 1.6);
    gain.connect(filter);

    // Fundamental + decaying harmonics, slightly detuned for warmth.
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
      osc.start(now);
      osc.stop(now + 1.7);
    }
  }
}
