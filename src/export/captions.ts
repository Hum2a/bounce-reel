/**
 * Caption/title/hashtag generator per format, SRT sidecar builder,
 * multi-platform export presets, and A/B variant generator.
 *
 * Addresses PRJ-2383, PRJ-2392, PRJ-2397, PRJ-2429, PRJ-2511.
 */

export type SocialPlatform = 'reels' | 'shorts' | 'tiktok' | 'square' | 'landscape';

export interface PlatformExportPreset {
  id: SocialPlatform;
  label: string;
  width: number;
  height: number;
  fps: 60;
  maxDurationSeconds: number;
  codec: 'avc+aac';
  safeMarginTopPx: number;
  safeMarginBottomPx: number;
}

export const PLATFORM_PRESETS: Record<SocialPlatform, PlatformExportPreset> = {
  shorts: {
    id: 'shorts',
    label: 'YouTube Shorts (9:16)',
    width: 1080,
    height: 1920,
    fps: 60,
    maxDurationSeconds: 60,
    codec: 'avc+aac',
    safeMarginTopPx: 140,
    safeMarginBottomPx: 260,
  },
  reels: {
    id: 'reels',
    label: 'Instagram Reels (9:16)',
    width: 1080,
    height: 1920,
    fps: 60,
    maxDurationSeconds: 90,
    codec: 'avc+aac',
    safeMarginTopPx: 180,
    safeMarginBottomPx: 300,
  },
  tiktok: {
    id: 'tiktok',
    label: 'TikTok (9:16)',
    width: 1080,
    height: 1920,
    fps: 60,
    maxDurationSeconds: 60,
    codec: 'avc+aac',
    safeMarginTopPx: 150,
    safeMarginBottomPx: 320,
  },
  square: {
    id: 'square',
    label: 'Square Feed (1:1)',
    width: 1080,
    height: 1080,
    fps: 60,
    maxDurationSeconds: 60,
    codec: 'avc+aac',
    safeMarginTopPx: 64,
    safeMarginBottomPx: 64,
  },
  landscape: {
    id: 'landscape',
    label: 'Landscape Compilation (16:9)',
    width: 1920,
    height: 1080,
    fps: 60,
    maxDurationSeconds: 600,
    codec: 'avc+aac',
    safeMarginTopPx: 64,
    safeMarginBottomPx: 96,
  },
};

export interface CaptionBundle {
  title: string;
  hook: string;
  description: string;
  hashtags: string[];
  locale: 'en-GB' | 'en-US';
}

const HOOK_TEMPLATES = [
  (song: string) => `Wait for the ending — ${song}`,
  (song: string) => `Can the ball finish ${song}?`,
  (song: string) => `Every bounce plays ${song}`,
  (song: string) => `Satisfying ${song} bounce reel`,
];

export function generateCaptions(input: {
  styleId: string;
  styleTitle: string;
  songTitle: string;
  composer?: string;
  seed: number;
  platform?: SocialPlatform;
  locale?: 'en-GB' | 'en-US';
}): CaptionBundle {
  const locale = input.locale ?? 'en-GB';
  const platformTag =
    input.platform === 'reels' ? '#reels' : input.platform === 'tiktok' ? '#tiktok' : '#shorts';
  const hook = HOOK_TEMPLATES[Math.abs(input.seed) % HOOK_TEMPLATES.length](input.songTitle);
  const styleTag = `#${input.styleId.replace(/[^a-z0-9]/gi, '').toLowerCase()}`;
  const credit = input.composer?.trim() ? ` (${input.composer.trim()})` : '';
  return {
    title: `${hook} | ${input.styleTitle} ${platformTag}`.slice(0, 100),
    hook,
    description: `${input.songTitle}${credit} played by ${input.styleTitle} (seed #${input.seed}). Made with Bounce Reel.`,
    hashtags: [platformTag, '#satisfying', '#bouncyball', '#music', styleTag],
    locale,
  };
}

export interface SubtitleCue {
  startSec: number;
  endSec: number;
  text: string;
}

function fmtSrtTime(sec: number): string {
  const ms = Math.max(0, Math.round(sec * 1000));
  const h = Math.floor(ms / 3_600_000);
  const m = Math.floor((ms % 3_600_000) / 60_000);
  const s = Math.floor((ms % 60_000) / 1000);
  const rem = ms % 1000;
  const pad = (n: number, len = 2) => String(n).padStart(len, '0');
  return `${pad(h)}:${pad(m)}:${pad(s)},${pad(rem, 3)}`;
}

export function buildSrtSidecar(cues: readonly SubtitleCue[]): string {
  return cues
    .map(
      (cue, idx) =>
        `${idx + 1}\n${fmtSrtTime(cue.startSec)} --> ${fmtSrtTime(cue.endSec)}\n${cue.text.trim()}\n`,
    )
    .join('\n');
}

export interface AbVariantSpec {
  variantId: string;
  label: string;
  seed: number;
  theme: string;
  speedMultiplier: number;
  ballColour: string;
  hookText: string;
}

export function generateAbVariants(input: {
  baseSeed: number;
  songTitle: string;
  baseTheme?: string;
}): AbVariantSpec[] {
  const baseTheme = input.baseTheme ?? 'dark';
  return [
    {
      variantId: 'A',
      label: 'Control',
      seed: input.baseSeed,
      theme: baseTheme,
      speedMultiplier: 1.0,
      ballColour: '#ffd166',
      hookText: `Every bounce plays ${input.songTitle}`,
    },
    {
      variantId: 'B',
      label: 'High-Contrast Sunset',
      seed: input.baseSeed + 1,
      theme: 'sunset',
      speedMultiplier: 1.12,
      ballColour: '#ffffff',
      hookText: `Wait for the ending — ${input.songTitle}`,
    },
    {
      variantId: 'C',
      label: 'Paper Crisp',
      seed: input.baseSeed + 2,
      theme: 'light',
      speedMultiplier: 1.05,
      ballColour: '#e4572e',
      hookText: `Can it finish ${input.songTitle}?`,
    },
  ];
}
