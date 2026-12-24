/**
 * Job spec v2 schema, v1->v2 migration, resumable batch manifest,
 * and deterministic render hash digest (PRJ-2389, PRJ-2390, PRJ-2403, PRJ-2431).
 */
import type { SocialPlatform } from './captions';

export interface ExportJobV2 {
  id: string;
  style: string;
  seed: number;
  song?: string;
  midi?: string;
  notes?: number[];
  title?: string;
  composer?: string;
  theme?: string;
  platform?: SocialPlatform;
  format?: 'mp4' | 'auto';
  styleParams?: Record<string, unknown>;
  publicPost?: boolean;
  out: string;
}

export interface BatchSpecV2 {
  version: 2;
  defaults?: Partial<Omit<ExportJobV2, 'id' | 'out'>>;
  jobs: ExportJobV2[];
}

export function migrateJobSpecToV2(input: {
  version?: number;
  defaults?: Record<string, unknown>;
  jobs: Array<Record<string, unknown>>;
}): BatchSpecV2 {
  const jobs: ExportJobV2[] = input.jobs.map((raw, idx) => ({
    id: String(raw.id ?? `job-${idx + 1}`),
    style: String(raw.style ?? 'classic'),
    seed: Number.isFinite(Number(raw.seed)) ? Number(raw.seed) : idx + 1,
    song: typeof raw.song === 'string' ? raw.song : undefined,
    midi: typeof raw.midi === 'string' ? raw.midi : undefined,
    notes: Array.isArray(raw.notes) ? raw.notes.map(Number) : undefined,
    title: typeof raw.title === 'string' ? raw.title : undefined,
    composer: typeof raw.composer === 'string' ? raw.composer : undefined,
    theme: typeof raw.theme === 'string' ? raw.theme : undefined,
    platform: typeof raw.platform === 'string' ? (raw.platform as SocialPlatform) : 'shorts',
    format: raw.format === 'auto' ? 'auto' : 'mp4',
    styleParams:
      raw.styleParams && typeof raw.styleParams === 'object' && !Array.isArray(raw.styleParams)
        ? (raw.styleParams as Record<string, unknown>)
        : undefined,
    publicPost: typeof raw.publicPost === 'boolean' ? raw.publicPost : true,
    out: String(raw.out ?? `out/job-${idx + 1}.mp4`),
  }));
  return {
    version: 2,
    defaults: (input.defaults ?? {}) as BatchSpecV2['defaults'],
    jobs,
  };
}

/** Deterministic FNV-1a 32-bit hex digest of a render job spec (works in browser & Node). */
export function computeRenderHash(job: ExportJobV2): string {
  const canonical = JSON.stringify({
    style: job.style,
    seed: job.seed,
    song: job.song ?? null,
    notes: job.notes ?? null,
    title: job.title ?? null,
    theme: job.theme ?? 'dark',
    platform: job.platform ?? 'shorts',
    format: job.format ?? 'mp4',
    styleParams: job.styleParams ?? {},
  });
  let h = 0x811c9dc5;
  for (let i = 0; i < canonical.length; i++) {
    h ^= canonical.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return `br-${(h >>> 0).toString(16).padStart(8, '0')}`;
}

export interface BatchCheckpoint {
  completedIds: string[];
  failedIds: string[];
}

export function getPendingJobs(spec: BatchSpecV2, checkpoint: BatchCheckpoint): ExportJobV2[] {
  const done = new Set(checkpoint.completedIds);
  return spec.jobs.filter((j) => !done.has(j.id));
}
