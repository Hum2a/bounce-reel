/**
 * Lazy-loaded external ML / audio asset adapters with strict licence gates
 * and explicit fallbacks (PRJ-2347, PRJ-2348, PRJ-2357).
 *
 * No heavy binary weights or SoundFonts are bundled in git; each adapter
 * validates prerequisites, enforces upload licence attestation where required,
 * and falls back honestly instead of emitting silent wrong notes.
 */
import {
  cleanupTranscribedNotes,
  type MultitrackNote,
  type TrackRole,
  type UploadLicenceAttestation,
} from './multitrack';
import type { InstrumentId } from './instruments';

export interface ExternalAudioAssetSpec {
  id: 'basic-pitch' | 'demucs-server' | 'soundfont-gm-subset';
  licence: string;
  safeToPostModels: boolean;
  defaultSource: string;
  fallback: string;
}

export const EXTERNAL_AUDIO_ASSETS: Record<ExternalAudioAssetSpec['id'], ExternalAudioAssetSpec> = {
  'basic-pitch': {
    id: 'basic-pitch',
    licence: 'Apache-2.0',
    safeToPostModels: true,
    defaultSource: 'lazy worker / @spotify/basic-pitch (not bundled)',
    fallback: 'MIDI import v2 (parseMidiMultitrack) or monophonic note list',
  },
  'demucs-server': {
    id: 'demucs-server',
    licence: 'MIT',
    safeToPostModels: true,
    defaultSource: 'configured Demucs HTTPS endpoint (user-attested uploads only)',
    fallback: 'Local browser processing without server upload',
  },
  'soundfont-gm-subset': {
    id: 'soundfont-gm-subset',
    licence: 'MIT / MuseScore General subset',
    safeToPostModels: true,
    defaultSource: 'lazy SoundFont URL via spessasynth (not bundled)',
    fallback: 'Built-in original WebAudio synth library (src/instruments.ts)',
  },
};

export interface BasicPitchAdapterOptions {
  /** Optional custom worker factory; omitted when model bundle isn't configured. */
  transcribeFn?: (
    pcmMono: Float32Array,
    sampleRate: number,
    signal?: AbortSignal,
  ) => Promise<MultitrackNote[]>;
  signal?: AbortSignal;
}

/**
 * Run Basic Pitch polyphonic transcription with deterministic cleanup.
 * Fails loudly when no worker/model is configured rather than returning fake notes.
 */
export async function runBasicPitchTranscription(
  pcmMono: Float32Array,
  sampleRate: number,
  options: BasicPitchAdapterOptions = {},
): Promise<MultitrackNote[]> {
  if (pcmMono.length === 0) {
    throw new Error('Audio buffer is empty.');
  }
  if (!Number.isFinite(sampleRate) || sampleRate <= 0) {
    throw new Error(`Invalid sampleRate: ${sampleRate}`);
  }
  if (options.signal?.aborted) {
    throw new Error('Transcription cancelled.');
  }
  if (!options.transcribeFn) {
    throw new Error(
      'Basic Pitch worker model is not configured in this build. Use MIDI import or configure a lazy worker URL.',
    );
  }
  const raw = await options.transcribeFn(pcmMono, sampleRate, options.signal);
  return cleanupTranscribedNotes(raw, { suppressOctaveOutliers: true });
}

export type DemucsStemName = 'vocals' | 'bass' | 'other' | 'drums';

export function mapDemucsStemToTrackRole(stem: DemucsStemName): TrackRole {
  if (stem === 'vocals') return 'melody';
  if (stem === 'bass') return 'bass';
  if (stem === 'drums') return 'drums';
  return 'harmony';
}

export function assertDemucsUploadAllowed(attestation: UploadLicenceAttestation): void {
  if (!attestation.ownerConfirmed || !attestation.safeToPost) {
    throw new Error(
      'Demucs server separation requires a confirmed licence attestation (original, public-domain, licensed, or user-owned audio).',
    );
  }
}

export interface SoundFontLoadResult {
  loaded: boolean;
  source: 'soundfont' | 'synth-fallback';
  instrument: InstrumentId;
  reason?: string;
}

/**
 * Attempt to lazily load an external SoundFont preset, falling back cleanly
 * to the built-in original WebAudio synth when no SoundFont URL is provided.
 */
export async function resolveSoundFontOrFallback(
  instrument: InstrumentId,
  soundFontUrl?: string,
  loader?: (url: string) => Promise<boolean>,
): Promise<SoundFontLoadResult> {
  if (!soundFontUrl || !soundFontUrl.trim()) {
    return {
      loaded: false,
      source: 'synth-fallback',
      instrument,
      reason: 'No SoundFont URL configured; using original synth preset.',
    };
  }
  if (!/^https:\/\//i.test(soundFontUrl) && !soundFontUrl.startsWith('/')) {
    return {
      loaded: false,
      source: 'synth-fallback',
      instrument,
      reason: 'SoundFont URL must be HTTPS or same-origin relative path.',
    };
  }
  if (!loader) {
    return {
      loaded: false,
      source: 'synth-fallback',
      instrument,
      reason: 'SoundFont runtime loader not attached; using original synth preset.',
    };
  }
  const ok = await loader(soundFontUrl);
  return ok
    ? { loaded: true, source: 'soundfont', instrument }
    : { loaded: false, source: 'synth-fallback', instrument, reason: 'SoundFont load returned false.' };
}
