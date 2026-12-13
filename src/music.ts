/**
 * Original procedural acid-jazz / funk groove for Bounce Reel.
 *
 * Entirely synthesized with Web Audio oscillators and noise — no samples,
 * MIDI transcriptions, or third-party tracks. Melodies, bass lines, brass
 * hits and drum patterns were written for this project (genre feel only).
 *
 * Music routes through a speakers-only bus so exports stay bounce-melody-only.
 */

import { midiToFrequency } from './notes';

export type RunState = 'idle' | 'playing' | 'paused' | 'finished';

/** Which bed the groove engine should aim for. */
export type MusicBed = 'silent' | 'groove' | 'paused' | 'sting';

/**
 * Map app run state → music bed.
 *
 * Choice (issue #2 design question): idle / paused / finished only.
 * Full groove while setting up; quieter filtered groove while paused;
 * short victory sting when finished, then back to groove; silence while
 * playing so the bounce melody stays the star. Exports force silence.
 */
export function musicBedForState(
  runState: RunState,
  exporting: boolean,
  musicEnabled: boolean,
): MusicBed {
  if (!musicEnabled || exporting) return 'silent';
  if (runState === 'playing') return 'silent';
  if (runState === 'paused') return 'paused';
  if (runState === 'finished') return 'sting';
  return 'groove';
}

/** Linear gain targets for each bed (before master volume / mute). */
export function musicGainForBed(bed: MusicBed): number {
  switch (bed) {
    case 'silent':
      return 0;
    case 'paused':
      return 0.28;
    case 'sting':
      return 0.62;
    case 'groove':
    default:
      return 0.48;
  }
}

const BPM = 112;
const BEAT = 60 / BPM;
const STEP = BEAT / 4; // 16th note
const BARS_PER_LOOP = 4;
const STEPS_PER_BAR = 16;
const LOOP_STEPS = BARS_PER_LOOP * STEPS_PER_BAR;

/** Original ii–V–I–IV in C: Dm9 → G13 → Cmaj9 → Fmaj7 (one bar each). */
const CHORDS: number[][] = [
  [50, 53, 57, 60, 64], // Dm9: D F A C E
  [43, 47, 50, 54, 57], // G13: G B D F# A (no 11 clash)
  [48, 52, 55, 59, 62], // Cmaj9: C E G B D
  [53, 57, 60, 64, 67], // Fmaj7: F A C E G
];

/** Syncopated slap-ish bass degrees (MIDI) per 16th across 4 bars. 0 = rest. */
const BASS_LINE: number[] = [
  // Dm
  38, 0, 38, 41, 0, 38, 0, 45, 38, 0, 41, 0, 38, 45, 0, 41,
  // G
  43, 0, 43, 47, 0, 43, 0, 50, 43, 0, 47, 0, 43, 50, 0, 47,
  // C
  36, 0, 36, 40, 0, 36, 0, 43, 36, 0, 40, 0, 36, 43, 0, 40,
  // F
  41, 0, 41, 45, 0, 41, 0, 48, 41, 0, 45, 0, 41, 48, 0, 45,
];

/** Kick / snare / hat masks (1 = hit) for a swung breakbeat feel. */
const KICK = [
  1, 0, 0, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 1, 0, 0, // bar 1
  1, 0, 0, 0, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 0, // bar 2
  1, 0, 0, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 1, 0, 0, // bar 3
  1, 0, 0, 1, 0, 0, 1, 0, 0, 0, 1, 0, 1, 0, 0, 0, // bar 4
];
const SNARE = [
  0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 1,
  0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 1, 1, 0, 0, 0,
  0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 1,
  0, 0, 0, 0, 1, 0, 0, 1, 0, 0, 0, 0, 1, 0, 1, 0,
];
const HAT = [
  1, 0, 1, 1, 1, 0, 1, 0, 1, 0, 1, 1, 1, 0, 1, 0,
  1, 0, 1, 1, 1, 0, 1, 1, 1, 0, 1, 0, 1, 1, 1, 0,
  1, 0, 1, 1, 1, 0, 1, 0, 1, 0, 1, 1, 1, 0, 1, 0,
  1, 0, 1, 1, 1, 0, 1, 1, 1, 0, 1, 0, 1, 1, 0, 1,
];

/** Rhodes chord stabs on selected 16ths (per loop). */
const RHODES_HITS = new Set([2, 6, 10, 14, 18, 22, 26, 30, 34, 38, 42, 46, 50, 54, 58, 62]);

/** Brass stab steps (original rhythmic hits, not a quoted melody). */
const BRASS_HITS = new Set([12, 28, 44, 60]);

const STORAGE_KEY = 'bounce-reel-music-enabled';

export function loadMusicEnabled(): boolean {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw === null) return true;
    return raw === '1';
  } catch {
    return true;
  }
}

export function saveMusicEnabled(enabled: boolean): void {
  try {
    localStorage.setItem(STORAGE_KEY, enabled ? '1' : '0');
  } catch {
    // private mode / blocked storage — ignore
  }
}

export class BackgroundMusic {
  private ctx: AudioContext | null = null;
  private output: GainNode | null = null;
  private bedGain: GainNode | null = null;
  private filter: BiquadFilterNode | null = null;

  private volume = 0.8;
  private muted = false;
  private enabled = true;
  private bed: MusicBed = 'silent';
  private started = false;
  private timer: number | null = null;
  private nextStepTime = 0;
  private stepIndex = 0;
  private stingRemaining = 0;
  private finishedStingPlayed = false;
  private wasHidden = false;
  private visibilityHandler: (() => void) | null = null;

  attach(ctx: AudioContext, speakersInput: GainNode): void {
    if (this.ctx === ctx && this.output) return;
    this.detach();
    this.ctx = ctx;

    this.output = ctx.createGain();
    this.output.gain.value = 0;

    this.filter = ctx.createBiquadFilter();
    this.filter.type = 'lowpass';
    this.filter.frequency.value = 12000;
    this.filter.Q.value = 0.7;

    this.bedGain = ctx.createGain();
    this.bedGain.gain.value = 1;

    this.bedGain.connect(this.filter);
    this.filter.connect(this.output);
    this.output.connect(speakersInput);

    this.applyMasterGain(0.01);
    this.bindVisibility();
  }

  detach(): void {
    this.stopScheduler();
    if (this.visibilityHandler) {
      document.removeEventListener('visibilitychange', this.visibilityHandler);
      this.visibilityHandler = null;
    }
    try {
      this.output?.disconnect();
      this.filter?.disconnect();
      this.bedGain?.disconnect();
    } catch {
      // already disconnected
    }
    this.output = null;
    this.filter = null;
    this.bedGain = null;
    this.ctx = null;
    this.started = false;
  }

  setEnabled(enabled: boolean): void {
    this.enabled = enabled;
    saveMusicEnabled(enabled);
    if (!enabled) this.setBed('silent');
  }

  get isEnabled(): boolean {
    return this.enabled;
  }

  setVolume(volume: number): void {
    this.volume = Math.min(1, Math.max(0, volume));
    this.applyMasterGain(0.03);
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    this.applyMasterGain(0.03);
  }

  /**
   * Drive music from the app's run state. Safe to call often.
   * Starts the scheduler on the first non-silent bed after attach().
   */
  sync(runState: RunState, exporting: boolean): void {
    if (runState !== 'finished') this.finishedStingPlayed = false;

    let next = musicBedForState(runState, exporting, this.enabled);
    // After the one-shot victory sting, keep the idle groove under `finished`
    // instead of restarting the sting on every sync().
    if (next === 'sting' && this.finishedStingPlayed) next = 'groove';

    this.setBed(next);
  }

  private setBed(bed: MusicBed): void {
    if (!this.ctx || !this.bedGain || !this.filter || !this.output) {
      this.bed = bed;
      return;
    }

    if (bed === this.bed && bed !== 'sting' && (this.started || bed === 'silent')) {
      // Still refresh master gain (mute/volume) but skip re-ramps.
      this.applyMasterGain(0.05);
      return;
    }

    const prev = this.bed;
    this.bed = bed;

    if (bed === 'sting' && prev !== 'sting') {
      this.stingRemaining = STEPS_PER_BAR * 2; // 2-bar sting
      this.stepIndex = 0;
      this.finishedStingPlayed = false;
    }

    if (bed !== 'silent' && !this.started) {
      this.startScheduler();
    }

    const now = this.ctx.currentTime;
    const target = musicGainForBed(bed);
    this.bedGain.gain.cancelScheduledValues(now);
    this.bedGain.gain.setValueAtTime(this.bedGain.gain.value, now);
    this.bedGain.gain.linearRampToValueAtTime(Math.max(0.0001, target), now + 0.85);

    const cutoff = bed === 'paused' ? 1400 : bed === 'silent' ? 800 : 12000;
    this.filter.frequency.cancelScheduledValues(now);
    this.filter.frequency.setValueAtTime(this.filter.frequency.value, now);
    this.filter.frequency.linearRampToValueAtTime(cutoff, now + 0.9);

    this.applyMasterGain(0.05);

    if (bed === 'silent' && this.started) {
      // Keep scheduler alive briefly so fades finish, then stop to save CPU.
      window.setTimeout(() => {
        if (this.bed === 'silent') this.stopScheduler();
      }, 1200);
    }
  }

  private applyMasterGain(timeConstant: number): void {
    if (!this.output || !this.ctx) return;
    const level = this.muted || this.bed === 'silent' ? 0 : this.volume;
    this.output.gain.setTargetAtTime(level, this.ctx.currentTime, timeConstant);
  }

  private startScheduler(): void {
    if (!this.ctx || this.started) return;
    this.started = true;
    this.nextStepTime = this.ctx.currentTime + 0.05;
    this.timer = window.setInterval(() => this.tick(), 25);
  }

  private stopScheduler(): void {
    if (this.timer !== null) {
      clearInterval(this.timer);
      this.timer = null;
    }
    this.started = false;
  }

  private bindVisibility(): void {
    this.visibilityHandler = () => {
      if (!this.ctx) return;
      if (document.hidden) {
        this.wasHidden = true;
        this.stopScheduler();
        if (this.output) {
          this.output.gain.setTargetAtTime(0, this.ctx.currentTime, 0.05);
        }
      } else if (this.wasHidden) {
        this.wasHidden = false;
        if (this.bed !== 'silent') {
          this.startScheduler();
          this.applyMasterGain(0.08);
        }
      }
    };
    document.addEventListener('visibilitychange', this.visibilityHandler);
  }

  private tick(): void {
    if (!this.ctx || this.bed === 'silent') return;
    const horizon = this.ctx.currentTime + 0.12;
    while (this.nextStepTime < horizon) {
      this.scheduleStep(this.stepIndex % LOOP_STEPS, this.nextStepTime);
      this.nextStepTime += STEP;
      this.stepIndex += 1;

      if (this.bed === 'sting') {
        this.stingRemaining -= 1;
        if (this.stingRemaining <= 0) {
          // Victory sting done → settle into idle groove without a hard cut.
          this.finishedStingPlayed = true;
          this.setBed('groove');
        }
      }
    }
  }

  private scheduleStep(step: number, time: number): void {
    if (!this.ctx || !this.bedGain) return;
    const bar = Math.floor(step / STEPS_PER_BAR) % 4;
    const swing = step % 2 === 1 ? STEP * 0.18 : 0;
    const t = time + swing;

    if (this.bed === 'sting') {
      this.scheduleStingStep(step % (STEPS_PER_BAR * 2), t);
      return;
    }

    if (KICK[step]) this.playKick(t);
    if (SNARE[step]) this.playSnare(t);
    if (HAT[step]) this.playHat(t, step % 2 === 0 ? 0.045 : 0.025);

    const bass = BASS_LINE[step];
    if (bass) this.playBass(bass, t);

    if (RHODES_HITS.has(step)) this.playRhodes(CHORDS[bar], t);
    if (BRASS_HITS.has(step)) this.playBrass(CHORDS[bar], t);
  }

  private scheduleStingStep(step: number, time: number): void {
    // Short original fanfare: tom-ish kicks + ascending brass chord hits.
    if (step === 0 || step === 4 || step === 8) this.playKick(time);
    if (step === 4 || step === 12) this.playSnare(time);
    if (step % 2 === 0) this.playHat(time, 0.03);

    if (step === 0) this.playBrass([48, 52, 55, 59], time, 0.35);
    if (step === 8) this.playBrass([50, 53, 57, 60], time, 0.35);
    if (step === 16) this.playBrass([52, 55, 59, 62], time, 0.4);
    if (step === 24) {
      this.playBrass([55, 59, 62, 67], time, 0.55);
      this.playRhodes([48, 52, 55, 59, 62], time);
    }
    if (step === 8 || step === 20) this.playBass(36, time);
    if (step === 24) this.playBass(48, time);
  }

  private playKick(time: number): void {
    const ctx = this.ctx!;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(140, time);
    osc.frequency.exponentialRampToValueAtTime(48, time + 0.12);
    gain.gain.setValueAtTime(0.9, time);
    gain.gain.exponentialRampToValueAtTime(0.0001, time + 0.22);
    osc.connect(gain).connect(this.bedGain!);
    osc.start(time);
    osc.stop(time + 0.25);
  }

  private playSnare(time: number): void {
    const ctx = this.ctx!;
    const noise = this.noiseBurst(time, 0.14, 0.35, 1800);
    const tone = ctx.createOscillator();
    const toneGain = ctx.createGain();
    tone.type = 'triangle';
    tone.frequency.value = 180;
    toneGain.gain.setValueAtTime(0.25, time);
    toneGain.gain.exponentialRampToValueAtTime(0.0001, time + 0.1);
    tone.connect(toneGain).connect(this.bedGain!);
    tone.start(time);
    tone.stop(time + 0.12);
    void noise;
  }

  private playHat(time: number, duration: number): void {
    this.noiseBurst(time, duration, 0.12, 7000);
  }

  private noiseBurst(
    time: number,
    duration: number,
    level: number,
    cutoff: number,
  ): void {
    const ctx = this.ctx!;
    const frames = Math.max(1, Math.floor(ctx.sampleRate * duration));
    const buffer = ctx.createBuffer(1, frames, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < frames; i++) data[i] = Math.random() * 2 - 1;

    const src = ctx.createBufferSource();
    src.buffer = buffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'highpass';
    filter.frequency.value = cutoff;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(level, time);
    gain.gain.exponentialRampToValueAtTime(0.0001, time + duration);
    src.connect(filter).connect(gain).connect(this.bedGain!);
    src.start(time);
  }

  private playBass(midi: number, time: number): void {
    const ctx = this.ctx!;
    const freq = midiToFrequency(midi);
    const osc = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.value = freq;
    filter.type = 'lowpass';
    filter.Q.value = 6;
    filter.frequency.setValueAtTime(900, time);
    filter.frequency.exponentialRampToValueAtTime(220, time + 0.12);
    gain.gain.setValueAtTime(0.0001, time);
    gain.gain.exponentialRampToValueAtTime(0.28, time + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, time + 0.18);
    osc.connect(filter).connect(gain).connect(this.bedGain!);
    osc.start(time);
    osc.stop(time + 0.2);
  }

  private playRhodes(chord: number[], time: number): void {
    const ctx = this.ctx!;
    for (const midi of chord) {
      const freq = midiToFrequency(midi);
      const osc = ctx.createOscillator();
      const mod = ctx.createOscillator();
      const modGain = ctx.createGain();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.value = freq;
      mod.type = 'sine';
      mod.frequency.value = freq * 2;
      modGain.gain.value = freq * 0.6;
      mod.connect(modGain).connect(osc.frequency);
      gain.gain.setValueAtTime(0.0001, time);
      gain.gain.exponentialRampToValueAtTime(0.07, time + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, time + 0.55);
      osc.connect(gain).connect(this.bedGain!);
      osc.start(time);
      mod.start(time);
      osc.stop(time + 0.6);
      mod.stop(time + 0.6);
    }
  }

  private playBrass(chord: number[], time: number, level = 0.09): void {
    const ctx = this.ctx!;
    // Take top three voices for a tight section stab.
    const voices = chord.slice(-3);
    for (const midi of voices) {
      const freq = midiToFrequency(midi);
      const osc = ctx.createOscillator();
      const filter = ctx.createBiquadFilter();
      const gain = ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.value = freq;
      filter.type = 'bandpass';
      filter.frequency.value = freq * 1.6;
      filter.Q.value = 2.5;
      gain.gain.setValueAtTime(0.0001, time);
      gain.gain.exponentialRampToValueAtTime(level, time + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, time + 0.28);
      osc.connect(filter).connect(gain).connect(this.bedGain!);
      osc.start(time);
      osc.stop(time + 0.32);
    }
  }
}
