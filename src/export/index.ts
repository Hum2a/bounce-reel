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
export {
  scoreSeed,
  searchBestSeed,
  type ScoreSeedOptions,
  type SeedScoreBreakdown,
} from './seedScorer';
export {
  runQaGate,
  type QaCheckResult,
  type QaGateInput,
  type QaReport,
} from './qaGate';
export {
  PLATFORM_PRESETS,
  buildSrtSidecar,
  generateAbVariants,
  generateCaptions,
  type AbVariantSpec,
  type CaptionBundle,
  type PlatformExportPreset,
  type SocialPlatform,
  type SubtitleCue,
} from './captions';
export {
  computeRenderHash,
  getPendingJobs,
  migrateJobSpecToV2,
  type BatchCheckpoint,
  type BatchSpecV2,
  type ExportJobV2,
} from './jobSpecV2';
export {
  CODEC_NEGOTIATION_MATRIX,
  EXPORT_ASPECT_PRESETS,
  PhaseProfiler,
  clampTrimWindow,
  estimateExportEtaSeconds,
  recommendMaxParticles,
  type AspectPreset,
  type CodecPreference,
  type ExportAspectId,
} from './perfExport';
