/**
 * Framework-agnostic Bounce Reel runtime: StyleScene loop, audio, and
 * deterministic offline export. The React shell owns chrome; this owns the stage.
 */
import { STAGE_HEIGHT, STAGE_WIDTH } from '../physics';
import {
  BUILT_IN_SONGS,
  defaultSong,
  listSongs,
  midiToName,
  requireSongById,
  type ListSongsOptions,
  type Song,
  type SongCatalogueEntry,
} from '../notes';
import { parseMidiBase64, parseMidiFile } from '../midi';
import { PianoSynth } from '../audio';
import { playAudition, type AuditionHandle } from '../preview';
import {
  BackgroundMusic,
  loadMusicEnabled,
  type RunState,
} from '../music';
import { BACKGROUND_THEMES, THEMES } from '../themes';
import {
  defaultStyleParams,
  styleRegistry,
  type SharedPhysics,
  type StyleFactory,
  type StyleParam,
  type StyleScene,
} from '../styles';
import {
  PHYSICS_SUBSTEP,
  buildUploadMetadata,
  exportStyleVideo,
  requireThemeById,
  validateExportRequest,
  type ExportFormat,
  type ExportProgress,
  type StyleExportResult,
  type UploadMetadata,
} from '../export';

export interface BounceReelProgress extends ExportProgress {}

export interface BounceReelLastError {
  message: string;
  name: string;
}

type BounceReelWindow = Window & {
  __bounceReel?: Record<string, unknown>;
  __bounceReelProgress?: BounceReelProgress;
  __bounceReelLastError?: BounceReelLastError;
  __bounceReelLastExport?: AutomationExportResponse;
};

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
  /** Tune audition (original-tempo preview) started or stopped. */
  onAudition: (playing: boolean) => void;
}

export interface AutomationMelody {
  title: string;
  composer?: string;
  notes: number[];
}

export interface AutomationExportRequest {
  style?: string;
  seed?: number;
  /** Built-in song id (e.g. 'canon', 'mountain-king'). Preferred over copying notes. */
  song?: string;
  melody?: AutomationMelody;
  /**
   * Raw .mid/.midi file as standard base64. Parsed with the same flattening as
   * UI upload (`parseMidiFile`). Mutually exclusive with `song` and `melody`.
   * Optional `title` / `composer` override on-video captions.
   */
  midiBase64?: string;
  /** On-video title override when using `midiBase64`. */
  title?: string;
  /** On-video composer override when using `midiBase64` (empty clears it). */
  composer?: string;
  styleParams?: Record<string, unknown>;
  gravity?: number;
  speed?: number;
  bounciness?: number;
  circleSize?: number;
  shrinking?: boolean;
  theme?: string;
  ballColour?: string;
  trail?: boolean;
  trailLength?: number;
  flash?: boolean;
  volume?: number;
  /** Preferred container: `mp4` (default, H.264+AAC) or `auto` (may fall back to WebM). */
  format?: ExportFormat;
  includeBackgroundMusic?: boolean;
  onProgress?: (progress: ExportProgress) => void;
  /**
   * Abort the export after this many milliseconds.
   * Rejects with a timeout error; also abortable via `cancelExport()`.
   */
  timeoutMs?: number;
}

export interface AutomationExportResponse {
  blob: Blob;
  filename: string;
  mimeType: 'video/mp4' | 'video/webm';
  width: number;
  height: number;
  fps: number;
  duration: number;
  videoCodec: string;
  audioCodec: string;
  format: ExportFormat;
  styleId: string;
  seed: number;
  songId: string;
  songTitle: string;
  licence: Song['licence'];
  safeToPost: boolean;
  /** Ready-to-post Shorts metadata (also written as `<out>.json` by the CLI). */
  upload: UploadMetadata;
  notes: Array<{ time: number; midi?: number; velocity: number; frameIndex: number }>;
  base64: string;
  objectUrl: string;
}

export interface StyleCatalogueEntry {
  id: string;
  title: string;
  description: string;
  params: StyleParam[];
}

export interface ThemeCatalogueEntry {
  id: string;
  label: string;
  blurb: string;
}

export interface BounceEngine {
  playToggle: () => void;
  restart: () => void;
  startExport: () => void;
  cancelExport: () => void;
  selectSong: (id: string) => void;
  /** Play the song's notes at the transcribed tempo (audition). */
  auditionSong: (song: Song) => void;
  stopAudition: () => void;
  loadMidiFile: (file: File) => Promise<void>;
  loadMelody: (melody: AutomationMelody) => Song;
  setStyle: (id: string, nextSeed?: number) => void;
  setStyleParam: (key: string, value: unknown) => void;
  setSeed: (seed: number) => void;
  unlockMusic: () => void;
  notifySettingsChanged: () => void;
  exportVideo: (request?: AutomationExportRequest) => Promise<AutomationExportResponse>;
  listSongs: (options?: ListSongsOptions) => SongCatalogueEntry[];
  listStyles: () => StyleCatalogueEntry[];
  listThemes: () => ThemeCatalogueEntry[];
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
  let currentSong: Song = defaultSong();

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

  let audition: AuditionHandle | null = null;

  /** Stop any running audition. Safe to call at any time. */
  function stopAudition(): void {
    audition?.stop();
  }

  /**
   * Play the song's notes at the tempo they were transcribed from. This is
   * a listening aid only — the bounce engine ignores timings entirely.
   */
  function auditionSong(song: Song): void {
    stopAudition();
    if (song.notes.length === 0) {
      callbacks.onAudition(false);
      return;
    }
    ensureAudio();
    // Duck the idle groove so the melody being judged is the only thing playing.
    music.sync('playing', exporting);
    const token: { handle: AuditionHandle | null } = { handle: null };
    token.handle = playAudition(synth, song, {
      onEnd: () => {
        if (audition !== token.handle) return;
        audition = null;
        music.sync(runState, exporting);
        callbacks.onAudition(false);
      },
    });
    audition = token.handle;
    callbacks.onAudition(true);
  }

  function startPlaying(): void {
    stopAudition();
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
  let exportAbort: AbortController | null = null;

  function frame(now: number): void {
    if (disposed) return;
    const dt = Math.min(0.05, (now - lastFrame) / 1000);
    lastFrame = now;

    if (runState === 'playing' && !exporting) {
      accumulator += dt;
      while (accumulator >= PHYSICS_SUBSTEP) {
        const events = scene.step(PHYSICS_SUBSTEP);
        simTime += PHYSICS_SUBSTEP;
        onSoundEvents(events);
        accumulator -= PHYSICS_SUBSTEP;
      }
      updateProgress();

      if (scene.isFinished()) {
        runState = 'finished';
        updateTransport();
        setStatus('Finished — play again, tweak the physics, or export the video.');
      }
    }

    drawFrame();
    raf = requestAnimationFrame(frame);
  }

  function presentDownload(result: StyleExportResult): void {
    const url = URL.createObjectURL(result.blob);
    const label = result.mimeType.includes('mp4') ? 'MP4' : 'WebM';
    callbacks.onDownload({
      url,
      filename: result.filename,
      meta:
        `${label} · ${result.videoCodec.toUpperCase()}+${result.audioCodec.toUpperCase()} · ` +
        `${result.width}×${result.height} · ${(result.blob.size / 1_048_576).toFixed(1)} MB`,
    });
  }

  function bounceWindow(): BounceReelWindow {
    return window as BounceReelWindow;
  }

  function publishProgress(progress: ExportProgress): void {
    const snapshot: BounceReelProgress = { ...progress };
    bounceWindow().__bounceReelProgress = snapshot;
    window.dispatchEvent(
      new CustomEvent('bouncereel:progress', { detail: snapshot }),
    );
  }

  function publishLastError(error: unknown): void {
    const err = error instanceof Error ? error : new Error(String(error));
    bounceWindow().__bounceReelLastError = {
      message: err.message,
      name: err.name,
    };
  }

  function clearLastError(): void {
    bounceWindow().__bounceReelLastError = undefined;
  }

  async function runExport(
    overrides: Partial<AutomationExportRequest> = {},
    options: { strict?: boolean } = {},
  ): Promise<StyleExportResult> {
    if (exporting) {
      const busy = new Error(
        'An export is already in progress. Wait for it to finish, or call cancelExport() first.',
      );
      publishLastError(busy);
      throw busy;
    }

    if (options.strict) {
      validateExportRequest({
        style: overrides.style,
        theme: overrides.theme,
        song: overrides.song,
        styleParams: overrides.styleParams,
        fallbackStyleId: overrides.style ?? settings().styleId,
      });
    }

    exportAbort = new AbortController();
    let timeoutId: ReturnType<typeof setTimeout> | undefined;
    let timedOut = false;
    const timeoutMs =
      overrides.timeoutMs !== undefined &&
      Number.isFinite(overrides.timeoutMs) &&
      overrides.timeoutMs > 0
        ? overrides.timeoutMs
        : undefined;
    if (timeoutMs !== undefined) {
      timeoutId = setTimeout(() => {
        timedOut = true;
        exportAbort?.abort();
      }, timeoutMs);
    }

    exporting = true;
    clearLastError();
    callbacks.onDownload(null);
    runState = 'paused';
    updateTransport();
    setStatus('Exporting 1080×1920 video (deterministic, faster than real time)…');

    const s = settings();
    const styleId = overrides.style ?? s.styleId;
    const exportSeed = overrides.seed ?? s.seed;
    const melody = overrides.melody;
    let song: Song = currentSong;
    if (overrides.song) {
      song = requireSongById(overrides.song);
      currentSong = song;
      callbacks.onSongsChange(songs, song.id);
    } else if (melody) {
      song = {
        id: `export-${Date.now()}`,
        title: melody.title.trim(),
        composer: (melody.composer ?? '').trim(),
        notes: melody.notes.map((n) => Math.round(Number(n))),
        licence: 'original',
        safeToPost: true,
      };
    }

    const shared: SharedPhysics = {
      gravity: overrides.gravity ?? s.gravity,
      bounciness: overrides.bounciness ?? s.bounciness,
      targetSpeed: overrides.speed ?? s.speed,
      circleRadius: overrides.circleSize ?? s.circleSize,
      shrinking: overrides.shrinking ?? s.shrinking,
      shrinkRate: 4.2,
      minCircleRadius: 104,
      ballColour: overrides.ballColour ?? s.ballColour,
      trail: overrides.trail ?? s.trail,
      trailLength: overrides.trailLength ?? s.trailLength,
      flash: overrides.flash ?? s.flash,
    };

    const themeKey = overrides.theme ?? s.theme;
    // Strict export paths validate theme first; UI / preview still fall back.
    const theme = options.strict
      ? requireThemeById(themeKey)
      : (THEMES[themeKey] ?? THEMES.dark);
    const params = {
      ...defaultStyleParams(styleRegistry.get(styleId)),
      ...s.styleParams,
      ...overrides.styleParams,
    };
    const volume =
      s.mute && overrides.volume === undefined ? 0 : (overrides.volume ?? s.volume);

    try {
      const result = await exportStyleVideo({
        style: styleId,
        seed: exportSeed,
        song,
        params,
        shared,
        theme,
        volume,
        format: overrides.format ?? 'mp4',
        includeBackgroundMusic: overrides.includeBackgroundMusic ?? false,
        signal: exportAbort.signal,
        onProgress: (p: ExportProgress) => {
          publishProgress(p);
          setStatus(p.message);
          if (p.frameCount && p.frame != null) {
            callbacks.onProgress({
              label: `Export frame ${p.frame} of ${p.frameCount}`,
              fraction: p.ratio,
              noteName: '',
            });
          }
          overrides.onProgress?.(p);
        },
      });
      presentDownload(result);
      setStatus(
        `Done — your ${result.mimeType.includes('mp4') ? 'MP4' : 'WebM'} is ready to download and post.`,
      );
      return result;
    } catch (error) {
      if (timedOut && timeoutMs !== undefined) {
        const timeoutError = new Error(`Export timed out after ${timeoutMs}ms.`);
        timeoutError.name = 'TimeoutError';
        publishLastError(timeoutError);
        setStatus(timeoutError.message);
        throw timeoutError;
      }
      publishLastError(error);
      if (error instanceof DOMException && error.name === 'AbortError') {
        setStatus('Export cancelled.');
        throw error;
      }
      const message = error instanceof Error ? error.message : 'Export failed.';
      setStatus(message);
      throw error;
    } finally {
      if (timeoutId !== undefined) clearTimeout(timeoutId);
      exporting = false;
      exportAbort = null;
      canvas.width = STAGE_WIDTH;
      canvas.height = STAGE_HEIGHT;
      updateProgress();
      updateTransport();
    }
  }

  function selectSongById(id: string): void {
    stopAudition();
    const song = songs.find((s) => s.id === id);
    if (!song) return;
    currentSong = song;
    runState = 'idle';
    resetRun();
    updateTransport();
    const safety = song.safeToPost ? 'safe to post' : 'personal use only — not safe to post';
    setStatus(`${song.title}: ${song.notes.length} notes, one per bounce (${safety}).`);
    music.sync(runState, exporting);
  }

  function startExport(): void {
    stopAudition();
    void runExport().catch(() => {
      /* status already set */
    });
  }

  function cancelExport(): void {
    exportAbort?.abort();
  }

  async function blobToBase64(blob: Blob): Promise<string> {
    const buffer = await blob.arrayBuffer();
    const bytes = new Uint8Array(buffer);
    const chunk = 0x8000;
    let binary = '';
    for (let i = 0; i < bytes.length; i += chunk) {
      binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
    }
    return btoa(binary);
  }

  function loadMelody(melody: AutomationMelody): Song {
    if (!melody.title?.trim()) {
      throw new Error('Programmatic tunes need a non-empty title for the on-video display.');
    }
    if (!Array.isArray(melody.notes) || melody.notes.length === 0) {
      throw new Error('Melody notes must be a non-empty array of MIDI numbers.');
    }
    const song: Song = {
      id: `prog-${Date.now()}`,
      title: melody.title.trim(),
      composer: (melody.composer ?? '').trim(),
      group: 'Automation',
      notes: melody.notes.map((n) => Math.round(Number(n))),
      licence: 'original',
      safeToPost: true,
    };
    songs.push(song);
    currentSong = song;
    stopAudition();
    callbacks.onSongsChange(songs, song.id);
    runState = 'idle';
    resetRun();
    updateTransport();
    return song;
  }

  function uploadMetadataFor(
    song: Song,
    style: StyleFactory,
    result: Pick<StyleExportResult, 'duration' | 'videoCodec' | 'audioCodec' | 'seed' | 'styleId'>,
  ): UploadMetadata {
    return buildUploadMetadata({
      song: {
        id: song.id,
        title: song.title,
        composer: song.composer,
        licence: song.licence,
        safeToPost: song.safeToPost,
      },
      style: {
        id: result.styleId || style.id,
        title: style.title,
      },
      seed: result.seed,
      duration: result.duration,
      videoCodec: result.videoCodec,
      audioCodec: result.audioCodec,
    });
  }

  async function exportVideo(
    request: AutomationExportRequest = {},
  ): Promise<AutomationExportResponse> {
    try {
      const songSources = [request.song, request.melody, request.midiBase64].filter(
        (v) => v !== undefined && v !== null && v !== '',
      );
      if (songSources.length > 1) {
        throw new Error('Use only one of song, melody, or midiBase64.');
      }

      // Strict: reject unknown ids / bad styleParams before mutating engine state.
      // Song id is only checked when provided — melody / midiBase64 have no catalogue id.
      validateExportRequest({
        style: request.style,
        theme: request.theme,
        song: request.song,
        styleParams: request.styleParams,
        fallbackStyleId: request.style ?? settings().styleId,
      });

      if (request.song) {
        const song = requireSongById(request.song);
        currentSong = song;
        callbacks.onSongsChange(songs, song.id);
      } else if (request.melody) {
        loadMelody(request.melody);
      } else if (request.midiBase64) {
        const parsed = parseMidiBase64(request.midiBase64, {
          title: request.title,
          composer: request.composer,
        });
        loadMelody({
          title: parsed.title,
          composer: parsed.composer,
          notes: parsed.notes,
        });
      }
      if (request.style) setStyle(request.style, request.seed);
      else if (request.seed !== undefined) setSeed(request.seed);

      const result = await runExport(request, { strict: true });
      const objectUrl = URL.createObjectURL(result.blob);
      const exportedSong = currentSong;
      return {
        blob: result.blob,
        filename: result.filename,
        mimeType: result.mimeType,
        width: result.width,
        height: result.height,
        fps: result.fps,
        duration: result.duration,
        videoCodec: result.videoCodec,
        audioCodec: result.audioCodec,
        format: result.format,
        styleId: result.styleId,
        seed: result.seed,
        songId: exportedSong.id,
        songTitle: exportedSong.title,
        licence: exportedSong.licence,
        safeToPost: exportedSong.safeToPost,
        upload: uploadMetadataFor(exportedSong, currentFactory, result),
        notes: result.notes.map((n) => ({
          time: n.time,
          midi: n.midi,
          velocity: n.velocity,
          frameIndex: n.frameIndex,
        })),
        base64: await blobToBase64(result.blob),
        objectUrl,
      };
    } catch (error) {
      publishLastError(error);
      throw error;
    }
  }

  function catalogueStyles(): StyleCatalogueEntry[] {
    return styleRegistry.list().map((factory) => ({
      id: factory.id,
      title: factory.title,
      description: factory.description,
      params: factory.params,
    }));
  }

  function catalogueThemes(): ThemeCatalogueEntry[] {
    return BACKGROUND_THEMES.map((theme) => ({
      id: theme.id,
      label: theme.label,
      blurb: theme.blurb,
    }));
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
  const songParam = query.get('song');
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

  if (songParam) {
    try {
      currentSong = requireSongById(songParam);
    } catch (error) {
      setStatus(error instanceof Error ? error.message : 'Unknown song id.');
    }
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
    cancelExport,
    selectSong: selectSongById,
    auditionSong,
    stopAudition,
    loadMidiFile: async (file: File) => {
      try {
        const parsed = parseMidiFile(await file.arrayBuffer(), file.name);
        const song: Song = {
          id: `midi-${Date.now()}`,
          title: parsed.title,
          composer: parsed.composer,
          group: 'Uploads',
          notes: parsed.notes,
          licence: 'original',
          safeToPost: true,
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
    loadMelody,
    setStyle,
    setStyleParam,
    setSeed,
    unlockMusic,
    notifySettingsChanged,
    exportVideo,
    listSongs,
    listStyles: catalogueStyles,
    listThemes: catalogueThemes,
    dispose: () => {
      stopAudition();
      disposed = true;
      cancelAnimationFrame(raf);
      exportAbort?.abort();
    },
    getSnapshot: () => ({
      runState,
      exporting,
      style: currentFactory.id,
      seed: settings().seed,
      simTime,
      song: {
        id: currentSong.id,
        title: currentSong.title,
        composer: currentSong.composer,
        licence: currentSong.licence,
        safeToPost: currentSong.safeToPost,
      },
      progress: scene.progress?.() ?? null,
      finished: scene.isFinished(),
      canvas: { width: canvas.width, height: canvas.height },
    }),
  };

  bounceWindow().__bounceReel = {
    ...api,
    snapshot: () => api.getSnapshot(),
    play: () => startPlaying(),
    restart: () => {
      resetRun();
      startPlaying();
    },
    /** Abort the in-flight export (same as the UI Cancel button). */
    cancelExport,
  };

  if (query.get('export') === '1') {
    const titleOverride = query.get('title');
    const timeoutRaw = query.get('timeoutMs');
    const timeoutMs =
      timeoutRaw && Number.isFinite(Number(timeoutRaw))
        ? Number(timeoutRaw)
        : undefined;

    void (async () => {
      try {
        // URL-mode exports are strict: unknown ?style= / ?theme= / ?song= fail loudly
        // (normal page loads still use the lenient fallbacks applied during init).
        const request: AutomationExportRequest = {
          ...(styleParam ? { style: styleParam } : {}),
          ...(themeParam ? { theme: themeParam } : {}),
          ...(timeoutMs !== undefined ? { timeoutMs } : {}),
        };

        if (titleOverride) {
          request.melody = {
            title: titleOverride,
            composer: currentSong.composer,
            notes: [...currentSong.notes],
          };
        } else if (songParam) {
          request.song = songParam;
        }

        validateExportRequest({
          style: request.style,
          theme: request.theme,
          song: request.song,
          fallbackStyleId: request.style ?? settings().styleId,
        });

        const result = await runExport(request, { strict: true });
        bounceWindow().__bounceReelLastExport = {
          blob: result.blob,
          filename: result.filename,
          mimeType: result.mimeType,
          width: result.width,
          height: result.height,
          fps: result.fps,
          duration: result.duration,
          videoCodec: result.videoCodec,
          audioCodec: result.audioCodec,
          format: result.format,
          styleId: result.styleId,
          seed: result.seed,
          songId: currentSong.id,
          songTitle: currentSong.title,
          licence: currentSong.licence,
          safeToPost: currentSong.safeToPost,
          upload: uploadMetadataFor(currentSong, currentFactory, result),
          notes: result.notes.map((n) => ({
            time: n.time,
            midi: n.midi,
            velocity: n.velocity,
            frameIndex: n.frameIndex,
          })),
          base64: await blobToBase64(result.blob),
          objectUrl: URL.createObjectURL(result.blob),
        };
        document.documentElement.dataset.exportReady = '1';
      } catch (error) {
        publishLastError(error);
        document.documentElement.dataset.exportReady = 'error';
      }
    })();
  }

  return api;
}
