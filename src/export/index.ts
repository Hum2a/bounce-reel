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
  ensureAacEncoder,
  exportStyleVideo,
  pickEncodePlan,
  slugify,
  type ExportFormat,
  type ExportProgress,
  type StyleExportInput,
  type StyleExportResult,
} from './encode';
export {
  describeStyleParams,
  listValidSongIds,
  listValidStyleIds,
  listValidThemeIds,
  requireSongId,
  requireStyleById,
  requireThemeById,
  validateExportRequest,
  validateStyleParams,
  type ExportRequestValidationInput,
} from './validateExportRequest';
export {
  SUGGESTED_TITLE_MAX_CHARS,
  buildSuggestedCopy,
  buildSuggestedTitle,
  buildUploadMetadata,
  type BuildSuggestedCopyInput,
  type BuildUploadMetadataInput,
  type SuggestedUploadCopy,
  type UploadMetadata,
  type UploadSongInfo,
  type UploadStyleInfo,
} from './uploadMetadata';
