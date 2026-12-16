/**
 * Pure helpers that turn an export into YouTube Shorts–ready upload copy
 * and a stable metadata block for agents / CLI sidecars.
 */
import type { SongLicence } from '../notes';

export const SUGGESTED_TITLE_MAX_CHARS = 100;

export interface UploadSongInfo {
  id: string;
  title: string;
  composer: string;
  licence: SongLicence;
  safeToPost: boolean;
}

export interface UploadStyleInfo {
  id: string;
  title: string;
}

export interface SuggestedUploadCopy {
  title: string;
  description: string;
  hashtags: string[];
}

export interface UploadMetadata {
  song: UploadSongInfo;
  style: UploadStyleInfo;
  seed: number;
  duration: number;
  codecs: { video: string; audio: string };
  suggested: SuggestedUploadCopy;
}

export interface BuildSuggestedCopyInput {
  songTitle: string;
  styleTitle: string;
  composer?: string;
  licence?: SongLicence;
  safeToPost?: boolean;
}

export interface BuildUploadMetadataInput {
  song: UploadSongInfo;
  style: UploadStyleInfo;
  seed: number;
  duration: number;
  videoCodec: string;
  audioCodec: string;
}

/** Words / phrases that would spoil how a scene plays out — keep titles teaser-only. */
const SPOILER_PATTERNS: RegExp[] = [
  /\bspoiler\b/i,
  /\bending\b/i,
  /\bfinale\b/i,
  /\breveal\b/i,
  /\bwatch (until|till) the end\b/i,
  /\bthey (all )?merge\b/i,
  /\bdestroys?\b/i,
  /\bescapes?\b/i,
  /\bwinner\b/i,
  /\bsecret ending\b/i,
];

const BASE_HASHTAGS = ['#shorts', '#satisfying', '#bouncyball', '#music'] as const;

function clampTitle(title: string, max = SUGGESTED_TITLE_MAX_CHARS): string {
  const trimmed = title.replace(/\s+/g, ' ').trim();
  if (trimmed.length <= max) return trimmed;
  // Prefer cutting before a dangling word; leave room for "…".
  const cut = trimmed.slice(0, max - 1);
  const atSpace = cut.lastIndexOf(' ');
  const base = atSpace >= Math.floor(max * 0.6) ? cut.slice(0, atSpace) : cut;
  return `${base.trimEnd()}…`;
}

function containsSpoiler(text: string): boolean {
  return SPOILER_PATTERNS.some((re) => re.test(text));
}

/**
 * Build a catchy, Shorts-friendly title under 100 characters with no spoilers
 * about how the bounce scene resolves.
 */
export function buildSuggestedTitle(songTitle: string, styleTitle: string): string {
  const song = songTitle.trim() || 'Melody';
  const style = styleTitle.trim() || 'Bounce';

  const candidates = [
    `${song} played by bouncing balls (${style}) #shorts`,
    `${song} × bouncing balls — ${style} #shorts`,
    `Bouncing balls play ${song} (${style}) #shorts`,
    `${song} on bouncing balls #shorts`,
    `${song} #shorts`,
  ];

  for (const candidate of candidates) {
    const title = clampTitle(candidate);
    if (title.length <= SUGGESTED_TITLE_MAX_CHARS && !containsSpoiler(title)) {
      return title;
    }
  }

  // Absolute fallback: clamp the shortest template and strip anything spoiler-ish.
  return clampTitle(`${song} #shorts`);
}

/**
 * Pure suggestion builder: title, description, and hashtags for YouTube Shorts.
 * Deterministic for a given input — safe to unit-test.
 */
export function buildSuggestedCopy(input: BuildSuggestedCopyInput): SuggestedUploadCopy {
  const songTitle = input.songTitle.trim() || 'Untitled melody';
  const styleTitle = input.styleTitle.trim() || 'Bounce';
  const composer = (input.composer ?? '').trim();
  const safeToPost = input.safeToPost !== false;
  const licence = input.licence ?? 'original';

  const title = buildSuggestedTitle(songTitle, styleTitle);

  const credit = composer
    ? `${songTitle} (${composer})`
    : songTitle;

  const lines = [
    `${credit} played as a bouncing-ball melody reel in the ${styleTitle} style.`,
    'Every wall impact plays the next note — satisfying physics meets a classic tune.',
    '',
    `Style: ${styleTitle}`,
    `Licence: ${licence}`,
  ];

  if (!safeToPost) {
    lines.push(
      '',
      'Personal use only — this track is not marked safe to post publicly.',
    );
  }

  lines.push('', BASE_HASHTAGS.join(' '));

  const description = lines.join('\n');
  if (containsSpoiler(description)) {
    // Rebuild a minimal, teaser-only description if somehow a song/style name tripped a rule.
    return {
      title,
      description: [
        `${credit} — bouncing-ball melody reel.`,
        `Style: ${styleTitle}`,
        `Licence: ${licence}`,
        '',
        BASE_HASHTAGS.join(' '),
      ].join('\n'),
      hashtags: [...BASE_HASHTAGS],
    };
  }

  return {
    title,
    description,
    hashtags: [...BASE_HASHTAGS],
  };
}

/** Assemble the full upload metadata block for an export result / CLI sidecar. */
export function buildUploadMetadata(input: BuildUploadMetadataInput): UploadMetadata {
  return {
    song: { ...input.song },
    style: { ...input.style },
    seed: input.seed,
    duration: input.duration,
    codecs: {
      video: input.videoCodec,
      audio: input.audioCodec,
    },
    suggested: buildSuggestedCopy({
      songTitle: input.song.title,
      styleTitle: input.style.title,
      composer: input.song.composer,
      licence: input.song.licence,
      safeToPost: input.song.safeToPost,
    }),
  };
}
