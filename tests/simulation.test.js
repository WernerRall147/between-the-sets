import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createSimulation,
  stepSimulation,
  createFixedStepper,
  sampleSea,
  SEA_CONDITIONS,
} from '../simulation.js';

const KINDS = ['shark', 'seal', 'fish'];
const CONDITIONS = ['calm', 'swell', 'current'];
const DT = 1 / 60;
const near = (actual, expected, tolerance = 1e-9) =>
  assert.ok(Math.abs(actual - expected) <= tolerance, `${actual} should be near ${expected}`);
const angularDifference = (a, b) => Math.atan2(Math.sin(a - b), Math.cos(a - b));

function run(state, action, seconds) {
  for (let frame = 0; frame < Math.round(seconds / DT); frame += 1) {
    stepSimulation(state, action, DT);
  }
  return state;
}

test('all kinds and conditions keep finite, bounded, continuous motion', () => {
  for (const kind of KINDS) {
    for (const conditions of CONDITIONS) {
      const state = createSimulation({ kind, conditions });
      assert.ok(state.distance > 32 && state.distance < 38);
      for (let frame = 0; frame < 3600 && state.phase === 'running'; frame += 1) {
        const before = structuredClone(state);
        stepSimulation(state, frame % 900 < 600 ? 'freeze' : 'splash', DT);
        for (const actor of [state.player, state.animal]) {
          for (const key of ['x', 'y', 'z', 'heading', 'speed']) {
            assert.ok(Number.isFinite(actor[key]), `${kind}/${conditions}/${key}`);
          }
          assert.ok(Math.abs(actor.x) < 100);
          assert.ok(actor.z >= 0 && actor.z < 150);
          assert.ok(actor.speed >= 0 && actor.speed < 3);
        }
        assert.ok(Number.isFinite(state.distance));
        assert.ok(state.player.effort >= 0 && state.player.effort <= 1);
        assert.ok(state.player.fatigue >= 0 && state.player.fatigue <= 1);
        assert.ok(Math.hypot(state.player.x - before.player.x, state.player.z - before.player.z) <= 3 * DT);
        assert.ok(Math.hypot(state.animal.x - before.animal.x, state.animal.z - before.animal.z) <= 3 * DT);
        assert.ok(Math.abs(state.animal.y - before.animal.y) <= 0.55 * DT + 1e-12);
        assert.ok(Math.abs(angularDifference(state.animal.heading, before.animal.heading)) <= DT + 1e-12);
      }
    }
  }
});

test('seeded initial variation and replay are deterministic, including route changes', () => {
  const first = createSimulation({ seed: 9123, conditions: 'current' });
  const second = createSimulation({ seed: 9123, conditions: 'current' });
  assert.deepEqual(first, second);
  assert.notDeepEqual(first.animal, createSimulation({ seed: 9124, conditions: 'current' }).animal);
  const phases = new Set([first.animal.phase]);
  for (let frame = 0; frame < 7200 && first.phase === 'running'; frame += 1) {
    stepSimulation(first, 'freeze', DT);
    stepSimulation(second, 'freeze', DT);
    phases.add(first.animal.phase);
  }
  assert.deepEqual(first, second);
  assert.deepEqual([...phases].sort(), ['circling', 'cruising', 'passing']);
});

test('player accelerates gradually during the first second and coasts when effort stops', () => {
  const state = createSimulation();
  assert.equal(state.player.speed, 0);
  stepSimulation(state, 'steady', DT);
  const initialSpeed = state.player.speed;
  assert.ok(initialSpeed > 0 && initialSpeed < 0.05);
  run(state, 'steady', 0.5);
  const halfSecondSpeed = state.player.speed;
  run(state, 'steady', 0.5);
  assert.ok(state.player.speed > halfSecondSpeed && halfSecondSpeed > initialSpeed);
  assert.ok(state.player.speed < 1.25);
  run(state, 'steady', 3);
  const cruising = state.player.speed;
  stepSimulation(state, 'freeze', DT);
  assert.ok(state.player.speed > cruising * 0.9);
  run(state, 'freeze', 4);
  assert.ok(state.player.speed < cruising * 0.1);
});

test('freeze from rest drifts with the current, without invented forward propulsion', () => {
  for (const conditions of CONDITIONS) {
    const state = createSimulation({ conditions });
    run(state, 'freeze', 5);
    near(state.player.x, state.current.x * 5);
    near(state.player.z, 45 + state.current.z * 5);
    assert.equal(state.player.speed, 0);
    assert.equal(state.player.effort, 0);
  }
});

test('sustained splash creates modest fatigue, but never changes the animal route', () => {
  const steady = createSimulation();
  const splash = createSimulation();
  run(steady, 'steady', 10);
  run(splash, 'splash', 10);
  assert.deepEqual(steady.animal, splash.animal);
  assert.deepEqual(steady._motion, splash._motion);
  assert.ok(splash.player.speed > steady.player.speed);
  assert.ok(splash.player.fatigue > steady.player.fatigue);
  const earlierSpeed = splash.player.speed;
  run(splash, 'splash', 10);
  assert.ok(splash.player.speed < earlierSpeed);
  assert.ok(splash.player.speed > earlierSpeed * 0.8);
  const fatigue = splash.player.fatigue;
  run(splash, 'freeze', 3);
  assert.ok(splash.player.fatigue < fatigue);
});

test('steady motion reaches the shore in all conditions for every kind', () => {
  for (const kind of KINDS) {
    for (const conditions of CONDITIONS) {
      const state = run(createSimulation({ kind, conditions }), 'steady', 90);
      assert.equal(state.phase, 'shore', `${kind}/${conditions}`);
      assert.equal(state.shore, 0);
      assert.equal(state.player.z, 0);
      assert.ok(state.elapsed > 20 && state.elapsed < 70);
    }
  }
});

test('shore and close states are terminal, including elapsed time and action', () => {
  const shore = createSimulation();
  shore.player.z = 0.001;
  shore.player.speed = 1;
  stepSimulation(shore, 'steady', DT);
  assert.equal(shore.phase, 'shore');

  const close = createSimulation();
  close.animal.x = close.player.x;
  close.animal.y = close.player.y - 1;
  close.animal.z = close.player.z + 1;
  stepSimulation(close, 'freeze', DT);
  assert.equal(close.phase, 'close');
  near(close.distance, Math.sqrt(2));

  for (const state of [shore, close]) {
    const terminal = structuredClone(state);
    stepSimulation(state, 'splash', 10);
    assert.deepEqual(state, terminal);
  }
});

test('large physics deltas are internally subdivided and zero deltas are a no-op', () => {
  const combined = createSimulation();
  const split = createSimulation();
  stepSimulation(combined, 'steady', 1);
  for (let i = 0; i < 20; i += 1) stepSimulation(split, 'steady', 0.05);
  assert.deepEqual(combined, split);
  const snapshot = structuredClone(combined);
  stepSimulation(combined, 'splash', 0);
  assert.deepEqual(combined, snapshot);
});

test('30, 60 and 120 Hz frame schedules produce exactly the same simulation', () => {
  const outcomes = [30, 60, 120].map((hz) => {
    const state = createSimulation({ kind: 'seal', conditions: 'swell', seed: 55 });
    const clock = createFixedStepper((dt) => {
      const action = state.elapsed < 4 ? 'freeze' : state.elapsed < 8 ? 'splash' : 'steady';
      stepSimulation(state, action, dt);
    });
    for (let frame = 0; frame < hz * 18; frame += 1) {
      const alpha = clock.advance(1 / hz);
      assert.ok(alpha >= 0 && alpha < 1);
    }
    return state;
  });
  assert.deepEqual(outcomes[0], outcomes[1]);
  assert.deepEqual(outcomes[1], outcomes[2]);
  near(outcomes[0].elapsed, 18);
});

test('fixed stepper bounds stalls and catch-up, and reset discards partial time', () => {
  const deltas = [];
  const clock = createFixedStepper((dt) => deltas.push(dt));
  assert.equal(clock.advance(30), 0);
  assert.equal(deltas.length, 6);
  assert.ok(deltas.every((dt) => dt === DT));
  clock.advance(0);
  assert.equal(deltas.length, 6);
  near(clock.advance(DT / 2), 0.5);
  clock.reset();
  near(clock.advance(DT / 2), 0.5);
  assert.equal(deltas.length, 6);
  clock.advance(DT / 2);
  assert.equal(deltas.length, 7);

  let steps = 0;
  const bounded = createFixedStepper(() => { steps += 1; }, { maxFrameDt: 1, maxSteps: 2 });
  bounded.advance(1);
  assert.equal(steps, 2);
  bounded.advance(0);
  assert.equal(steps, 2);
  bounded.advance(DT);
  assert.equal(steps, 3);
});

test('wave heights are bounded and their derivatives match finite differences', () => {
  const h = 1e-4;
  for (const conditions of CONDITIONS) {
    for (const [x, z, time] of [[0, 0, 0], [17.3, 42.8, 3.1], [-30, 81, 7200]]) {
      const sea = sampleSea(x, z, time, conditions);
      assert.ok(Object.values(sea).every(Number.isFinite));
      assert.ok(Math.abs(sea.height) <= SEA_CONDITIONS[conditions].amplitude);
      const dx = (sampleSea(x + h, z, time, conditions).height
        - sampleSea(x - h, z, time, conditions).height) / (2 * h);
      const dz = (sampleSea(x, z + h, time, conditions).height
        - sampleSea(x, z - h, time, conditions).height) / (2 * h);
      near(sea.dx, dx, 1e-8);
      near(sea.dz, dz, 1e-8);
    }
  }
});

test('invalid inputs are rejected explicitly', () => {
  for (const options of [{ kind: 'whale' }, { conditions: 'storm' }, { seed: -1 }, { seed: 0.5 }, { seed: NaN }]) {
    assert.throws(() => createSimulation(options), RangeError);
  }
  for (const dt of [-1, NaN, Infinity, '0.1']) {
    assert.throws(() => stepSimulation(createSimulation(), 'steady', dt));
  }
  assert.throws(() => stepSimulation(createSimulation(), 'attack', DT), RangeError);
  assert.throws(() => stepSimulation({}, 'steady', DT), TypeError);
  const broken = createSimulation();
  broken.player.x = NaN;
  assert.throws(() => stepSimulation(broken, 'steady', DT), TypeError);
  assert.throws(() => sampleSea(0, 0, 0, 'storm'), RangeError);
  assert.throws(() => sampleSea(Infinity, 0, 0), TypeError);
  assert.throws(() => createFixedStepper(null), TypeError);
  for (const options of [{ fixedDt: 0 }, { fixedDt: NaN }, { maxFrameDt: -1 }, { maxSteps: 0 }, { maxSteps: 1.5 }]) {
    assert.throws(() => createFixedStepper(() => {}, options));
  }
  const clock = createFixedStepper(() => {});
  for (const seconds of [-1, NaN, Infinity]) assert.throws(() => clock.advance(seconds));
});
