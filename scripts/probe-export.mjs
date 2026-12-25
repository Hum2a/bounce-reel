#!/usr/bin/env node
/**
 * Probe an exported MP4/WebM with ffprobe to verify true 60fps, codec,
 * resolution, and duration (PRJ-2407).
 */
import { execFileSync } from 'node:child_process';

const file = process.argv[2];
if (!file) {
  console.error('Usage: node scripts/probe-export.mjs <video-file>');
  process.exit(1);
}

try {
  const raw = execFileSync(
    'ffprobe',
    ['-v', 'error', '-print_format', 'json', '-show_format', '-show_streams', file],
    { encoding: 'utf8' },
  );
  const info = JSON.parse(raw);
  const video = (info.streams ?? []).find((s) => s.codec_type === 'video');
  const audio = (info.streams ?? []).find((s) => s.codec_type === 'audio');
  const duration = Number(info.format?.duration ?? video?.duration ?? 0);
  const frames = Number(video?.nb_frames ?? 0);
  const measuredFps = duration > 0 && frames > 0 ? frames / duration : 0;
  console.log(
    JSON.stringify(
      {
        file,
        duration,
        width: video?.width,
        height: video?.height,
        videoCodec: video?.codec_name,
        audioCodec: audio?.codec_name,
        frames,
        measuredFps: Number(measuredFps.toFixed(2)),
        ok60fps: measuredFps >= 57 && measuredFps <= 63,
      },
      null,
      2,
    ),
  );
} catch (err) {
  console.error('ffprobe failed (ensure ffmpeg/ffprobe is installed):', err.message);
  process.exit(2);
}
