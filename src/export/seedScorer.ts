/**
 * Deterministic seed auto-scorer & search across Bounce Reel styles.
 * Evaluates hook timing (<1s), dead-air gaps (>1.5s), duration band (15-45s),
 * note density, and endgame payoff.
 *
 * Addresses PRJ-2381.
 */
import type { Song } from '../notes';
import { defaultStyleParams, styleRegistry, type SharedPhysics } from '../styles';
import { buildStyleTimeline } from './timeline';

const DEFAULT_SHARED: SharedPhysics = {
  gravity: 900,
  bounciness: 0.96,
  targetSpeed: 620,
  circleRadius: 216,
  shrinking: false,
  shrinkRate: 4.2,
  minCircleRadius: 104,
  ballColour: '#ffd166',
  trail: true,
  trailLength: 38,
  flash: true,
};

export interface SeedScoreBreakdown {
  styleId: string;
  seed: number;
  score: number;
  durationSeconds: number;
  noteCount: number;
  firstNoteTime: number;
  maxGapSeconds: number;
  notesPerSecond: number;
  hookScore: number;
  deadAirPenalty: number;
  durationScore: number;
  densityScore: number;
  payoffScore: number;
  passed: boolean;
  reasons: string[];
}

export interface ScoreSeedOptions {
  styleId: string;
  seed: number;
  song: Song;
  styleParams?: Record<string, unknown>;
  shared?: Partial<SharedPhysics>;
  maxSeconds?: number;
  targetMinSeconds?: number;
  targetMaxSeconds?: number;
}

export function scoreSeed(options: ScoreSeedOptions): SeedScoreBreakdown {
  const factory = styleRegistry.get(options.styleId);
  const params = { ...defaultStyleParams(factory), ...(options.styleParams ?? {}) };
  const shared: SharedPhysics = { ...DEFAULT_SHARED, ...(options.shared ?? {}) };
  const maxSeconds = options.maxSeconds ?? 60;
  const minTarget = options.targetMinSeconds ?? 12;
  const maxTarget = options.targetMaxSeconds ?? 45;

  const timeline = buildStyleTimeline({
    style: factory,
    seed: options.seed,
    song: options.song,
    params,
    shared,
    maxSeconds,
  });

  const times = timeline.notes.map((n) => n.time).sort((a, b) => a - b);
  const firstNoteTime = times.length > 0 ? times[0] : timeline.duration;
  let maxGap = firstNoteTime;
  for (let i = 1; i < times.length; i++) {
    maxGap = Math.max(maxGap, times[i] - times[i - 1]);
  }

  const dur = Math.max(0.1, timeline.duration);
  const nps = times.length / dur;
  const reasons: string[] = [];

  // Hook score (0..25): first audible event within 1.0s
  let hookScore = 25;
  if (firstNoteTime > 1.0) {
    hookScore = Math.max(0, 25 - (firstNoteTime - 1.0) * 18);
    reasons.push(`Slow hook (${firstNoteTime.toFixed(2)}s > 1.0s)`);
  }

  // Dead air penalty (0..30)
  let deadAirPenalty = 0;
  if (maxGap > 1.5) {
    deadAirPenalty = Math.min(30, (maxGap - 1.5) * 15);
    reasons.push(`Dead air gap ${maxGap.toFixed(2)}s > 1.5s`);
  }

  // Duration score (0..25)
  let durationScore = 25;
  if (dur < minTarget) {
    durationScore = Math.max(0, 25 - (minTarget - dur) * 2.5);
    reasons.push(`Short duration (${dur.toFixed(1)}s < ${minTarget}s)`);
  } else if (dur > maxTarget) {
    durationScore = Math.max(0, 25 - (dur - maxTarget) * 1.5);
    reasons.push(`Long duration (${dur.toFixed(1)}s > ${maxTarget}s)`);
  }

  // Density score (0..25): ideal 1.2..6.5 notes/sec
  let densityScore = 25;
  if (nps < 1.2) {
    densityScore = Math.max(0, (nps / 1.2) * 25);
    reasons.push(`Sparse notes (${nps.toFixed(2)}/s)`);
  } else if (nps > 6.5) {
    densityScore = Math.max(5, 25 - (nps - 6.5) * 3);
    reasons.push(`Very dense (${nps.toFixed(2)}/s)`);
  }

  // Payoff score (0..25): clean finish with final note inside last 25% of reel
  const lastNote = times.length > 0 ? times[times.length - 1] : 0;
  const finishesCleanly = timeline.duration < maxSeconds;
  const payoffScore = finishesCleanly && lastNote >= dur * 0.65 ? 25 : finishesCleanly ? 16 : 8;
  if (!finishesCleanly) reasons.push('Hit maxSeconds cap before finishing');

  const raw = hookScore + durationScore + densityScore + payoffScore - deadAirPenalty;
  const score = Math.round(Math.max(0, Math.min(100, raw)));

  return {
    styleId: options.styleId,
    seed: options.seed,
    score,
    durationSeconds: Number(dur.toFixed(2)),
    noteCount: times.length,
    firstNoteTime: Number(firstNoteTime.toFixed(3)),
    maxGapSeconds: Number(maxGap.toFixed(3)),
    notesPerSecond: Number(nps.toFixed(2)),
    hookScore: Math.round(hookScore),
    deadAirPenalty: Math.round(deadAirPenalty),
    durationScore: Math.round(durationScore),
    densityScore: Math.round(densityScore),
    payoffScore: Math.round(payoffScore),
    passed: score >= 60 && maxGap <= 2.5 && firstNoteTime <= 2.0,
    reasons,
  };
}

export function searchBestSeed(
  options: Omit<ScoreSeedOptions, 'seed'> & { seeds?: number[]; count?: number },
): { best: SeedScoreBreakdown; all: SeedScoreBreakdown[] } {
  const seeds =
    options.seeds ??
    Array.from({ length: Math.max(1, Math.min(50, options.count ?? 8)) }, (_, i) => i + 1);
  const all = seeds.map((seed) => scoreSeed({ ...options, seed }));
  all.sort((a, b) => b.score - a.score || a.seed - b.seed);
  return { best: all[0], all };
}
