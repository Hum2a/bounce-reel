import { describe, expect, it } from 'vitest';
import { classicStyle } from './classic';
import { drawRunnerBackground, drawRunnerTint } from './runnerBackground';

/** Canvas stub recording every drawing call with its style state. */
function recordingCtx() {
  const calls: string[] = [];
  const gradient = {
    addColorStop: (offset: number, colour: string) =>
      calls.push(`stop:${offset}:${colour}`),
  };
  const ctx = {
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 1,
    lineCap: '',
    shadowColor: '',
    shadowBlur: 0,
    font: '',
    textAlign: '',
    createLinearGradient: (...args: number[]) => {
      calls.push(`gradient:${args.join(',')}`);
      return gradient;
    },
    createRadialGradient: (...args: number[]) => {
      calls.push(`radial:${args.join(',')}`);
      return gradient;
    },
    beginPath: () => calls.push('begin'),
    closePath: () => calls.push('close'),
    moveTo: (x: number, y: number) => calls.push(`move:${x.toFixed(2)},${y.toFixed(2)}`),
    lineTo: (x: number, y: number) => calls.push(`line:${x.toFixed(2)},${y.toFixed(2)}`),
    arcTo: (...args: number[]) => calls.push(`arcTo:${args.map((n) => n.toFixed(2)).join(',')}`),
    arc: (...args: number[]) => calls.push(`arc:${args.map((n) => n.toFixed(2)).join(',')}`),
    ellipse: (...args: number[]) =>
      calls.push(`ellipse:${args.map((n) => n.toFixed(2)).join(',')}`),
    fillRect: (...args: number[]) =>
      calls.push(`fillRect:${args.join(',')}:${ctx.fillStyle}`),
    fill: () => calls.push(`fill:${ctx.fillStyle}`),
    stroke: () => calls.push(`stroke:${ctx.strokeStyle}:${ctx.lineWidth}`),
    fillText: (text: string) => calls.push(`text:${text}`),
  };
  return { ctx: ctx as unknown as CanvasRenderingContext2D, calls };
}

describe('runner background', () => {
  it('is deterministic for the same seed and sim time', () => {
    const a = recordingCtx();
    const b = recordingCtx();
    drawRunnerBackground(a.ctx, 3.25, { seed: 42 });
    drawRunnerBackground(b.ctx, 3.25, { seed: 42 });
    expect(a.calls.length).toBeGreaterThan(500);
    expect(a.calls).toEqual(b.calls);
  });

  it('moves with sim time and changes layout with seed', () => {
    const base = recordingCtx();
    const later = recordingCtx();
    const otherSeed = recordingCtx();
    drawRunnerBackground(base.ctx, 1, { seed: 42 });
    drawRunnerBackground(later.ctx, 2, { seed: 42 });
    drawRunnerBackground(otherSeed.ctx, 1, { seed: 43 });
    expect(later.calls).not.toEqual(base.calls);
    expect(otherSeed.calls).not.toEqual(base.calls);
  });

  it('speed scales motion deterministically', () => {
    const fast = recordingCtx();
    const slow = recordingCtx();
    drawRunnerBackground(fast.ctx, 1, { seed: 7, speed: 2 });
    drawRunnerBackground(slow.ctx, 2, { seed: 7, speed: 1 });
    expect(fast.calls).toEqual(slow.calls);
  });

  it('tint is a transparent colour layer scaled by opacity', () => {
    const full = recordingCtx();
    const none = recordingCtx();
    drawRunnerTint(full.ctx, 1);
    drawRunnerTint(none.ctx, 0);
    expect(full.calls.some((c) => c.includes('rgba(8,70,84,0.16)'))).toBe(true);
    expect(none.calls.some((c) => c.includes('rgba(8,70,84,0)'))).toBe(true);
  });

  it('classic exposes the background as a selectable param', () => {
    const background = classicStyle.params.find((p) => p.key === 'background');
    expect(background?.type).toBe('select');
    expect(background?.default).toBe('theme');
    expect(background?.options?.map((o) => o.value)).toContain('runner');
    expect(classicStyle.params.map((p) => p.key)).toEqual([
      'background',
      'runnerSpeed',
      'runnerTint',
    ]);
  });
});
