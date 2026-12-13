/**
 * Build-time transcription pipeline (local only).
 *
 * Reads the M4A collection from disk, decodes each track in a real Chrome
 * via Web Audio (Chromium's bundled decoder has no AAC), tracks a single
 * melody line with harmonic salience + Viterbi continuity, and writes one
 * note sequence per track to src/persona-songs.ts. Audio files are never
 * copied into the repo.
 *
 * Usage:
 *   node scripts/extract-notes.mjs
 *   node scripts/extract-notes.mjs --src "C:/path/to/album" --out src/persona-songs.ts
 *   node scripts/extract-notes.mjs --only "Last Surprise" --max-notes 48
 */
import { createServer } from 'node:http';
import { readFile, readdir, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright';

const DEFAULT_SRC = 'C:/Users/Humza/Music/Persona 5 - Fan Favourites';
const DEFAULT_OUT = 'src/persona-songs.ts';
const SAMPLE_RATE = 22050;
const FRAME = 4096;
const HOP = 1024;

function arg(name, fallback) {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 && process.argv[i + 1] ? process.argv[i + 1] : fallback;
}

const srcDir = path.resolve(arg('src', DEFAULT_SRC));
const outFile = path.resolve(arg('out', DEFAULT_OUT));
const maxNotes = Number(arg('max-notes', '72'));
const only = arg('only', '');

function median(values) {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[sorted.length >> 1] ?? 0;
}

function findBrowser() {
  const candidates = [
    'C:/Program Files/Google/Chrome/Application/chrome.exe',
    'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
    'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
    'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
  ];
  const found = candidates.find((p) => existsSync(p));
  if (!found) throw new Error('No Chrome/Edge found for AAC decoding.');
  return found;
}

async function listTracks() {
  const out = [];
  for (const entry of await readdir(srcDir, { withFileTypes: true })) {
    if (entry.isFile() && /\.m4a$/i.test(entry.name)) out.push({ rel: entry.name });
    if (entry.isDirectory()) {
      for (const sub of await readdir(path.join(srcDir, entry.name), { withFileTypes: true })) {
        if (sub.isFile() && /\.m4a$/i.test(sub.name)) {
          out.push({ rel: `${entry.name}/${sub.name}`, album: entry.name });
        }
      }
    }
  }
  return out;
}

function parse(rel, album) {
  const base = path.basename(rel);
  const root = /^(\d+) - P5 OST (\d+) (.+)\.m4a$/i.exec(base);
  if (root) {
    return {
      id: `p5-ost-${String(Number(root[2])).padStart(2, '0')}`,
      title: root[3].replace(/’/g, "'"),
      album: 'Persona 5 OST',
      track: Number(root[2]),
    };
  }
  const spin = /^(\d+) - (.+)\.m4a$/i.exec(base);
  if (spin) {
    return {
      id: `p5r-p5s-${String(Number(spin[1])).padStart(2, '0')}`,
      title: spin[2].replace(/’/g, "'"),
      album: album ?? 'P5R & P5S',
      track: Number(spin[1]),
    };
  }
  return { id: `track-${base}`, title: base.replace(/\.m4a$/i, ''), album: album ?? 'Unknown', track: 0 };
}

const PAGE = `<!doctype html><meta charset="utf-8"><title>extract</title><script>
const FRAME = ${FRAME}, HOP = ${HOP};

function fft(re, im) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) { let t = re[i]; re[i] = re[j]; re[j] = t; t = im[i]; im[i] = im[j]; im[j] = t; }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const ang = -2 * Math.PI / len;
    const wr = Math.cos(ang), wi = Math.sin(ang);
    for (let i = 0; i < n; i += len) {
      let cr = 1, ci = 0;
      for (let k = 0; k < len / 2; k++) {
        const ur = re[i + k], ui = im[i + k];
        const vr = re[i + k + len / 2] * cr - im[i + k + len / 2] * ci;
        const vi = re[i + k + len / 2] * ci + im[i + k + len / 2] * cr;
        re[i + k] = ur + vr; im[i + k] = ui + vi;
        re[i + k + len / 2] = ur - vr; im[i + k + len / 2] = ui - vi;
        const ncr = cr * wr - ci * wi; ci = cr * wi + ci * wr; cr = ncr;
      }
    }
  }
}

function median(values) {
  if (!values.length) return 0;
  const s = [...values].sort((a, b) => a - b);
  return s[s.length >> 1];
}

function analyse(samples, sr) {
  const win = new Float32Array(FRAME);
  for (let i = 0; i < FRAME; i++) win[i] = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (FRAME - 1));
  const binHz = sr / FRAME;
  const minMidi = 45, maxMidi = 88; // A2..E6
  const midis = [];
  for (let m = minMidi; m <= maxMidi; m++) midis.push(m);
  const N = midis.length;

  const frameCount = Math.floor((samples.length - FRAME) / HOP) + 1;
  const rmss = new Float32Array(frameCount);
  const salience = Array.from({ length: frameCount }, () => null);
  const re = new Float32Array(FRAME), im = new Float32Array(FRAME);
  const mag = new Float32Array(FRAME / 2);

  for (let f = 0; f < frameCount; f++) {
    const start = f * HOP;
    let energy = 0;
    for (let i = 0; i < FRAME; i++) { const s = samples[start + i]; energy += s * s; }
    rmss[f] = Math.sqrt(energy / FRAME);
    if (rmss[f] < 1e-4) continue;

    for (let i = 0; i < FRAME; i++) { re[i] = samples[start + i] * win[i]; im[i] = 0; }
    fft(re, im);
    for (let k = 0; k < FRAME / 2; k++) mag[k] = Math.hypot(re[k], im[k]);

    const sal = new Float32Array(N);
    let peak = 0;
    for (let mi = 0; mi < N; mi++) {
      const f0 = 440 * Math.pow(2, (midis[mi] - 69) / 12);
      let score = 0;
      for (let h = 1; h <= 6; h++) {
        const freq = f0 * h;
        if (freq >= sr / 2) break;
        const centre = Math.round(freq / binHz);
        let best = 0;
        for (let b = centre - 1; b <= centre + 1; b++) best = Math.max(best, mag[b] ?? 0);
        score += best / Math.sqrt(h);
      }
      sal[mi] = score;
      if (score > peak) peak = score;
    }
    if (peak > 0) for (let mi = 0; mi < N; mi++) sal[mi] /= peak;
    salience[f] = sal;
  }

  // Energy gate: quiet frames get no vote but keep the path alive.
  const sortedRms = Array.from(rmss).filter((r) => r > 0).sort((a, b) => a - b);
  const rmsGate = Math.max(0.004, (sortedRms[Math.floor(sortedRms.length * 0.25)] ?? 0) * 0.5);
  for (let f = 0; f < frameCount; f++) if (rmss[f] < rmsGate) salience[f] = null;

  // Viterbi over pitch states: emission = log salience + register prior,
  // transition = linear penalty on semitone movement (no big frame jumps).
  const emission = Array.from({ length: frameCount }, () => new Float32Array(N));
  for (let f = 0; f < frameCount; f++) {
    const sal = salience[f];
    for (let mi = 0; mi < N; mi++) {
      const m = midis[mi];
      // Prefer the lead/vocal register without hard-excluding low notes.
      const prior = -0.5 * Math.pow((m - 66) / 14, 2);
      emission[f][mi] = sal ? Math.log(sal[mi] + 0.03) + prior * 0.35 : -4;
    }
  }

  const back = new Int16Array(frameCount * N);
  let prev = new Float64Array(N);
  let cur = new Float64Array(N);
  prev.fill(-4);
  for (let f = 0; f < frameCount; f++) {
    for (let mi = 0; mi < N; mi++) {
      let best = -Infinity, bestPrev = -1;
      for (let pj = 0; pj < N; pj++) {
        const d = Math.abs(mi - pj);
        if (d > 7) continue;
        const value = prev[pj] - 0.45 * d;
        if (value > best) { best = value; bestPrev = pj; }
      }
      cur[mi] = best + emission[f][mi];
      back[f * N + mi] = bestPrev;
    }
    const swap = prev; prev = cur; cur = swap;
  }

  let state = 0;
  for (let mi = 1; mi < N; mi++) if (prev[mi] > prev[state]) state = mi;
  const path = new Int16Array(frameCount);
  for (let f = frameCount - 1; f >= 0; f--) {
    path[f] = state;
    const b = back[f * N + state];
    if (b >= 0) state = b;
  }

  // Round, median-smooth, then fold into note segments.
  const midiTrack = path.map((mi, f) => (rmss[f] < rmsGate ? null : midis[mi]));
  const smooth = midiTrack.map((m, i) => {
    if (m === null) return null;
    const near = [];
    for (let k = -3; k <= 3; k++) { const v = midiTrack[i + k]; if (v !== null && v !== undefined) near.push(v); }
    return near.length >= 3 ? median(near) : null;
  });

  const segs = [];
  for (let i = 0; i < smooth.length; i++) {
    const v = smooth[i];
    if (v === null) continue;
    const last = segs[segs.length - 1];
    if (last && last.midi === v && i - last.end <= 2) { last.end = i; continue; }
    segs.push({ midi: v, start: i, end: i });
  }
  const minFrames = Math.max(2, Math.round(0.09 * sr / HOP));
  const cleaned = [];
  for (const seg of segs) {
    const len = seg.end - seg.start + 1;
    const last = cleaned[cleaned.length - 1];
    if (len < minFrames && last) { last.end = seg.end; if (last.midi !== seg.midi && len < 3) continue; }
    else cleaned.push({ ...seg });
  }

  const durations = cleaned.map((s) => s.end - s.start + 1);
  const avgDur = durations.reduce((a, b) => a + b, 0) / Math.max(1, durations.length);
  const voiced = midiTrack.filter((m) => m !== null).length / Math.max(1, frameCount);

  return { segments: cleaned, rmsGate, avgDur, frameSec: HOP / sr, voiced };
}
window.__analyse = async (url) => {
  const res = await fetch(url);
  const buf = await res.arrayBuffer();
  const ctx = new OfflineAudioContext(2, 1, ${SAMPLE_RATE});
  const audio = await ctx.decodeAudioData(buf);
  const n = audio.length;
  const mono = new Float32Array(n);
  for (let c = 0; c < audio.numberOfChannels; c++) {
    const data = audio.getChannelData(c);
    for (let i = 0; i < n; i++) mono[i] += data[i] / audio.numberOfChannels;
  }
  const result = analyse(mono, audio.sampleRate);
  return { ...result, durationSec: audio.duration, sampleRate: audio.sampleRate, channels: audio.numberOfChannels };
};
</script>`;

const server = createServer(async (req, res) => {
  try {
    const url = new URL(req.url, 'http://localhost');
    if (url.pathname === '/') {
      res.writeHead(200, { 'content-type': 'text/html' });
      res.end(PAGE);
      return;
    }
    if (url.pathname === '/favicon.ico') { res.writeHead(204).end(); return; }
    if (url.pathname.startsWith('/audio/')) {
      const rel = decodeURIComponent(url.pathname.slice('/audio/'.length));
      const file = path.resolve(srcDir, rel);
      if (!file.startsWith(srcDir)) { res.writeHead(403).end(); return; }
      const data = await readFile(file);
      res.writeHead(200, { 'content-type': 'audio/mp4', 'content-length': data.length });
      res.end(data);
      return;
    }
    res.writeHead(404).end();
  } catch (error) {
    res.writeHead(500).end(String(error));
  }
});

await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const port = server.address().port;

const browser = await chromium.launch({ executablePath: findBrowser(), headless: true });
const page = await browser.newPage();
page.on('console', (msg) => { if (msg.type() === 'error' && !msg.text().includes('favicon')) console.error('page:', msg.text()); });
await page.goto(`http://127.0.0.1:${port}/`);

const tracks = (await listTracks()).filter((t) => !only || t.rel.toLowerCase().includes(only.toLowerCase()));
console.log(`Analysing ${tracks.length} tracks from ${srcDir}`);

const results = [];
for (let i = 0; i < tracks.length; i++) {
  const track = tracks[i];
  const meta = parse(track.rel, track.album);
  const started = Date.now();
  try {
    const analysis = await page.evaluate(
      (url) => window.__analyse(url),
      `/audio/${track.rel.split('/').map(encodeURIComponent).join('/')}`,
    );
    let segs = analysis.segments;
    if (!segs.length) throw new Error('no pitched frames');

    const windowSize = Math.min(maxNotes, segs.length);
    let bestStart = 0, bestScore = -Infinity;
    for (let s = 0; s + windowSize <= segs.length; s++) {
      const slice = segs.slice(s, s + windowSize);
      const unique = new Set(slice.map((x) => x.midi)).size;
      const span = Math.max(1, slice[slice.length - 1].end - slice[0].start + 1);
      const coverage = slice.reduce((n, x) => n + x.end - x.start + 1, 0) / span;
      const moves = slice.filter((x, k) => k > 0 && x.midi !== slice[k - 1].midi).length;
      const startSec = slice[0].start * analysis.frameSec;
      // Prefer a varied, well-covered stretch from the song's opening.
      const score = unique * 2 + coverage * 8 + Math.min(moves, 40) * 0.15 - startSec * 0.08;
      if (score > bestScore) { bestScore = score; bestStart = s; }
    }
    segs = segs.slice(bestStart, bestStart + windowSize);

    // Fold every note to the octave nearest the previous one. The bounce
    // engine cares about pitch class and contour, not register, and this
    // removes bass/harmonic octave jumps from the tracker.
    const pitchClass = (m) => ((m % 12) + 12) % 12;
    const frameMs = analysis.frameSec * 1000;
    const windowOrigin = segs[0].start;
    let previous = 60 + pitchClass(segs[0].midi);
    const notes = [];
    const startsMs = [];
    const durationsMs = [];
    for (let k = 0; k < segs.length; k++) {
      const seg = segs[k];
      const pc = pitchClass(seg.midi);
      let best = previous, bestDistance = Infinity;
      for (let octave = 3; octave <= 6; octave++) {
        const candidate = pc + octave * 12;
        if (candidate < 48 || candidate > 88) continue;
        const distance = Math.abs(candidate - previous);
        if (distance < bestDistance) { bestDistance = distance; best = candidate; }
      }
      const startMs = Math.round((seg.start - windowOrigin) * frameMs);
      const lengthMs = Math.max(1, Math.round((seg.end - seg.start + 1) * frameMs));
      const last = notes.length - 1;
      if (last >= 0 && notes[last] === best) {
        // Same pitch as the previous note: hold it instead of retriggering.
        durationsMs[last] = Math.max(durationsMs[last], startMs + lengthMs - startsMs[last]);
      } else {
        notes.push(best);
        startsMs.push(startMs);
        durationsMs.push(lengthMs);
      }
      previous = best;
    }

    results.push({
      ...meta,
      notes,
      startsMs,
      durationsMs,
      durationSec: Math.round(analysis.durationSec * 10) / 10,
      avgSegmentSec: Math.round(analysis.avgDur * analysis.frameSec * 1000) / 1000,
      voicedRatio: Math.round(analysis.voiced * 100) / 100,
      windowStartSec: Math.round(segs[0].start * analysis.frameSec * 10) / 10,
    });
    console.log(
      `  [${i + 1}/${tracks.length}] ${meta.album} - ${meta.title}: ${notes.length} notes, ` +
        `starts ${results[results.length - 1].windowStartSec}s, ` +
        `spans ${(startsMs[startsMs.length - 1] / 1000).toFixed(1)}s, ` +
        `voiced ${Math.round(analysis.voiced * 100)}% ` +
        `(${((Date.now() - started) / 1000).toFixed(1)}s)`,
    );
    console.log(
      `  [${i + 1}/${tracks.length}] ${meta.album} - ${meta.title}: ${notes.length} notes, ` +
        `starts ${results[results.length - 1].windowStartSec}s, voiced ${Math.round(analysis.voiced * 100)}% ` +
        `(${((Date.now() - started) / 1000).toFixed(1)}s)`,
    );
    console.log(`      ${notes.slice(0, 24).join(' ')}${notes.length > 24 ? ' ...' : ''}`);
  } catch (error) {
    console.error(`  [${i + 1}/${tracks.length}] ${track.rel}: FAILED ${error.message}`);
  }
}

await browser.close();
server.close();

const esc = (s) => s.replace(/\\/g, '\\\\').replace(/'/g, "\\'");
const lines = [
  '// Generated by scripts/extract-notes.mjs — do not edit by hand.',
  '// Note sequences transcribed from a local Persona 5 collection; no audio',
  '// files are stored in or served by the app.',
  "import type { Song } from './notes';",
  '',
  'export const PERSONA_SONGS: Song[] = [',
];
for (const track of results) {
  lines.push('  {');
  lines.push(`    id: '${esc(track.id)}',`);
  lines.push(`    title: '${esc(track.title)}',`);
  lines.push(`    composer: '${esc(track.album)}',`);
  lines.push(`    group: 'Persona 5',`);
  lines.push(`    notes: [${track.notes.join(', ')}],`);
  lines.push(`    startsMs: [${track.startsMs.join(', ')}],`);
  lines.push(`    durationsMs: [${track.durationsMs.join(', ')}],`);
  lines.push('  },');
}
lines.push('];', '');

await writeFile(outFile, lines.join('\n'));
console.log(`\nWrote ${results.length} songs to ${outFile}`);
