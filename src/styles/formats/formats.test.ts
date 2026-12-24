import { describe, expect, it } from 'vitest';
import { BUILT_IN_SONGS } from '../../notes';
import { defaultStyleParams, styleRegistry } from '../registry';
import type { SharedPhysics } from '../types';
import { NEW_FORMAT_DEFINITIONS, NEW_FORMAT_STYLES } from './catalog';

const SONG = BUILT_IN_SONGS.find((s) => s.id === 'twinkle') ?? BUILT_IN_SONGS[0];
const SHARED: SharedPhysics = {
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
};

describe('67 new reel formats (PRJ-2280..PRJ-2346)', () => {
  it('registers all 67 unique new formats alongside the 15 original styles (82 total)', () => {
    expect(NEW_FORMAT_DEFINITIONS).toHaveLength(67);
    expect(NEW_FORMAT_STYLES).toHaveLength(67);
    const ids = styleRegistry.list().map((s) => s.id);
    expect(ids).toHaveLength(82);
    expect(new Set(ids).size).toBe(82);
  });

  it('every new format is deterministic and emits notes', () => {
    for (const factory of NEW_FORMAT_STYLES) {
      const params = defaultStyleParams(factory);
      const a = factory.create();
      const b = factory.create();
      a.reset({ seed: 42, song: SONG, params, shared: SHARED });
      b.reset({ seed: 42, song: SONG, params, shared: SHARED });
      const evA = [];
      const evB = [];
      for (let i = 0; i < 240 * 4; i++) {
        evA.push(...a.step(1 / 240));
        evB.push(...b.step(1 / 240));
      }
      expect(evA.map((e) => e.midi), `${factory.id} determinism`).toEqual(
        evB.map((e) => e.midi),
      );
      expect(evA.length, `${factory.id} should emit >=1 note in 4s`).toBeGreaterThanOrEqual(1);
    }
  });
});
