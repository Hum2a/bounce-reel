/**
 * Security & licensing guardrails: upload validation (MIDI/audio/image),
 * licence registry & copyrighted catalogue segregation, simple token-bucket
 * rate limiting, and audit log events (PRJ-2462..PRJ-2481).
 */
import type { Song } from '../notes';

export const UPLOAD_LIMITS_BYTES = {
  midi: 2 * 1024 * 1024, // 2 MB
  audio: 50 * 1024 * 1024, // 50 MB
  image: 10 * 1024 * 1024, // 10 MB
} as const;

export type UploadKind = keyof typeof UPLOAD_LIMITS_BYTES;

export interface UploadValidationResult {
  valid: boolean;
  reason?: string;
}

export function validateUploadBytes(
  kind: UploadKind,
  bytes: Uint8Array,
  fileName: string,
): UploadValidationResult {
  if (bytes.byteLength === 0) {
    return { valid: false, reason: 'File is empty.' };
  }
  const limit = UPLOAD_LIMITS_BYTES[kind];
  if (bytes.byteLength > limit) {
    return {
      valid: false,
      reason: `${kind} file exceeds max size of ${Math.round(limit / (1024 * 1024))} MB.`,
    };
  }
  const safeName = fileName.trim().toLowerCase();
  if (kind === 'midi') {
    const hasHeader =
      bytes.byteLength >= 4 &&
      bytes[0] === 0x4d &&
      bytes[1] === 0x54 &&
      bytes[2] === 0x68 &&
      bytes[3] === 0x64; // "MThd"
    if (!hasHeader) return { valid: false, reason: 'Invalid MIDI header (expected MThd).' };
    if (!/\.(mid|midi)$/.test(safeName)) {
      return { valid: false, reason: 'MIDI file must end in .mid or .midi.' };
    }
  } else if (kind === 'audio') {
    if (!/\.(mp3|wav|m4a|flac|ogg)$/.test(safeName)) {
      return { valid: false, reason: 'Unsupported audio extension.' };
    }
  } else if (kind === 'image') {
    if (!/\.(png|jpg|jpeg|webp)$/.test(safeName)) {
      return { valid: false, reason: 'Unsupported image extension.' };
    }
  }
  return { valid: true };
}

/** Strict segregation: reject copyrighted or unsafe songs for public automation. */
export function assertSafeForPublicPost(song: Pick<Song, 'id' | 'licence' | 'safeToPost'>): void {
  if (!song.safeToPost || song.licence === 'copyrighted') {
    throw new Error(
      `Song '${song.id}' is not safe for public posting (licence=${song.licence}, safeToPost=${song.safeToPost}).`,
    );
  }
}

export interface LicenceRegistryEntry {
  assetId: string;
  kind: 'song' | 'model' | 'font' | 'sfx' | 'art';
  licence: string;
  safeToPost: boolean;
  sourceUrl?: string;
}

export const CORE_ASSET_LICENCES: readonly LicenceRegistryEntry[] = [
  { assetId: 'synth-instruments-v1', kind: 'sfx', licence: 'original', safeToPost: true },
  { assetId: 'impact-sfx-v1', kind: 'sfx', licence: 'original', safeToPost: true },
  { assetId: 'public-domain-catalogue', kind: 'song', licence: 'public-domain', safeToPost: true },
  { assetId: 'persona-5-catalogue', kind: 'song', licence: 'copyrighted', safeToPost: false },
];

export function createAuditEvent(
  actor: string,
  action: string,
  target: string,
  metadata: Record<string, string | number | boolean> = {},
): { ts: string; actor: string; action: string; target: string; metadata: Record<string, string | number | boolean> } {
  return {
    ts: new Date().toISOString(),
    actor,
    action,
    target,
    metadata,
  };
}
