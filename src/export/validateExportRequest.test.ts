import { describe, expect, it } from 'vitest';
import {
  listValidStyleIds,
  listValidThemeIds,
  requireSongId,
  requireStyleById,
  requireThemeById,
  validateExportRequest,
  validateStyleParams,
} from './validateExportRequest';

describe('validateExportRequest', () => {
  it('rejects unknown style with Valid: list', () => {
    expect(() => validateExportRequest({ style: 'nope' })).toThrow(
      /Unknown style 'nope'\. Valid: /,
    );
    expect(() => validateExportRequest({ style: 'nope' })).toThrow(/classic/);
    expect(() => validateExportRequest({ style: 'nope' })).toThrow(/ring-escape/);
  });

  it('rejects unknown theme with Valid: list', () => {
    expect(() => validateExportRequest({ theme: 'neon' })).toThrow(
      /Unknown theme 'neon'\. Valid: /,
    );
    expect(() => validateExportRequest({ theme: 'neon' })).toThrow(/dark/);
    expect(() => validateExportRequest({ theme: 'neon' })).toThrow(/sunset/);
  });

  it('rejects unknown song with Valid: list', () => {
    expect(() => validateExportRequest({ song: 'plinkoo' })).toThrow(
      /Unknown song 'plinkoo'\. Valid: /,
    );
    expect(() => validateExportRequest({ song: 'plinkoo' })).toThrow(/ode-to-joy/);
  });

  it('accepts known style, theme, and song', () => {
    expect(() =>
      validateExportRequest({
        style: 'classic',
        theme: 'dark',
        song: 'ode-to-joy',
      }),
    ).not.toThrow();
  });

  it('allows omitting song for melody / midiBase64 exports', () => {
    expect(() =>
      validateExportRequest({
        style: 'classic',
        theme: 'dark',
        // no song — MIDI and custom melody paths have no catalogue id
      }),
    ).not.toThrow();
  });

  it('rejects unknown styleParam keys', () => {
    expect(() =>
      validateExportRequest({
        style: 'grow',
        styleParams: { notARealParam: 1 },
      }),
    ).toThrow(/Unknown styleParam 'notARealParam' for style 'grow'/);
    expect(() =>
      validateExportRequest({
        style: 'grow',
        styleParams: { notARealParam: 1 },
      }),
    ).toThrow(/Valid keys for 'grow'/);
  });

  it('rejects styleParams out of range', () => {
    expect(() =>
      validateExportRequest({
        style: 'grow',
        styleParams: { growth: 999 },
      }),
    ).toThrow(/styleParams\.growth out of range/);
  });

  it('rejects invalid select styleParams', () => {
    expect(() =>
      validateExportRequest({
        style: 'grow',
        styleParams: { variant: 'triangle' },
      }),
    ).toThrow(/styleParams\.variant must be one of/);
  });

  it('accepts valid styleParams', () => {
    expect(() =>
      validateExportRequest({
        style: 'grow',
        styleParams: { variant: 'ball', growth: 5 },
      }),
    ).not.toThrow();
  });

  it('validates styleParams against fallbackStyleId when style omitted', () => {
    expect(() =>
      validateExportRequest({
        fallbackStyleId: 'plinko',
        styleParams: { rows: 3 },
      }),
    ).toThrow(/styleParams\.rows out of range/);

    expect(() =>
      validateExportRequest({
        fallbackStyleId: 'plinko',
        styleParams: { rows: 8 },
      }),
    ).not.toThrow();
  });

  it('rejects unknown styleParams and accepts the runner background', () => {
    expect(() =>
      validateExportRequest({
        style: 'classic',
        styleParams: { anything: true },
      }),
    ).toThrow(/Unknown styleParam 'anything' for style 'classic'/);
    expect(() =>
      validateExportRequest({
        style: 'classic',
        styleParams: { background: 'runner', runnerSpeed: 1, runnerTint: 1 },
      }),
    ).not.toThrow();
    expect(() =>
      validateExportRequest({
        style: 'classic',
        styleParams: { background: 'subway' },
      }),
    ).toThrow(/background/);
  });
});

describe('require helpers', () => {
  it('requireStyleById returns factory for known ids', () => {
    expect(requireStyleById('ring-escape').id).toBe('ring-escape');
    expect(listValidStyleIds()).toContain('plinko');
  });

  it('requireThemeById returns theme colours', () => {
    expect(requireThemeById('christmas').ripple).toBe('#e63946');
    expect(listValidThemeIds()).toEqual(
      expect.arrayContaining(['dark', 'light', 'sunset', 'christmas']),
    );
  });

  it('requireSongId throws for unknowns', () => {
    expect(() => requireSongId('not-real')).toThrow(/Unknown song 'not-real'/);
  });

  it('validateStyleParams checks toggles and types', () => {
    expect(() => validateStyleParams('plinko', { rows: 'tall' })).toThrow(
      /must be a finite number/,
    );
  });
});
