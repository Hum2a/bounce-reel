#!/usr/bin/env node
/**
 * Headless video export for agents.
 *
 * Starts a local preview server (or uses --url), drives Chromium via Playwright,
 * calls window.__bounceReel.exportVideo(...), and writes the bytes to --out.
 *
 *   npm run export -- --style plinko --seed 42 --song ode-to-joy --out out/plinko.mp4
 *   npm run export -- --style grow --seed 7 --midi melody.mid --title "Riff" --composer "Ada" --out out/grow.mp4
 *   npm run export -- --style classic --notes '[60,64,67]' --title Probe --out probe.mp4 --json
 *   npm run export -- --jobs jobs.json [--concurrency 1]
 */
import { chromium } from 'playwright';
import { spawn } from 'node:child_process';
import { createServer } from 'node:net';
import { existsSync } from 'node:fs';
import { mkdir, readFile, rename, unlink, writeFile, access } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  buildResultsSummary,
  jobToCliOptions,
  loadExportJobSpec,
  mapPool,
} from './export-job-spec.mjs';
import { applyMidiDisplayOverrides, parseMidiFile } from './midi.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, '..');

const USAGE = `Usage:
  npm run export -- --out <file> [options]
  npm run export -- --jobs <file> [--concurrency <n>] [options]

Single export — required:
  --out <path>              Output video path (prefer .mp4)

Batch export:
  --jobs <file>             JSON job spec (see docs/export-job.schema.json)
  --concurrency <n>         Parallel jobs (default 1). One failing job does not abort the rest.
  --results <path>          Where to write results.json (default: next to the jobs file)

Song source (pick one, or omit to use the app default):
  --song <id>               Built-in / Persona song id (e.g. ode-to-joy)
  --midi <file>             Local .mid file (parsed in Node; same flattening as UI upload)
  --notes <json>            JSON array of MIDI note numbers
  --title <text>            Title for --notes (required) or override for --midi
  --composer <text>         Composer line for --notes or --midi (optional)

Export options:
  --style <id>              Style id (e.g. plinko, grow, classic)
  --seed <number>           Random seed
  --theme <id>              dark | light | sunset | christmas
  --format <mp4|auto>       Container preference (default: mp4 = H.264+AAC)
  --shrink                  Enable shrinking circle
  --style-params <json>     JSON object of per-style params
  --gravity <n> --speed <n> --bounciness <n> --circle-size <n>
  --ball-colour <css> --trail / --no-trail --trail-length <n>
  --flash / --no-flash --volume <0..1>

Server:
  --url <url>               Use an already-running site (skip local preview)
  --json                    Print result metadata JSON to stdout (single export, or batch summary)

Examples:
  npm run export -- --style plinko --seed 42 --song ode-to-joy --out out/plinko.mp4
  npm run export -- --style grow --seed 7 --midi melody.mid --theme sunset --out out/grow.mp4 --json
  npm run export -- --jobs jobs.json --concurrency 2
`;

function fail(message, code = 1) {
  process.stderr.write(`${message}\n`);
  process.exit(code);
}

function takeValue(argv, i, flag) {
  const next = argv[i + 1];
  if (next === undefined || next.startsWith('--')) {
    fail(`Missing value for ${flag}.\n\n${USAGE}`);
  }
  return next;
}

function parseBoolFlag(name, value) {
  if (value === undefined || value === 'true' || value === '1') return true;
  if (value === 'false' || value === '0') return false;
  fail(`Expected boolean for --${name}, got "${value}".`);
}

function parseArgs(argv) {
  const out = {
    out: null,
    jobs: null,
    results: null,
    concurrency: 1,
    url: null,
    json: false,
    style: undefined,
    seed: undefined,
    song: undefined,
    midi: undefined,
    notes: undefined,
    title: undefined,
    composer: undefined,
    theme: undefined,
    format: 'mp4',
    formatExplicit: false,
    shrink: undefined,
    styleParams: undefined,
    gravity: undefined,
    speed: undefined,
    bounciness: undefined,
    circleSize: undefined,
    ballColour: undefined,
    trail: undefined,
    trailLength: undefined,
    flash: undefined,
    volume: undefined,
  };

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    const eq = arg.indexOf('=');
    const flag = eq === -1 ? arg : arg.slice(0, eq);
    const inline = eq === -1 ? undefined : arg.slice(eq + 1);

    const read = () => {
      if (inline !== undefined) return inline;
      const value = takeValue(argv, i, flag);
      i += 1;
      return value;
    };

    switch (flag) {
      case '--help':
      case '-h':
        process.stdout.write(USAGE);
        process.exit(0);
        break;
      case '--out':
        out.out = path.resolve(read());
        break;
      case '--jobs':
        out.jobs = path.resolve(read());
        break;
      case '--results':
        out.results = path.resolve(read());
        break;
      case '--concurrency': {
        const raw = read();
        const n = Number(raw);
        if (!Number.isInteger(n) || n < 1) {
          fail(`--concurrency must be a positive integer (got "${raw}").`);
        }
        out.concurrency = n;
        break;
      }
      case '--url':
        out.url = read();
        break;
      case '--json':
        out.json = true;
        break;
      case '--style':
        out.style = read();
        break;
      case '--seed': {
        const raw = read();
        const n = Number(raw);
        if (!Number.isFinite(n)) fail(`--seed must be a number (got "${raw}").`);
        out.seed = n;
        break;
      }
      case '--song':
        out.song = read();
        break;
      case '--midi':
        out.midi = path.resolve(read());
        break;
      case '--notes': {
        const raw = read();
        try {
          out.notes = JSON.parse(raw);
        } catch (err) {
          fail(`--notes must be valid JSON (got "${raw}"): ${err.message}`);
        }
        if (!Array.isArray(out.notes) || out.notes.length === 0) {
          fail('--notes must be a non-empty JSON array of MIDI numbers.');
        }
        break;
      }
      case '--title':
        out.title = read();
        break;
      case '--composer':
        out.composer = read();
        break;
      case '--theme':
        out.theme = read();
        break;
      case '--format': {
        const raw = read().toLowerCase();
        if (raw !== 'mp4' && raw !== 'auto') {
          fail(`--format must be "mp4" or "auto" (got "${raw}").`);
        }
        out.format = raw;
        out.formatExplicit = true;
        break;
      }
      case '--shrink':
        out.shrink = parseBoolFlag('shrink', inline);
        break;
      case '--style-params': {
        const raw = read();
        try {
          out.styleParams = JSON.parse(raw);
        } catch (err) {
          fail(`--style-params must be valid JSON: ${err.message}`);
        }
        if (!out.styleParams || typeof out.styleParams !== 'object' || Array.isArray(out.styleParams)) {
          fail('--style-params must be a JSON object.');
        }
        break;
      }
      case '--gravity':
      case '--speed':
      case '--bounciness':
      case '--circle-size':
      case '--trail-length':
      case '--volume': {
        const key =
          flag === '--circle-size'
            ? 'circleSize'
            : flag === '--trail-length'
              ? 'trailLength'
              : flag.slice(2);
        const raw = read();
        const n = Number(raw);
        if (!Number.isFinite(n)) fail(`${flag} must be a number (got "${raw}").`);
        out[key] = n;
        break;
      }
      case '--ball-colour':
      case '--ball-color':
        out.ballColour = read();
        break;
      case '--trail':
        out.trail = parseBoolFlag('trail', inline);
        break;
      case '--no-trail':
        out.trail = false;
        break;
      case '--flash':
        out.flash = parseBoolFlag('flash', inline);
        break;
      case '--no-flash':
        out.flash = false;
        break;
      default:
        if (flag.startsWith('-')) {
          fail(`Unknown flag: ${flag}\n\n${USAGE}`);
        }
        fail(`Unexpected argument: ${arg}\n\n${USAGE}`);
    }
  }

  if (out.jobs) {
    if (out.out) fail('Use either --jobs or --out, not both.');
    if (!existsSync(out.jobs)) fail(`Jobs file not found: ${out.jobs}`);
    // Per-job options live in the JSON; ignore stray single-export song flags with a clear error
    // if the user mixed modes unintentionally.
    const singleOnly = [
      out.style,
      out.seed,
      out.song,
      out.midi,
      out.notes,
      out.title,
      out.composer,
      out.theme,
      out.shrink,
      out.styleParams,
      out.gravity,
      out.speed,
      out.bounciness,
      out.circleSize,
      out.ballColour,
      out.trail,
      out.trailLength,
      out.flash,
      out.volume,
    ].some((v) => v !== undefined);
    if (singleOnly || out.formatExplicit) {
      fail('With --jobs, put export options (including format) in the JSON file (defaults / per-job), not on the CLI.');
    }
    return out;
  }

  if (!out.out) fail(`--out or --jobs is required.\n\n${USAGE}`);

  const sources = [out.song, out.midi, out.notes].filter((v) => v !== undefined);
  if (sources.length > 1) {
    fail('Use only one of --song, --midi, or --notes.');
  }
  if (out.notes && !out.title?.trim()) {
    fail('--title is required when using --notes.');
  }
  if (out.midi) {
    if (!existsSync(out.midi)) fail(`MIDI file not found: ${out.midi}`);
  }

  return out;
}

function findFreePort() {
  return new Promise((resolve, reject) => {
    const server = createServer();
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      const port = typeof addr === 'object' && addr ? addr.port : 0;
      server.close((err) => (err ? reject(err) : resolve(port)));
    });
    server.on('error', reject);
  });
}

function run(cmd, args, opts = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(cmd, args, {
      cwd: root,
      stdio: opts.stdio ?? 'inherit',
      env: { ...process.env, ...opts.env },
      shell: process.platform === 'win32',
    });
    child.on('error', reject);
    child.on('close', (code) => {
      if (code === 0) resolve();
      else reject(new Error(`${cmd} ${args.join(' ')} exited with code ${code}`));
    });
  });
}

async function ensureBuild() {
  const indexHtml = path.join(root, 'dist', 'index.html');
  try {
    await access(indexHtml);
  } catch {
    process.stderr.write('dist/ missing — running npm run build…\n');
    await run(process.platform === 'win32' ? 'npm.cmd' : 'npm', ['run', 'build']);
  }
}

async function waitForUrl(url, timeoutMs = 60_000) {
  const started = Date.now();
  let lastErr = '';
  while (Date.now() - started < timeoutMs) {
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(2000) });
      if (res.ok || res.status === 304) return;
      lastErr = `HTTP ${res.status}`;
    } catch (err) {
      lastErr = err instanceof Error ? err.message : String(err);
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`Timed out waiting for ${url} (${lastErr})`);
}

async function startPreviewServer() {
  await ensureBuild();
  const port = await findFreePort();
  const viteBin = path.join(
    root,
    'node_modules',
    '.bin',
    process.platform === 'win32' ? 'vite.cmd' : 'vite',
  );
  const child = spawn(viteBin, ['preview', '--host', '127.0.0.1', '--port', String(port), '--strictPort'], {
    cwd: root,
    stdio: ['ignore', 'pipe', 'pipe'],
    env: process.env,
    shell: process.platform === 'win32',
  });

  let stderr = '';
  child.stderr?.on('data', (d) => {
    stderr += d.toString();
  });
  child.stdout?.on('data', () => {
    /* drain */
  });

  const url = `http://127.0.0.1:${port}/`;
  try {
    await waitForUrl(url);
  } catch (err) {
    child.kill('SIGTERM');
    throw new Error(`${err.message}\nPreview stderr:\n${stderr.slice(-800)}`);
  }

  return {
    url,
    async stop() {
      if (child.killed) return;
      child.kill('SIGTERM');
      await new Promise((resolve) => {
        const t = setTimeout(() => {
          child.kill('SIGKILL');
          resolve();
        }, 3000);
        child.on('close', () => {
          clearTimeout(t);
          resolve();
        });
      });
    },
  };
}

async function launchBrowser() {
  const args = ['--autoplay-policy=no-user-gesture-required'];
  try {
    return await chromium.launch({ headless: true, channel: 'chrome', args });
  } catch {
    return await chromium.launch({ headless: true, args });
  }
}

/** Parse a local .mid in Node (shared src/midi.ts) into an automation melody. */
async function melodyFromMidiFile(midiPath, overrides = {}) {
  const bytes = await readFile(midiPath);
  const buffer = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
  const parsed = applyMidiDisplayOverrides(
    parseMidiFile(buffer, path.basename(midiPath)),
    overrides,
  );
  return {
    title: parsed.title,
    composer: parsed.composer,
    notes: parsed.notes,
  };
}

async function buildExportRequest(cli) {
  const request = {};
  if (cli.style !== undefined) request.style = cli.style;
  if (cli.seed !== undefined) request.seed = cli.seed;
  if (cli.song !== undefined) request.song = cli.song;
  if (cli.midi) {
    // Prefer Node-side parse + melody so title/composer overrides work and we
    // never simulate a UI upload ("Uploaded MIDI"). Agents calling the page API
    // directly can still pass midiBase64 to exportVideo.
    request.melody = await melodyFromMidiFile(cli.midi, {
      title: cli.title,
      composer: cli.composer,
    });
  } else if (cli.notes !== undefined) {
    request.melody = {
      title: cli.title,
      notes: cli.notes,
    };
    if (cli.composer !== undefined) request.melody.composer = cli.composer;
  }
  if (cli.theme !== undefined) request.theme = cli.theme;
  if (cli.format !== undefined) request.format = cli.format;
  if (cli.shrink !== undefined) request.shrinking = cli.shrink;
  if (cli.styleParams !== undefined) request.styleParams = cli.styleParams;
  if (cli.gravity !== undefined) request.gravity = cli.gravity;
  if (cli.speed !== undefined) request.speed = cli.speed;
  if (cli.bounciness !== undefined) request.bounciness = cli.bounciness;
  if (cli.circleSize !== undefined) request.circleSize = cli.circleSize;
  if (cli.ballColour !== undefined) request.ballColour = cli.ballColour;
  if (cli.trail !== undefined) request.trail = cli.trail;
  if (cli.trailLength !== undefined) request.trailLength = cli.trailLength;
  if (cli.flash !== undefined) request.flash = cli.flash;
  if (cli.volume !== undefined) request.volume = cli.volume;
  return request;
}

async function triggerBrowserExport(page, request) {
  // Prefer Playwright download so large videos do not round-trip as CDP base64.
  const downloadPromise = page.waitForEvent('download', { timeout: 600_000 }).catch(() => null);
  const meta = await page.evaluate(async (req) => {
    const api = window.__bounceReel;
    const out = await api.exportVideo(req);
    window.__bounceReelCliExport = out;
    const a = document.createElement('a');
    a.href = out.objectUrl;
    a.download = out.filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    return {
      filename: out.filename,
      mimeType: out.mimeType,
      width: out.width,
      height: out.height,
      fps: out.fps,
      duration: out.duration,
      styleId: out.styleId,
      seed: out.seed,
      songId: out.songId,
      songTitle: out.songTitle,
      licence: out.licence,
      safeToPost: out.safeToPost,
      videoCodec: out.videoCodec,
      audioCodec: out.audioCodec,
      format: out.format,
      noteCount: out.notes.length,
      // Upload metadata block from exportVideo (title/description/hashtags + song/style).
      upload: out.upload,
    };
  }, request);
  const download = await downloadPromise;
  return { meta, download };
}

/** Sidecar path next to the video: `out/foo.mp4` → `out/foo.json`. */
function uploadSidecarPath(videoPath) {
  const ext = path.extname(videoPath);
  return ext ? `${videoPath.slice(0, -ext.length)}.json` : `${videoPath}.json`;
}

/**
 * Write `<out>.json` next to the video. Prefer the in-page `upload` block;
 * refresh codecs after any CLI remux so the sidecar matches the final file.
 */
async function writeUploadSidecar(videoPath, upload, codecs) {
  if (!upload || typeof upload !== 'object') {
    throw new Error('Export finished but upload metadata was missing from the result.');
  }
  const payload = {
    ...upload,
    codecs: {
      video: codecs?.video ?? upload.codecs?.video,
      audio: codecs?.audio ?? upload.codecs?.audio,
    },
  };
  const jsonPath = uploadSidecarPath(videoPath);
  await writeFile(jsonPath, `${JSON.stringify(payload, null, 2)}\n`);
  return jsonPath;
}

async function exportInPage(page, cli) {
  const request = await buildExportRequest(cli);

  try {
    return await triggerBrowserExport(page, request);
  } catch (err) {
    // Strict mp4 can fail on Chromium builds without H.264; fall back to auto WebM for remux.
    // Do not retry validation / concurrency / timeout failures as codec issues.
    const message = err instanceof Error ? err.message : String(err);
    const nonCodec =
      /Unknown (style|theme|song)\b/i.test(message) ||
      /Unknown styleParam\b/i.test(message) ||
      /styleParams\./i.test(message) ||
      /already in progress/i.test(message) ||
      /timed out after/i.test(message);
    if (cli.format !== 'mp4' || nonCodec) throw err;
    process.stderr.write(
      `MP4 encode unavailable in-browser (${message}). ` +
        'Retrying with format=auto, then remuxing to H.264+AAC via ffmpeg…\n',
    );
    return await triggerBrowserExport(page, { ...request, format: 'auto' });
  }
}

function runCapture(cmd, args) {
  return new Promise((resolve, reject) => {
    const child = spawn(cmd, args, { stdio: ['ignore', 'pipe', 'pipe'] });
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (d) => {
      stdout += d.toString();
    });
    child.stderr.on('data', (d) => {
      stderr += d.toString();
    });
    child.on('error', reject);
    child.on('close', (code) => {
      if (code === 0) resolve({ stdout, stderr });
      else reject(new Error(`${cmd} exited ${code}: ${stderr.slice(-400)}`));
    });
  });
}

async function probeMedia(filePath) {
  const { stdout } = await runCapture('ffprobe', [
    '-v',
    'error',
    '-show_entries',
    'format=format_name:stream=codec_type,codec_name,width,height',
    '-of',
    'json',
    filePath,
  ]);
  const info = JSON.parse(stdout);
  const video = (info.streams || []).find((s) => s.codec_type === 'video');
  const audio = (info.streams || []).find((s) => s.codec_type === 'audio');
  const formatName = String(info.format?.format_name || '');
  const isMp4 = formatName.split(',').some((n) => n.trim() === 'mp4' || n.trim() === 'mov');
  return {
    isMp4,
    videoCodec: video?.codec_name || null,
    audioCodec: audio?.codec_name || null,
    width: video?.width || null,
    height: video?.height || null,
  };
}

function isFinalMp4H264Aac(probe) {
  return (
    probe.isMp4 &&
    probe.videoCodec === 'h264' &&
    (probe.audioCodec === 'aac' || probe.audioCodec === 'mp4a')
  );
}

async function remuxToMp4(inputPath, outputPath) {
  const tmpPath = `${outputPath}.tmp-remux.mp4`;
  await runCapture('ffmpeg', [
    '-y',
    '-i',
    inputPath,
    '-c:v',
    'libx264',
    '-pix_fmt',
    'yuv420p',
    '-c:a',
    'aac',
    '-b:a',
    '192k',
    '-movflags',
    '+faststart',
    tmpPath,
  ]);
  await rename(tmpPath, outputPath);
}

async function writeOutput(page, cli, meta, download) {
  await mkdir(path.dirname(cli.out), { recursive: true });

  const wantMp4 = cli.format === 'mp4';
  const outPath = wantMp4 && path.extname(cli.out).toLowerCase() === '.webm'
    ? `${cli.out.slice(0, -5)}.mp4`
    : cli.out;
  const rawPath =
    wantMp4 && meta.mimeType === 'video/webm'
      ? `${outPath}.raw.webm`
      : outPath;

  if (download) {
    await download.saveAs(rawPath);
  } else {
    const base64 = await page.evaluate(async () => {
      const out = window.__bounceReelCliExport;
      if (!out?.blob) throw new Error('Export finished but no blob was available to save.');
      const buffer = await out.blob.arrayBuffer();
      const bytes = new Uint8Array(buffer);
      let binary = '';
      const chunk = 0x8000;
      for (let i = 0; i < bytes.length; i += chunk) {
        binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
      }
      return btoa(binary);
    });
    await writeFile(rawPath, Buffer.from(base64, 'base64'));
  }

  await page.evaluate(() => {
    const last = window.__bounceReelCliExport;
    if (last?.objectUrl) URL.revokeObjectURL(last.objectUrl);
    window.__bounceReelCliExport = undefined;
  });

  let mimeType = meta.mimeType;
  let videoCodec = meta.videoCodec;
  let audioCodec = meta.audioCodec;
  let width = meta.width;
  let height = meta.height;
  let finalPath = rawPath;

  if (wantMp4) {
    let probe = await probeMedia(rawPath).catch(() => null);
    const alreadyGood = probe && isFinalMp4H264Aac(probe);
    if (!alreadyGood) {
      process.stderr.write('Transcoding to MP4 (H.264 + AAC) with ffmpeg…\n');
      await remuxToMp4(rawPath, outPath);
      if (rawPath !== outPath) {
        await unlink(rawPath).catch(() => {});
      }
      finalPath = outPath;
      probe = await probeMedia(finalPath);
    } else if (rawPath !== outPath) {
      await rename(rawPath, outPath);
      finalPath = outPath;
      probe = await probeMedia(finalPath);
    } else {
      finalPath = outPath;
    }

    if (!probe || !isFinalMp4H264Aac(probe)) {
      // Throw (do not process.exit) so batch mode can continue other jobs.
      throw new Error(
        `Expected final file to be MP4 with h264+aac; got ` +
          `container=${probe?.isMp4 ? 'mp4' : 'other'} video=${probe?.videoCodec} audio=${probe?.audioCodec}`,
      );
    }

    mimeType = 'video/mp4';
    videoCodec = 'avc';
    audioCodec = 'aac';
    if (probe.width) width = probe.width;
    if (probe.height) height = probe.height;
  } else {
    finalPath = cli.out;
    if (rawPath !== finalPath) {
      await rename(rawPath, finalPath);
    }
  }

  const codecs = {
    video: videoCodec,
    audio: audioCodec,
  };
  const upload = meta.upload
    ? {
        ...meta.upload,
        duration: meta.duration,
        codecs,
      }
    : null;
  const sidecarPath = await writeUploadSidecar(finalPath, upload, codecs);

  return {
    filename: path.basename(finalPath),
    path: finalPath,
    sidecar: sidecarPath,
    mimeType,
    width,
    height,
    fps: meta.fps,
    duration: meta.duration,
    styleId: meta.styleId,
    seed: meta.seed,
    songId: meta.songId,
    songTitle: meta.songTitle,
    licence: meta.licence,
    safeToPost: meta.safeToPost,
    format: wantMp4 ? 'mp4' : meta.format || cli.format,
    codecs,
    upload,
    noteCount: meta.noteCount,
  };
}

async function openExportPage(browser, baseUrl) {
  const page = await browser.newPage();
  page.on('pageerror', (err) => {
    process.stderr.write(`PAGEERROR: ${err.message}\n`);
  });
  await page.goto(baseUrl, { waitUntil: 'networkidle' });
  await page.waitForFunction(() => typeof window.__bounceReel?.exportVideo === 'function', null, {
    timeout: 60_000,
  });
  return page;
}

async function runSingleExport(browser, baseUrl, cli) {
  const page = await openExportPage(browser, baseUrl);
  try {
    const { meta, download } = await exportInPage(page, cli);
    return await writeOutput(page, cli, meta, download);
  } finally {
    await page.close().catch(() => {});
  }
}

async function runBatchExport(browser, baseUrl, cli) {
  const { jobs, baseDir } = await loadExportJobSpec(cli.jobs);
  const resultsPath = cli.results ?? path.join(baseDir, 'results.json');

  process.stderr.write(
    `Batch: ${jobs.length} job(s) from ${cli.jobs} (concurrency ${cli.concurrency})\n`,
  );

  const pooled = await mapPool(jobs, cli.concurrency, async (job) => {
    const started = Date.now();
    process.stderr.write(`→ [${job.id}] ${job.out}\n`);
    try {
      const jobCli = jobToCliOptions(job);
      const result = await runSingleExport(browser, baseUrl, jobCli);
      const elapsedMs = Date.now() - started;
      process.stderr.write(
        `✓ [${job.id}] ${result.path} (${result.format}, ${result.codecs.video}+${result.codecs.audio}, ` +
          `${result.duration.toFixed(2)}s video, ${elapsedMs}ms wall)\n`,
      );
      return {
        id: job.id,
        status: 'ok',
        file: result.path,
        sidecar: result.sidecar,
        duration: result.duration,
        elapsedMs,
        mimeType: result.mimeType,
        format: result.format,
        codecs: result.codecs,
        styleId: result.styleId,
        seed: result.seed,
        songId: result.songId,
        error: null,
      };
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      process.stderr.write(`✗ [${job.id}] ${message}\n`);
      return {
        id: job.id,
        status: 'error',
        file: job.out,
        sidecar: null,
        duration: null,
        elapsedMs: Date.now() - started,
        mimeType: null,
        format: job.format ?? null,
        codecs: null,
        styleId: job.style ?? null,
        seed: job.seed ?? null,
        songId: job.song ?? null,
        error: message,
      };
    }
  });

  const entries = pooled.map((outcome) => {
    if (!outcome.ok) {
      // mapPool only fails if the worker itself threw before returning an entry.
      throw outcome.error;
    }
    return outcome.value;
  });

  const summary = buildResultsSummary(entries);
  await mkdir(path.dirname(resultsPath), { recursive: true });
  await writeFile(resultsPath, `${JSON.stringify(summary, null, 2)}\n`);
  process.stderr.write(
    `Wrote ${resultsPath} (${summary.succeeded} ok, ${summary.failed} failed)\n`,
  );

  return { summary, resultsPath };
}

async function main() {
  const cli = parseArgs(process.argv.slice(2));

  let server = null;
  let browser = null;
  let exitCode = 0;
  try {
    const baseUrl = cli.url
      ? cli.url.endsWith('/')
        ? cli.url
        : `${cli.url}/`
      : (server = await startPreviewServer()).url;

    browser = await launchBrowser();

    if (cli.jobs) {
      const { summary } = await runBatchExport(browser, baseUrl, cli);
      if (cli.json) {
        process.stdout.write(`${JSON.stringify(summary, null, 2)}\n`);
      }
      if (summary.failed > 0) exitCode = 1;
    } else {
      const result = await runSingleExport(browser, baseUrl, cli);
      if (cli.json) {
        process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
      } else {
        process.stderr.write(
          `Wrote ${result.path} (${result.mimeType}, ${result.format}, ${result.width}x${result.height}, ` +
            `${result.duration.toFixed(2)}s, ${result.codecs.video}+${result.codecs.audio})\n`,
        );
      }
    }
  } catch (err) {
    process.stderr.write(`${err instanceof Error ? err.message : String(err)}\n`);
    exitCode = 1;
  } finally {
    if (browser) await browser.close().catch(() => {});
    if (server) await server.stop().catch(() => {});
  }
  process.exit(exitCode);
}

main();
