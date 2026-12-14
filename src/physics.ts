/**
 * Ball-in-a-circle physics, in logical stage pixels (540x960).
 * Pure and deterministic so it can be unit-tested without a canvas.
 */

export interface BallState {
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
}

export interface CircleState {
  cx: number;
  cy: number;
  radius: number;
}

export interface PhysicsParams {
  /** px/s^2, pulling the ball down (used when gravityX/Y are omitted). */
  gravity: number;
  /** Optional gravity X component in px/s^2. When set with gravityY, overrides `gravity`. */
  gravityX?: number;
  /** Optional gravity Y component in px/s^2. When set with gravityX, overrides `gravity`. */
  gravityY?: number;
  /** Restitution on wall impact, 0..1. */
  bounciness: number;
  /** Target cruising speed in px/s; impacts nudge speed back towards it. */
  targetSpeed: number;
  /** When true the circle slowly shrinks, so bounces accelerate. */
  shrinking: boolean;
  /** Circle shrink rate in px/s (only used when shrinking). */
  shrinkRate: number;
  /** Smallest radius the shrinking circle may reach. */
  minCircleRadius: number;
}

export interface Impact {
  /** Point on the wall where the ball hit. */
  x: number;
  y: number;
  /** Outward normal at the impact point (unit vector). */
  nx: number;
  ny: number;
  /** Speed into the wall just before impact, px/s. Drives note velocity. */
  speed: number;
}

export const STAGE_WIDTH = 540;
export const STAGE_HEIGHT = 960;

export function createBall(circle: CircleState, speed: number): BallState {
  // Start up and to the left of centre, fired diagonally down-right.
  // The slightly awkward angle keeps bounce points (and rhythm) varied.
  const angle = 0.62; // radians below horizontal
  return {
    x: circle.cx - circle.radius * 0.45,
    y: circle.cy - circle.radius * 0.55,
    vx: Math.cos(angle) * speed,
    vy: Math.sin(angle) * speed * 0.35,
    radius: 22,
  };
}

export function speedOf(ball: BallState): number {
  return Math.hypot(ball.vx, ball.vy);
}

/**
 * Advance the simulation by dt seconds.
 * Returns an Impact if the ball struck the wall during this step, else null.
 * Callers should use small fixed substeps (e.g. 1/240s) so fast balls
 * cannot tunnel through the wall between frames.
 */
export function stepPhysics(
  ball: BallState,
  circle: CircleState,
  params: PhysicsParams,
  dt: number,
): Impact | null {
  if (params.shrinking && circle.radius > params.minCircleRadius) {
    circle.radius = Math.max(
      params.minCircleRadius,
      circle.radius - params.shrinkRate * dt,
    );
  }

  const gx = params.gravityX ?? 0;
  const gy = params.gravityY ?? params.gravity;
  ball.vx += gx * dt;
  ball.vy += gy * dt;
  ball.x += ball.vx * dt;
  ball.y += ball.vy * dt;

  const dx = ball.x - circle.cx;
  const dy = ball.y - circle.cy;
  const dist = Math.hypot(dx, dy);
  const maxDist = circle.radius - ball.radius;

  if (dist <= maxDist || dist === 0) return null;

  const nx = dx / dist;
  const ny = dy / dist;

  // Always push the ball back inside, even if it is already moving inwards
  // (e.g. the shrinking wall caught up with it) — but only count a musical
  // impact when it was actually travelling into the wall.
  ball.x = circle.cx + nx * maxDist;
  ball.y = circle.cy + ny * maxDist;

  const velocityAlongNormal = ball.vx * nx + ball.vy * ny;
  if (velocityAlongNormal <= 0) return null;

  const impactSpeed = velocityAlongNormal;

  // Reflect velocity about the wall normal, scaled by bounciness.
  const restitution = Math.min(1, Math.max(0, params.bounciness));
  ball.vx -= (1 + restitution) * velocityAlongNormal * nx;
  ball.vy -= (1 + restitution) * velocityAlongNormal * ny;

  // Energy control: gravity would otherwise either kill the bounce
  // (low restitution) or let speed run away. After each impact, ease the
  // speed back towards the target so the tune keeps a musical pulse.
  // A shrinking circle also raises the effective pace because the ball
  // crosses a smaller space, even at the same px/s.
  const current = speedOf(ball);
  if (current > 0) {
    const eased = current + (params.targetSpeed - current) * 0.45;
    const clamped = Math.min(
      params.targetSpeed * 1.6,
      Math.max(params.targetSpeed * 0.55, eased),
    );
    ball.vx = (ball.vx / current) * clamped;
    ball.vy = (ball.vy / current) * clamped;
  }

  return {
    x: circle.cx + nx * circle.radius,
    y: circle.cy + ny * circle.radius,
    nx,
    ny,
    speed: impactSpeed,
  };
}
