import { describe, expect, it } from 'vitest';
import {
  applyRhythmSwing,
  applyStemMixer,
  buildBeatGrid,
  classifyDrumBand,
  cleanupTranscribedNotes,
  detectKey,
  estimateTempoFromOnsets,
  evaluateTranscriptionMetrics,
  formatTheoryHud,
  generateOriginalArrangement,
  humaniseVelocity,
  recogniseChords,
  transposeAndScaleNotes,
  validateLicenceAttestation,
  type MultitrackNote,
} from './multitrack';

describe('multitrack note model & analysis', () => {
  it('classifies GM drum notes into bands', () => {
    expect(classifyDrumBand(36)).toBe('kick');
    expect(classifyDrumBand(38)).toBe('snare');
    expect(classifyDrumBand(42)).toBe('hihat');
    expect(classifyDrumBand(45)).toBe('tom');
    expect(classifyDrumBand(49)).toBe('cymbal');
    expect(classifyDrumBand(70)).toBe('perc');
  });

  it('cleans up ghost notes, duplicates, and octave outliers', () => {
    const raw: MultitrackNote[] = [
      { track: 'melody', pitch: 60, start: 0.0, end: 0.3, velocity: 0.8 },
      { track: 'melody', pitch: 60, start: 0.01, end: 0.2, velocity: 0.5 }, // dup
      { track: 'melody', pitch: 62, start: 0.5, end: 0.51, velocity: 0.8 }, // too short
      { track: 'melody', pitch: 64, start: 1.0, end: 1.4, velocity: 0.02 }, // too quiet
      { track: 'melody', pitch: 65, start: 1.5, end: 1.9, velocity: 0.7 },
      { track: 'melody', pitch: 67, start: 2.0, end: 2.4, velocity: 0.7 },
      { track: 'melody', pitch: 100, start: 2.5, end: 2.9, velocity: 0.7 }, // octave outlier
    ];
    const clean = cleanupTranscribedNotes(raw, { suppressOctaveOutliers: true });
    expect(clean.map((n) => n.pitch)).toEqual([60, 65, 67]);
  });

  it('transposes pitched tracks without shifting drums', () => {
    const notes: MultitrackNote[] = [
      { track: 'melody', pitch: 60, start: 0, end: 1, velocity: 0.8 },
      { track: 'drums', pitch: 36, start: 0, end: 0.1, velocity: 0.8 },
    ];
    const shifted = transposeAndScaleNotes(notes, 5, 2);
    expect(shifted[0].pitch).toBe(65);
    expect(shifted[0].end).toBe(0.5);
    expect(shifted[1].pitch).toBe(36);
  });

  it('applies swing to offbeat subdivisions', () => {
    const notes: MultitrackNote[] = [
      { track: 'melody', pitch: 60, start: 0, end: 0.2, velocity: 0.8 },
      { track: 'melody', pitch: 62, start: 0.25, end: 0.45, velocity: 0.8 },
    ];
    const swung = applyRhythmSwing(notes, 120, 0.2, 2);
    expect(swung[0].start).toBe(0);
    expect(swung[1].start).toBeCloseTo(0.25 + 0.05, 5);
  });

  it('estimates tempo and builds beat grid', () => {
    const onsets = [0, 0.5, 1.0, 1.5, 2.0, 2.5];
    expect(estimateTempoFromOnsets(onsets)).toBe(120);
    const grid = buildBeatGrid(120, 4, 4);
    expect(grid.beats.length).toBeGreaterThanOrEqual(8);
    expect(grid.downbeats[0]).toBe(0);
    expect(grid.downbeats[1]).toBe(2);
  });

  it('detects C major key and chords accurately', () => {
    const cMaj: MultitrackNote[] = [
      { track: 'bass', pitch: 48, start: 0, end: 2, velocity: 0.9 },
      { track: 'harmony', pitch: 60, start: 0, end: 2, velocity: 0.7 },
      { track: 'harmony', pitch: 64, start: 0, end: 2, velocity: 0.7 },
      { track: 'harmony', pitch: 67, start: 0, end: 2, velocity: 0.7 },
      { track: 'melody', pitch: 72, start: 0, end: 1, velocity: 0.8 },
    ];
    const key = detectKey(cMaj);
    expect(key.rootName).toBe('C');
    expect(key.mode).toBe('major');
    const chords = recogniseChords(cMaj, 2);
    expect(chords[0].symbol).toBe('C');
  });

  it('filters stems using mute and solo', () => {
    const notes: MultitrackNote[] = [
      { track: 'melody', pitch: 60, start: 0, end: 1, velocity: 0.8 },
      { track: 'bass', pitch: 40, start: 0, end: 1, velocity: 0.8 },
    ];
    expect(applyStemMixer(notes, { muted: { bass: true }, solo: {}, gain: {} })).toHaveLength(1);
    const soloed = applyStemMixer(notes, { muted: {}, solo: { bass: true }, gain: { bass: 0.5 } });
    expect(soloed).toHaveLength(1);
    expect(soloed[0].velocity).toBeCloseTo(0.4, 5);
  });

  it('evaluates transcription precision/recall/F1', () => {
    const ref: MultitrackNote[] = [
      { track: 'melody', pitch: 60, start: 0.0, end: 0.5, velocity: 0.8 },
      { track: 'melody', pitch: 64, start: 0.5, end: 1.0, velocity: 0.8 },
    ];
    const pred: MultitrackNote[] = [
      { track: 'melody', pitch: 60, start: 0.02, end: 0.5, velocity: 0.8 },
      { track: 'melody', pitch: 67, start: 0.5, end: 1.0, velocity: 0.8 },
    ];
    const m = evaluateTranscriptionMetrics(pred, ref);
    expect(m.matched).toBe(1);
    expect(m.f1).toBeCloseTo(0.5, 5);
  });

  it('generates deterministic original safeToPost arrangements', () => {
    const a = generateOriginalArrangement({ seed: 42, bars: 4 });
    const b = generateOriginalArrangement({ seed: 42, bars: 4 });
    expect(a.safeToPost).toBe(true);
    expect(a.licence).toBe('original');
    expect(a.notes).toEqual(b.notes);
    expect(a.notes.some((n) => n.track === 'drums')).toBe(true);
    expect(a.notes.some((n) => n.track === 'bass')).toBe(true);
    expect(a.notes.some((n) => n.track === 'harmony')).toBe(true);
    expect(a.notes.some((n) => n.track === 'melody')).toBe(true);
  });

  it('validates licence attestation and formats theory HUD', () => {
    expect(
      validateLicenceAttestation({
        ownerConfirmed: true,
        sourceType: 'public-domain',
        attestedAt: '2026-12-24T00:00:00Z',
      }).safeToPost,
    ).toBe(true);
    expect(
      validateLicenceAttestation({
        ownerConfirmed: true,
        sourceType: 'unverified',
        attestedAt: '2026-12-24T00:00:00Z',
      }).safeToPost,
    ).toBe(false);
    expect(humaniseVelocity(0.5, 1, 0.05, true)).toBeGreaterThan(0.1);
    expect(formatTheoryHud(60, { rootPitchClass: 0, rootName: 'C', mode: 'major', confidence: 0.9 }, 'C')).toBe(
      'C4 · C · C major',
    );
  });
});
