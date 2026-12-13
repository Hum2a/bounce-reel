import { describe, expect, it } from 'vitest';
import { BUILT_IN_SONGS } from '../notes';
import { bouncingLogoStyle } from './bouncing-logo';
import { classicStyle } from './classic';
import { createRng } from './rng';
import { growStyle } from './grow';
import { gravityFlipStyle } from './gravity-flip';
import { multiplyStyle } from './multiply';
import { pongDuelStyle } from './pong-duel';
import { rainbowPaintStyle } from './rainbow-paint';
import { defaultStyleParams, styleRegistry } from './registry';
import { ringEscapeStyle } from './ring-escape';
import { spinningPolygonStyle } from './spinning-polygon';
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
  it('lists classic first and includes all registered styles', () => {
    const ids = styleRegistry.list().map((s) => s.id);
    expect(ids[0]).toBe('classic');
    expect(ids).toContain('ring-escape');
    expect(ids).toContain('grow');
    expect(ids).toContain('gravity-flip');
    expect(ids).toContain('multiply');
    expect(ids).toContain('spinning-polygon');
    expect(ids).toContain('rainbow-paint');
    expect(ids).toContain('pong-duel');
    expect(ids).toContain('bouncing-logo');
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

describe('multiply style', () => {
  it('is deterministic from a seed', () => {
    const a = resetScene(multiplyStyle, 33, { maxBalls: 32, noteThrottleMs: 20 });
    const b = resetScene(multiplyStyle, 33, { maxBalls: 32, noteThrottleMs: 20 });
    const eventsA = runSteps(a, 240 * 6);
    const eventsB = runSteps(b, 240 * 6);
    expect(eventsA.map((e) => e.midi)).toEqual(eventsB.map((e) => e.midi));
    expect(eventsA.map((e) => [e.x, e.y, e.velocity])).toEqual(
      eventsB.map((e) => [e.x, e.y, e.velocity]),
    );
  });

  it('spawns extra balls after wall hits', () => {
    const scene = resetScene(multiplyStyle, 2, {
      maxBalls: 48,
      spawnOnWall: true,
      noteThrottleMs: 0,
    });
    const typed = scene as ReturnType<typeof multiplyStyle.create> & {
      getBallCount(): number;
    };
    expect(typed.getBallCount()).toBe(1);
    runSteps(scene, 240 * 10);
    expect(typed.getBallCount()).toBeGreaterThan(1);
  });

  it('emits midi notes on impacts (melody voice in song order)', () => {
    const scene = resetScene(multiplyStyle, 9, {
      maxBalls: 16,
      harmony: false,
      noteThrottleMs: 0,
    });
    const midis = runSteps(scene, 240 * 12)
      .filter((e) => e.midi !== undefined && (e.voice ?? 0) === 0)
      .map((e) => e.midi!);
    expect(midis.length).toBeGreaterThan(5);
    expect(midis).toEqual(SONG.notes.slice(0, midis.length));
  });
});

describe('spinning-polygon style', () => {
  it('is deterministic from a seed', () => {
    const a = resetScene(spinningPolygonStyle, 17, { sides: 5, rotationSpeed: 0.9 });
    const b = resetScene(spinningPolygonStyle, 17, { sides: 5, rotationSpeed: 0.9 });
    expect(runSteps(a, 240 * 6).map((e) => e.midi)).toEqual(
      runSteps(b, 240 * 6).map((e) => e.midi),
    );
  });

  it('emits midi notes in song order on edge impacts', () => {
    const scene = resetScene(spinningPolygonStyle, 3, {
      sides: 6,
      rotationSpeed: 1.1,
      useGravity: true,
    });
    const midis = runSteps(scene, 240 * 15)
      .filter((e) => e.midi !== undefined)
      .map((e) => e.midi!);
    expect(midis.length).toBeGreaterThan(3);
    expect(midis).toEqual(SONG.notes.slice(0, midis.length));
  });

  it('can grow sides when addSideEvery is set', () => {
    const scene = resetScene(spinningPolygonStyle, 8, {
      sides: 3,
      addSideEvery: 2,
      rotationSpeed: 1.2,
    });
    const typed = scene as ReturnType<typeof spinningPolygonStyle.create> & {
      getSides(): number;
    };
    expect(typed.getSides()).toBe(3);
    runSteps(scene, 240 * 20);
    expect(typed.getSides()).toBeGreaterThan(3);
  });
});

describe('rainbow-paint style', () => {
  it('is deterministic from a seed', () => {
    const a = resetScene(rainbowPaintStyle, 44, { paintMode: 'trail', hueStep: 20 });
    const b = resetScene(rainbowPaintStyle, 44, { paintMode: 'trail', hueStep: 20 });
    expect(runSteps(a, 240 * 5).map((e) => e.midi)).toEqual(
      runSteps(b, 240 * 5).map((e) => e.midi),
    );
  });

  it('emits midi notes in song order', () => {
    const scene = resetScene(rainbowPaintStyle, 6, {
      paintMode: 'splats',
      endWhenFilled: false,
    });
    const midis = runSteps(scene, 240 * 12)
      .filter((e) => e.midi !== undefined)
      .map((e) => e.midi!);
    expect(midis.length).toBeGreaterThan(5);
    expect(midis).toEqual(SONG.notes.slice(0, midis.length));
  });

  it('increases fill estimate as paint accumulates', () => {
    const scene = resetScene(rainbowPaintStyle, 1, {
      paintMode: 'sectors',
      brushWidth: 36,
      targetFill: 100,
      endWhenFilled: false,
    });
    const typed = scene as ReturnType<typeof rainbowPaintStyle.create> & {
      getFillEstimate(): number;
    };
    const before = typed.getFillEstimate();
    runSteps(scene, 240 * 15);
    expect(typed.getFillEstimate()).toBeGreaterThan(before);
  });
});

describe('pong-duel style', () => {
  it('is deterministic from a seed', () => {
    const a = resetScene(pongDuelStyle, 55, { aiError: 20, targetScore: 5 });
    const b = resetScene(pongDuelStyle, 55, { aiError: 20, targetScore: 5 });
    expect(runSteps(a, 240 * 8).map((e) => e.midi)).toEqual(
      runSteps(b, 240 * 8).map((e) => e.midi),
    );
  });

  it('emits midi notes on paddle/wall hits in song order', () => {
    const scene = resetScene(pongDuelStyle, 7, {
      aiError: 10,
      paddleSpeed: 700,
      speedUp: 8,
    });
    const midis = runSteps(scene, 240 * 20)
      .filter((e) => e.midi !== undefined)
      .map((e) => e.midi!);
    expect(midis.length).toBeGreaterThan(3);
    expect(midis).toEqual(SONG.notes.slice(0, midis.length));
  });

  it('accumulates hits over a rally', () => {
    const scene = resetScene(pongDuelStyle, 12, { aiError: 4, paddleSpeed: 800 });
    const typed = scene as ReturnType<typeof pongDuelStyle.create> & {
      getHitCount(): number;
    };
    runSteps(scene, 240 * 12);
    expect(typed.getHitCount()).toBeGreaterThan(0);
  });
});

describe('bouncing-logo style', () => {
  it('is deterministic from a seed', () => {
    const a = resetScene(bouncingLogoStyle, 66, { text: 'BOUNCE', speed: 280 });
    const b = resetScene(bouncingLogoStyle, 66, { text: 'BOUNCE', speed: 280 });
    expect(runSteps(a, 240 * 8).map((e) => e.midi)).toEqual(
      runSteps(b, 240 * 8).map((e) => e.midi),
    );
  });

  it('emits midi notes on wall hits (voice 0 follows song)', () => {
    const scene = resetScene(bouncingLogoStyle, 4, {
      text: 'REEL',
      speed: 320,
      angle: 35,
    });
    const events = runSteps(scene, 240 * 15);
    const roots = events
      .filter((e) => e.midi !== undefined && (e.voice ?? 0) === 0)
      .map((e) => e.midi!);
    expect(roots.length).toBeGreaterThan(3);
    expect(roots).toEqual(SONG.notes.slice(0, roots.length));
  });

  it('emits multi-voice chord events on corner hits', () => {
    // Seed/params chosen so a corner is reached within the window.
    let found = false;
    for (let seed = 1; seed <= 200 && !found; seed++) {
      const scene = resetScene(bouncingLogoStyle, seed, {
        text: 'HI',
        speed: 480,
        angle: 45,
        cornerTolerance: 16,
      });
      const typed = scene as ReturnType<typeof bouncingLogoStyle.create> & {
        getCornerCount(): number;
      };
      const events = runSteps(scene, 240 * 45);
      if (typed.getCornerCount() > 0) {
        expect(events.some((e) => (e.voice ?? 0) > 0)).toBe(true);
        found = true;
      }
    }
    expect(found).toBe(true);
  });
});
