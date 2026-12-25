import { describe, expect, it } from 'vitest';
import { BUILT_IN_SONGS } from '../notes';
import { buildSrtSidecar, generateAbVariants, generateCaptions, PLATFORM_PRESETS } from './captions';
import { computeRenderHash, getPendingJobs, migrateJobSpecToV2 } from './jobSpecV2';
import { runQaGate } from './qaGate';
import { scoreSeed, searchBestSeed } from './seedScorer';

const SONG = BUILT_IN_SONGS.find((s) => s.id === 'twinkle') ?? BUILT_IN_SONGS[0];

describe('automation, scoring & QA gate', () => {
  it('scores seeds deterministically and finds the best candidate', () => {
    const a = scoreSeed({ styleId: 'classic', seed: 7, song: SONG });
    const b = scoreSeed({ styleId: 'classic', seed: 7, song: SONG });
    expect(a).toEqual(b);
    expect(a.score).toBeGreaterThanOrEqual(0);
    expect(a.score).toBeLessThanOrEqual(100);
    const { best, all } = searchBestSeed({ styleId: 'classic', song: SONG, count: 4 });
    expect(all).toHaveLength(4);
    expect(best.score).toBe(all[0].score);
  });

  it('QA gate blocks copyrighted / safeToPost:false content in public mode', () => {
    const fail = runQaGate({
      durationSeconds: 18,
      width: 1080,
      height: 1920,
      fps: 60,
      videoCodec: 'avc1',
      audioCodec: 'mp4a',
      noteCount: 32,
      licence: 'copyrighted',
      safeToPost: false,
      publicPost: true,
    });
    expect(fail.passed).toBe(false);
    expect(fail.errors.some((e) => e.name === 'licence_gate')).toBe(true);

    const pass = runQaGate({
      durationSeconds: 18,
      width: 1080,
      height: 1920,
      fps: 60,
      videoCodec: 'avc1',
      audioCodec: 'mp4a',
      noteCount: 32,
      measuredFrameCount: 1080,
      licence: 'public-domain',
      safeToPost: true,
      publicPost: true,
    });
    expect(pass.passed).toBe(true);
  });

  it('generates captions, SRT sidecar, platform presets, and A/B variants', () => {
    const cap = generateCaptions({
      styleId: 'ring-escape',
      styleTitle: 'Ring Escape',
      songTitle: 'Ode to Joy',
      composer: 'Beethoven',
      seed: 42,
      platform: 'reels',
    });
    expect(cap.hashtags).toContain('#reels');
    expect(cap.locale).toBe('en-GB');
    expect(PLATFORM_PRESETS.shorts.height).toBe(1920);
    const srt = buildSrtSidecar([{ startSec: 0, endSec: 2.5, text: 'Wait for the ending!' }]);
    expect(srt).toContain('00:00:00,000 --> 00:00:02,500');
    expect(generateAbVariants({ baseSeed: 10, songTitle: 'Twinkle' })).toHaveLength(3);
  });

  it('migrates job specs to v2, computes deterministic render hash, and filters pending jobs', () => {
    const v2 = migrateJobSpecToV2({
      version: 1,
      jobs: [
        { id: 'a', style: 'classic', seed: 1, song: 'ode-to-joy', out: 'out/a.mp4' },
        { id: 'b', style: 'grow', seed: 2, song: 'twinkle', out: 'out/b.mp4' },
      ],
    });
    expect(v2.version).toBe(2);
    expect(computeRenderHash(v2.jobs[0])).toBe(computeRenderHash(v2.jobs[0]));
    expect(computeRenderHash(v2.jobs[0])).not.toBe(computeRenderHash(v2.jobs[1]));
    const pending = getPendingJobs(v2, { completedIds: ['a'], failedIds: [] });
    expect(pending.map((j) => j.id)).toEqual(['b']);
  });
});
