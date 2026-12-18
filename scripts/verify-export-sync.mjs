/**
 * Headless verification: export short melodies for each style (or one),
 * detect audio onsets, compare to the exact impact schedule from the API.
 *
 * Usage: node scripts/verify-export-sync.mjs [baseUrl] [styleId|all]
 */
import { chromium } from 'playwright';
import { spawn } from 'node:child_process';
import { mkdir, writeFile, readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, '..');

function parseArgs(argv) {
  const out = {
    baseUrl: 'http://127.0.0.1:4173',
    style: 'all',
    seed: 42,
    duration: 8,
    out: path.join(root, 'tmp-export-verify'),
  };
  const positionals = [];
  for (const arg of argv) {
    if (arg.startsWith('--style=')) out.style = arg.slice(8);
    else if (arg.startsWith('--seed=')) out.seed = Number(arg.slice(7));
    else if (arg.startsWith('--duration=')) out.duration = Number(arg.slice(11));
    else if (arg.startsWith('--out=')) out.out = path.resolve(root, arg.slice(6));
    else if (arg.startsWith('--')) continue;
    else positionals.push(arg);
  }
  if (positionals[0]) out.baseUrl = positionals[0];
  if (positionals[1]) out.style = positionals[1];
  return out;
}

const args = parseArgs(process.argv.slice(2));
const outDir = args.out;
const baseUrl = args.baseUrl;
const styleArg = args.style;
const seedArg = args.seed;
const durationCap = args.duration;

const MELODY = {
  title: 'Sync Probe',
  composer: 'Verification',
  notes: [60, 64, 67, 72, 67, 64, 60, 55, 60, 64, 67, 72],
};

async function main() {
  await mkdir(outDir, { recursive: true });
  const browser = await chromium.launch({
    headless: true,
    channel: 'chrome',
    args: ['--autoplay-policy=no-user-gesture-required'],
  });
  const page = await browser.newPage();
  page.on('pageerror', (err) => console.error('PAGEERROR:', err.message));

  await page.goto(baseUrl, { waitUntil: 'networkidle' });
  await page.waitForFunction(() => typeof window.__bounceReel?.exportVideo === 'function');

  const styles =
    styleArg === 'all'
      ? await page.evaluate(() => {
          // Prefer registry via a tiny probe; fall back to known ids.
          const sel = document.querySelectorAll('#styleSelect option');
          if (sel.length) return [...sel].map((o) => o.value);
          return ['classic', 'ring-escape', 'grow', 'gravity-flip'];
        })
      : [styleArg];

  const reports = [];
  for (const style of styles) {
    console.log(`\n=== Export style=${style} ===`);
    const report = await verifyStyle(page, style);
    reports.push(report);
    console.log(
      `  ${report.pass ? 'PASS' : 'FAIL'}  mean|Δ|=${report.absMean.toFixed(2)}ms  ` +
        `max|Δ|=${report.absMax.toFixed(2)}ms  matched=${report.matched}/${report.scheduled}  ` +
        `wall=${report.elapsedSec}s for ${report.duration.toFixed(2)}s timeline (${report.mimeType})`,
    );
  }

  await writeFile(path.join(outDir, 'summary.json'), JSON.stringify(reports, null, 2));
  await browser.close();

  if (reports.some((r) => !r.pass)) {
    console.error('\nOne or more styles failed sync check.');
    process.exit(1);
  }
  console.log('\nAll styles: audio onsets align with impact times within one frame.');
}

async function verifyStyle(page, style) {
  const started = Date.now();
  const result = await page.evaluate(
    async ({ melody, style, seed }) => {
      const api = window.__bounceReel;
      const out = await api.exportVideo({
        style,
        seed,
        melody,
        shrinking: false,
        theme: 'dark',
      });
      return {
        filename: out.filename,
        mimeType: out.mimeType,
        width: out.width,
        height: out.height,
        fps: out.fps,
        duration: out.duration,
        styleId: out.styleId,
        seed: out.seed,
        notes: out.notes,
        base64: out.base64,
        size: out.blob.size,
        videoCodec: out.videoCodec,
        audioCodec: out.audioCodec,
      };
    },
    { melody: MELODY, style, seed: seedArg, durationCap },
  );

  const elapsedSec = Number(((Date.now() - started) / 1000).toFixed(2));
  const mediaPath = path.join(outDir, result.filename);
  const wavPath = path.join(outDir, `${style}-audio.wav`);
  await writeFile(mediaPath, Buffer.from(result.base64, 'base64'));

  await run('ffmpeg', ['-y', '-i', mediaPath, '-vn', '-ac', '1', '-ar', '48000', wavPath]);

  const guided = await measureGuidedOffsets(wavPath, result.notes.map((n) => n.time));
  const frameDurMs = 1000 / result.fps;
  const pairs = result.notes.map((note, i) => ({
    i,
    expected: note.time,
    frameIndex: note.frameIndex,
    onset: guided[i].onset,
    offsetMs: guided[i].offsetMs,
  }));
  const onsets = guided.map((g) => g.onset).filter((t) => t != null);
  const matched = pairs.filter((p) => p.onset != null && p.offsetMs != null);
  const offsets = matched.map((p) => p.offsetMs);
  const absMax = offsets.length ? Math.max(...offsets.map((o) => Math.abs(o))) : Infinity;
  const absMean = offsets.length
    ? offsets.reduce((a, b) => a + Math.abs(b), 0) / offsets.length
    : Infinity;
  // ± one frame (+ small encoder/onset-detector slack)
  const allWithin =
    matched.length === result.notes.length &&
    matched.every((p) => Math.abs(p.offsetMs) < frameDurMs + 5);

  await writeFile(
    path.join(outDir, `${style}-report.json`),
    JSON.stringify(
      {
        elapsedSec,
        absMean,
        absMax,
        allWithin,
        pairs,
        onsets,
        codecs: { video: result.videoCodec, audio: result.audioCodec },
      },
      null,
      2,
    ),
  );

  if (result.mimeType.includes('webm')) {
    const mp4Path = path.join(outDir, result.filename.replace(/\.webm$/, '.mp4'));
    try {
      await run('ffmpeg', [
        '-y',
        '-i',
        mediaPath,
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
        mp4Path,
      ]);
      console.log(`  remuxed phone MP4 → ${path.basename(mp4Path)}`);
    } catch (err) {
      console.warn('  remux skipped:', String(err.message).slice(0, 120));
    }
  }

  return {
    style,
    pass: allWithin,
    absMean,
    absMax,
    matched: matched.length,
    scheduled: result.notes.length,
    onsets: onsets.length,
    elapsedSec,
    duration: result.duration,
    mimeType: result.mimeType,
    pairs,
  };
}

function matchOnsets(notes, onsets, fps = 60) {
  // Prefer onsets within ±one frame of the scheduled time, then fall back
  // to nearest unused. Stops false-positive peaks from stealing matches.
  const frameSlack = 1 / fps + 0.008;
  const used = new Set();
  return notes.map((note, i) => {
    let best = -1;
    let bestDist = Infinity;
    for (let j = 0; j < onsets.length; j++) {
      if (used.has(j)) continue;
      const d = Math.abs(onsets[j] - note.time);
      if (d > frameSlack) continue;
      if (d < bestDist) {
        bestDist = d;
        best = j;
      }
    }
    if (best < 0) {
      for (let j = 0; j < onsets.length; j++) {
        if (used.has(j)) continue;
        const d = Math.abs(onsets[j] - note.time);
        if (d < bestDist) {
          bestDist = d;
          best = j;
        }
      }
    }
    if (best >= 0) used.add(best);
    const onset = best >= 0 ? onsets[best] : null;
    const offset = onset == null ? null : onset - note.time;
    return {
      i,
      expected: note.time,
      frameIndex: note.frameIndex,
      onset,
      offsetMs: offset == null ? null : offset * 1000,
    };
  });
}

function run(cmd, args) {
  return new Promise((resolve, reject) => {
    const child = spawn(cmd, args, { stdio: ['ignore', 'pipe', 'pipe'] });
    let err = '';
    child.stderr.on('data', (d) => {
      err += d.toString();
    });
    child.on('close', (code) => {
      if (code === 0) resolve();
      else reject(new Error(`${cmd} exited ${code}: ${err.slice(-400)}`));
    });
  });
}


/**
 * For each expected note time, find the strongest energy-rise peak in a
 * local window. This measures encoder/onset lag against a known schedule
 * without false positives from global peak picking.
 */
async function measureGuidedOffsets(wavPath, expectedTimes) {
  const { sampleRate, samples } = await readMonoWav(wavPath);
  const win = Math.floor(sampleRate * 0.008);
  const hop = Math.max(1, Math.floor(sampleRate * 0.001));
  const results = [];
  for (const tExp of expectedTimes) {
    const t0 = Math.max(0, tExp - 0.02);
    const t1 = tExp + 0.045;
    let bestT = null;
    let bestFlux = -Infinity;
    for (let t = t0; t <= t1; t += hop / sampleRate) {
      const i = Math.floor(t * sampleRate);
      if (i < win || i + win >= samples.length) continue;
      let eNow = 0;
      let ePrev = 0;
      for (let j = 0; j < win; j++) {
        const a = samples[i + j];
        const b = samples[i - win + j];
        eNow += a * a;
        ePrev += b * b;
      }
      eNow = Math.sqrt(eNow / win);
      ePrev = Math.sqrt(ePrev / win);
      const flux = eNow - ePrev;
      if (flux > bestFlux) {
        bestFlux = flux;
        bestT = t;
      }
    }
    // Require a real attack (not flat silence / decay)
    if (bestT == null || bestFlux < 0.01) {
      results.push({ onset: null, offsetMs: null, flux: bestFlux });
    } else {
      results.push({ onset: bestT, offsetMs: (bestT - tExp) * 1000, flux: bestFlux });
    }
  }
  return results;
}

async function readMonoWav(wavPath) {
  const buf = await readFile(wavPath);
  const sampleRate = buf.readUInt32LE(24);
  const bitsPerSample = buf.readUInt16LE(34);
  const numChannels = buf.readUInt16LE(22);
  if (bitsPerSample !== 16) throw new Error(`bad bits ${bitsPerSample}`);
  let dataOffset = 12;
  while (dataOffset < buf.length) {
    const id = buf.toString('ascii', dataOffset, dataOffset + 4);
    const size = buf.readUInt32LE(dataOffset + 4);
    if (id === 'data') {
      dataOffset += 8;
      break;
    }
    dataOffset += 8 + size;
  }
  const sampleCount = Math.floor((buf.length - dataOffset) / 2 / numChannels);
  const samples = new Float64Array(sampleCount);
  for (let i = 0; i < sampleCount; i++) {
    let sum = 0;
    for (let c = 0; c < numChannels; c++) {
      sum += buf.readInt16LE(dataOffset + (i * numChannels + c) * 2);
    }
    samples[i] = sum / numChannels / 32768;
  }
  return { sampleRate, samples };
}

async function detectOnsets(wavPath) {
  const buf = await readFile(wavPath);
  const sampleRate = buf.readUInt32LE(24);
  const bitsPerSample = buf.readUInt16LE(34);
  const numChannels = buf.readUInt16LE(22);
  if (bitsPerSample !== 16) throw new Error(`bad bits ${bitsPerSample}`);

  let dataOffset = 12;
  while (dataOffset < buf.length) {
    const id = buf.toString('ascii', dataOffset, dataOffset + 4);
    const size = buf.readUInt32LE(dataOffset + 4);
    if (id === 'data') {
      dataOffset += 8;
      break;
    }
    dataOffset += 8 + size;
  }

  const sampleCount = Math.floor((buf.length - dataOffset) / 2 / numChannels);
  const samples = new Float64Array(sampleCount);
  for (let i = 0; i < sampleCount; i++) {
    let sum = 0;
    for (let c = 0; c < numChannels; c++) {
      sum += buf.readInt16LE(dataOffset + (i * numChannels + c) * 2);
    }
    samples[i] = sum / numChannels / 32768;
  }

  const win = Math.floor(sampleRate * 0.01);
  const hop = Math.floor(sampleRate * 0.005);
  const env = [];
  for (let i = 0; i + win < samples.length; i += hop) {
    let sum = 0;
    for (let j = 0; j < win; j++) sum += samples[i + j] * samples[i + j];
    env.push({ t: i / sampleRate, e: Math.sqrt(sum / win) });
  }

  const flux = env.map((row, i) => {
    if (i === 0) return { t: row.t, f: 0 };
    return { t: row.t, f: Math.max(0, row.e - env[i - 1].e) };
  });
  const sorted = [...flux.map((x) => x.f)].sort((a, b) => a - b);
  const p90 = sorted[Math.floor(sorted.length * 0.9)] || 0;
  const threshold = Math.max(0.01, p90 * 0.55);

  const onsets = [];
  let last = -Infinity;
  const minGap = 0.1;
  for (let i = 1; i < flux.length - 1; i++) {
    const cur = flux[i];
    if (cur.f < threshold) continue;
    if (cur.f >= flux[i - 1].f && cur.f >= flux[i + 1].f && cur.t - last >= minGap) {
      onsets.push(cur.t);
      last = cur.t;
    }
  }
  return onsets;
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
