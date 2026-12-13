import './style.css';
import {
  STAGE_HEIGHT,
  STAGE_WIDTH,
  createBall,
  stepPhysics,
  type BallState,
  type CircleState,
  type Impact,
  type PhysicsParams,
} from './physics';
import { BUILT_IN_SONGS, NoteSequencer, midiToName, type Song } from './notes';
import { parseMidiFile } from './midi';
import { PianoSynth } from './audio';
import {
  BackgroundMusic,
  loadMusicEnabled,
  type RunState,
} from './music';

// ---------------------------------------------------------------- themes

interface Theme {
  background: [string, string];
  ring: string;
  ringGlow: string;
  text: string;
  subtext: string;
  ripple: string;
}

const THEMES: Record<string, Theme> = {
  dark: {
    background: ['#141b30', '#070a14'],
    ring: '#eef1f8',
    ringGlow: 'rgba(150,180,255,0.35)',
    text: '#eef1f8',
    subtext: 'rgba(190,200,225,0.75)',
    ripple: '#ffd166',
  },
  light: {
    background: ['#fdfaf2', '#eee6d4'],
    ring: '#2b2b33',
    ringGlow: 'rgba(43,43,51,0.18)',
    text: '#23232b',
    subtext: 'rgba(60,60,72,0.7)',
    ripple: '#e4572e',
  },
  sunset: {
    background: ['#3b1054', '#c73e5e'],
    ring: '#fff4e0',
    ringGlow: 'rgba(255,170,90,0.45)',
    text: '#fff7ea',
    subtext: 'rgba(255,231,205,0.82)',
    ripple: '#ffe29a',
  },
};

// ---------------------------------------------------------------- dom

const $ = <T extends HTMLElement>(id: string) =>
  document.getElementById(id) as T;

const canvas = $<HTMLCanvasElement>('stage');
const ctx = canvas.getContext('2d')!;
const playBtn = $<HTMLButtonElement>('playBtn');
const restartBtn = $<HTMLButtonElement>('restartBtn');
const exportBtn = $<HTMLButtonElement>('exportBtn');
const cancelExportBtn = $<HTMLButtonElement>('cancelExportBtn');
const songSelect = $<HTMLSelectElement>('songSelect');
const midiUpload = $<HTMLInputElement>('midiUpload');
const progressText = $('progressText');
const progressFill = $('progressFill');
const nowPlaying = $('nowPlaying');
const statusEl = $('status');
const downloadRow = $('downloadRow');
const downloadLink = $<HTMLAnchorElement>('downloadLink');
const downloadMeta = $('downloadMeta');

const gravityInput = $<HTMLInputElement>('gravity');
const speedInput = $<HTMLInputElement>('speed');
const bouncinessInput = $<HTMLInputElement>('bounciness');
const circleInput = $<HTMLInputElement>('circleSize');
const shrinkingInput = $<HTMLInputElement>('shrinking');
const themeSelect = $<HTMLSelectElement>('themeSelect');
const ballColourInput = $<HTMLInputElement>('ballColour');
const trailToggle = $<HTMLInputElement>('trailToggle');
const trailLengthInput = $<HTMLInputElement>('trailLength');
const flashToggle = $<HTMLInputElement>('flashToggle');
const volumeInput = $<HTMLInputElement>('volume');
const muteToggle = $<HTMLInputElement>('muteToggle');
const musicToggle = $<HTMLInputElement>('musicToggle');

// ---------------------------------------------------------------- state

const songs: Song[] = [...BUILT_IN_SONGS];
let currentSong: Song = songs[0];
let sequencer = new NoteSequencer(currentSong.notes);

const circle: CircleState = {
  cx: STAGE_WIDTH / 2,
  cy: STAGE_HEIGHT / 2 + 30,
  radius: Number(circleInput.value),
};
let ball: BallState = createBall(circle, Number(speedInput.value));

let runState: RunState = 'idle';
let exporting = false;
let finishTailUntil = 0; // performance.now() deadline after the last note

interface Ripple { x: number; y: number; born: number; strength: number }
let ripples: Ripple[] = [];
let trail: Array<{ x: number; y: number }> = [];
let lastNoteName = '';

const synth = new PianoSynth();
const music = new BackgroundMusic();
musicToggle.checked = loadMusicEnabled();
music.setEnabled(musicToggle.checked);

function ensureAudio(): void {
  const ctx = synth.ensureContext();
  const speakers = synth.speakersInput;
  if (speakers) music.attach(ctx, speakers);
  synth.setVolume(Number(volumeInput.value));
  synth.setMuted(muteToggle.checked);
  music.setVolume(Number(volumeInput.value));
  music.setMuted(muteToggle.checked);
  music.setEnabled(musicToggle.checked);
  music.sync(runState, exporting);
}

function physicsParams(): PhysicsParams {
  return {
    gravity: Number(gravityInput.value),
    bounciness: Number(bouncinessInput.value),
    targetSpeed: Number(speedInput.value),
    shrinking: shrinkingInput.checked,
    shrinkRate: 4.2,
    minCircleRadius: 104,
  };
}

function setStatus(message: string): void {
  statusEl.textContent = message;
}

function updateProgress(): void {
  progressText.textContent = `Note ${sequencer.played} of ${sequencer.total}`;
  progressFill.style.width =
    sequencer.total === 0 ? '0%' : `${(sequencer.played / sequencer.total) * 100}%`;
  nowPlaying.textContent = lastNoteName ? `♪ ${lastNoteName}` : '';
}

function updatePlayButton(): void {
  playBtn.textContent =
    runState === 'playing' ? '⏸ Pause' : runState === 'finished' ? '▶ Play again' : '▶ Play';
  playBtn.disabled = exporting;
  restartBtn.disabled = exporting;
  exportBtn.disabled = exporting;
  cancelExportBtn.hidden = !exporting;
  music.sync(runState, exporting);
}

function resetRun(): void {
  circle.radius = Number(circleInput.value);
  ball = createBall(circle, Number(speedInput.value));
  sequencer = new NoteSequencer(currentSong.notes);
  ripples = [];
  trail = [];
  lastNoteName = '';
  finishTailUntil = 0;
  updateProgress();
}

function startPlaying(): void {
  ensureAudio();
  if (runState === 'finished' || runState === 'idle') resetRun();
  runState = 'playing';
  updatePlayButton();
}

/** Start the idle groove after a real gesture without starting the ball. */
function unlockMusic(): void {
  ensureAudio();
  music.sync(runState, exporting);
}

// ---------------------------------------------------------------- impacts

function onImpact(impact: Impact, now: number): void {
  const note = sequencer.next();
  if (note === null) return; // song over: wall hits stay silent

  // Harder hits sing louder. Typical impact speeds run 250–800 px/s.
  const velocity = Math.min(1, Math.max(0.25, impact.speed / 750));
  synth.playNote(note, velocity);
  lastNoteName = midiToName(note);

  if (flashToggle.checked) {
    ripples.push({ x: impact.x, y: impact.y, born: now, strength: velocity });
  }
  updateProgress();

  if (sequencer.finished) {
    // Let the last note ring (and the recording tail run) before finishing.
    finishTailUntil = now + 1600;
  }
}

// ---------------------------------------------------------------- render

function draw(now: number): void {
  const theme = THEMES[themeSelect.value] ?? THEMES.dark;
  const scale = canvas.width / STAGE_WIDTH;
  ctx.setTransform(scale, 0, 0, scale, 0, 0);

  const gradient = ctx.createLinearGradient(0, 0, 0, STAGE_HEIGHT);
  gradient.addColorStop(0, theme.background[0]);
  gradient.addColorStop(1, theme.background[1]);
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, STAGE_WIDTH, STAGE_HEIGHT);

  // Title block (kept inside typical reel safe areas).
  ctx.textAlign = 'center';
  ctx.fillStyle = theme.text;
  ctx.font = '700 34px Inter, system-ui, sans-serif';
  ctx.fillText(currentSong.title, STAGE_WIDTH / 2, 108, STAGE_WIDTH - 60);
  ctx.fillStyle = theme.subtext;
  ctx.font = '400 21px Inter, system-ui, sans-serif';
  ctx.fillText(currentSong.composer, STAGE_WIDTH / 2, 142, STAGE_WIDTH - 60);

  // Circle wall.
  ctx.beginPath();
  ctx.arc(circle.cx, circle.cy, circle.radius, 0, Math.PI * 2);
  ctx.strokeStyle = theme.ringGlow;
  ctx.lineWidth = 16;
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(circle.cx, circle.cy, circle.radius, 0, Math.PI * 2);
  ctx.strokeStyle = theme.ring;
  ctx.lineWidth = 5;
  ctx.stroke();

  // Impact ripples: an expanding ring plus a flash at the contact point.
  ripples = ripples.filter((r) => now - r.born < 650);
  for (const ripple of ripples) {
    const age = (now - ripple.born) / 650;
    ctx.beginPath();
    ctx.arc(ripple.x, ripple.y, 8 + age * 64, 0, Math.PI * 2);
    ctx.strokeStyle = hexWithAlpha(theme.ripple, (1 - age) * 0.85);
    ctx.lineWidth = 4 * (1 - age) + 1;
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(ripple.x, ripple.y, 10 * (1 - age) + 2, 0, Math.PI * 2);
    ctx.fillStyle = hexWithAlpha(theme.ripple, (1 - age) * ripple.strength);
    ctx.fill();
  }

  // Trail: fading segments behind the ball.
  if (trailToggle.checked && trail.length > 1) {
    const colour = ballColourInput.value;
    for (let i = 1; i < trail.length; i++) {
      const t = i / trail.length;
      ctx.beginPath();
      ctx.moveTo(trail[i - 1].x, trail[i - 1].y);
      ctx.lineTo(trail[i].x, trail[i].y);
      ctx.strokeStyle = hexWithAlpha(colour, t * 0.55);
      ctx.lineWidth = 2 + t * (ball.radius * 0.9);
      ctx.lineCap = 'round';
      ctx.stroke();
    }
  }

  // Ball with a soft highlight.
  const ballGradient = ctx.createRadialGradient(
    ball.x - ball.radius * 0.35,
    ball.y - ball.radius * 0.4,
    ball.radius * 0.15,
    ball.x,
    ball.y,
    ball.radius,
  );
  ballGradient.addColorStop(0, '#ffffff');
  ballGradient.addColorStop(0.35, ballColourInput.value);
  ballGradient.addColorStop(1, shade(ballColourInput.value, -45));
  ctx.beginPath();
  ctx.arc(ball.x, ball.y, ball.radius, 0, Math.PI * 2);
  ctx.fillStyle = ballGradient;
  ctx.shadowColor = hexWithAlpha(ballColourInput.value, 0.65);
  ctx.shadowBlur = 26;
  ctx.fill();
  ctx.shadowBlur = 0;

  // Progress line near the bottom of the frame.
  const barWidth = STAGE_WIDTH - 96;
  ctx.fillStyle = hexWithAlpha(theme.ring, 0.22);
  roundRect(48, STAGE_HEIGHT - 64, barWidth, 6, 3);
  ctx.fill();
  if (sequencer.total > 0) {
    ctx.fillStyle = theme.ripple;
    roundRect(48, STAGE_HEIGHT - 64, barWidth * (sequencer.played / sequencer.total), 6, 3);
    ctx.fill();
  }
}

function roundRect(x: number, y: number, w: number, h: number, r: number): void {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function hexWithAlpha(hex: string, alpha: number): string {
  const { r, g, b } = parseHex(hex);
  return `rgba(${r},${g},${b},${Math.min(1, Math.max(0, alpha))})`;
}

function shade(hex: string, amount: number): string {
  const { r, g, b } = parseHex(hex);
  const clamp = (v: number) => Math.min(255, Math.max(0, v + amount));
  return `rgb(${clamp(r)},${clamp(g)},${clamp(b)})`;
}

function parseHex(hex: string): { r: number; g: number; b: number } {
  const value = hex.replace('#', '');
  const full = value.length === 3 ? value.split('').map((c) => c + c).join('') : value;
  const n = parseInt(full, 16);
  return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
}

// ---------------------------------------------------------------- loop

let lastFrame = performance.now();
let accumulator = 0;
const SUBSTEP = 1 / 240;

function frame(now: number): void {
  const dt = Math.min(0.05, (now - lastFrame) / 1000);
  lastFrame = now;

  if (runState === 'playing') {
    accumulator += dt;
    const params = physicsParams();
    while (accumulator >= SUBSTEP) {
      const impact = stepPhysics(ball, circle, params, SUBSTEP);
      if (impact) onImpact(impact, now);
      accumulator -= SUBSTEP;
    }
    trail.push({ x: ball.x, y: ball.y });
    const maxTrail = Number(trailLengthInput.value);
    while (trail.length > maxTrail) trail.shift();

    if (sequencer.finished && finishTailUntil > 0 && now >= finishTailUntil) {
      runState = 'finished';
      finishTailUntil = 0;
      updatePlayButton();
      if (exporting) stopExport();
      else setStatus('Finished — play again, tweak the physics, or export the video.');
    }
  }

  draw(now);
  requestAnimationFrame(frame);
}

// ---------------------------------------------------------------- export

let recorder: MediaRecorder | null = null;
let recordedChunks: Blob[] = [];
let exportMimeType = '';

const MIME_CANDIDATES = [
  'video/mp4;codecs=avc1.640028,mp4a.40.2',
  'video/mp4',
  'video/webm;codecs=vp9,opus',
  'video/webm;codecs=vp8,opus',
  'video/webm',
];

function pickMimeType(): string | null {
  if (typeof MediaRecorder === 'undefined') return null;
  return MIME_CANDIDATES.find((m) => MediaRecorder.isTypeSupported(m)) ?? null;
}

function startExport(): void {
  const mimeType = pickMimeType();
  if (!mimeType || typeof canvas.captureStream !== 'function') {
    setStatus(
      'This browser cannot record canvas video (MediaRecorder unavailable). Try Chrome, Edge or Safari.',
    );
    return;
  }

  ensureAudio();
  const audioStream = synth.audioStream;
  if (!audioStream) {
    setStatus('Audio could not start, so export cannot include sound. Tap Play once, then try again.');
    return;
  }

  // Render the export at full reel resolution; preview is 540×960.
  canvas.width = 1080;
  canvas.height = 1920;

  const videoStream = canvas.captureStream(60);
  const combined = new MediaStream([
    ...videoStream.getVideoTracks(),
    ...audioStream.getAudioTracks(),
  ]);

  recordedChunks = [];
  exportMimeType = mimeType;
  recorder = new MediaRecorder(combined, {
    mimeType,
    videoBitsPerSecond: 12_000_000,
    audioBitsPerSecond: 192_000,
  });
  recorder.ondataavailable = (event) => {
    if (event.data.size > 0) recordedChunks.push(event.data);
  };
  recorder.onstop = finishExport;

  exporting = true;
  downloadRow.hidden = true;
  resetRun();
  runState = 'playing';
  updatePlayButton();
  recorder.start(250);
  const format = mimeType.includes('mp4') ? 'MP4' : 'WebM';
  setStatus(`Recording at 1080×1920 (${format}) — playing the full song. Keep this tab in front…`);
}

function stopExport(): void {
  if (recorder && recorder.state !== 'inactive') recorder.stop();
}

function finishExport(): void {
  const wasCancelled = recordedChunks.length === 0;
  exporting = false;
  recorder = null;
  canvas.width = STAGE_WIDTH;
  canvas.height = STAGE_HEIGHT;
  updatePlayButton();

  if (wasCancelled) {
    setStatus('Export cancelled.');
    return;
  }

  const blob = new Blob(recordedChunks, { type: exportMimeType });
  const extension = exportMimeType.includes('mp4') ? 'mp4' : 'webm';
  const safeTitle = currentSong.title
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
  if (downloadLink.href.startsWith('blob:')) URL.revokeObjectURL(downloadLink.href);
  downloadLink.href = URL.createObjectURL(blob);
  downloadLink.download = `bounce-reel-${safeTitle || 'song'}.${extension}`;
  downloadMeta.textContent = `${extension.toUpperCase()} · 1080×1920 · ${(blob.size / 1_048_576).toFixed(1)} MB`;
  downloadRow.hidden = false;
  setStatus('Done — your video is ready to download and post.');
}

// ---------------------------------------------------------------- wiring

function refreshOutputs(): void {
  $('gravityOut').textContent = `${gravityInput.value} px/s²`;
  $('speedOut').textContent = `${speedInput.value} px/s`;
  $('bouncinessOut').textContent = Number(bouncinessInput.value).toFixed(2);
  $('circleOut').textContent = `${circleInput.value} px`;
  $('trailOut').textContent = `${trailLengthInput.value}`;
  $('volumeOut').textContent = `${Math.round(Number(volumeInput.value) * 100)}%`;
}

function populateSongs(selectedId: string): void {
  songSelect.innerHTML = '';
  for (const song of songs) {
    const option = document.createElement('option');
    option.value = song.id;
    option.textContent = `${song.title} — ${song.composer} (${song.notes.length} notes)`;
    songSelect.appendChild(option);
  }
  songSelect.value = selectedId;
}

playBtn.addEventListener('click', () => {
  if (runState === 'playing') {
    runState = 'paused';
    updatePlayButton();
  } else {
    startPlaying();
  }
});

restartBtn.addEventListener('click', () => {
  resetRun();
  startPlaying();
});

// Any early control gesture can unlock audio so the idle groove can start
// before Play (browsers still require a user gesture).
for (const el of [songSelect, midiUpload, musicToggle, volumeInput, muteToggle]) {
  el.addEventListener('pointerdown', unlockMusic, { once: true });
}

exportBtn.addEventListener('click', startExport);
cancelExportBtn.addEventListener('click', () => {
  recordedChunks = [];
  runState = 'paused';
  stopExport();
});

songSelect.addEventListener('change', () => {
  const song = songs.find((s) => s.id === songSelect.value);
  if (!song) return;
  currentSong = song;
  runState = 'idle';
  resetRun();
  updatePlayButton();
  setStatus(`${song.title}: ${song.notes.length} notes, one per bounce.`);
  music.sync(runState, exporting);
});

midiUpload.addEventListener('change', async () => {
  const file = midiUpload.files?.[0];
  if (!file) return;
  try {
    const parsed = parseMidiFile(await file.arrayBuffer(), file.name);
    const song: Song = {
      id: `midi-${Date.now()}`,
      title: parsed.title,
      composer: 'Uploaded MIDI',
      notes: parsed.notes,
    };
    songs.push(song);
    currentSong = song;
    populateSongs(song.id);
    runState = 'idle';
    resetRun();
    updatePlayButton();
    setStatus(
      `Loaded “${parsed.title}”: ${parsed.notes.length} melody notes ` +
        `(flattened from ${parsed.sourceNoteCount} across ${parsed.trackCount} track${parsed.trackCount === 1 ? '' : 's'}). Press Play.`,
    );
  } catch (error) {
    setStatus(
      error instanceof Error
        ? `Could not read that MIDI file: ${error.message}`
        : 'Could not read that MIDI file.',
    );
  } finally {
    midiUpload.value = '';
  }
});

for (const input of [gravityInput, speedInput, bouncinessInput, trailLengthInput]) {
  input.addEventListener('input', refreshOutputs);
}
circleInput.addEventListener('input', () => {
  refreshOutputs();
  if (!shrinkingInput.checked || runState !== 'playing') {
    circle.radius = Number(circleInput.value);
  }
});
shrinkingInput.addEventListener('change', () => {
  if (!shrinkingInput.checked) circle.radius = Number(circleInput.value);
  setStatus(
    shrinkingInput.checked
      ? 'Shrinking circle on — it resets to full size on restart/export.'
      : 'Shrinking circle off.',
  );
});
volumeInput.addEventListener('input', () => {
  refreshOutputs();
  synth.setVolume(Number(volumeInput.value));
  music.setVolume(Number(volumeInput.value));
});
muteToggle.addEventListener('change', () => {
  synth.setMuted(muteToggle.checked);
  music.setMuted(muteToggle.checked);
});
musicToggle.addEventListener('change', () => {
  unlockMusic();
  music.setEnabled(musicToggle.checked);
  music.sync(runState, exporting);
  setStatus(
    musicToggle.checked
      ? 'Background groove on — fades out while the ball is playing.'
      : 'Background groove off.',
  );
});

// ---------------------------------------------------------------- init

populateSongs(currentSong.id);
refreshOutputs();
resetRun();
updatePlayButton();
setStatus('Pick a tune (or upload a MIDI file), then press Play. Background groove starts after your first tap.');

// Handy for headless verification and tinkering in devtools.
(window as unknown as { __bounceReel: unknown }).__bounceReel = {
  snapshot: () => ({
    runState,
    exporting,
    played: sequencer.played,
    total: sequencer.total,
    ball: { ...ball },
    circle: { ...circle },
    canvas: { width: canvas.width, height: canvas.height },
    mimeType: pickMimeType(),
  }),
  play: () => startPlaying(),
  restart: () => {
    resetRun();
    startPlaying();
  },
};

// ?play=1 autostarts (used for screenshots/demos); ?theme=sunset etc.
const query = new URLSearchParams(location.search);
const themeParam = query.get('theme');
if (themeParam && themeParam in THEMES) themeSelect.value = themeParam;
if (query.get('shrink') === '1') shrinkingInput.checked = true;
requestAnimationFrame(frame);
if (query.get('play') === '1') startPlaying();
