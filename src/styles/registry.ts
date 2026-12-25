import { bouncingLogoStyle } from './bouncing-logo';
import { breakerStyle } from './breaker';
import { classicStyle } from './classic';
import { growStyle } from './grow';
import { gravityFlipStyle } from './gravity-flip';
import { harmonyStyle } from './harmony';
import { marbleRunStyle } from './marble-run';
import { mergeStyle } from './merge';
import { multiplyStyle } from './multiply';
import { plinkoStyle } from './plinko';
import { pongDuelStyle } from './pong-duel';
import { raceStyle } from './race';
import { rainbowPaintStyle } from './rainbow-paint';
import { ringEscapeStyle } from './ring-escape';
import { NEW_FORMAT_STYLES } from './formats/catalog';
import { withReelPolish } from './reelPolish';
import { spinningPolygonStyle } from './spinning-polygon';
import type { StyleFactory, StyleRegistry } from './types';

const STYLES: StyleFactory[] = [
  classicStyle,
  withReelPolish(ringEscapeStyle),
  withReelPolish(growStyle),
  withReelPolish(gravityFlipStyle),
  withReelPolish(multiplyStyle),
  withReelPolish(spinningPolygonStyle),
  withReelPolish(rainbowPaintStyle),
  withReelPolish(pongDuelStyle),
  withReelPolish(bouncingLogoStyle),
  withReelPolish(harmonyStyle),
  withReelPolish(plinkoStyle),
  withReelPolish(breakerStyle),
  withReelPolish(raceStyle),
  withReelPolish(marbleRunStyle),
  withReelPolish(mergeStyle),
  ...NEW_FORMAT_STYLES,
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
