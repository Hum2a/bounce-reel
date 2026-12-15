/**
 * Deterministic offline video encode for any StyleScene.
 *
 * Framework-agnostic: depends only on styles/, audio helpers, and Mediabunny.
 * The host shell (vanilla or React) supplies song/style/seed/settings.
 */
import {
  AudioBufferSource,
  BufferTarget,
  CanvasSource,
  Mp4OutputFormat,
  Output,
  Quality,
  WebMOutputFormat,
  canEncodeAudio,
  canEncodeVideo,
  type AudioCodec,
  type VideoCodec,
} from 'mediabunny';
import { renderMelodyOffline } from '../audio';
import { STAGE_WIDTH } from '../physics';
import type { Song } from '../notes';
import type { SharedPhysics, Theme } from '../styles';
import {
  EXPORT_FPS,
  buildStyleTimeline,
  forEachStyleFrame,
  type StyleTimeline,
  type TimedSoundEvent,
} from './timeline';

export const EXPORT_WIDTH = 1080;
export const EXPORT_HEIGHT = 1920;

/** Preferred container. `mp4` (default) requires H.264+AAC; `auto` may fall back to WebM. */
export type ExportFormat = 'mp4' | 'auto';

export interface ExportProgress {
  phase: 'simulate' | 'audio' | 'video' | 'mux' | 'done';
  ratio: number;
  frame?: number;
  frameCount?: number;
  message: string;
}

export interface StyleExportInput {
  style: string;
  seed: number;
  song: Song;
  params?: Record<string, unknown>;
  shared: SharedPhysics;
  theme: Theme;
  /** Piano master volume 0..1. */
  volume: number;
  fps?: number;
  /**
   * Output container preference. Defaults to `mp4` (H.264 + AAC).
   * Use `auto` to allow VP9/AV1 + Opus WebM when MP4 codecs are unavailable.
   */
  format?: ExportFormat;
  /**
   * Background music stays out unless explicitly enabled.
   * Enabling currently rejects so files stay bounce-melody-only.
   */
  includeBackgroundMusic?: boolean;
  signal?: AbortSignal;
  onProgress?: (progress: ExportProgress) => void;
}

export interface StyleExportResult {
  blob: Blob;
  filename: string;
  mimeType: 'video/mp4' | 'video/webm';
  width: number;
  height: number;
  fps: number;
  duration: number;
  videoCodec: VideoCodec;
  audioCodec: AudioCodec;
  /** Requested format preference (defaults applied). */
  format: ExportFormat;
  styleId: string;
  seed: number;
  notes: TimedSoundEvent[];
  events: TimedSoundEvent[];
  timeline: StyleTimeline;
}

interface EncodePlan {
  container: 'mp4' | 'webm';
  videoCodec: VideoCodec;
  audioCodec: AudioCodec;
  mimeType: 'video/mp4' | 'video/webm';
  extension: 'mp4' | 'webm';
  fullCodecString?: string;
}

let aacEncoderRegistered = false;

/**
 * Linux Chromium often cannot encode AAC natively. Register Mediabunny's WASM
 * AAC encoder once so H.264 + AAC MP4 is available whenever AVC is.
 */
export async function ensureAacEncoder(): Promise<void> {
  if (aacEncoderRegistered) return;
  if (await canEncodeAudio('aac')) {
    aacEncoderRegistered = true;
    return;
  }
  const { registerAacEncoder } = await import('@mediabunny/aac-encoder');
  registerAacEncoder();
  aacEncoderRegistered = true;
}

export async function pickEncodePlan(format: ExportFormat = 'mp4'): Promise<EncodePlan> {
  await ensureAacEncoder();

  if ((await canEncodeVideo('avc')) && (await canEncodeAudio('aac'))) {
    return {
      container: 'mp4',
      videoCodec: 'avc',
      audioCodec: 'aac',
      mimeType: 'video/mp4',
      extension: 'mp4',
      fullCodecString: 'avc1.640028',
    };
  }

  if (format === 'mp4') {
    throw new Error(
      'This browser cannot encode H.264 + AAC for MP4 (even with the WASM AAC polyfill). ' +
        'Try Chrome/Edge, or pass format: "auto" and remux with ffmpeg.',
    );
  }

  if ((await canEncodeVideo('vp9')) && (await canEncodeAudio('opus'))) {
    return {
      container: 'webm',
      videoCodec: 'vp9',
      audioCodec: 'opus',
      mimeType: 'video/webm',
      extension: 'webm',
    };
  }
  if ((await canEncodeVideo('av1')) && (await canEncodeAudio('opus'))) {
    return {
      container: 'webm',
      videoCodec: 'av1',
      audioCodec: 'opus',
      mimeType: 'video/webm',
      extension: 'webm',
    };
  }
  throw new Error(
    'This browser cannot encode video+audio with WebCodecs (need H.264+AAC or VP9+Opus). Try Chrome or Edge.',
  );
}

export async function exportStyleVideo(input: StyleExportInput): Promise<StyleExportResult> {
  if (input.includeBackgroundMusic) {
    throw new Error(
      'Background music in exports is not enabled yet. Omit includeBackgroundMusic (or set it false).',
    );
  }

  const format: ExportFormat = input.format ?? 'mp4';
  const fps = input.fps ?? EXPORT_FPS;
  report(input, { phase: 'simulate', ratio: 0.02, message: 'Preparing style timeline…' });

  const plan = await pickEncodePlan(format);
  if (input.signal?.aborted) throw abortError();

  // Pass 1: pure schedule (cheap) so offline audio knows duration + note-ons.
  const preview = buildStyleTimeline({
    style: input.style,
    seed: input.seed,
    song: input.song,
    params: input.params,
    shared: input.shared,
    fps,
  });

  report(input, {
    phase: 'audio',
    ratio: 0.08,
    message: 'Rendering audio offline…',
  });

  const audioNotes = preview.notes.map((n) => ({
    time: n.time,
    midi: n.midi!,
    velocity: n.velocity,
  }));
  const audioBuffer = await renderMelodyOffline(audioNotes, preview.duration, {
    volume: input.volume,
    sampleRate: 48_000,
  });

  if (input.signal?.aborted) throw abortError();

  report(input, {
    phase: 'video',
    ratio: 0.12,
    frame: 0,
    frameCount: preview.frameCount,
    message: `Encoding ${preview.frameCount} frames (${plan.videoCodec}+${plan.audioCodec} → ${plan.extension.toUpperCase()})…`,
  });

  // HTMLCanvasElement so StyleScene.draw's CanvasRenderingContext2D type fits.
  const canvas = document.createElement('canvas');
  canvas.width = EXPORT_WIDTH;
  canvas.height = EXPORT_HEIGHT;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Could not get a 2D canvas context for export.');

  const output = new Output({
    format:
      plan.container === 'mp4'
        ? new Mp4OutputFormat({ fastStart: 'in-memory' })
        : new WebMOutputFormat(),
    target: new BufferTarget(),
  });

  const videoSource = new CanvasSource(canvas, {
    codec: plan.videoCodec,
    quality: new Quality({ bitrate: 12_000_000, bitrateMode: 'constant' }),
    keyFrameInterval: 2,
    latencyMode: 'quality',
    ...(plan.fullCodecString ? { fullCodecString: plan.fullCodecString } : {}),
  });

  const audioSource = new AudioBufferSource({
    codec: plan.audioCodec,
    quality: new Quality({ bitrate: 192_000, bitrateMode: 'constant' }),
  });

  output.addVideoTrack(videoSource, { frameRate: fps });
  output.addAudioTrack(audioSource);
  output.setMetadataTags({
    title: input.song.title,
    artist: input.song.composer || 'Bounce Reel',
    comment: `Bounce Reel deterministic export · style=${input.style} · seed=${input.seed}`,
  });

  await output.start();
  await audioSource.add(audioBuffer);
  audioSource.close();

  const frameDuration = 1 / fps;
  let lastFrame = -1;

  const timeline = await forEachStyleFrame(
    {
      style: input.style,
      seed: input.seed,
      song: input.song,
      params: input.params,
      shared: input.shared,
      fps,
      theme: input.theme,
    },
    async ({ frameIndex, simTime, scene }) => {
      if (input.signal?.aborted) {
        await output.cancel();
        throw abortError();
      }

      const scale = canvas.width / STAGE_WIDTH;
      ctx.setTransform(scale, 0, 0, scale, 0, 0);
      scene.draw(ctx, simTime, input.theme);

      await videoSource.add(simTime, frameDuration);
      lastFrame = frameIndex;

      if (frameIndex % 5 === 0 || frameIndex === preview.frameCount - 1) {
        const ratio = 0.12 + 0.8 * ((frameIndex + 1) / Math.max(1, preview.frameCount));
        report(input, {
          phase: 'video',
          ratio,
          frame: frameIndex + 1,
          frameCount: preview.frameCount,
          message: `Encoding frame ${frameIndex + 1} / ${preview.frameCount}…`,
        });
        await yieldToBrowser();
      }
    },
  );

  videoSource.close();

  report(input, { phase: 'mux', ratio: 0.95, message: `Finalising ${plan.extension.toUpperCase()}…` });
  await output.finalize();

  const buffer = output.target.buffer;
  if (!buffer) throw new Error('Muxer produced an empty buffer.');

  const blob = new Blob([buffer], { type: plan.mimeType });
  const filename =
    `bounce-reel-${timeline.styleId}-${slugify(input.song.title) || 'song'}.${plan.extension}`;

  report(input, {
    phase: 'done',
    ratio: 1,
    frame: lastFrame + 1,
    frameCount: timeline.frameCount,
    message: 'Export complete.',
  });

  return {
    blob,
    filename,
    mimeType: plan.mimeType,
    width: EXPORT_WIDTH,
    height: EXPORT_HEIGHT,
    fps,
    duration: timeline.duration,
    videoCodec: plan.videoCodec,
    audioCodec: plan.audioCodec,
    format,
    styleId: timeline.styleId,
    seed: timeline.seed,
    notes: timeline.notes,
    events: timeline.events,
    timeline,
  };
}

function report(input: StyleExportInput, progress: ExportProgress): void {
  input.onProgress?.(progress);
}

function abortError(): DOMException {
  return new DOMException('Export cancelled.', 'AbortError');
}

function yieldToBrowser(): Promise<void> {
  return new Promise((resolve) => {
    if (typeof requestAnimationFrame === 'function') requestAnimationFrame(() => resolve());
    else setTimeout(resolve, 0);
  });
}

export function slugify(title: string): string {
  return title
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
}
