import { classicStyle } from './classic';
import { growStyle } from './grow';
import { gravityFlipStyle } from './gravity-flip';
import { ringEscapeStyle } from './ring-escape';
import type { StyleFactory, StyleRegistry } from './types';

const STYLES: StyleFactory[] = [
  classicStyle,
  ringEscapeStyle,
  growStyle,
  gravityFlipStyle,
];

const BY_ID = new Map(STYLES.map((s) => [s.id, s]));

export const styleRegistry: StyleRegistry = {
  list: () => [...STYLES],
  get(id: string): StyleFactory {
    const found = BY_ID.get(id);
    if (!found) {
      throw new Error(`Unknown style: ${id}`);
    }
    return found;
  },
  defaultId: () => classicStyle.id,
};

export function defaultStyleParams(factory: StyleFactory): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const p of factory.params) {
    out[p.key] = p.default;
  }
  return out;
}
