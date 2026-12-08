import test from 'node:test';
import assert from 'node:assert/strict';
import { setupSmartwatchSOS } from '../smartwatch-sos.js';

test('SOS stopwatch starts, stops, resets and survives suspended page timers without claiming a response', t => {
  class Control extends EventTarget {
    textContent = '';
    disabled = false;
    hidden = true;
    attributes = new Map();
    setAttribute(name, value) { this.attributes.set(name, value); }
    focus() {}
    click() { if (!this.disabled) this.dispatchEvent(new Event('click')); }
  }
  const controls = new Map(['sos-btn', 'sos-panel', 'sos-time', 'sos-status', 'sos-stop', 'sos-reset']
    .map(id => [id, new Control()]));
  const originalDocument = Object.getOwnPropertyDescriptor(globalThis, 'document');
  const originalWindow = Object.getOwnPropertyDescriptor(globalThis, 'window');
  globalThis.document = { getElementById: id => controls.get(id) };
  globalThis.window = new EventTarget();
  t.after(() => {
    for (const [name, descriptor] of [['document', originalDocument], ['window', originalWindow]]) {
      if (descriptor) Object.defineProperty(globalThis, name, descriptor);
      else Reflect.deleteProperty(globalThis, name);
    }
  });
  t.mock.timers.enable({ apis: ['Date', 'setInterval'], now: 0 });
  setupSmartwatchSOS();
  const get = id => controls.get(`sos-${id}`);

  get('btn').click();
  assert.equal(get('panel').hidden, false);
  assert.equal(get('btn').attributes.get('aria-expanded'), 'true');
  assert.equal(get('time').textContent, '0:00');
  t.mock.timers.tick(65000);
  assert.equal(get('time').textContent, '1:05');
  assert.match(get('status').textContent, /no responder connected/);
  get('btn').click();
  assert.equal(get('time').textContent, '1:05');

  window.dispatchEvent(new Event('pagehide'));
  t.mock.timers.tick(10000);
  assert.equal(get('time').textContent, '1:05');
  window.dispatchEvent(new Event('pageshow'));
  assert.equal(get('time').textContent, '1:15');
  t.mock.timers.tick(1000);
  get('stop').click();
  assert.equal(get('time').textContent, '1:16');
  t.mock.timers.tick(30000);
  assert.equal(get('time').textContent, '1:16');
  assert.match(get('status').textContent, /not a measured emergency response time/);

  get('btn').click();
  assert.equal(get('time').textContent, '0:00');
  t.mock.timers.tick(2000);
  assert.equal(get('time').textContent, '0:02');
  get('reset').click();
  t.mock.timers.tick(10000);
  assert.equal(get('time').textContent, '0:00');
  assert.equal(get('btn').disabled, false);
  assert.equal(get('stop').disabled, true);
  assert.match(get('status').textContent, /No one has been contacted/);
  get('btn').click();
  get('reset').click();
  assert.equal(get('time').textContent, '0:00');
});
