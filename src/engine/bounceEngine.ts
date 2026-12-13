/**
 * Framework-agnostic Bounce Reel runtime: StyleScene loop, audio, and
 * MediaRecorder export. The React shell owns chrome; this owns the stage.
 */
import { STAGE_HEIGHT, STAGE_WIDTH } from '../physics';
import { BUILT_IN_SONGS, midiToName, type Song } from '../notes';
import { parseMidiFile } from '../midi';
import { PianoSynth } from '../audio';
import {
  BackgroundMusic,
  loadMusicEnabled,
  type RunState,
} from '../music';
import { THEMES } from '../themes';
import {
  defaultStyleParams,
  styleRegistry,
  type SharedPhysics,
  type StyleFactory,
  type StyleScene,
} from '../styles';

export interface BounceSettings {
  gravity: number;
  speed: number;
  bounciness: number;
  circleSize: number;
  shrinking: boolean;
  theme: string;
  ballColour: string;
  trail: boolean;
  trailLength: number;
  flash: boolean;
  volume: number;
  mute: boolean;
  music: boolean;
  styleId: string;
  styleParams: Record<string, unknown>;
  seed: number;
}

export interface DownloadInfo {
  url: string;
  filename: string;
  meta: string;
}

export interface ProgressInfo {
  label: string;
  fraction: number;
  noteName: string;
}

export interface BounceEngineCallbacks {
  onProgress: (info: ProgressInfo) => void;
  onStatus: (message: string) => void;
  onTransport: (state: { runState: RunState; exporting: boolean }) => void;
  onDownload: (info: DownloadInfo | null) => void;
  onSongsChange: (songs: Song[], selectedId: string) => void;
  onStyleChange: (factory: StyleFactory, params: Record<string, unknown>, seed: number) => void;
}

export interface BounceEngine {
  playToggle: () => void;
  restart: () => void;
  startExport: () => void;
  cancelExport: () => void;
  selectSong: (id: string) => void;
  loadMidiFile: (file: File) => Promise<void>;
  setStyle: (id: string, nextSeed?: number) => void;
  setStyleParam: (key: string, value: unknown) => void;
  setSeed: (seed: number) => void;
  unlockMusic: () => void;
  notifySettingsChanged: () => void;
  dispose: () => void;
  getSnapshot: () => unknown;
}

export function createDefaultSettings(): BounceSettings {
  const factory = styleRegistry.get(styleRegistry.defaultId());
  return {
    gravity: 900,
    speed: 620,
    bounciness: 0.96,
    circleSize: 216,
    shrinking: false,
    theme: 'dark',
    ballColour: '#ffd166',
    trail: true,
    trailLength: 38,
    flash: true,
    volume: 0.8,
    mute: false,
    music: true,
    styleId: factory.id,
    styleParams: defaultStyleParams(factory),
    seed: 1,
  };
}

export const DEFAULT_SETTINGS: BounceSettings = createDefaultSettings();

export function createBounceEngine(
  canvas: HTMLCanvasElement,
  settingsRef: { current: BounceSettings },
  callbacks: BounceEngineCallbacks,
): BounceEngine {
  const ctx = canvas.getContext('2d')!;
  const songs: Song[] = [...BUILT_IN_SONGS];
  let currentSong: Song = songs[0];

  let currentFactory: StyleFactory = styleRegistry.get(settingsRef.current.styleId);
  let scene: StyleScene = currentFactory.create();
  let runState: RunState = 'idle';
  let exporting = false;
  let simTime = 0;
  let lastNoteName = '';

  const synth = new PianoSynth();
  const music = new BackgroundMusic();
  const initialMusic = loadMusicEnabled();
  settingsRef.current = { ...settingsRef.current, music: initialMusic };
  music.setEnabled(initialMusic);

  let disposed = false;
  let raf = 0;

  function settings(): BounceSettings {
    return settingsRef.current;
  }

  function ensureAudio(): void {
    const audioCtx = synth.ensureContext();
    const speakers = synth.speakersInput;
    if (speakers) music.attach(audioCtx, speakers);
    const s = settings();
    synth.setVolume(s.volume);
    synth.setMuted(s.mute);
    music.setVolume(s.volume);
    music.setMuted(s.mute);
    music.setEnabled(s.music);
    music.sync(runState, exporting);
  }

  function sharedPhysics(): SharedPhysics {
    const s = settings();
    return {
      gravity: s.gravity,
      bounciness: s.bounciness,
      targetSpeed: s.speed,
      circleRadius: s.circleSize,
      shrinking: s.shrinking,
      shrinkRate: 4.2,
      minCircleRadius: 104,
      ballColour: s.ballColour,
      trail: s.trail,
      trailLength: s.trailLength,
      flash: s.flash,
    };
  }

  function setStatus(message: string): void {
    callbacks.onStatus(message);
  }

  function updateProgress(): void {
    const prog = scene.progress?.() ?? { label: '—', fraction: 0 };
    const note = scene.lastNoteName?.() || lastNoteName;
    callbacks.onProgress({
      label: prog.label || '—',
      fraction: prog.fraction,
      noteName: note,
    });
  }

  function updateTransport(): void {
    callbacks.onTransport({ runState, exporting });
    music.sync(runState, exporting);
  }

  function emitStyleChange(): void {
    const s = settings();
    callbacks.onStyleChange(currentFactory, { ...s.styleParams }, s.seed);
  }

  function resetRun(): void {
    const s = settings();
    simTime = 0;
    lastNoteName = '';
    scene.reset({
      seed: s.seed,
      song: currentSong,
      params: { ...s.styleParams },
      shared: sharedPhysics(),
    });
    updateProgress();
  }

  function startPlaying(): void {
    ensureAudio();
    if (runState === 'finished' || runState === 'idle') resetRun();
    runState = 'playing';
    updateTransport();
  }

  function unlockMusic(): void {
    ensureAudio();
    music.sync(runState, exporting);
  }

  function onSoundEvents(events: ReturnType<StyleScene['step']>): void {
    for (const ev of events) {
      if (ev.midi === undefined) continue;
      synth.playNote(ev.midi, ev.velocity);
      lastNoteName = midiToName(ev.midi);
    }
    if (events.length > 0) updateProgress();
  }

  function drawFrame(): void {
    const theme = THEMES[settings().theme] ?? THEMES.dark;
    const scale = canvas.width / STAGE_WIDTH;
    ctx.setTransform(scale, 0, 0, scale, 0, 0);
    scene.draw(ctx, simTime, theme);
  }

  let lastFrame = performance.now();
  let accumulator = 0;
  const SUBSTEP = 1 / 240;

  function frame(now: number): void {
    if (disposed) return;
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
        updateTransport();
        if (exporting) stopExport();
        else setStatus('Finished — play again, tweak the physics, or export the video.');
      }
    }

    drawFrame();
    raf = requestAnimationFrame(frame);
  }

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
    callbacks.onDownload(null);
    resetRun();
    runState = 'playing';
    updateTransport();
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
    updateTransport();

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
    const url = URL.createObjectURL(blob);
    callbacks.onDownload({
      url,
      filename: `bounce-reel-${currentFactory.id}-${safeTitle || 'song'}.${extension}`,
      meta: `${extension.toUpperCase()} · 1080×1920 · ${(blob.size / 1_048_576).toFixed(1)} MB`,
    });
    setStatus('Done — your video is ready to download and post.');
  }

  function setStyle(id: string, nextSeed?: number): void {
    const factory =
      styleRegistry.list().find((s) => s.id === id) ??
      styleRegistry.get(styleRegistry.defaultId());
    currentFactory = factory;
    scene = factory.create();
    const params = defaultStyleParams(factory);
    const seed =
      nextSeed !== undefined
        ? nextSeed >>> 0 || 1
        : settings().seed;
    settingsRef.current = {
      ...settingsRef.current,
      styleId: factory.id,
      styleParams: params,
      seed,
    };
    emitStyleChange();
    runState = 'idle';
    resetRun();
    updateTransport();
    setStatus(`${factory.title}: ${factory.description}`);
  }

  function setStyleParam(key: string, value: unknown): void {
    const nextParams = { ...settings().styleParams, [key]: value };
    settingsRef.current = { ...settingsRef.current, styleParams: nextParams };
    emitStyleChange();
    if (runState !== 'playing') {
      resetRun();
      drawFrame();
    }
  }

  function setSeed(seed: number): void {
    const next = seed >>> 0 || 1;
    settingsRef.current = { ...settingsRef.current, seed: next };
    emitStyleChange();
    if (runState !== 'playing') {
      resetRun();
      drawFrame();
    }
  }

  function notifySettingsChanged(): void {
    const s = settings();
    synth.setVolume(s.volume);
    synth.setMuted(s.mute);
    music.setVolume(s.volume);
    music.setMuted(s.mute);
    music.setEnabled(s.music);
    music.sync(runState, exporting);

    if (runState !== 'playing') {
      resetRun();
      drawFrame();
    }
  }

  // Init from URL + settings
  canvas.width = STAGE_WIDTH;
  canvas.height = STAGE_HEIGHT;

  const query = new URLSearchParams(location.search);
  const styleParam = query.get('style');
  const seedParam = query.get('seed');
  let seed = settings().seed;
  if (seedParam && Number.isFinite(Number(seedParam))) {
    seed = Number(seedParam) >>> 0 || 1;
  }
  const initialStyleId =
    styleParam && styleRegistry.list().some((s) => s.id === styleParam)
      ? styleParam
      : settings().styleId && styleRegistry.list().some((s) => s.id === settings().styleId)
        ? settings().styleId
        : styleRegistry.defaultId();

  const themeParam = query.get('theme');
  if (themeParam && themeParam in THEMES) {
    settingsRef.current = { ...settingsRef.current, theme: themeParam };
  }
  if (query.get('shrink') === '1') {
    settingsRef.current = { ...settingsRef.current, shrinking: true };
  }

  currentFactory = styleRegistry.get(initialStyleId);
  scene = currentFactory.create();
  settingsRef.current = {
    ...settingsRef.current,
    styleId: currentFactory.id,
    styleParams: defaultStyleParams(currentFactory),
    seed,
  };

  callbacks.onSongsChange(songs, currentSong.id);
  emitStyleChange();
  resetRun();
  updateTransport();
  setStatus(
    'Pick a style and tune (or upload a MIDI file), then press Play. Background groove starts after your first tap.',
  );

  raf = requestAnimationFrame(frame);
  if (query.get('play') === '1') startPlaying();

  const api: BounceEngine = {
    playToggle: () => {
      if (runState === 'playing') {
        runState = 'paused';
        updateTransport();
      } else {
        startPlaying();
      }
    },
    restart: () => {
      resetRun();
      startPlaying();
    },
    startExport,
    cancelExport: () => {
      recordedChunks = [];
      runState = 'paused';
      stopExport();
    },
    selectSong: (id: string) => {
      const song = songs.find((s) => s.id === id);
      if (!song) return;
      currentSong = song;
      runState = 'idle';
      resetRun();
      updateTransport();
      setStatus(`${song.title}: ${song.notes.length} notes, one per bounce.`);
      music.sync(runState, exporting);
    },
    loadMidiFile: async (file: File) => {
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
        callbacks.onSongsChange(songs, song.id);
        runState = 'idle';
        resetRun();
        updateTransport();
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
      }
    },
    setStyle,
    setStyleParam,
    setSeed,
    unlockMusic,
    notifySettingsChanged,
    dispose: () => {
      disposed = true;
      cancelAnimationFrame(raf);
      if (recorder && recorder.state !== 'inactive') {
        try {
          recorder.stop();
        } catch {
          /* ignore */
        }
      }
    },
    getSnapshot: () => ({
      runState,
      exporting,
      style: currentFactory.id,
      seed: settings().seed,
      simTime,
      progress: scene.progress?.() ?? null,
      finished: scene.isFinished(),
      canvas: { width: canvas.width, height: canvas.height },
      mimeType: pickMimeType(),
    }),
  };

  (window as unknown as { __bounceReel: unknown }).__bounceReel = {
    snapshot: () => api.getSnapshot(),
    play: () => startPlaying(),
    restart: () => {
      resetRun();
      startPlaying();
    },
    setStyle: (id: string, nextSeed?: number) => setStyle(id, nextSeed),
  };

  return api;
}
