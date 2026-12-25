import { describe, expect, it } from 'vitest';
import {
  INSTRUMENT_IDS,
  INSTRUMENT_PRESETS,
  defaultInstrumentForTrack,
  measureLoudnessDbfs,
  panFromStageX,
} from './instruments';

describe('instruments & mixing helpers', () => {
  it('exposes all 8 original synth instruments with valid envelopes', () => {
    expect(INSTRUMENT_IDS).toContain('piano');
    expect(INSTRUMENT_IDS).toContain('pluck');
    expect(INSTRUMENT_IDS).toContain('marimba');
    expect(INSTRUMENT_IDS).toContain('chip');
    expect(INSTRUMENT_IDS).toContain('strings');
    expect(INSTRUMENT_IDS).toContain('pad');
    expect(INSTRUMENT_IDS).toContain('bass');
    expect(INSTRUMENT_IDS).toContain('bell');
    for (const id of INSTRUMENT_IDS) {
      const p = INSTRUMENT_PRESETS[id];
      expect(p.harmonics.length).toBeGreaterThan(0);
      expect(p.release).toBeGreaterThan(0);
    }
  });

  it('pans stage coordinates cleanly into -1..1', () => {
    expect(panFromStageX(270, 540, 0.7)).toBeCloseTo(0, 5);
    expect(panFromStageX(0, 540, 0.7)).toBeCloseTo(-0.7, 5);
    expect(panFromStageX(540, 540, 0.7)).toBeCloseTo(0.7, 5);
    expect(panFromStageX(9999, 540, 1)).toBe(1);
  });

  it('maps tracks to default instruments and measures loudness', () => {
    expect(defaultInstrumentForTrack('bass')).toBe('bass');
    expect(defaultInstrumentForTrack('harmony')).toBe('pad');
    expect(defaultInstrumentForTrack('melody')).toBe('piano');
    const sine = new Float32Array([0, 0.5, 0, -0.5]);
    const stats = measureLoudnessDbfs(sine);
    expect(stats.peakDb).toBeCloseTo(-6.02, 1);
    expect(stats.rmsDb).toBeLessThan(stats.peakDb);
  });
});
