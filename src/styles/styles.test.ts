import { describe, expect, it } from 'vitest';
import { BUILT_IN_SONGS } from '../notes';
import { classicStyle } from './classic';
import { createRng } from './rng';
import { growStyle } from './grow';
import { gravityFlipStyle } from './gravity-flip';
import { defaultStyleParams, styleRegistry } from './registry';
import { ringEscapeStyle } from './ring-escape';
import type { SharedPhysics, StyleFactory, StyleScene } from './types';

const SONG = BUILT_IN_SONGS.find((s) => s.id === 'twinkle') ?? BUILT_IN_SONGS[0];

const SHARED: SharedPhysics = {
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

function resetScene(
  factory: StyleFactory,
  seed = 42,
  params?: Record<string, unknown>,
  shared: SharedPhysics = SHARED,
): StyleScene {
  const scene = factory.create();
  scene.reset({
    seed,
    song: SONG,
    params: { ...defaultStyleParams(factory), ...params },
    shared,
  });
  return scene;
}

function runSteps(scene: StyleScene, steps: number, dt = 1 / 240) {
  const events = [];
  for (let i = 0; i < steps; i++) {
    events.push(...scene.step(dt));
  }
  return events;
}

describe('styleRegistry', () => {
  it('lists classic first and includes the three new styles', () => {
    const ids = styleRegistry.list().map((s) => s.id);
    expect(ids[0]).toBe('classic');
    expect(ids).toContain('ring-escape');
    expect(ids).toContain('grow');
    expect(ids).toContain('gravity-flip');
  });

  it('defaultId is classic', () => {
    expect(styleRegistry.defaultId()).toBe('classic');
  });
});

describe('createRng', () => {
  it('is deterministic for the same seed', () => {
    const a = createRng(123);
    const b = createRng(123);
    const seqA = [a(), a(), a(), a(), a()];
    const seqB = [b(), b(), b(), b(), b()];
    expect(seqA).toEqual(seqB);
  });

  it('diverges for different seeds', () => {
    const a = createRng(1);
    const b = createRng(2);
    expect([a(), a(), a()]).not.toEqual([b(), b(), b()]);
  });
});

describe('classic style', () => {
  it('is deterministic from a seed (sound events match)', () => {
    const a = resetScene(classicStyle, 7);
    const b = resetScene(classicStyle, 7);
    const eventsA = runSteps(a, 240 * 8);
    const eventsB = runSteps(b, 240 * 8);
    expect(eventsA.map((e) => e.midi)).toEqual(eventsB.map((e) => e.midi));
    expect(eventsA.map((e) => [e.x, e.y, e.velocity])).toEqual(
      eventsB.map((e) => [e.x, e.y, e.velocity]),
    );
  });

  it('emits one midi note per impact, monotonically consuming the song', () => {
    const scene = resetScene(classicStyle, 1);
    const events = runSteps(scene, 240 * 20);
    const midis = events.filter((e) => e.midi !== undefined).map((e) => e.midi!);
    expect(midis.length).toBeGreaterThan(10);
    expect(midis).toEqual(SONG.notes.slice(0, midis.length));
  });

  it('eventually finishes after the song + tail', () => {
    const short = {
      ...SONG,
      id: 'short',
      notes: SONG.notes.slice(0, 8),
    };
    const scene = classicStyle.create();
    scene.reset({
      seed: 3,
      song: short,
      params: {},
      shared: SHARED,
    });
    let finished = false;
    for (let i = 0; i < 240 * 60; i++) {
      scene.step(1 / 240);
      if (scene.isFinished()) {
        finished = true;
        break;
      }
    }
    expect(finished).toBe(true);
  });
});

describe('ring-escape style', () => {
  it('is deterministic from a seed', () => {
    const a = resetScene(ringEscapeStyle, 99, { ringCount: 2, gapWidth: 40 });
    const b = resetScene(ringEscapeStyle, 99, { ringCount: 2, gapWidth: 40 });
    const eventsA = runSteps(a, 240 * 6);
    const eventsB = runSteps(b, 240 * 6);
    expect(eventsA.map((e) => e.midi)).toEqual(eventsB.map((e) => e.midi));
  });

  it('sound events with midi consume notes in order', () => {
    const scene = resetScene(ringEscapeStyle, 5, {
      ringCount: 1,
      gapWidth: 28,
      spinSpeed: 0.5,
    });
    const events = runSteps(scene, 240 * 15);
    const midis = events.filter((e) => e.midi !== undefined).map((e) => e.midi!);
    expect(midis.length).toBeGreaterThan(0);
    expect(midis).toEqual(SONG.notes.slice(0, midis.length));
  });
});

describe('grow style', () => {
  it('is deterministic from a seed', () => {
    const a = resetScene(growStyle, 11, { variant: 'ball', growth: 5 });
    const b = resetScene(growStyle, 11, { variant: 'ball', growth: 5 });
    expect(runSteps(a, 240 * 5).map((e) => e.midi)).toEqual(
      runSteps(b, 240 * 5).map((e) => e.midi),
    );
  });

  it('grows the ball after impacts', () => {
    const scene = resetScene(growStyle, 2, {
      variant: 'ball',
      growth: 6,
      burstAtMax: false,
      maxSize: 160,
    });
    const before = (scene as ReturnType<typeof growStyle.create> & {
      getBall(): { radius: number };
    }).getBall().radius;
    runSteps(scene, 240 * 12);
    const after = (scene as ReturnType<typeof growStyle.create> & {
      getBall(): { radius: number };
    }).getBall().radius;
    expect(after).toBeGreaterThan(before);
  });

  it('emits midi notes in song order on impacts', () => {
    const scene = resetScene(growStyle, 8, { burstAtMax: false });
    const midis = runSteps(scene, 240 * 10)
      .filter((e) => e.midi !== undefined)
      .map((e) => e.midi!);
    expect(midis.length).toBeGreaterThan(5);
    expect(midis).toEqual(SONG.notes.slice(0, midis.length));
  });
});

describe('gravity-flip style', () => {
  it('is deterministic from a seed', () => {
    const a = resetScene(gravityFlipStyle, 21, {
      flipTrigger: 'impacts',
      flipEvery: 3,
      flipAngle: '90',
    });
    const b = resetScene(gravityFlipStyle, 21, {
      flipTrigger: 'impacts',
      flipEvery: 3,
      flipAngle: '90',
    });
    expect(runSteps(a, 240 * 8).map((e) => e.midi)).toEqual(
      runSteps(b, 240 * 8).map((e) => e.midi),
    );
  });

  it('rotates gravity after N impacts', () => {
    const scene = resetScene(gravityFlipStyle, 4, {
      flipTrigger: 'impacts',
      flipEvery: 2,
      flipAngle: '90',
    });
    const typed = scene as ReturnType<typeof gravityFlipStyle.create> & {
      getGravityAngle(): number;
    };
    const start = typed.getGravityAngle();
    runSteps(scene, 240 * 20);
    // After enough impacts, angle should have moved.
    expect(typed.getGravityAngle()).not.toBeCloseTo(start);
  });

  it('sound midis follow the song', () => {
    const scene = resetScene(gravityFlipStyle, 6);
    const midis = runSteps(scene, 240 * 10)
      .filter((e) => e.midi !== undefined)
      .map((e) => e.midi!);
    expect(midis.length).toBeGreaterThan(5);
    expect(midis).toEqual(SONG.notes.slice(0, midis.length));
  });
});
