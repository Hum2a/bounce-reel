/**
 * Perf & export utilities: codec negotiation matrix, aspect-ratio/4K presets,
 * phase timing profiler, ETA estimator, partial trim/loop window helper,
 * and adaptive memory guardrails (PRJ-2407..PRJ-2431).
 */

export interface CodecPreference {
  container: 'mp4' | 'webm';
  video: string;
  audio: string;
  description: string;
}

export const CODEC_NEGOTIATION_MATRIX: readonly CodecPreference[] = [
  { container: 'mp4', video: 'avc1.640028', audio: 'mp4a.40.2', description: 'H.264 High + AAC (default Shorts/Reels/TikTok)' },
  { container: 'mp4', video: 'avc1.42E01E', audio: 'mp4a.40.2', description: 'H.264 Baseline + AAC (universal fallback)' },
  { container: 'webm', video: 'vp09.00.10.08', audio: 'opus', description: 'VP9 + Opus (auto WebM fallback)' },
  { container: 'webm', video: 'av01.0.08M.08', audio: 'opus', description: 'AV1 + Opus (modern compact fallback)' },
];

export type ExportAspectId = 'vertical-1080' | 'vertical-4k' | 'square-1080' | 'landscape-1080' | 'landscape-4k';

export interface AspectPreset {
  id: ExportAspectId;
  label: string;
  width: number;
  height: number;
  fps: 60;
}

export const EXPORT_ASPECT_PRESETS: Record<ExportAspectId, AspectPreset> = {
  'vertical-1080': { id: 'vertical-1080', label: '9:16 HD (1080×1920)', width: 1080, height: 1920, fps: 60 },
  'vertical-4k': { id: 'vertical-4k', label: '9:16 4K (2160×3840)', width: 2160, height: 3840, fps: 60 },
  'square-1080': { id: 'square-1080', label: '1:1 Square (1080×1080)', width: 1080, height: 1080, fps: 60 },
  'landscape-1080': { id: 'landscape-1080', label: '16:9 HD (1920×1080)', width: 1920, height: 1080, fps: 60 },
  'landscape-4k': { id: 'landscape-4k', label: '16:9 4K (3840×2160)', width: 3840, height: 2160, fps: 60 },
};

export function clampTrimWindow(
  totalDuration: number,
  startSec = 0,
  endSec?: number,
): { startSec: number; endSec: number; duration: number } {
  const safeTotal = Math.max(0.1, totalDuration);
  const start = Math.max(0, Math.min(safeTotal - 0.1, startSec));
  const end = Math.max(start + 0.1, Math.min(safeTotal, endSec ?? safeTotal));
  return { startSec: Number(start.toFixed(3)), endSec: Number(end.toFixed(3)), duration: Number((end - start).toFixed(3)) };
}

export function estimateExportEtaSeconds(
  elapsedSeconds: number,
  completedFrames: number,
  totalFrames: number,
): number | null {
  if (completedFrames <= 0 || totalFrames <= completedFrames || elapsedSeconds <= 0) return null;
  const rate = completedFrames / elapsedSeconds;
  return Number(((totalFrames - completedFrames) / rate).toFixed(1));
}

export function recommendMaxParticles(ballCount: number, isMobile = false): number {
  const base = isMobile ? 48 : 120;
  if (ballCount > 128) return Math.min(base, 24);
  if (ballCount > 48) return Math.min(base, 48);
  return base;
}

export class PhaseProfiler {
  private readonly totals = new Map<string, number>();

  record(phase: string, durationMs: number): void {
    this.totals.set(phase, (this.totals.get(phase) ?? 0) + Math.max(0, durationMs));
  }

  snapshot(): Record<string, number> {
    const out: Record<string, number> = {};
    for (const [k, v] of this.totals) out[k] = Number(v.toFixed(2));
    return out;
  }
}
