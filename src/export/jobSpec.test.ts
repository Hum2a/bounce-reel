import { mkdtemp, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  buildResultsSummary,
  jobToCliOptions,
  loadExportJobSpec,
  mapPool,
  mergeJobWithDefaults,
  resolveJobPaths,
  validateExportJobSpec,
  type JobResultEntry,
} from './jobSpec';

const EXAMPLE_SPEC = {
  version: 1,
  defaults: { theme: 'dark', format: 'mp4' },
  jobs: [
    {
      id: 'mon',
      style: 'plinko',
      seed: 42,
      song: 'ode-to-joy',
      out: 'out/mon.mp4',
    },
    {
      id: 'tue',
      style: 'merge',
      seed: 9,
      notes: [60, 64, 67],
      title: 'Probe',
      styleParams: { tierCount: 5 },
      out: 'out/tue.mp4',
    },
  ],
};

describe('validateExportJobSpec', () => {
  it('accepts the documented example shape', () => {
    const result = validateExportJobSpec(EXAMPLE_SPEC);
    expect(result.ok).toBe(true);
  });

  it('rejects the wrong version with a helpful error', () => {
    const result = validateExportJobSpec({ ...EXAMPLE_SPEC, version: 2 });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.errors.some((e: string) => e.includes('version must be 1'))).toBe(true);
    }
  });

  it('rejects duplicate job ids', () => {
    const result = validateExportJobSpec({
      version: 1,
      jobs: [
        { id: 'a', out: 'a.mp4', song: 'ode-to-joy' },
        { id: 'a', out: 'b.mp4', song: 'ode-to-joy' },
      ],
    });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.errors.some((e: string) => e.includes('duplicated'))).toBe(true);
    }
  });

  it('rejects song + midi together', () => {
    const result = validateExportJobSpec({
      version: 1,
      jobs: [{ id: 'x', out: 'x.mp4', song: 'ode-to-joy', midi: 'a.mid' }],
    });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.errors.some((e: string) => e.includes('only one of song, midi, or notes'))).toBe(
        true,
      );
    }
  });

  it('requires title with notes', () => {
    const result = validateExportJobSpec({
      version: 1,
      jobs: [{ id: 'x', out: 'x.mp4', notes: [60, 64] }],
    });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.errors.some((e: string) => e.includes('title is required'))).toBe(true);
    }
  });

  it('rejects unknown theme ids', () => {
    const result = validateExportJobSpec({
      version: 1,
      jobs: [{ id: 'x', out: 'x.mp4', theme: 'neon' }],
    });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.errors.some((e: string) => e.includes('theme'))).toBe(true);
    }
  });
});

describe('mergeJobWithDefaults + resolveJobPaths + jobToCliOptions', () => {
  it('merges defaults with job overrides and keeps seed for determinism', () => {
    const merged = mergeJobWithDefaults(
      { theme: 'dark', format: 'mp4', seed: 1, style: 'classic' },
      { id: 'mon', style: 'plinko', seed: 42, song: 'ode-to-joy', out: 'out/mon' },
    );
    expect(merged.theme).toBe('dark');
    expect(merged.style).toBe('plinko');
    expect(merged.seed).toBe(42);
    expect(merged.format).toBe('mp4');

    const resolved = resolveJobPaths(merged, '/jobs');
    expect(resolved.out).toBe(path.resolve('/jobs/out/mon.mp4'));

    const cli = jobToCliOptions(resolved);
    expect(cli.seed).toBe(42);
    expect(cli.style).toBe('plinko');
    expect(cli.song).toBe('ode-to-joy');
    expect(cli.theme).toBe('dark');
    expect(cli.format).toBe('mp4');
  });

  it('defaults format to mp4 when omitted', () => {
    const merged = mergeJobWithDefaults({}, { id: 'a', out: 'a.mp4', style: 'classic' });
    expect(merged.format).toBe('mp4');
    expect(jobToCliOptions(merged).format).toBe('mp4');
  });

  it('honours per-job format=auto over defaults', () => {
    const merged = mergeJobWithDefaults(
      { format: 'mp4' },
      { id: 'a', out: 'out/a', format: 'auto', song: 'ode-to-joy' },
    );
    expect(merged.format).toBe('auto');
    const resolved = resolveJobPaths(merged, '/jobs');
    expect(resolved.out).toBe(path.resolve('/jobs/out/a.mp4'));
    expect(jobToCliOptions(resolved).format).toBe('auto');
  });

  it('rejects unknown format ids', () => {
    const result = validateExportJobSpec({
      version: 1,
      jobs: [{ id: 'x', out: 'x.mp4', format: 'webm' }],
    });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.errors.some((e: string) => e.includes('format'))).toBe(true);
    }
  });

  it('normalizes shrinking to shrink', () => {
    const merged = mergeJobWithDefaults({ shrinking: true }, { id: 'a', out: 'a.mp4' });
    expect(merged.shrink).toBe(true);
    expect(merged.shrinking).toBeUndefined();
  });

  it('lets a job song override a default midi without leaving both', () => {
    const merged = mergeJobWithDefaults(
      { midi: 'defaults/canon.mid', theme: 'sunset' },
      { id: 'a', out: 'a.mp4', song: 'ode-to-joy' },
    );
    expect(merged.song).toBe('ode-to-joy');
    expect(merged.midi).toBeUndefined();
    expect(merged.theme).toBe('sunset');
  });

  it('passes midi path with optional title/composer overrides to the CLI shape', () => {
    const merged = mergeJobWithDefaults(
      { theme: 'dark' },
      {
        id: 'midi-job',
        out: 'out/m.mp4',
        midi: 'tunes/riff.mid',
        title: 'Custom Title',
        composer: 'Custom Composer',
        style: 'classic',
        seed: 3,
      },
    );
    const resolved = resolveJobPaths(merged, '/jobs');
    expect(resolved.midi).toBe(path.resolve('/jobs/tunes/riff.mid'));
    const cli = jobToCliOptions(resolved);
    expect(cli.midi).toBe(resolved.midi);
    expect(cli.title).toBe('Custom Title');
    expect(cli.composer).toBe('Custom Composer');
    expect(cli.style).toBe('classic');
    expect(cli.seed).toBe(3);
  });

  it('accepts empty composer to clear MIDI metadata', () => {
    const result = validateExportJobSpec({
      version: 1,
      jobs: [
        {
          id: 'x',
          out: 'x.mp4',
          midi: 'a.mid',
          title: 'Named',
          composer: '',
        },
      ],
    });
    expect(result.ok).toBe(true);
  });
});

describe('loadExportJobSpec', () => {
  it('loads, validates, and resolves paths relative to the jobs file', async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), 'bounce-jobs-'));
    const jobsPath = path.join(dir, 'jobs.json');
    await writeFile(
      jobsPath,
      JSON.stringify({
        version: 1,
        defaults: { theme: 'dark', format: 'mp4' },
        jobs: [
          {
            id: 'mon',
            style: 'plinko',
            seed: 42,
            song: 'ode-to-joy',
            out: 'out/mon.mp4',
          },
        ],
      }),
    );

    const loaded = await loadExportJobSpec(jobsPath);
    expect(loaded.jobs).toHaveLength(1);
    expect(loaded.jobs[0].id).toBe('mon');
    expect(loaded.jobs[0].seed).toBe(42);
    expect(loaded.jobs[0].out).toBe(path.join(dir, 'out', 'mon.mp4'));
  });

  it('surfaces schema errors from an on-disk file', async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), 'bounce-jobs-'));
    const jobsPath = path.join(dir, 'bad.json');
    await writeFile(jobsPath, JSON.stringify({ version: 1, jobs: [] }));
    await expect(loadExportJobSpec(jobsPath)).rejects.toThrow(/at least one job/i);
  });
});

describe('mapPool + buildResultsSummary', () => {
  it('continues after a failure and reports a non-zero failed count', async () => {
    const outcomes = await mapPool([1, 2, 3], 2, async (n: number) => {
      if (n === 2) throw new Error('boom');
      return n * 10;
    });

    expect(outcomes[0]).toEqual({ ok: true, value: 10 });
    expect(outcomes[1].ok).toBe(false);
    if (!outcomes[1].ok) expect(outcomes[1].error.message).toBe('boom');
    expect(outcomes[2]).toEqual({ ok: true, value: 30 });

    const entries: JobResultEntry[] = outcomes.map((o, i: number) =>
      o.ok
        ? { id: String(i), status: 'ok', file: `f${i}`, duration: 1, error: null }
        : {
            id: String(i),
            status: 'error',
            file: `f${i}`,
            duration: null,
            error: o.error.message,
          },
    );
    const summary = buildResultsSummary(entries);
    expect(summary.total).toBe(3);
    expect(summary.succeeded).toBe(2);
    expect(summary.failed).toBe(1);
    expect(summary.jobs).toHaveLength(3);
  });

  it('honours concurrency without dropping work', async () => {
    let active = 0;
    let maxActive = 0;
    const started = Date.now();
    await mapPool([1, 2, 3, 4], 2, async () => {
      active += 1;
      maxActive = Math.max(maxActive, active);
      await new Promise((r) => setTimeout(r, 40));
      active -= 1;
      return true;
    });
    expect(maxActive).toBeLessThanOrEqual(2);
    expect(Date.now() - started).toBeGreaterThanOrEqual(70);
  });
});

describe('deterministic seed wiring', () => {
  it('preserves the same seed through merge → cli for repeatable exports', () => {
    const a = jobToCliOptions(
      resolveJobPaths(
        mergeJobWithDefaults(
          { theme: 'dark' },
          { id: 'r', seed: 99, style: 'grow', song: 'cancan', out: 'a.mp4' },
        ),
        '/tmp',
      ),
    );
    const b = jobToCliOptions(
      resolveJobPaths(
        mergeJobWithDefaults(
          { theme: 'dark' },
          { id: 'r', seed: 99, style: 'grow', song: 'cancan', out: 'a.mp4' },
        ),
        '/tmp',
      ),
    );
    expect(a).toEqual(b);
    expect(a.seed).toBe(99);
    expect(a.format).toBe('mp4');
  });
});
