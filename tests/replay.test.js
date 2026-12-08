import test from 'node:test';
import assert from 'node:assert/strict';
import { createRecorder, interpolateSamples } from '../replay.js';

const state = time => ({
  elapsed: time, kind: 'shark', action: 'steady',
  player: { x: time * .1, z: 45 - time },
  animal: { x: time, z: 80 - time * 2 }
});

test('recorded model paths retain both endpoints and interpolate both movers', () => {
  const recorder = createRecorder();
  for (let i = 0; i <= 63; i++) recorder.sample(state(i / 60));
  assert.equal(recorder.samples[0].elapsed, 0);
  assert.equal(recorder.samples.at(-1).elapsed, 1.05);
  const point = interpolateSamples(recorder.samples, .55);
  assert.ok(Math.abs(point.player.x - .055) < 1e-10);
  assert.equal(point.player.z, 44.45);
  assert.equal(point.animal.x, .55);
  assert.equal(point.animal.z, 78.9);
});

test('long encounters stay bounded without losing the initial or final position', () => {
  const recorder = createRecorder({ maxSamples: 20 });
  for (let i = 0; i < 10000; i++) recorder.sample(state(i * .05));
  assert.ok(recorder.samples.length <= 20);
  assert.equal(recorder.samples[0].elapsed, 0);
  assert.deepEqual(recorder.samples.at(-1).animal, state(9999 * .05).animal);
  for (let i = 1; i < recorder.samples.length; i++) assert.ok(recorder.samples[i].elapsed > recorder.samples[i - 1].elapsed);
});

test('recording copies coordinates and reset discards the previous encounter', () => {
  const recorder = createRecorder();
  const value = state(0);
  recorder.sample(value);
  value.player.x = 100;
  assert.equal(recorder.samples[0].player.x, 0);
  recorder.sample(state(0));
  assert.equal(recorder.samples.length, 1);
  recorder.reset();
  assert.equal(recorder.samples.length, 0);
  assert.equal(interpolateSamples(recorder.samples, 0), null);
});

test('scrubbing clamps to endpoints and bad coordinates fail explicitly', () => {
  const recorder = createRecorder();
  recorder.sample(state(0));
  recorder.sample(state(1));
  assert.equal(interpolateSamples(recorder.samples, -3).elapsed, 0);
  assert.equal(interpolateSamples(recorder.samples, 9).elapsed, 1);
  assert.throws(() => recorder.sample(state(.5)), RangeError);
  assert.throws(() => recorder.sample(state(NaN)), TypeError);
  assert.throws(() => interpolateSamples(recorder.samples, NaN), TypeError);
});
