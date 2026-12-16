import { describe, expect, it } from 'vitest';
import {
  SUGGESTED_TITLE_MAX_CHARS,
  buildSuggestedCopy,
  buildSuggestedTitle,
  buildUploadMetadata,
} from './uploadMetadata';

describe('buildSuggestedTitle', () => {
  it('builds a catchy Shorts-friendly title under 100 characters', () => {
    const title = buildSuggestedTitle('Ode to Joy', 'Plinko');
    expect(title.length).toBeLessThanOrEqual(SUGGESTED_TITLE_MAX_CHARS);
    expect(title.toLowerCase()).toContain('ode to joy');
    expect(title.toLowerCase()).toContain('#shorts');
  });

  it('stays under 100 characters for long song titles', () => {
    const long =
      'An Extremely Long Public Domain Melody Title That Would Blow Past One Hundred Characters Easily';
    const title = buildSuggestedTitle(long, 'Spinning Polygon');
    expect(title.length).toBeLessThanOrEqual(SUGGESTED_TITLE_MAX_CHARS);
    expect(title).toMatch(/…$|#shorts/);
  });

  it('contains no spoiler phrasing about how the scene resolves', () => {
    for (const style of ['Merge', 'Breaker', 'Ring Escape', 'Race', 'Plinko']) {
      const title = buildSuggestedTitle('Canon in D', style);
      expect(title.toLowerCase()).not.toMatch(
        /\b(spoiler|ending|finale|reveal|destroys?|escapes?|winner|they merge)\b/,
      );
    }
  });
});

describe('buildSuggestedCopy', () => {
  it('returns title, description, and hashtags', () => {
    const copy = buildSuggestedCopy({
      songTitle: 'Ode to Joy',
      styleTitle: 'Plinko',
      composer: 'Beethoven',
      licence: 'public-domain',
      safeToPost: true,
    });

    expect(copy.title.length).toBeLessThanOrEqual(SUGGESTED_TITLE_MAX_CHARS);
    expect(copy.title).toContain('Ode to Joy');
    expect(copy.description).toContain('Beethoven');
    expect(copy.description).toContain('Plinko');
    expect(copy.description).toContain('public-domain');
    expect(copy.hashtags).toEqual(
      expect.arrayContaining(['#shorts', '#satisfying', '#bouncyball', '#music']),
    );
  });

  it('warns when the song is not safe to post', () => {
    const copy = buildSuggestedCopy({
      songTitle: 'Last Surprise',
      styleTitle: 'Classic',
      composer: 'Persona 5 OST',
      licence: 'copyrighted',
      safeToPost: false,
    });
    expect(copy.description.toLowerCase()).toContain('personal use only');
    expect(copy.title.length).toBeLessThanOrEqual(SUGGESTED_TITLE_MAX_CHARS);
  });

  it('is deterministic for the same input', () => {
    const input = {
      songTitle: 'Für Elise (opening)',
      styleTitle: 'Grow',
      composer: 'Beethoven',
      licence: 'public-domain' as const,
      safeToPost: true,
    };
    expect(buildSuggestedCopy(input)).toEqual(buildSuggestedCopy(input));
  });

  it('keeps description free of spoilers', () => {
    const copy = buildSuggestedCopy({
      songTitle: 'Twinkle Twinkle',
      styleTitle: 'Merge',
      composer: 'Traditional',
      licence: 'public-domain',
      safeToPost: true,
    });
    expect(copy.description.toLowerCase()).not.toMatch(
      /\b(spoiler|watch until the end|they merge|secret ending)\b/,
    );
  });
});

describe('buildUploadMetadata', () => {
  it('assembles song, style, seed, duration, codecs, and suggested copy', () => {
    const meta = buildUploadMetadata({
      song: {
        id: 'ode-to-joy',
        title: 'Ode to Joy',
        composer: 'Beethoven',
        licence: 'public-domain',
        safeToPost: true,
      },
      style: { id: 'plinko', title: 'Plinko' },
      seed: 42,
      duration: 31.2,
      videoCodec: 'avc',
      audioCodec: 'aac',
    });

    expect(meta).toEqual({
      song: {
        id: 'ode-to-joy',
        title: 'Ode to Joy',
        composer: 'Beethoven',
        licence: 'public-domain',
        safeToPost: true,
      },
      style: { id: 'plinko', title: 'Plinko' },
      seed: 42,
      duration: 31.2,
      codecs: { video: 'avc', audio: 'aac' },
      suggested: {
        title: expect.any(String),
        description: expect.any(String),
        hashtags: expect.arrayContaining(['#shorts']),
      },
    });
    expect(meta.suggested.title.length).toBeLessThanOrEqual(SUGGESTED_TITLE_MAX_CHARS);
  });
});
