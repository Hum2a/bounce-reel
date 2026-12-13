import './style.css';
import { STAGE_HEIGHT, STAGE_WIDTH } from './physics';
import { BUILT_IN_SONGS, midiToName, type Song } from './notes';
import { parseMidiFile } from './midi';
import { PianoSynth } from './audio';
import {
  BackgroundMusic,
  loadMusicEnabled,
  type RunState,
} from './music';
import {
  defaultStyleParams,
  styleRegistry,
  type SharedPhysics,
  type StyleFactory,
  type StyleParam,
  type StyleScene,
  type Theme,
} from './styles';

// ---------------------------------------------------------------- themes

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
const styleSelect = $<HTMLSelectElement>('styleSelect');
const styleDescription = $('styleDescription');
const styleParamsEl = $('styleParams');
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

let currentFactory: StyleFactory = styleRegistry.get(styleRegistry.defaultId());
let styleParams: Record<string, unknown> = defaultStyleParams(currentFactory);
let scene: StyleScene = currentFactory.create();
let seed = 1;

let runState: RunState = 'idle';
let exporting = false;
let simTime = 0;
let lastNoteName = '';

const synth = new PianoSynth();
const music = new BackgroundMusic();
musicToggle.checked = loadMusicEnabled();
music.setEnabled(musicToggle.checked);

function ensureAudio(): void {
  const audioCtx = synth.ensureContext();
  const speakers = synth.speakersInput;
  if (speakers) music.attach(audioCtx, speakers);
  synth.setVolume(Number(volumeInput.value));
  synth.setMuted(muteToggle.checked);
  music.setVolume(Number(volumeInput.value));
  music.setMuted(muteToggle.checked);
  music.setEnabled(musicToggle.checked);
  music.sync(runState, exporting);
}

function sharedPhysics(): SharedPhysics {
  return {
    gravity: Number(gravityInput.value),
    bounciness: Number(bouncinessInput.value),
    targetSpeed: Number(speedInput.value),
    circleRadius: Number(circleInput.value),
    shrinking: shrinkingInput.checked,
    shrinkRate: 4.2,
    minCircleRadius: 104,
    ballColour: ballColourInput.value,
    trail: trailToggle.checked,
    trailLength: Number(trailLengthInput.value),
    flash: flashToggle.checked,
  };
}

function setStatus(message: string): void {
  statusEl.textContent = message;
}

function updateProgress(): void {
  const prog = scene.progress?.() ?? { label: '', fraction: 0 };
  progressText.textContent = prog.label || '—';
  progressFill.style.width = `${Math.min(100, Math.max(0, prog.fraction * 100))}%`;
  const note = scene.lastNoteName?.() || lastNoteName;
  nowPlaying.textContent = note ? `♪ ${note}` : '';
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
  simTime = 0;
  lastNoteName = '';
  scene.reset({
    seed,
    song: currentSong,
    params: { ...styleParams },
    shared: sharedPhysics(),
  });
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

function onSoundEvents(
  events: ReturnType<StyleScene['step']>,
): void {
  for (const ev of events) {
    if (ev.midi === undefined) continue;
    synth.playNote(ev.midi, ev.velocity);
    lastNoteName = midiToName(ev.midi);
  }
  if (events.length > 0) updateProgress();
}

// ---------------------------------------------------------------- style picker

function populateStyles(selectedId: string): void {
  styleSelect.innerHTML = '';
  for (const factory of styleRegistry.list()) {
    const option = document.createElement('option');
    option.value = factory.id;
    option.textContent = factory.title;
    styleSelect.appendChild(option);
  }
  styleSelect.value = selectedId;
}

function renderStyleParams(): void {
  styleParamsEl.innerHTML = '';
  styleDescription.textContent = currentFactory.description;

  // Classic uses the shared Physics shrinking toggle; hide that row for other styles? Keep it always.
  for (const param of currentFactory.params) {
    styleParamsEl.appendChild(buildParamControl(param));
  }
}

function buildParamControl(param: StyleParam): HTMLElement {
  const value = styleParams[param.key] ?? param.default;

  if (param.type === 'toggle') {
    const label = document.createElement('label');
    label.className = 'toggle';
    const input = document.createElement('input');
    input.type = 'checkbox';
    input.checked = Boolean(value);
    input.addEventListener('change', () => {
      styleParams[param.key] = input.checked;
      if (runState !== 'playing') {
        resetRun();
        drawFrame();
      }
    });
    const span = document.createElement('span');
    span.textContent = param.label;
    label.append(input, span);
    return label;
  }

  if (param.type === 'select') {
    const label = document.createElement('label');
    label.className = 'field';
    const span = document.createElement('span');
    span.textContent = param.label;
    const select = document.createElement('select');
    for (const opt of param.options ?? []) {
      const option = document.createElement('option');
      option.value = opt.value;
      option.textContent = opt.label;
      select.appendChild(option);
    }
    select.value = String(value);
    select.addEventListener('change', () => {
      styleParams[param.key] = select.value;
      if (runState !== 'playing') {
        resetRun();
        drawFrame();
      }
    });
    label.append(span, select);
    return label;
  }

  if (param.type === 'color') {
    const label = document.createElement('label');
    label.className = 'field colour-field';
    const span = document.createElement('span');
    span.textContent = param.label;
    const input = document.createElement('input');
    input.type = 'color';
    input.value = String(value);
    input.addEventListener('input', () => {
      styleParams[param.key] = input.value;
    });
    label.append(span, input);
    return label;
  }

  // range (default) or text treated as range if min/max present
  const label = document.createElement('label');
  label.className = 'field slider';
  const span = document.createElement('span');
  const output = document.createElement('output');
  output.textContent = String(value);
  span.append(param.label + ' ', output);
  const input = document.createElement('input');
  input.type = 'range';
  input.min = String(param.min ?? 0);
  input.max = String(param.max ?? 100);
  input.step = String(param.step ?? 1);
  input.value = String(value);
  input.addEventListener('input', () => {
    const n = Number(input.value);
    styleParams[param.key] = n;
    output.textContent = String(n);
  });
  label.append(span, input);
  return label;
}

function setStyle(id: string, nextSeed?: number): void {
  const factory = styleRegistry.list().find((s) => s.id === id) ?? styleRegistry.get(styleRegistry.defaultId());
  currentFactory = factory;
  styleParams = defaultStyleParams(factory);
  scene = factory.create();
  if (nextSeed !== undefined) seed = nextSeed;
  styleSelect.value = factory.id;
  renderStyleParams();
  runState = 'idle';
  resetRun();
  updatePlayButton();
  setStatus(`${factory.title}: ${factory.description}`);
}

// ---------------------------------------------------------------- render

function drawFrame(): void {
  const theme = THEMES[themeSelect.value] ?? THEMES.dark;
  const scale = canvas.width / STAGE_WIDTH;
  ctx.setTransform(scale, 0, 0, scale, 0, 0);
  scene.draw(ctx, simTime, theme);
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
    while (accumulator >= SUBSTEP) {
      const events = scene.step(SUBSTEP);
      simTime += SUBSTEP;
      onSoundEvents(events);
      accumulator -= SUBSTEP;
    }
    updateProgress();

    if (scene.isFinished()) {
      runState = 'finished';
      updatePlayButton();
      if (exporting) stopExport();
      else setStatus('Finished — play again, tweak the physics, or export the video.');
    }
  }

  drawFrame();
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
  downloadLink.download = `bounce-reel-${currentFactory.id}-${safeTitle || 'song'}.${extension}`;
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
for (const el of [songSelect, styleSelect, midiUpload, musicToggle, volumeInput, muteToggle]) {
  el.addEventListener('pointerdown', unlockMusic, { once: true });
}

exportBtn.addEventListener('click', startExport);
cancelExportBtn.addEventListener('click', () => {
  recordedChunks = [];
  runState = 'paused';
  stopExport();
});

styleSelect.addEventListener('change', () => {
  setStyle(styleSelect.value);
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
  if (runState !== 'playing') {
    resetRun();
    drawFrame();
  }
});
shrinkingInput.addEventListener('change', () => {
  if (runState !== 'playing') {
    resetRun();
    drawFrame();
  }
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

const query = new URLSearchParams(location.search);
const styleParam = query.get('style');
const seedParam = query.get('seed');
if (seedParam && Number.isFinite(Number(seedParam))) {
  seed = Number(seedParam) >>> 0 || 1;
}
const initialStyleId =
  styleParam && styleRegistry.list().some((s) => s.id === styleParam)
    ? styleParam
    : styleRegistry.defaultId();

populateSongs(currentSong.id);
populateStyles(initialStyleId);
setStyle(initialStyleId, seed);
refreshOutputs();
updatePlayButton();

const themeParam = query.get('theme');
if (themeParam && themeParam in THEMES) themeSelect.value = themeParam;
if (query.get('shrink') === '1') shrinkingInput.checked = true;

setStatus(
  'Pick a style and tune (or upload a MIDI file), then press Play. Background groove starts after your first tap.',
);

// Handy for headless verification and tinkering in devtools.
(window as unknown as { __bounceReel: unknown }).__bounceReel = {
  snapshot: () => ({
    runState,
    exporting,
    style: currentFactory.id,
    seed,
    simTime,
    progress: scene.progress?.() ?? null,
    finished: scene.isFinished(),
    canvas: { width: canvas.width, height: canvas.height },
    mimeType: pickMimeType(),
  }),
  play: () => startPlaying(),
  restart: () => {
    resetRun();
    startPlaying();
  },
  setStyle: (id: string, nextSeed?: number) => setStyle(id, nextSeed),
};

requestAnimationFrame(frame);
if (query.get('play') === '1') startPlaying();
