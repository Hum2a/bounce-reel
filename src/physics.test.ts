import { describe, expect, it } from 'vitest';
import {
  createBall,
  speedOf,
  stepPhysics,
  type CircleState,
  type PhysicsParams,
} from './physics';

const PARAMS: PhysicsParams = {
  gravity: 900,
  bounciness: 0.96,
  targetSpeed: 620,
  shrinking: false,
  shrinkRate: 4.2,
  minCircleRadius: 104,
};

function freshCircle(): CircleState {
  return { cx: 270, cy: 510, radius: 216 };
}

describe('stepPhysics', () => {
  it('applies gravity and moves the ball', () => {
    const circle = freshCircle();
    const ball = { x: 270, y: 510, vx: 100, vy: 0, radius: 22 };
    const impact = stepPhysics(ball, circle, PARAMS, 0.1);
    expect(impact).toBeNull();
    expect(ball.vy).toBeCloseTo(90);
    expect(ball.x).toBeCloseTo(280);
    expect(ball.y).toBeGreaterThan(510);
  });

  it('reflects the ball off the wall and reports the impact point', () => {
    const circle = freshCircle();
    // Heading straight right, just inside the right wall.
    const ball = { x: circle.cx + 190, y: circle.cy, vx: 600, vy: 0, radius: 22 };
    const impact = stepPhysics(ball, { ...circle }, { ...PARAMS, gravity: 0 }, 1 / 60);
    expect(impact).not.toBeNull();
    expect(impact!.x).toBeCloseTo(circle.cx + circle.radius, 0);
    expect(impact!.y).toBeCloseTo(circle.cy, 0);
    expect(impact!.speed).toBeGreaterThan(0);
    expect(ball.vx).toBeLessThan(0); // now travelling back inwards
    // Ball is back inside the wall.
    expect(Math.hypot(ball.x - circle.cx, ball.y - circle.cy)).toBeLessThanOrEqual(
      circle.radius - ball.radius + 0.001,
    );
  });

  it('does not count a musical impact when the wall catches a ball moving inwards', () => {
    const circle = freshCircle();
    // Overlapping the wall (as a shrinking circle can cause) but moving inwards.
    const ball = { x: circle.cx + 200, y: circle.cy, vx: -300, vy: 0, radius: 22 };
    const impact = stepPhysics(ball, circle, { ...PARAMS, gravity: 0 }, 1 / 240);
    expect(impact).toBeNull();
    expect(Math.hypot(ball.x - circle.cx, ball.y - circle.cy)).toBeLessThanOrEqual(
      circle.radius - ball.radius + 0.001,
    );
  });

  it('keeps the ball inside and bouncing at a musical speed over a long run', () => {
    const circle = freshCircle();
    const ball = createBall(circle, PARAMS.targetSpeed);
    let impacts = 0;
    for (let i = 0; i < 240 * 30; i++) {
      const impact = stepPhysics(ball, circle, PARAMS, 1 / 240);
      if (impact) {
        impacts++;
        const speed = speedOf(ball);
        // Energy control: never dies, never explodes.
        expect(speed).toBeGreaterThanOrEqual(PARAMS.targetSpeed * 0.55 - 1);
        expect(speed).toBeLessThanOrEqual(PARAMS.targetSpeed * 1.6 + 1);
      }
      const dist = Math.hypot(ball.x - circle.cx, ball.y - circle.cy);
      expect(dist).toBeLessThanOrEqual(circle.radius - ball.radius + 0.5);
    }
    // Roughly one bounce every half-second or so: plenty for a tune,
    // not a machine gun.
    expect(impacts).toBeGreaterThan(25);
    expect(impacts).toBeLessThan(90);
  });

  it('shrinks the circle down to its minimum and no further', () => {
    const circle = freshCircle();
    const ball = createBall(circle, PARAMS.targetSpeed);
    const params = { ...PARAMS, shrinking: true, shrinkRate: 50 };
    for (let i = 0; i < 240 * 10; i++) stepPhysics(ball, circle, params, 1 / 240);
    expect(circle.radius).toBe(PARAMS.minCircleRadius);
  });

  it('a shrinking circle produces faster bounces than a fixed one', () => {
    const countImpacts = (shrinking: boolean) => {
      const circle = freshCircle();
      const ball = createBall(circle, PARAMS.targetSpeed);
      let impacts = 0;
      for (let i = 0; i < 240 * 20; i++) {
        if (stepPhysics(ball, circle, { ...PARAMS, shrinking }, 1 / 240)) impacts++;
      }
      return impacts;
    };
    expect(countImpacts(true)).toBeGreaterThan(countImpacts(false));
  });
});
