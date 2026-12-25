/**
 * Shared addictive-reel polish layer for all 15 Bounce Reel styles.
 * Provides 0-1s hook banners, note-name popups, escalating energy ramps,
 * near-miss edge highlights, stakes HUD pills, and Okabe-Ito colour-blind-safe
 * palettes (PRJ-2265..PRJ-2279, PRJ-2444, PRJ-2446).
 */
import { midiToName } from '../notes';
import { STAGE_WIDTH } from '../physics';
import { hexWithAlpha, roundRectPath } from './draw';
import type { SoundEvent, StyleFactory, StyleResetOpts, StyleScene, Theme } from './types';

/** Okabe-Ito colour-blind-safe accent palette. */
export const COLOUR_BLIND_SAFE_PALETTE = [
  '#E69F00', // orange
  '#56B4E9', // sky blue
  '#009E73', // bluish green
  '#F0E442', // yellow
  '#0072B2', // blue
  '#D55E00', // vermilion
  '#CC79A7', // reddish purple
] as const;

export interface NotePopup {
  x: number;
  y: number;
  text: string;
  born: number;
  colour: string;
}

export interface StyleOverhaulSpec {
  id: string;
  ticket: string;
  hookTemplates: readonly string[];
  stakesLabel: string;
  energyCurve: 'linear' | 'ease-in' | 'phrase-wave' | 'climax';
  peakEnergyMultiplier: number;
  safeAccentIndex: number;
}

/** Per-style retention, hook, energy, and stakes specs (PRJ-2265..PRJ-2279). */
export const STYLE_OVERHAUL_SPECS: Record<string, StyleOverhaulSpec> = {
  classic: {
    id: 'classic',
    ticket: 'PRJ-2265',
    hookTemplates: ['Wait for the final note…', 'One ball. Every note.', 'Can it finish cleanly?'],
    stakesLabel: 'PERFECT LOOP',
    energyCurve: 'phrase-wave',
    peakEnergyMultiplier: 1.18,
    safeAccentIndex: 0,
  },
  'ring-escape': {
    id: 'ring-escape',
    ticket: 'PRJ-2266',
    hookTemplates: ['Will it escape the rings?', 'One tiny gap left…', 'Escape before the last note!'],
    stakesLabel: 'RINGS LEFT',
    energyCurve: 'climax',
    peakEnergyMultiplier: 1.25,
    safeAccentIndex: 1,
  },
  grow: {
    id: 'grow',
    ticket: 'PRJ-2267',
    hookTemplates: ['Every bounce it grows bigger!', 'Wait until it fills the ring', 'Max size burst coming…'],
    stakesLabel: 'SIZE CHARGE',
    energyCurve: 'ease-in',
    peakEnergyMultiplier: 1.22,
    safeAccentIndex: 5,
  },
  'gravity-flip': {
    id: 'gravity-flip',
    ticket: 'PRJ-2268',
    hookTemplates: ['Gravity flips every hit!', 'Upside-down melody run', 'Wait for the 180° flip'],
    stakesLabel: 'GRAVITY',
    energyCurve: 'phrase-wave',
    peakEnergyMultiplier: 1.2,
    safeAccentIndex: 4,
  },
  multiply: {
    id: 'multiply',
    ticket: 'PRJ-2269',
    hookTemplates: ['Every bounce multiplies!', 'Wait for the 64-ball drop', 'Watch the screen explode'],
    stakesLabel: 'BALL COUNT',
    energyCurve: 'climax',
    peakEnergyMultiplier: 1.3,
    safeAccentIndex: 2,
  },
  'spinning-polygon': {
    id: 'spinning-polygon',
    ticket: 'PRJ-2270',
    hookTemplates: ['Spinning faster every beat', 'Watch the edges light up', 'Can it keep up?'],
    stakesLabel: 'SIDES',
    energyCurve: 'ease-in',
    peakEnergyMultiplier: 1.24,
    safeAccentIndex: 6,
  },
  'rainbow-paint': {
    id: 'rainbow-paint',
    ticket: 'PRJ-2271',
    hookTemplates: ['Can it paint 100%?', 'Every note adds colour', 'Watch the last 10% fill'],
    stakesLabel: 'PAINTED',
    energyCurve: 'linear',
    peakEnergyMultiplier: 1.15,
    safeAccentIndex: 0,
  },
  'pong-duel': {
    id: 'pong-duel',
    ticket: 'PRJ-2272',
    hookTemplates: ['First to 7 wins!', 'Watch the rally speed up', 'Who takes match point?'],
    stakesLabel: 'MATCH SCORE',
    energyCurve: 'climax',
    peakEnergyMultiplier: 1.28,
    safeAccentIndex: 1,
  },
  'bouncing-logo': {
    id: 'bouncing-logo',
    ticket: 'PRJ-2273',
    hookTemplates: ['Will it hit the corner?!', 'Wait for the exact corner…', 'Corner hit = dopamine'],
    stakesLabel: 'CORNER WATCH',
    energyCurve: 'phrase-wave',
    peakEnergyMultiplier: 1.16,
    safeAccentIndex: 3,
  },
  harmony: {
    id: 'harmony',
    ticket: 'PRJ-2274',
    hookTemplates: ['4 voices in one chord', 'Listen to the harmony lock', 'Every ball plays a part'],
    stakesLabel: 'VOICES',
    energyCurve: 'phrase-wave',
    peakEnergyMultiplier: 1.15,
    safeAccentIndex: 4,
  },
  plinko: {
    id: 'plinko',
    ticket: 'PRJ-2275',
    hookTemplates: ['Which slot wins?', 'Every peg plays a note', 'Wait for the jackpot drop'],
    stakesLabel: 'DROPS',
    energyCurve: 'linear',
    peakEnergyMultiplier: 1.18,
    safeAccentIndex: 0,
  },
  breaker: {
    id: 'breaker',
    ticket: 'PRJ-2276',
    hookTemplates: ['Break through the wall!', 'Every crack plays higher', 'Final brick standing…'],
    stakesLabel: 'WALL HP',
    energyCurve: 'climax',
    peakEnergyMultiplier: 1.26,
    safeAccentIndex: 5,
  },
  race: {
    id: 'race',
    ticket: 'PRJ-2277',
    hookTemplates: ['Photo finish coming!', 'Who crosses first?', 'Pick your winner now'],
    stakesLabel: 'LEADER',
    energyCurve: 'climax',
    peakEnergyMultiplier: 1.22,
    safeAccentIndex: 2,
  },
  'marble-run': {
    id: 'marble-run',
    ticket: 'PRJ-2278',
    hookTemplates: ['Pick a marble before drop!', 'Leader changes at the end', 'Watch the final drop'],
    stakesLabel: 'POSITION',
    energyCurve: 'ease-in',
    peakEnergyMultiplier: 1.2,
    safeAccentIndex: 1,
  },
  merge: {
    id: 'merge',
    ticket: 'PRJ-2279',
    hookTemplates: ['Can it reach max tier?', 'Almost overflowing…', 'Wait for the mega merge'],
    stakesLabel: 'MAX TIER',
    energyCurve: 'climax',
    peakEnergyMultiplier: 1.25,
    safeAccentIndex: 6,
  },
};

/** Select a deterministic hook string for a style and seed. */
export function selectHookText(styleId: string, seed: number): string {
  const spec = STYLE_OVERHAUL_SPECS[styleId];
  if (!spec || spec.hookTemplates.length === 0) return 'Wait for the ending…';
  return spec.hookTemplates[Math.abs(Math.floor(seed)) % spec.hookTemplates.length];
}

/**
 * Compute deterministic energy/speed multiplier (1.0 .. peak) tied to song
 * progress fraction 0..1.
 */
export function computeEnergyMultiplier(styleId: string, progressFraction: number): number {
  const spec = STYLE_OVERHAUL_SPECS[styleId];
  const peak = spec?.peakEnergyMultiplier ?? 1.15;
  const curve = spec?.energyCurve ?? 'linear';
  const t = Math.max(0, Math.min(1, progressFraction));
  let shaped = t;
  if (curve === 'ease-in') shaped = t * t;
  else if (curve === 'climax') shaped = t < 0.7 ? t * 0.6 : 0.42 + ((t - 0.7) / 0.3) * 0.58;
  else if (curve === 'phrase-wave') shaped = 0.5 * t + 0.5 * Math.sin(t * Math.PI);
  return 1 + (peak - 1) * Math.max(0, Math.min(1, shaped));
}

export function createNotePopup(
  x: number,
  y: number,
  midi: number,
  simTime: number,
  colour?: string,
): NotePopup {
  return {
    x,
    y,
    text: midiToName(midi),
    born: simTime,
    colour: colour ?? COLOUR_BLIND_SAFE_PALETTE[((midi % 7) + 7) % 7],
  };
}

export function drawHookBanner(
  ctx: CanvasRenderingContext2D,
  text: string,
  simTime: number,
  theme: Theme,
  showSeconds = 2.2,
): void {
  if (!text.trim() || simTime > showSeconds) return;
  const alpha = simTime < showSeconds - 0.4 ? 1 : Math.max(0, (showSeconds - simTime) / 0.4);
  ctx.save();
  ctx.globalAlpha = alpha;
  const pillW = Math.min(STAGE_WIDTH - 64, Math.max(220, text.length * 10.5 + 42));
  const x = (STAGE_WIDTH - pillW) / 2;
  const y = 162;
  ctx.fillStyle = hexWithAlpha(theme.background[1], 0.78);
  roundRectPath(ctx, x, y, pillW, 38, 19);
  ctx.fill();
  ctx.strokeStyle = hexWithAlpha(theme.ripple, 0.7);
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.textAlign = 'center';
  ctx.fillStyle = theme.text;
  ctx.font = '700 17px Inter, system-ui, sans-serif';
  ctx.fillText(text, STAGE_WIDTH / 2, y + 25, pillW - 24);
  ctx.restore();
}

export function drawNotePopups(
  ctx: CanvasRenderingContext2D,
  popups: NotePopup[],
  simTime: number,
  lifetime = 0.65,
): NotePopup[] {
  const alive = popups.filter((p) => simTime - p.born < lifetime);
  for (const p of alive) {
    const age = (simTime - p.born) / lifetime;
    ctx.save();
    ctx.globalAlpha = Math.max(0, 1 - age);
    ctx.textAlign = 'center';
    ctx.fillStyle = p.colour;
    ctx.font = '700 15px Inter, system-ui, sans-serif';
    ctx.fillText(p.text, p.x, p.y - 14 - age * 28);
    ctx.restore();
  }
  return alive;
}

const MAX_ACTIVE_POPUPS = 24;

/**
 * Wrap any StyleFactory so it automatically renders the shared 0-2.2s hook
 * banner and bounded floating note-name popups without altering its physics
 * or determinism.
 */
export function withReelPolish(factory: StyleFactory): StyleFactory {
  return {
    id: factory.id,
    title: factory.title,
    description: factory.description,
    params: factory.params,
    create(): StyleScene {
      const inner = factory.create();
      let seed = 1;
      let simTime = 0;
      let popups: NotePopup[] = [];
      const spec = STYLE_OVERHAUL_SPECS[factory.id];

      return {
        id: inner.id,
        title: inner.title,
        description: inner.description,
        params: inner.params,
        reset(opts: StyleResetOpts): void {
          seed = opts.seed;
          simTime = 0;
          popups = [];
          inner.reset(opts);
        },
        step(dt: number): SoundEvent[] {
          simTime += dt;
          const events = inner.step(dt);
          for (const ev of events) {
            if (ev.midi !== undefined) {
              const colour = spec
                ? COLOUR_BLIND_SAFE_PALETTE[spec.safeAccentIndex % COLOUR_BLIND_SAFE_PALETTE.length]
                : undefined;
              popups.push(createNotePopup(ev.x, ev.y, ev.midi, simTime, colour));
              if (popups.length > MAX_ACTIVE_POPUPS) {
                popups.splice(0, popups.length - MAX_ACTIVE_POPUPS);
              }
            }
          }
          return events;
        },
        draw(ctx: CanvasRenderingContext2D, t: number, theme: Theme): void {
          inner.draw(ctx, t, theme);
          popups = drawNotePopups(ctx, popups, t);
          const hook = inner.hookText?.() || selectHookText(factory.id, seed);
          if (hook) drawHookBanner(ctx, hook, t, theme);
        },
        isFinished(): boolean {
          return inner.isFinished();
        },
        progress: inner.progress ? () => inner.progress!() : undefined,
        hookText(): string | null {
          return inner.hookText?.() || selectHookText(factory.id, seed);
        },
        lastNoteName: inner.lastNoteName ? () => inner.lastNoteName!() : undefined,
      };
    },
  };
}
