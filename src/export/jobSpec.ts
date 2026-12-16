/**
 * JSON export job-spec load / validate / merge for the headless CLI.
 * Schema: docs/export-job.schema.json
 */
import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import path from 'node:path';

export const SUPPORTED_VERSION = 1 as const;
export const THEME_IDS = ['dark', 'light', 'sunset', 'christmas'] as const;
/** Matches CLI / AutomationExportRequest: mp4 (H.264+AAC) or auto (browser best). */
export const FORMAT_IDS = ['mp4', 'auto'] as const;
export const DEFAULT_FORMAT = 'mp4' as const;

const OPTION_KEYS = [
  'style',
  'seed',
  'song',
  'midi',
  'notes',
  'title',
  'composer',
  'theme',
  'format',
  'shrink',
  'shrinking',
  'styleParams',
  'gravity',
  'speed',
  'bounciness',
  'circleSize',
  'ballColour',
  'trail',
  'trailLength',
  'flash',
  'volume',
] as const;

export interface ExportJobOptions {
  style?: string;
  seed?: number;
  song?: string;
  midi?: string;
  notes?: number[];
  title?: string;
  /** On-video composer for notes or MIDI (optional; overrides MIDI metadata). */
  composer?: string;
  theme?: string;
  format?: string;
  shrink?: boolean;
  shrinking?: boolean;
  styleParams?: Record<string, unknown>;
  gravity?: number;
  speed?: number;
  bounciness?: number;
  circleSize?: number;
  ballColour?: string;
  trail?: boolean;
  trailLength?: number;
  flash?: boolean;
  volume?: number;
}

export interface ExportJob extends ExportJobOptions {
  id: string;
  out: string;
}

export interface ExportJobSpec {
  version: number;
  defaults?: ExportJobOptions;
  jobs: ExportJob[];
}

export interface JobResultEntry {
  id: string;
  status: 'ok' | 'error';
  file: string;
  /** Path to the `<out>.json` upload-metadata sidecar when status is ok. */
  sidecar?: string | null;
  duration: number | null;
  elapsedMs?: number | null;
  mimeType?: string | null;
  /** Final container after encode/remux (e.g. mp4). */
  format?: string | null;
  codecs?: { video: string; audio: string } | null;
  styleId?: string | null;
  seed?: number | null;
  songId?: string | null;
  error: string | null;
}

export interface CliExportOptions {
  out: string;
  style?: string;
  seed?: number;
  song?: string;
  midi?: string;
  notes?: number[];
  title?: string;
  composer?: string;
  theme?: string;
  /** mp4 (default) or auto — passed through to exportVideo / CLI remux. */
  format: 'mp4' | 'auto';
  shrink?: boolean;
  styleParams?: Record<string, unknown>;
  gravity?: number;
  speed?: number;
  bounciness?: number;
  circleSize?: number;
  ballColour?: string;
  trail?: boolean;
  trailLength?: number;
  flash?: boolean;
  volume?: number;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function pathLabel(base: string, key: string): string {
  return key ? `${base}.${key}` : base;
}

export function validateJobOptions(value: unknown, where = 'options'): string[] {
  const errors: string[] = [];
  if (!isPlainObject(value)) {
    errors.push(`${where} must be an object.`);
    return errors;
  }

  for (const key of Object.keys(value)) {
    if (!(OPTION_KEYS as readonly string[]).includes(key)) {
      errors.push(`${pathLabel(where, key)} is not a known option.`);
    }
  }

  const checkString = (key: string) => {
    if (value[key] === undefined) return;
    if (typeof value[key] !== 'string' || !(value[key] as string).trim()) {
      errors.push(`${pathLabel(where, key)} must be a non-empty string.`);
    }
  };

  const checkNumber = (key: string) => {
    if (value[key] === undefined) return;
    if (typeof value[key] !== 'number' || !Number.isFinite(value[key] as number)) {
      errors.push(`${pathLabel(where, key)} must be a finite number.`);
    }
  };

  const checkBool = (key: string) => {
    if (value[key] === undefined) return;
    if (typeof value[key] !== 'boolean') {
      errors.push(`${pathLabel(where, key)} must be a boolean.`);
    }
  };

  checkString('style');
  checkNumber('seed');
  checkString('song');
  checkString('midi');
  checkString('title');
  // composer may be an empty string to clear MIDI metadata on purpose
  if (value.composer !== undefined && typeof value.composer !== 'string') {
    errors.push(`${pathLabel(where, 'composer')} must be a string.`);
  }
  checkString('ballColour');
  checkNumber('gravity');
  checkNumber('speed');
  checkNumber('bounciness');
  checkNumber('circleSize');
  checkNumber('trailLength');
  checkBool('shrink');
  checkBool('shrinking');
  checkBool('trail');
  checkBool('flash');

  if (value.theme !== undefined) {
    if (typeof value.theme !== 'string' || !(THEME_IDS as readonly string[]).includes(value.theme)) {
      errors.push(
        `${pathLabel(where, 'theme')} must be one of ${THEME_IDS.join(', ')} (got ${JSON.stringify(value.theme)}).`,
      );
    }
  }

  if (value.format !== undefined) {
    if (typeof value.format !== 'string' || !(FORMAT_IDS as readonly string[]).includes(value.format)) {
      errors.push(
        `${pathLabel(where, 'format')} must be one of ${FORMAT_IDS.join(', ')} (got ${JSON.stringify(value.format)}).`,
      );
    }
  }

  if (value.volume !== undefined) {
    if (
      typeof value.volume !== 'number' ||
      !Number.isFinite(value.volume) ||
      value.volume < 0 ||
      value.volume > 1
    ) {
      errors.push(`${pathLabel(where, 'volume')} must be a number between 0 and 1.`);
    }
  }

  if (value.notes !== undefined) {
    if (!Array.isArray(value.notes) || value.notes.length === 0) {
      errors.push(`${pathLabel(where, 'notes')} must be a non-empty array of MIDI numbers.`);
    } else {
      for (let i = 0; i < value.notes.length; i++) {
        const n = value.notes[i];
        if (typeof n !== 'number' || !Number.isFinite(n)) {
          errors.push(`${pathLabel(where, `notes[${i}]`)} must be a finite number.`);
        }
      }
    }
  }

  if (value.styleParams !== undefined) {
    if (!isPlainObject(value.styleParams)) {
      errors.push(`${pathLabel(where, 'styleParams')} must be a JSON object.`);
    }
  }

  const sources = [value.song, value.midi, value.notes].filter((v) => v !== undefined);
  if (sources.length > 1) {
    errors.push(`${where}: use only one of song, midi, or notes.`);
  }

  const notes = value.notes;
  const title = typeof value.title === 'string' ? value.title.trim() : value.title;
  if (notes !== undefined && (title === undefined || title === '')) {
    errors.push(`${where}: title is required when notes is set.`);
  }

  if (value.shrink !== undefined && value.shrinking !== undefined && value.shrink !== value.shrinking) {
    errors.push(`${where}: shrink and shrinking disagree (${value.shrink} vs ${value.shrinking}).`);
  }

  return errors;
}

export function validateExportJobSpec(
  raw: unknown,
): { ok: true; spec: ExportJobSpec } | { ok: false; errors: string[] } {
  const errors: string[] = [];

  if (!isPlainObject(raw)) {
    return { ok: false, errors: ['Job spec must be a JSON object.'] };
  }

  for (const key of Object.keys(raw)) {
    if (key !== 'version' && key !== 'defaults' && key !== 'jobs') {
      errors.push(`Unknown top-level field: ${key}.`);
    }
  }

  if (raw.version !== SUPPORTED_VERSION) {
    errors.push(`version must be ${SUPPORTED_VERSION} (got ${JSON.stringify(raw.version)}).`);
  }

  if (raw.defaults !== undefined) {
    errors.push(...validateJobOptions(raw.defaults, 'defaults'));
  }

  if (!Array.isArray(raw.jobs)) {
    errors.push('jobs must be a non-empty array.');
  } else if (raw.jobs.length === 0) {
    errors.push('jobs must contain at least one job.');
  } else {
    const seenIds = new Set<string>();
    for (let i = 0; i < raw.jobs.length; i++) {
      const job = raw.jobs[i];
      const where = `jobs[${i}]`;
      if (!isPlainObject(job)) {
        errors.push(`${where} must be an object.`);
        continue;
      }

      if (typeof job.id !== 'string' || !job.id.trim()) {
        errors.push(`${where}.id must be a non-empty string.`);
      } else if (seenIds.has(job.id)) {
        errors.push(`${where}.id "${job.id}" is duplicated.`);
      } else {
        seenIds.add(job.id);
      }

      if (typeof job.out !== 'string' || !job.out.trim()) {
        errors.push(`${where}.out must be a non-empty string.`);
      }

      const { id: _id, out: _out, ...options } = job;
      errors.push(...validateJobOptions(options, where));
    }
  }

  if (errors.length) return { ok: false, errors };
  return { ok: true, spec: raw as unknown as ExportJobSpec };
}

/** Merge defaults into a job. Job fields win. shrink/shrinking normalize to shrink. */
export function mergeJobWithDefaults(
  defaults: ExportJobOptions = {},
  job: ExportJob,
): ExportJob {
  const merged: ExportJob = { ...defaults, ...job };

  if (merged.shrinking !== undefined && merged.shrink === undefined) {
    merged.shrink = merged.shrinking;
  }
  delete merged.shrinking;

  if (merged.format === undefined) {
    merged.format = DEFAULT_FORMAT;
  }

  const jobRecord = job as unknown as Record<string, unknown>;
  const jobSources = (['song', 'midi', 'notes'] as const).filter((k) => jobRecord[k] !== undefined);
  if (jobSources.length === 1) {
    for (const k of ['song', 'midi', 'notes'] as const) {
      if (k !== jobSources[0]) delete merged[k];
    }
    // Keep explicit job title/composer; drop defaults so song/MIDI metadata can win
    // unless the job set its own caption overrides.
    if (jobSources[0] !== 'notes' && job.title === undefined && defaults.title !== undefined) {
      delete merged.title;
    }
    if (
      jobSources[0] !== 'notes' &&
      job.composer === undefined &&
      defaults.composer !== undefined
    ) {
      delete merged.composer;
    }
  }

  return merged;
}

/** Resolve relative midi/out paths against the job file directory. */
export function resolveJobPaths(job: ExportJob, baseDir: string): ExportJob {
  const next: ExportJob = { ...job };
  if (typeof next.midi === 'string') {
    next.midi = path.isAbsolute(next.midi) ? next.midi : path.resolve(baseDir, next.midi);
  }
  if (typeof next.out === 'string') {
    let out = path.isAbsolute(next.out) ? next.out : path.resolve(baseDir, next.out);
    const ext = path.extname(out);
    // format "auto" is not a file extension; prefer .mp4 when out has no extension.
    if (!ext) {
      const containerExt = next.format === 'auto' || !next.format ? 'mp4' : next.format;
      out = `${out}.${containerExt}`;
    }
    next.out = out;
  }
  return next;
}

/** Convert a resolved merged job into the CLI shape used by the exporter. */
export function jobToCliOptions(job: ExportJob): CliExportOptions {
  const format = job.format === 'auto' ? 'auto' : DEFAULT_FORMAT;
  const cli: CliExportOptions = {
    out: job.out,
    format,
  };
  if (job.style !== undefined) cli.style = job.style;
  if (job.seed !== undefined) cli.seed = job.seed;
  if (job.song !== undefined) cli.song = job.song;
  if (job.midi !== undefined) cli.midi = job.midi;
  if (job.notes !== undefined) cli.notes = job.notes;
  if (job.title !== undefined) cli.title = job.title;
  if (job.composer !== undefined) cli.composer = job.composer;
  if (job.theme !== undefined) cli.theme = job.theme;
  if (job.shrink !== undefined) cli.shrink = job.shrink;
  if (job.styleParams !== undefined) cli.styleParams = job.styleParams;
  if (job.gravity !== undefined) cli.gravity = job.gravity;
  if (job.speed !== undefined) cli.speed = job.speed;
  if (job.bounciness !== undefined) cli.bounciness = job.bounciness;
  if (job.circleSize !== undefined) cli.circleSize = job.circleSize;
  if (job.ballColour !== undefined) cli.ballColour = job.ballColour;
  if (job.trail !== undefined) cli.trail = job.trail;
  if (job.trailLength !== undefined) cli.trailLength = job.trailLength;
  if (job.flash !== undefined) cli.flash = job.flash;
  if (job.volume !== undefined) cli.volume = job.volume;
  return cli;
}

export async function loadExportJobSpec(jobsPath: string): Promise<{
  baseDir: string;
  jobs: ExportJob[];
  defaults: ExportJobOptions;
  raw: ExportJobSpec;
}> {
  let text: string;
  try {
    text = await readFile(jobsPath, 'utf8');
  } catch (err) {
    throw new Error(`Could not read jobs file ${jobsPath}: ${err instanceof Error ? err.message : String(err)}`);
  }

  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch (err) {
    throw new Error(`Jobs file is not valid JSON (${jobsPath}): ${err instanceof Error ? err.message : String(err)}`);
  }

  const validated = validateExportJobSpec(raw);
  if (!validated.ok) {
    throw new Error(`Invalid export job spec (${jobsPath}):\n- ${validated.errors.join('\n- ')}`);
  }

  const baseDir = path.dirname(jobsPath);
  const defaults = validated.spec.defaults ?? {};
  const jobs = validated.spec.jobs.map((job) => {
    const merged = mergeJobWithDefaults(defaults, job);
    const resolved = resolveJobPaths(merged, baseDir);
    if (resolved.midi && !existsSync(resolved.midi)) {
      throw new Error(`Job "${resolved.id}": MIDI file not found: ${resolved.midi}`);
    }
    return resolved;
  });

  for (const job of jobs) {
    const { id, out, format: _format, ...options } = job;
    const optionErrors = validateJobOptions(options, `job "${id}"`);
    if (typeof out !== 'string' || !out.trim()) {
      optionErrors.push(`job "${id}": out is required.`);
    }
    if (optionErrors.length) {
      throw new Error(`Invalid export job after merging defaults:\n- ${optionErrors.join('\n- ')}`);
    }
  }

  return { baseDir, jobs, defaults, raw: validated.spec };
}

/** Run async work with a concurrency limit. Failures do not abort siblings. */
export async function mapPool<T, R>(
  items: T[],
  concurrency: number,
  worker: (item: T, index: number) => Promise<R>,
): Promise<Array<{ ok: true; value: R } | { ok: false; error: Error }>> {
  const limit = Math.max(1, Math.floor(concurrency) || 1);
  const results: Array<{ ok: true; value: R } | { ok: false; error: Error }> = new Array(items.length);
  let next = 0;

  async function runOne() {
    while (next < items.length) {
      const index = next;
      next += 1;
      try {
        const value = await worker(items[index], index);
        results[index] = { ok: true, value };
      } catch (err) {
        results[index] = {
          ok: false,
          error: err instanceof Error ? err : new Error(String(err)),
        };
      }
    }
  }

  const runners = Array.from({ length: Math.min(limit, items.length) }, () => runOne());
  await Promise.all(runners);
  return results;
}

export function buildResultsSummary(entries: JobResultEntry[]) {
  const succeeded = entries.filter((e) => e.status === 'ok').length;
  const failed = entries.length - succeeded;
  return {
    version: SUPPORTED_VERSION,
    generatedAt: new Date().toISOString(),
    total: entries.length,
    succeeded,
    failed,
    jobs: entries,
  };
}
