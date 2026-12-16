/**
 * Strict validation for automated exports (`exportVideo` / `?export=1`).
 * Unknown style/theme/song ids and out-of-range styleParams fail loudly.
 * Normal UI page loads keep their lenient fallbacks elsewhere.
 */
import { getSongById, BUILT_IN_SONGS } from '../notes';
import { THEMES } from '../themes';
import { styleRegistry, type StyleFactory, type StyleParam } from '../styles';

export interface ExportRequestValidationInput {
  style?: string;
  theme?: string;
  song?: string;
  /** Params to check; validated against `style` or `fallbackStyleId`. */
  styleParams?: Record<string, unknown>;
  /**
   * Style id used when validating `styleParams` if `style` is omitted
   * (current engine style).
   */
  fallbackStyleId?: string;
}

export function listValidStyleIds(): string[] {
  return styleRegistry.list().map((s) => s.id);
}

export function listValidThemeIds(): string[] {
  return Object.keys(THEMES);
}

export function listValidSongIds(): string[] {
  return BUILT_IN_SONGS.map((s) => s.id);
}

export function requireStyleById(id: string): StyleFactory {
  const factory = styleRegistry.list().find((s) => s.id === id);
  if (!factory) {
    throw new Error(`Unknown style '${id}'. Valid: ${listValidStyleIds().join(', ')}`);
  }
  return factory;
}

export function requireThemeById(id: string): (typeof THEMES)[string] {
  const theme = THEMES[id];
  if (!theme) {
    throw new Error(`Unknown theme '${id}'. Valid: ${listValidThemeIds().join(', ')}`);
  }
  return theme;
}

export function requireSongId(id: string): void {
  if (!getSongById(id)) {
    throw new Error(`Unknown song '${id}'. Valid: ${listValidSongIds().join(', ')}`);
  }
}

function describeParam(param: StyleParam): string {
  if (param.type === 'range') {
    const min = param.min ?? 0;
    const max = param.max ?? 100;
    return `${param.key} (range ${min}..${max})`;
  }
  if (param.type === 'select') {
    const values = (param.options ?? []).map((o) => o.value).join(', ');
    return `${param.key} (select: ${values})`;
  }
  if (param.type === 'toggle') return `${param.key} (toggle)`;
  if (param.type === 'color') return `${param.key} (color)`;
  return `${param.key} (text)`;
}

export function validateStyleParams(
  styleId: string,
  styleParams: Record<string, unknown>,
): void {
  const factory = requireStyleById(styleId);
  const byKey = new Map(factory.params.map((p) => [p.key, p]));
  const validKeys = factory.params.map((p) => p.key);

  for (const key of Object.keys(styleParams)) {
    const param = byKey.get(key);
    if (!param) {
      const hint =
        validKeys.length > 0
          ? `Valid keys for '${styleId}': ${validKeys.join(', ')}`
          : `Style '${styleId}' has no styleParams`;
      throw new Error(`Unknown styleParam '${key}' for style '${styleId}'. ${hint}`);
    }

    const value = styleParams[key];

    if (param.type === 'range') {
      if (typeof value !== 'number' || !Number.isFinite(value)) {
        throw new Error(
          `styleParams.${key} must be a finite number for style '${styleId}' (got ${JSON.stringify(value)}).`,
        );
      }
      const min = param.min ?? Number.NEGATIVE_INFINITY;
      const max = param.max ?? Number.POSITIVE_INFINITY;
      if (value < min || value > max) {
        throw new Error(
          `styleParams.${key} out of range for style '${styleId}': got ${value}, expected ${min}..${max}.`,
        );
      }
    } else if (param.type === 'toggle') {
      if (typeof value !== 'boolean') {
        throw new Error(
          `styleParams.${key} must be a boolean for style '${styleId}' (got ${JSON.stringify(value)}).`,
        );
      }
    } else if (param.type === 'select') {
      const allowed = (param.options ?? []).map((o) => o.value);
      if (typeof value !== 'string' || !allowed.includes(value)) {
        throw new Error(
          `styleParams.${key} must be one of ${allowed.join(', ')} for style '${styleId}' (got ${JSON.stringify(value)}).`,
        );
      }
    } else if (param.type === 'color' || param.type === 'text') {
      if (typeof value !== 'string') {
        throw new Error(
          `styleParams.${key} must be a string for style '${styleId}' (got ${JSON.stringify(value)}).`,
        );
      }
    }
  }
}

/**
 * Validate fields used by automated exports. Omits undefined fields.
 * Throws Error with a clear message listing valid ids / ranges.
 *
 * `song` is optional: melody / midiBase64 exports have no catalogue song id,
 * so callers only pass `song` when using a built-in id.
 */
export function validateExportRequest(input: ExportRequestValidationInput): void {
  if (input.style !== undefined) {
    requireStyleById(input.style);
  }
  if (input.theme !== undefined) {
    requireThemeById(input.theme);
  }
  if (input.song !== undefined) {
    requireSongId(input.song);
  }
  if (input.styleParams !== undefined) {
    if (
      input.styleParams === null ||
      typeof input.styleParams !== 'object' ||
      Array.isArray(input.styleParams)
    ) {
      throw new Error('styleParams must be a JSON object.');
    }
    const styleId = input.style ?? input.fallbackStyleId;
    if (!styleId) {
      throw new Error('styleParams require a style id to validate against.');
    }
    validateStyleParams(styleId, input.styleParams);
  }
}

/** Human-readable catalogue of a style's params (for docs / errors). */
export function describeStyleParams(styleId: string): string[] {
  return requireStyleById(styleId).params.map(describeParam);
}
