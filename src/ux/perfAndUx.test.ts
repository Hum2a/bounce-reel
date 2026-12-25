import { describe, expect, it } from 'vitest';
import {
  CODEC_NEGOTIATION_MATRIX,
  EXPORT_ASPECT_PRESETS,
  PhaseProfiler,
  clampTrimWindow,
  estimateExportEtaSeconds,
  recommendMaxParticles,
} from '../export/perfExport';
import {
  HistoryStack,
  KEYBOARD_SHORTCUTS,
  STAGE_SAFE_AREA_9_16,
  allowFlashEvent,
  decodeShareQuery,
  encodeShareQuery,
} from './studioHelpers';

describe('perf, export & UX helpers (PRJ-2407..PRJ-2461)', () => {
  it('provides codec matrix, 4K/aspect presets, trim clamp, ETA, and profiler', () => {
    expect(CODEC_NEGOTIATION_MATRIX[0].container).toBe('mp4');
    expect(EXPORT_ASPECT_PRESETS['vertical-4k'].width).toBe(2160);
    expect(clampTrimWindow(20, 5, 15).duration).toBe(10);
    expect(estimateExportEtaSeconds(10, 120, 360)).toBeCloseTo(20, 1);
    expect(recommendMaxParticles(256, true)).toBeLessThanOrEqual(24);
    const prof = new PhaseProfiler();
    prof.record('simulate', 12.5);
    prof.record('encode', 40);
    expect(prof.snapshot().simulate).toBe(12.5);
  });

  it('supports undo/redo history, share links, flash safety, and shortcuts', () => {
    const h = new HistoryStack(1);
    h.push(2);
    h.push(3);
    expect(h.undo()).toBe(2);
    expect(h.redo()).toBe(3);

    const qs = encodeShareQuery({ style: 'plinko', seed: 42, theme: 'sunset', song: 'twinkle', shrink: true });
    expect(decodeShareQuery(qs)).toEqual({ style: 'plinko', seed: 42, theme: 'sunset', song: 'twinkle', shrink: true });

    expect(allowFlashEvent([0.1, 0.2, 0.3], 0.5, false)).toBe(false);
    expect(allowFlashEvent([], 0.5, true)).toBe(false);
    expect(allowFlashEvent([0.1], 0.5, false)).toBe(true);
    expect(STAGE_SAFE_AREA_9_16.bottom).toBeGreaterThan(0);
    expect(KEYBOARD_SHORTCUTS.length).toBeGreaterThanOrEqual(5);
  });
});
