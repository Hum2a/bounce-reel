/**
 * Render attention-test Shorts for the strongest PD songs × eye-catching styles.
 * Tuned for ~20–40s timelines. Saves via Playwright download (avoids huge CDP base64).
 *
 * Usage: node scripts/export-attention-samples.mjs [baseUrl] [--out=dir]
 */
import { chromium } from 'playwright';
import { spawn } from 'node:child_process';
import { mkdir, writeFile, stat, unlink } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

function parseArgs(argv) {
  const out = {
    baseUrl: 'http://127.0.0.1:4173',
    out: '/opt/cursor/artifacts',
  };
  const positionals = [];
  for (const arg of argv) {
    if (arg.startsWith('--out=')) out.out = path.resolve(arg.slice(6));
    else if (!arg.startsWith('--')) positionals.push(arg);
  }
  if (positionals[0]) out.baseUrl = positionals[0];
  return out;
}

const args = parseArgs(process.argv.slice(2));

const SAMPLES = [
  {
    song: 'mountain-king',
    style: 'classic',
    seed: 7,
    theme: 'sunset',
    shrinking: true,
    speed: 520,
    ballColour: '#ffd166',
    styleParams: {},
  },
  {
    song: 'bumblebee',
    style: 'rainbow-paint',
    seed: 11,
    theme: 'dark',
    shrinking: false,
    speed: 560,
    ballColour: '#7cf0ff',
    styleParams: {
      paintMode: 'splats',
      hueStep: 40,
      brushWidth: 26,
      targetFill: 98,
      endWhenFilled: false,
    },
  },
  {
    song: 'cancan',
    style: 'grow',
    seed: 3,
    theme: 'sunset',
    shrinking: false,
    speed: 500,
    ballColour: '#ffe29a',
    styleParams: { variant: 'ball', growth: 2, maxSize: 160, burstAtMax: false, hueShift: 36 },
  },
  {
    song: 'william-tell',
    style: 'classic',
    seed: 19,
    theme: 'sunset',
    shrinking: true,
    speed: 560,
    ballColour: '#ff6b6b',
    styleParams: {},
  },
  {
    song: 'korobeiniki',
    style: 'spinning-polygon',
    seed: 42,
    theme: 'sunset',
    shrinking: false,
    speed: 500,
    ballColour: '#ffd166',
    styleParams: { sides: 6, rotationSpeed: 0.55, edgeHues: true },
  },
  {
    song: 'valkyries',
    style: 'spinning-polygon',
    seed: 5,
    theme: 'dark',
    shrinking: false,
    speed: 520,
    ballColour: '#e4572e',
    styleParams: { sides: 5, rotationSpeed: 0.7, edgeHues: true },
  },
  {
    song: 'alla-turca',
    style: 'classic',
    seed: 13,
    theme: 'sunset',
    shrinking: true,
    speed: 480,
    ballColour: '#ffd166',
    styleParams: {},
  },
  {
    song: 'hungarian-5',
    style: 'rainbow-paint',
    seed: 8,
    theme: 'dark',
    shrinking: false,
    speed: 500,
    ballColour: '#7cf0ff',
    styleParams: {
      paintMode: 'sectors',
      hueStep: 28,
      brushWidth: 22,
      targetFill: 98,
      endWhenFilled: false,
    },
  },
  {
    song: 'summer-presto',
    style: 'rainbow-paint',
    seed: 21,
    theme: 'sunset',
    shrinking: false,
    speed: 420,
    ballColour: '#ffe29a',
    styleParams: {
      paintMode: 'splats',
      hueStep: 32,
      brushWidth: 24,
      targetFill: 98,
      endWhenFilled: false,
    },
  },
  {
    song: 'entertainer',
    style: 'grow',
    seed: 2,
    theme: 'dark',
    shrinking: false,
    speed: 490,
    ballColour: '#ffd166',
    styleParams: { variant: 'both', growth: 1.5, maxSize: 170, burstAtMax: false, hueShift: 24 },
  },
];

function run(cmd, argv) {
  return new Promise((resolve, reject) => {
    const child = spawn(cmd, argv, { stdio: ['ignore', 'pipe', 'pipe'] });
    let stderr = '';
    child.stderr.on('data', (d) => {
      stderr += d;
    });
    child.on('close', (code) => {
      if (code === 0) resolve();
      else reject(new Error(`${cmd} exited ${code}: ${stderr}`));
    });
  });
}

async function toMp4(inputPath, outputPath) {
  await run('ffmpeg', [
    '-y',
    '-i',
    inputPath,
    '-c:v',
    'libx264',
    '-preset',
    'fast',
    '-crf',
    '28',
    '-pix_fmt',
    'yuv420p',
    '-c:a',
    'aac',
    '-b:a',
    '128k',
    '-movflags',
    '+faststart',
    outputPath,
  ]);
}

async function main() {
  await mkdir(args.out, { recursive: true });
  const browser = await chromium.launch({
    headless: true,
    channel: 'chrome',
    args: ['--autoplay-policy=no-user-gesture-required'],
  });
  const page = await browser.newPage();
  page.on('pageerror', (err) => console.error('PAGEERROR:', err.message));

  await page.goto(args.baseUrl, { waitUntil: 'networkidle' });
  await page.waitForFunction(() => typeof window.__bounceReel?.exportVideo === 'function');

  const catalogue = await page.evaluate(() => window.__bounceReel.listSongs({ safeOnly: true }));
  console.log(`Safe songs available: ${catalogue.length}`);

  const reports = [];
  for (const sample of SAMPLES) {
    const label = `${sample.song}_${sample.style}_${sample.seed}`;
    console.log(`\n=== Export ${label} ===`);
    const started = Date.now();

    const downloadPromise = page.waitForEvent('download', { timeout: 600_000 });
    const meta = await page.evaluate(async (req) => {
      const api = window.__bounceReel;
      const out = await api.exportVideo({
        song: req.song,
        style: req.style,
        seed: req.seed,
        theme: req.theme,
        shrinking: req.shrinking,
        speed: req.speed,
        ballColour: req.ballColour,
        styleParams: req.styleParams,
        trail: true,
        flash: true,
      });
      const a = document.createElement('a');
      a.href = out.objectUrl;
      a.download = out.filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      return {
        filename: out.filename,
        mimeType: out.mimeType,
        duration: out.duration,
        styleId: out.styleId,
        seed: out.seed,
        songId: out.songId,
        songTitle: out.songTitle,
        licence: out.licence,
        safeToPost: out.safeToPost,
        videoCodec: out.videoCodec,
        audioCodec: out.audioCodec,
        noteCount: out.notes.length,
      };
    }, sample);

    const download = await downloadPromise;
    const rawExt = meta.mimeType.includes('mp4') ? 'mp4' : 'webm';
    const rawPath = path.join(args.out, `raw_${label}.${rawExt}`);
    await download.saveAs(rawPath);

    const finalName = `${label}.mp4`;
    const finalPath = path.join(args.out, finalName);
    await toMp4(rawPath, finalPath);
    try {
      await unlink(rawPath);
    } catch {
      /* ignore */
    }

    let info = await stat(finalPath);
    if (info.size > 15 * 1024 * 1024) {
      const slim = path.join(args.out, `slim_${finalName}`);
      await run('ffmpeg', [
        '-y',
        '-i',
        finalPath,
        '-c:v',
        'libx264',
        '-preset',
        'fast',
        '-crf',
        '32',
        '-vf',
        'scale=720:-2',
        '-c:a',
        'aac',
        '-b:a',
        '96k',
        '-movflags',
        '+faststart',
        slim,
      ]);
      await run('mv', [slim, finalPath]);
      info = await stat(finalPath);
    }

    const elapsed = ((Date.now() - started) / 1000).toFixed(1);
    const report = {
      file: finalName,
      song: meta.songId,
      title: meta.songTitle,
      style: meta.styleId,
      seed: meta.seed,
      theme: sample.theme,
      speed: sample.speed,
      shrinking: sample.shrinking,
      durationSec: Number(meta.duration.toFixed(2)),
      notes: meta.noteCount,
      sizeMb: Number((info.size / 1_048_576).toFixed(2)),
      licence: meta.licence,
      safeToPost: meta.safeToPost,
      codecs: `${meta.videoCodec}+${meta.audioCodec}`,
      wallSec: Number(elapsed),
    };
    reports.push(report);
    console.log(
      `  → ${finalName}  ${report.durationSec}s  ${report.sizeMb}MB  notes=${report.notes}  (${elapsed}s wall)`,
    );

    // Drop in-page object URLs / last export to free memory between samples.
    await page.evaluate(() => {
      const last = window.__bounceReelLastExport;
      if (last?.objectUrl) URL.revokeObjectURL(last.objectUrl);
      window.__bounceReelLastExport = undefined;
    });
  }

  await writeFile(path.join(args.out, 'attention-samples.json'), JSON.stringify(reports, null, 2));
  await browser.close();
  console.log(`\nWrote ${reports.length} samples to ${args.out}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
