import { describe, expect, it } from 'vitest';
import { styleRegistry } from './registry';
import {
  COLOUR_BLIND_SAFE_PALETTE,
  STYLE_OVERHAUL_SPECS,
  computeEnergyMultiplier,
  createNotePopup,
  selectHookText,
} from './reelPolish';

describe('15 existing style overhauls (PRJ-2265..PRJ-2279)', () => {
  it('provides an overhaul spec with hooks and stakes for every original style', () => {
    const ids = styleRegistry.list().slice(0, 15).map((s) => s.id);
    for (const id of ids) {
      const spec = STYLE_OVERHAUL_SPECS[id];
      expect(spec, `Missing overhaul spec for ${id}`).toBeDefined();
      expect(spec.hookTemplates.length).toBeGreaterThanOrEqual(2);
      expect(spec.stakesLabel.length).toBeGreaterThan(0);
      expect(spec.peakEnergyMultiplier).toBeGreaterThan(1);
    }
  });

  it('selects hook text deterministically and scales energy smoothly', () => {
    expect(selectHookText('classic', 4)).toBe(selectHookText('classic', 4));
    expect(computeEnergyMultiplier('ring-escape', 0)).toBe(1);
    expect(computeEnergyMultiplier('ring-escape', 1)).toBeCloseTo(
      STYLE_OVERHAUL_SPECS['ring-escape'].peakEnergyMultiplier,
      5,
    );
    expect(computeEnergyMultiplier('grow', 0.5)).toBeGreaterThan(1);
  });

  it('creates colour-blind-safe note popups', () => {
    expect(COLOUR_BLIND_SAFE_PALETTE.length).toBeGreaterThanOrEqual(7);
    const p = createNotePopup(120, 240, 60, 1.5);
    expect(p.text).toBe('C4');
    expect(p.born).toBe(1.5);
  });

  it('wires hookText into all 15 original styles via styleRegistry', () => {
    const original15 = styleRegistry.list().slice(0, 15);
    for (const factory of original15) {
      const scene = factory.create();
      scene.reset({
        seed: 7,
        song: {
          id: 'test',
          title: 'Test',
          composer: 'Test',
          notes: [60, 62, 64, 65],
          licence: 'original',
          safeToPost: true,
        },
        params: {},
        shared: {
          gravity: 900,
          bounciness: 0.96,
          targetSpeed: 620,
          circleRadius: 216,
          shrinking: false,
          shrinkRate: 4.2,
          minCircleRadius: 104,
          ballColour: '#ffd166',
          trail: true,
          trailLength: 24,
          flash: true,
        },
      });
      const hook = scene.hookText?.();
      expect(hook, `Expected hookText() for ${factory.id}`).toBeTruthy();
    }
  });
});
