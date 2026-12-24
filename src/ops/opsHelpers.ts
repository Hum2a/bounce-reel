/**
 * Quality & ops helpers: feature flags, param schema versioning,
 * and song catalogue validation pipeline (PRJ-2482..PRJ-2516).
 */
import type { Song } from '../notes';

export const DEFAULT_FEATURE_FLAGS = {
  multitrackAudio: true,
  hookBanners: true,
  notePopups: true,
  photosensitivityGuard: true,
  allowCopyrightedInPublicAutomation: false,
  basicPitchWorker: false,
  soundFontSampler: false,
} as const;

export type FeatureFlagKey = keyof typeof DEFAULT_FEATURE_FLAGS;

export function isFeatureEnabled(
  flag: FeatureFlagKey,
  overrides: Partial<Record<FeatureFlagKey, boolean>> = {},
): boolean {
  if (flag === 'allowCopyrightedInPublicAutomation') return false;
  return overrides[flag] ?? DEFAULT_FEATURE_FLAGS[flag];
}

export const PARAM_SCHEMA_VERSION = 2;

export function migrateStyleParamsSchema(
  params: Record<string, unknown>,
  fromVersion = 1,
): { version: number; params: Record<string, unknown> } {
  const next = { ...params };
  if (fromVersion < 2 && next.growGap === undefined && typeof next.expandGap === 'boolean') {
    next.growGap = next.expandGap;
    delete next.expandGap;
  }
  return { version: PARAM_SCHEMA_VERSION, params: next };
}

export interface SongValidationIssue {
  songId: string;
  message: string;
}

export function validateSongCatalogue(songs: readonly Song[]): SongValidationIssue[] {
  const issues: SongValidationIssue[] = [];
  const seen = new Set<string>();
  for (const s of songs) {
    if (seen.has(s.id)) issues.push({ songId: s.id, message: 'Duplicate song id.' });
    seen.add(s.id);
    if (!s.title.trim()) issues.push({ songId: s.id, message: 'Missing title.' });
    if (s.notes.length === 0) issues.push({ songId: s.id, message: 'Song has zero notes.' });
    if (s.notes.some((n) => !Number.isFinite(n) || n < 0 || n > 127)) {
      issues.push({ songId: s.id, message: 'Contains out-of-range MIDI pitch.' });
    }
    if (s.licence === 'copyrighted' && s.safeToPost) {
      issues.push({ songId: s.id, message: 'Copyrighted song must have safeToPost=false.' });
    }
  }
  return issues;
}
