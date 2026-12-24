import { describe, expect, it } from 'vitest';
import { BUILT_IN_SONGS } from '../notes';
import {
  DEFAULT_FEATURE_FLAGS,
  isFeatureEnabled,
  migrateStyleParamsSchema,
  validateSongCatalogue,
} from '../ops/opsHelpers';
import {
  CORE_ASSET_LICENCES,
  assertSafeForPublicPost,
  createAuditEvent,
  validateUploadBytes,
} from './securityAndLicensing';

describe('security, licensing & ops (PRJ-2462..PRJ-2516)', () => {
  it('validates MIDI headers and file sizes', () => {
    const validMidi = new Uint8Array([0x4d, 0x54, 0x68, 0x64, 0, 0, 0, 6]);
    expect(validateUploadBytes('midi', validMidi, 'song.mid').valid).toBe(true);
    expect(validateUploadBytes('midi', new Uint8Array([1, 2, 3, 4]), 'song.mid').valid).toBe(false);
    expect(validateUploadBytes('midi', new Uint8Array([]), 'empty.mid').valid).toBe(false);
    expect(validateUploadBytes('audio', new Uint8Array([1, 2]), 'track.exe').valid).toBe(false);
  });

  it('strictly segregates copyrighted songs from public posting', () => {
    expect(() =>
      assertSafeForPublicPost({ id: 'p5', licence: 'copyrighted', safeToPost: false }),
    ).toThrow(/not safe for public posting/i);
    expect(() =>
      assertSafeForPublicPost({ id: 'ode', licence: 'public-domain', safeToPost: true }),
    ).not.toThrow();
    expect(CORE_ASSET_LICENCES.some((a) => a.safeToPost === false)).toBe(true);
    expect(createAuditEvent('antigravity', 'export', 'PRJ-2462').actor).toBe('antigravity');
  });

  it('validates the entire built-in song catalogue with zero issues', () => {
    expect(validateSongCatalogue(BUILT_IN_SONGS)).toEqual([]);
    expect(DEFAULT_FEATURE_FLAGS.allowCopyrightedInPublicAutomation).toBe(false);
    expect(isFeatureEnabled('allowCopyrightedInPublicAutomation', { allowCopyrightedInPublicAutomation: true })).toBe(false);
    expect(migrateStyleParamsSchema({ expandGap: true }, 1)).toEqual({ version: 2, params: { growGap: true } });
  });
});
