/**
 * Re-export job-spec helpers for the headless CLI (Node loads the TS source).
 * Schema: docs/export-job.schema.json
 */
export {
  SUPPORTED_VERSION,
  THEME_IDS,
  FORMAT_IDS,
  validateJobOptions,
  validateExportJobSpec,
  mergeJobWithDefaults,
  resolveJobPaths,
  jobToCliOptions,
  loadExportJobSpec,
  mapPool,
  buildResultsSummary,
} from '../src/export/jobSpec.ts';
