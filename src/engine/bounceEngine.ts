/**
 * Framework-agnostic Bounce Reel runtime: physics loop, canvas draw, audio,
 * and MediaRecorder export. The React shell owns chrome; this owns the stage.
 */
import {
  STAGE_HEIGHT,
  STAGE_WIDTH,
  createBall,
  stepPhysics,
  type BallState,
  type CircleState,
  type Impact,
  type PhysicsParams,
} from '../physics';
import { BUILT_IN_SONGS, NoteSequencer, midiToName, type Song } from '../notes';
import { parseMidiFile } from '../midi';
import { PianoSynth } from '../audio';
import {
  BackgroundMusic,
  loadMusicEnabled,
  type RunState,
} from '../music';
import { THEMES } from '../themes';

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
}

export interface DownloadInfo {
  url: string;
  filename: string;
  meta: string;
}

export interface BounceEngineCallbacks {
  onProgress: (played: number, total: number, noteName: string) => void;
  onStatus: (message: string) => void;
  onTransport: (state: { runState: RunState; exporting: boolean }) => void;
  onDownload: (info: DownloadInfo | null) => void;
  onSongsChange: (songs: Song[], selectedId: string) => void;
}

export interface BounceEngine {
  playToggle: () => void;
  restart: () => void;
  startExport: () => void;
  cancelExport: () => void;
  selectSong: (id: string) => void;
  loadMidiFile: (file: File) => Promise<void>;
  unlockMusic: () => void;
  notifySettingsChanged: () => void;
  dispose: () => void;
  getSnapshot: () => unknown;
}

export const DEFAULT_SETTINGS: BounceSettings = {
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
};

export function createBounceEngine(
  canvas: HTMLCanvasElement,
  settingsRef: { current: BounceSettings },
  callbacks: BounceEngineCallbacks,
): BounceEngine {
  const ctx = canvas.getContext('2d')!;
  const songs: Song[] = [...BUILT_IN_SONGS];
  let currentSong: Song = songs[0];
  let sequencer = new NoteSequencer(currentSong.notes);

  const circle: CircleState = {
    cx: STAGE_WIDTH / 2,
    cy: STAGE_HEIGHT / 2 + 30,
    radius: settingsRef.current.circleSize,
  };
  let ball: BallState = createBall(circle, settingsRef.current.speed);

  let runState: RunState = 'idle';
  let exporting = false;
  let finishTailUntil = 0;

  interface Ripple {
    x: number;
    y: number;
    born: number;
    strength: number;
  }
  let ripples: Ripple[] = [];
  let trail: Array<{ x: number; y: number }> = [];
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

  function physicsParams(): PhysicsParams {
    const s = settings();
    return {
      gravity: s.gravity,
      bounciness: s.bounciness,
      targetSpeed: s.speed,
      shrinking: s.shrinking,
      shrinkRate: 4.2,
      minCircleRadius: 104,
    };
  }

  function setStatus(message: string): void {
    callbacks.onStatus(message);
  }

  function updateProgress(): void {
    callbacks.onProgress(sequencer.played, sequencer.total, lastNoteName);
  }

  function updateTransport(): void {
    callbacks.onTransport({ runState, exporting });
    music.sync(runState, exporting);
  }

  function resetRun(): void {
    const s = settings();
    circle.radius = s.circleSize;
    ball = createBall(circle, s.speed);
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
    updateTransport();
  }

  function unlockMusic(): void {
    ensureAudio();
    music.sync(runState, exporting);
  }

  function onImpact(impact: Impact, now: number): void {
    const note = sequencer.next();
    if (note === null) return;

    const velocity = Math.min(1, Math.max(0.25, impact.speed / 750));
    synth.playNote(note, velocity);
    lastNoteName = midiToName(note);

    if (settings().flash) {
      ripples.push({ x: impact.x, y: impact.y, born: now, strength: velocity });
    }
    updateProgress();

    if (sequencer.finished) {
      finishTailUntil = now + 1600;
    }
  }

  function draw(now: number): void {
    const s = settings();
    const theme = THEMES[s.theme] ?? THEMES.dark;
    const scale = canvas.width / STAGE_WIDTH;
    ctx.setTransform(scale, 0, 0, scale, 0, 0);

    const gradient = ctx.createLinearGradient(0, 0, 0, STAGE_HEIGHT);
    gradient.addColorStop(0, theme.background[0]);
    gradient.addColorStop(1, theme.background[1]);
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, STAGE_WIDTH, STAGE_HEIGHT);

    ctx.textAlign = 'center';
    ctx.fillStyle = theme.text;
    ctx.font = '700 34px Inter, system-ui, sans-serif';
    ctx.fillText(currentSong.title, STAGE_WIDTH / 2, 108, STAGE_WIDTH - 60);
    ctx.fillStyle = theme.subtext;
    ctx.font = '400 21px Inter, system-ui, sans-serif';
    ctx.fillText(currentSong.composer, STAGE_WIDTH / 2, 142, STAGE_WIDTH - 60);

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

    if (s.trail && trail.length > 1) {
      const colour = s.ballColour;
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

    const ballGradient = ctx.createRadialGradient(
      ball.x - ball.radius * 0.35,
      ball.y - ball.radius * 0.4,
      ball.radius * 0.15,
      ball.x,
      ball.y,
      ball.radius,
    );
    ballGradient.addColorStop(0, '#ffffff');
    ballGradient.addColorStop(0.35, s.ballColour);
    ballGradient.addColorStop(1, shade(s.ballColour, -45));
    ctx.beginPath();
    ctx.arc(ball.x, ball.y, ball.radius, 0, Math.PI * 2);
    ctx.fillStyle = ballGradient;
    ctx.shadowColor = hexWithAlpha(s.ballColour, 0.65);
    ctx.shadowBlur = 26;
    ctx.fill();
    ctx.shadowBlur = 0;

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

  let lastFrame = performance.now();
  let accumulator = 0;
  const SUBSTEP = 1 / 240;

  function frame(now: number): void {
    if (disposed) return;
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
      const maxTrail = settings().trailLength;
      while (trail.length > maxTrail) trail.shift();

      if (sequencer.finished && finishTailUntil > 0 && now >= finishTailUntil) {
        runState = 'finished';
        finishTailUntil = 0;
        updateTransport();
        if (exporting) stopExport();
        else setStatus('Finished — play again, tweak the physics, or export the video.');
      }
    }

    draw(now);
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
      filename: `bounce-reel-${safeTitle || 'song'}.${extension}`,
      meta: `${extension.toUpperCase()} · 1080×1920 · ${(blob.size / 1_048_576).toFixed(1)} MB`,
    });
    setStatus('Done — your video is ready to download and post.');
  }

  function notifySettingsChanged(): void {
    const s = settings();
    synth.setVolume(s.volume);
    synth.setMuted(s.mute);
    music.setVolume(s.volume);
    music.setMuted(s.mute);
    music.setEnabled(s.music);
    music.sync(runState, exporting);

    if (!s.shrinking || runState !== 'playing') {
      circle.radius = s.circleSize;
    }
  }

  // Init
  canvas.width = STAGE_WIDTH;
  canvas.height = STAGE_HEIGHT;
  callbacks.onSongsChange(songs, currentSong.id);
  resetRun();
  updateTransport();
  setStatus('Pick a tune (or upload a MIDI file), then press Play. Background groove starts after your first tap.');

  const query = new URLSearchParams(location.search);
  const themeParam = query.get('theme');
  if (themeParam && themeParam in THEMES) {
    settingsRef.current = { ...settingsRef.current, theme: themeParam };
  }
  if (query.get('shrink') === '1') {
    settingsRef.current = { ...settingsRef.current, shrinking: true };
  }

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
      played: sequencer.played,
      total: sequencer.total,
      ball: { ...ball },
      circle: { ...circle },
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
  };

  return api;
}
