import { describe, expect, it } from 'vitest';
import {
  EXTERNAL_AUDIO_ASSETS,
  assertDemucsUploadAllowed,
  mapDemucsStemToTrackRole,
  resolveSoundFontOrFallback,
  runBasicPitchTranscription,
} from './audioAdapters';

describe('external audio ML & SoundFont adapters', () => {
  it('lists Apache/MIT external asset specs with clear fallbacks', () => {
    expect(EXTERNAL_AUDIO_ASSETS['basic-pitch'].licence).toBe('Apache-2.0');
    expect(EXTERNAL_AUDIO_ASSETS['demucs-server'].licence).toBe('MIT');
    expect(EXTERNAL_AUDIO_ASSETS['soundfont-gm-subset'].fallback).toContain('synth');
  });

  it('rejects Basic Pitch cleanly when unconfigured and cleans up when provided', async () => {
    await expect(
      runBasicPitchTranscription(new Float32Array([0, 0.1]), 22050),
    ).rejects.toThrow(/not configured/i);

    const notes = await runBasicPitchTranscription(new Float32Array([0, 0.1]), 22050, {
      transcribeFn: async () => [
        { track: 'melody', pitch: 60, start: 0, end: 0.4, velocity: 0.8 },
        { track: 'melody', pitch: 60, start: 0.01, end: 0.3, velocity: 0.5 }, // duplicate
      ],
    });
    expect(notes).toHaveLength(1);
  });

  it('enforces Demucs upload licence attestation and maps stem roles', () => {
    expect(mapDemucsStemToTrackRole('vocals')).toBe('melody');
    expect(mapDemucsStemToTrackRole('bass')).toBe('bass');
    expect(mapDemucsStemToTrackRole('other')).toBe('harmony');
    expect(mapDemucsStemToTrackRole('drums')).toBe('drums');

    expect(() =>
      assertDemucsUploadAllowed({
        ownerConfirmed: false,
        sourceType: 'unverified',
        attestedAt: '2026-12-25T00:00:00Z',
        safeToPost: false,
      }),
    ).toThrow(/attestation/i);
    expect(() =>
      assertDemucsUploadAllowed({
        ownerConfirmed: true,
        sourceType: 'original',
        attestedAt: '2026-12-25T00:00:00Z',
        safeToPost: true,
      }),
    ).not.toThrow();
  });

  it('falls back safely to original synth when SoundFont URL is missing or insecure', async () => {
    const missing = await resolveSoundFontOrFallback('piano');
    expect(missing.source).toBe('synth-fallback');
    const insecure = await resolveSoundFontOrFallback('piano', 'http://example.com/gm.sf2');
    expect(insecure.source).toBe('synth-fallback');
    const ok = await resolveSoundFontOrFallback('piano', '/assets/gm.sf2', async () => true);
    expect(ok).toEqual({ loaded: true, source: 'soundfont', instrument: 'piano' });
  });
});
