/**
 * Automated reel QA gate for Bounce Reel exports.
 * Checks licence/safeToPost gate, duration, note count, resolution, true 60fps,
 * codec compatibility, dead air, and peak loudness.
 *
 * Addresses PRJ-2382, PRJ-2407, PRJ-2471.
 */
import type { SongLicence } from '../notes';

export interface QaGateInput {
  durationSeconds: number;
  width: number;
  height: number;
  fps: number;
  videoCodec?: string;
  audioCodec?: string;
  noteCount: number;
  firstNoteTime?: number;
  maxGapSeconds?: number;
  peakDb?: number;
  licence: SongLicence;
  safeToPost: boolean;
  /** When true, copyrighted / safeToPost:false content is rejected loudly. */
  publicPost?: boolean;
  /** Optional probe values from ffprobe on the actual output file. */
  measuredFrameCount?: number;
}

export interface QaCheckResult {
  name: string;
  passed: boolean;
  severity: 'error' | 'warning';
  message: string;
}

export interface QaReport {
  passed: boolean;
  errors: QaCheckResult[];
  warnings: QaCheckResult[];
  checks: QaCheckResult[];
}

export function runQaGate(input: QaGateInput): QaReport {
  const checks: QaCheckResult[] = [];
  const push = (name: string, passed: boolean, severity: 'error' | 'warning', message: string) => {
    checks.push({ name, passed, severity, message });
  };

  // Non-negotiable licence gate for public automation
  const isPublic = input.publicPost ?? true;
  if (isPublic) {
    push(
      'licence_gate',
      input.safeToPost && input.licence !== 'copyrighted',
      'error',
      input.safeToPost
        ? `Licence '${input.licence}' is safe for public posting.`
        : `Blocked: licence '${input.licence}' has safeToPost=false.`,
    );
  } else {
    push('licence_gate', true, 'warning', `Personal mode export (${input.licence}).`);
  }

  push(
    'resolution',
    input.width >= 540 && input.height >= 960,
    'error',
    `${input.width}x${input.height}`,
  );
  push('fps', input.fps >= 59 && input.fps <= 61, 'error', `Declared FPS ${input.fps}`);

  if (input.measuredFrameCount !== undefined && input.durationSeconds > 0) {
    const measuredFps = input.measuredFrameCount / input.durationSeconds;
    push(
      'measured_60fps',
      measuredFps >= 57 && measuredFps <= 63,
      'error',
      `Measured ${measuredFps.toFixed(2)} fps from ${input.measuredFrameCount} frames`,
    );
  }

  push(
    'duration',
    input.durationSeconds >= 5 && input.durationSeconds <= 90,
    input.durationSeconds < 3 || input.durationSeconds > 120 ? 'error' : 'warning',
    `Duration ${input.durationSeconds.toFixed(2)}s`,
  );

  push(
    'note_count',
    input.noteCount >= 4,
    'error',
    `${input.noteCount} note event(s)`,
  );

  if (input.firstNoteTime !== undefined) {
    push(
      'hook_timing',
      input.firstNoteTime <= 1.2,
      'warning',
      `First note at ${input.firstNoteTime.toFixed(2)}s`,
    );
  }

  if (input.maxGapSeconds !== undefined) {
    push(
      'dead_air',
      input.maxGapSeconds <= 2.0,
      input.maxGapSeconds > 3.0 ? 'error' : 'warning',
      `Longest gap ${input.maxGapSeconds.toFixed(2)}s`,
    );
  }

  if (input.peakDb !== undefined && Number.isFinite(input.peakDb)) {
    push(
      'no_clipping',
      input.peakDb <= -0.1,
      'warning',
      `Peak loudness ${input.peakDb.toFixed(2)} dBFS`,
    );
  }

  if (input.videoCodec) {
    const ok = /avc|h264|h\.264/i.test(input.videoCodec);
    push('video_codec', ok, 'warning', `Video codec: ${input.videoCodec}`);
  }
  if (input.audioCodec) {
    const ok = /aac|mp4a/i.test(input.audioCodec);
    push('audio_codec', ok, 'warning', `Audio codec: ${input.audioCodec}`);
  }

  const errors = checks.filter((c) => !c.passed && c.severity === 'error');
  const warnings = checks.filter((c) => !c.passed && c.severity === 'warning');
  return {
    passed: errors.length === 0,
    errors,
    warnings,
    checks,
  };
}
