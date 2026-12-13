import { describe, expect, it } from 'vitest';
import { musicBedForState, musicGainForBed } from './music';

describe('musicBedForState', () => {
  it('plays the groove while idle when music is enabled', () => {
    expect(musicBedForState('idle', false, true)).toBe('groove');
  });

  it('goes silent while the bounce melody is playing', () => {
    expect(musicBedForState('playing', false, true)).toBe('silent');
  });

  it('uses a quieter paused bed', () => {
    expect(musicBedForState('paused', false, true)).toBe('paused');
  });

  it('uses the victory sting when finished', () => {
    expect(musicBedForState('finished', false, true)).toBe('sting');
  });

  it('forces silence during export even if finished/idle', () => {
    expect(musicBedForState('idle', true, true)).toBe('silent');
    expect(musicBedForState('finished', true, true)).toBe('silent');
    expect(musicBedForState('playing', true, true)).toBe('silent');
  });

  it('forces silence when the user disables music', () => {
    expect(musicBedForState('idle', false, false)).toBe('silent');
    expect(musicBedForState('paused', false, false)).toBe('silent');
    expect(musicBedForState('finished', false, false)).toBe('silent');
  });
});

describe('musicGainForBed', () => {
  it('maps beds to sensible relative levels', () => {
    expect(musicGainForBed('silent')).toBe(0);
    expect(musicGainForBed('paused')).toBeGreaterThan(0);
    expect(musicGainForBed('paused')).toBeLessThan(musicGainForBed('groove'));
    expect(musicGainForBed('groove')).toBeLessThan(musicGainForBed('sting'));
  });
});
