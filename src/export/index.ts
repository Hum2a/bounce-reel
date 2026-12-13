/**
 * Deterministic offline export — framework-agnostic entry points.
 * Import from here in vanilla main.ts or a future React engine host.
 */
export {
  EXPORT_FPS,
  PHYSICS_SUBSTEP,
  audioVisualOffsetSeconds,
  buildStyleTimeline,
  forEachStyleFrame,
  notesAlignedToFrames,
  type StyleTimeline,
  type StyleTimelineOptions,
  type TimedSoundEvent,
} from './timeline';
export {
  EXPORT_HEIGHT,
  EXPORT_WIDTH,
  exportStyleVideo,
  slugify,
  type ExportProgress,
  type StyleExportInput,
  type StyleExportResult,
} from './encode';
