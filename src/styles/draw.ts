/**
 * Shared canvas drawing helpers for styles (logical 540×960 stage coords).
 */

import type { BallState, CircleState } from '../physics';
import { STAGE_HEIGHT, STAGE_WIDTH } from '../physics';
import type { Theme } from './types';

export interface Ripple {
  x: number;
  y: number;
  born: number; // sim time seconds
  strength: number;
}

export function parseHex(hex: string): { r: number; g: number; b: number } {
  const value = hex.replace('#', '');
  const full = value.length === 3 ? value.split('').map((c) => c + c).join('') : value;
  const n = parseInt(full, 16);
  return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
}

export function hexWithAlpha(hex: string, alpha: number): string {
  const { r, g, b } = parseHex(hex);
  return `rgba(${r},${g},${b},${Math.min(1, Math.max(0, alpha))})`;
}

export function shade(hex: string, amount: number): string {
  const { r, g, b } = parseHex(hex);
  const clamp = (v: number) => Math.min(255, Math.max(0, v + amount));
  return `rgb(${clamp(r)},${clamp(g)},${clamp(b)})`;
}

export function hsl(h: number, s: number, l: number, a = 1): string {
  const hue = ((h % 360) + 360) % 360;
  return `hsla(${hue},${s}%,${l}%,${a})`;
}

export function fillBackground(
  ctx: CanvasRenderingContext2D,
  theme: Theme,
): void {
  const gradient = ctx.createLinearGradient(0, 0, 0, STAGE_HEIGHT);
  gradient.addColorStop(0, theme.background[0]);
  gradient.addColorStop(1, theme.background[1]);
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, STAGE_WIDTH, STAGE_HEIGHT);
}

export function drawTitle(
  ctx: CanvasRenderingContext2D,
  theme: Theme,
  title: string,
  subtitle: string,
): void {
  ctx.textAlign = 'center';
  ctx.fillStyle = theme.text;
  ctx.font = '700 34px Inter, system-ui, sans-serif';
  ctx.fillText(title, STAGE_WIDTH / 2, 108, STAGE_WIDTH - 60);
  if (subtitle.trim()) {
    ctx.fillStyle = theme.subtext;
    ctx.font = '400 21px Inter, system-ui, sans-serif';
    ctx.fillText(subtitle, STAGE_WIDTH / 2, 142, STAGE_WIDTH - 60);
  }
}

export function drawRing(
  ctx: CanvasRenderingContext2D,
  circle: CircleState,
  theme: Theme,
): void {
  ctx.beginPath();
  ctx.arc(circle.cx, circle.cy, circle.radius, 0, Math.PI * 2);
  ctx.strokeStyle = theme.ringGlow;
  ctx.lineWidth = 16;
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(circle.cx, circle.cy, circle.radius, 0, Math.PI * 2);
  ctx.strokeStyle = theme.ring;
  ctx.lineWidth = 5;
  ctx.stroke();
}

export function drawRipples(
  ctx: CanvasRenderingContext2D,
  ripples: Ripple[],
  simTime: number,
  theme: Theme,
  lifetime = 0.65,
): Ripple[] {
  const alive = ripples.filter((r) => simTime - r.born < lifetime);
  for (const ripple of alive) {
    const age = (simTime - ripple.born) / lifetime;
    ctx.beginPath();
    ctx.arc(ripple.x, ripple.y, 8 + age * 64, 0, Math.PI * 2);
    ctx.strokeStyle = hexWithAlpha(theme.ripple, (1 - age) * 0.85);
    ctx.lineWidth = 4 * (1 - age) + 1;
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(ripple.x, ripple.y, 10 * (1 - age) + 2, 0, Math.PI * 2);
    ctx.fillStyle = hexWithAlpha(theme.ripple, (1 - age) * ripple.strength);
    ctx.fill();
  }
  return alive;
}

export function drawTrail(
  ctx: CanvasRenderingContext2D,
  trail: Array<{ x: number; y: number; colour?: string }>,
  colour: string,
  ballRadius: number,
): void {
  if (trail.length < 2) return;
  for (let i = 1; i < trail.length; i++) {
    const t = i / trail.length;
    const c = trail[i].colour ?? colour;
    ctx.beginPath();
    ctx.moveTo(trail[i - 1].x, trail[i - 1].y);
    ctx.lineTo(trail[i].x, trail[i].y);
    ctx.strokeStyle = hexWithAlpha(c, t * 0.55);
    ctx.lineWidth = 2 + t * (ballRadius * 0.9);
    ctx.lineCap = 'round';
    ctx.stroke();
  }
}

export function drawBall(
  ctx: CanvasRenderingContext2D,
  ball: BallState,
  colour: string,
): void {
  const ballGradient = ctx.createRadialGradient(
    ball.x - ball.radius * 0.35,
    ball.y - ball.radius * 0.4,
    ball.radius * 0.15,
    ball.x,
    ball.y,
    ball.radius,
  );
  ballGradient.addColorStop(0, '#ffffff');
  ballGradient.addColorStop(0.35, colour);
  ballGradient.addColorStop(1, shade(colour, -45));
  ctx.beginPath();
  ctx.arc(ball.x, ball.y, ball.radius, 0, Math.PI * 2);
  ctx.fillStyle = ballGradient;
  ctx.shadowColor = hexWithAlpha(colour, 0.65);
  ctx.shadowBlur = 26;
  ctx.fill();
  ctx.shadowBlur = 0;
}

export function roundRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

export function drawProgressBar(
  ctx: CanvasRenderingContext2D,
  theme: Theme,
  fraction: number,
): void {
  const barWidth = STAGE_WIDTH - 96;
  ctx.fillStyle = hexWithAlpha(theme.ring, 0.22);
  roundRectPath(ctx, 48, STAGE_HEIGHT - 64, barWidth, 6, 3);
  ctx.fill();
  if (fraction > 0) {
    ctx.fillStyle = theme.ripple;
    roundRectPath(
      ctx,
      48,
      STAGE_HEIGHT - 64,
      barWidth * Math.min(1, Math.max(0, fraction)),
      6,
      3,
    );
    ctx.fill();
  }
}

export function velocityFromImpactSpeed(speed: number): number {
  return Math.min(1, Math.max(0.25, speed / 750));
}
