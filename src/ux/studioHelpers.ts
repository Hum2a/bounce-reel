/**
 * Studio UX helpers: undo/redo history stack, shareable URL state encoding,
 * photosensitivity/reduced-motion flash guard, safe-area guides, and keyboard
 * shortcut catalogue (PRJ-2432..PRJ-2461).
 */

export class HistoryStack<T> {
  private past: T[] = [];
  private future: T[] = [];

  constructor(private current: T, private readonly maxSize = 50) {}

  get value(): T {
    return this.current;
  }

  get canUndo(): boolean {
    return this.past.length > 0;
  }

  get canRedo(): boolean {
    return this.future.length > 0;
  }

  push(next: T): T {
    this.past.push(this.current);
    if (this.past.length > this.maxSize) this.past.shift();
    this.current = next;
    this.future = [];
    return this.current;
  }

  undo(): T {
    if (!this.canUndo) return this.current;
    this.future.push(this.current);
    this.current = this.past.pop()!;
    return this.current;
  }

  redo(): T {
    if (!this.canRedo) return this.current;
    this.past.push(this.current);
    this.current = this.future.pop()!;
    return this.current;
  }
}

export interface ShareableProjectState {
  style: string;
  seed: number;
  theme: string;
  song?: string;
  shrink?: boolean;
}

export function encodeShareQuery(state: ShareableProjectState): string {
  const params = new URLSearchParams();
  params.set('style', state.style);
  params.set('seed', String(state.seed));
  params.set('theme', state.theme);
  if (state.song) params.set('song', state.song);
  if (state.shrink) params.set('shrink', '1');
  return `?${params.toString()}`;
}

export function decodeShareQuery(search: string): Partial<ShareableProjectState> {
  const params = new URLSearchParams(search.startsWith('?') ? search.slice(1) : search);
  const out: Partial<ShareableProjectState> = {};
  const style = params.get('style');
  const seed = params.get('seed');
  const theme = params.get('theme');
  const song = params.get('song');
  if (style) out.style = style;
  if (seed !== null && Number.isFinite(Number(seed))) out.seed = Number(seed);
  if (theme) out.theme = theme;
  if (song) out.song = song;
  if (params.get('shrink') === '1') out.shrink = true;
  return out;
}

/** Photosensitivity & reduced-motion safety: cap flashes to <= 3 per second. */
export function allowFlashEvent(
  lastFlashTimes: readonly number[],
  nowSec: number,
  prefersReducedMotion: boolean,
  maxPerSecond = 3,
): boolean {
  if (prefersReducedMotion) return false;
  const recent = lastFlashTimes.filter((t) => nowSec - t <= 1.0);
  return recent.length < maxPerSecond;
}

export interface SafeAreaRect {
  top: number;
  bottom: number;
  left: number;
  right: number;
}

export const STAGE_SAFE_AREA_9_16: SafeAreaRect = {
  top: 72,
  bottom: 130,
  left: 36,
  right: 36,
};

export const KEYBOARD_SHORTCUTS = [
  { key: 'Space', action: 'Play / Pause preview' },
  { key: 'R', action: 'Restart from seed' },
  { key: 'Cmd/Ctrl+Z', action: 'Undo parameter change' },
  { key: 'Cmd/Ctrl+Shift+Z', action: 'Redo parameter change' },
  { key: 'Cmd/Ctrl+K', action: 'Open command palette' },
  { key: 'E', action: 'Open export sheet' },
] as const;
