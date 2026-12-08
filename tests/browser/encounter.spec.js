import { test, expect } from '@playwright/test';

async function openOcean(page) {
  await page.goto('/');
  await page.locator('#ocean').scrollIntoViewIfNeeded();
  await expect(page.locator('#start-btn')).toBeEnabled();
}

test('3D ocean loads and supports pause, camera, environment and reset', async ({ page }) => {
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
  await openOcean(page);
  const ocean = page.locator('#ocean');
  await expect(ocean).toHaveAttribute('data-renderer', 'webgl');
  // Buttons may be below the water on mobile: return to the water before play.
  await page.locator('#start-btn').evaluate(button => button.click());
  await expect(ocean).toHaveAttribute('data-state', 'running');
  await expect.poll(async () => Number(await ocean.getAttribute('data-elapsed'))).toBeGreaterThan(.5);
  await page.locator('#start-btn').evaluate(button => button.click());
  const time = await ocean.getAttribute('data-elapsed');
  await page.waitForTimeout(300);
  expect(await ocean.getAttribute('data-elapsed')).toBe(time);
  await page.locator('#view-toggle').click();
  await expect(page.locator('#view-label')).toHaveText('First person');
  await page.locator('#motion-toggle').click();
  await expect(page.locator('#motion-toggle')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('#sound-toggle')).toHaveAttribute('aria-pressed', 'false');
  await page.locator('#sound-toggle').click();
  await expect(page.locator('#sound-toggle')).toHaveAttribute('aria-pressed', 'true');
  await page.locator('#sound-toggle').click();
  await page.locator('#conditions').selectOption('current');
  await expect(ocean).toHaveAttribute('data-state', 'ready');
  await expect(page.locator('#elapsed')).toHaveText('0:00');
  await page.locator('#scenario').selectOption('seal');
  await page.locator('#scenario').selectOption('fish');
  await page.locator('#reset-btn').click();
  await expect(page.locator('[data-action="steady"]')).toHaveAttribute('aria-pressed', 'true');
  await page.locator('#quality').selectOption('low');
  await ocean.scrollIntoViewIfNeeded();
  await expect.poll(() => ocean.evaluate(canvas => canvas.width * canvas.height)).toBeLessThanOrEqual(240000);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  expect(errors).toEqual([]);
});

test('keyboard shortcuts preserve native control behavior and offscreen play pauses', async ({ page }) => {
  await openOcean(page);
  const ocean = page.locator('#ocean');
  await ocean.focus();
  await page.keyboard.press('Space');
  await expect(ocean).toHaveAttribute('data-state', 'running');
  await page.keyboard.press('2');
  await expect(page.locator('[data-action="freeze"]')).toHaveAttribute('aria-pressed', 'true');
  await page.keyboard.press('Escape');
  await expect(ocean).toHaveAttribute('data-state', 'paused');
  await page.locator('#scenario').focus();
  await page.keyboard.press('3');
  await expect(page.locator('[data-action="freeze"]')).toHaveAttribute('aria-pressed', 'true');
  await ocean.scrollIntoViewIfNeeded();
  await ocean.focus();
  await page.keyboard.press('Space');
  await page.locator('footer').scrollIntoViewIfNeeded();
  await expect(ocean).toHaveAttribute('data-state', 'paused');
});

test('WebGL failure has an explicit playable Canvas fallback', async ({ page }) => {
  await page.addInitScript(() => {
    const getContext = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (type, options) {
      if (type === 'webgl2' || type === 'webgl' || type === 'experimental-webgl') return null;
      return getContext.call(this, type, options);
    };
  });
  await openOcean(page);
  const ocean = page.locator('#ocean');
  await expect(ocean).toHaveAttribute('data-renderer', 'fallback');
  await expect(page.locator('#scene-notice')).toContainText('Simplified view is active');
  await ocean.focus();
  await page.keyboard.press('Space');
  await expect.poll(async () => Number(await ocean.getAttribute('data-elapsed'))).toBeGreaterThan(.2);
  await page.keyboard.press('Escape');
  await expect(ocean).toHaveAttribute('data-state', 'paused');
});

test('a lost graphics context preserves the encounter in the fallback view', async ({ page }) => {
  await openOcean(page);
  const ocean = page.locator('#ocean');
  await ocean.focus();
  await page.keyboard.press('Space');
  await expect.poll(async () => Number(await ocean.getAttribute('data-elapsed'))).toBeGreaterThan(.3);
  const elapsed = Number(await ocean.getAttribute('data-elapsed'));
  await ocean.evaluate(canvas => canvas.getContext('webgl2').getExtension('WEBGL_lose_context').loseContext());
  await expect(ocean).toHaveAttribute('data-renderer', 'fallback');
  expect(Number(await ocean.getAttribute('data-elapsed'))).toBeGreaterThanOrEqual(elapsed);
  await expect(page.locator('#scene-notice')).toContainText('3D rendering was interrupted');
});

test('replay uses model paths and supports reduced motion and scrubbing', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await openOcean(page);
  await expect(page.locator('#motion-toggle')).toHaveAttribute('aria-pressed', 'true');
  await page.evaluate(async () => {
    const { createReplay } = await import('/replay.js');
    const { createSimulation, stepSimulation } = await import('/simulation.js');
    const replay = createReplay();
    const state = createSimulation();
    replay.sample(state);
    for (let i = 0; i < 12000 && state.phase === 'running'; i++) {
      stepSimulation(state, 'steady', 1 / 60);
      replay.sample(state);
    }
    if (state.phase !== 'shore') throw new Error('Steady encounter did not reach model shore');
    replay.finish({ reducedMotion: true });
  });
  await expect(page.locator('#replay-panel')).toBeVisible();
  await expect(page.locator('#replay-status')).toContainText('reduced motion');
  await page.locator('#replay-position').fill('500');
  await expect(page.locator('#replay-status')).toHaveText('Reviewing the recorded path.');
  await expect(page.locator('#replay-position')).toHaveValue('500');
  await page.locator('#replay-btn').click();
  await expect(page.locator('#replay-status')).toContainText('Playing');
});

test('a complete encounter finishes, records its replay, and can restart', async ({ page, isMobile }) => {
  test.skip(isMobile, 'The same fixed-step integration is exercised once; mobile controls are covered above.');
  await page.addInitScript(() => {
    const getContext = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (type, options) {
      if (type !== '2d') return null;
      if (this.id === 'ocean') {
        // Rendering is covered above; fast-forward only the real app lifecycle.
        const context = { createLinearGradient: () => ({ addColorStop() {} }) };
        for (const name of ['setTransform', 'fillRect', 'beginPath', 'arc', 'fill', 'moveTo', 'lineTo', 'quadraticCurveTo', 'stroke', 'save', 'translate', 'ellipse', 'restore']) {
          context[name] = () => {};
        }
        return context;
      }
      return getContext.call(this, type, options);
    };
    const callbacks = new Map();
    let id = 0, timestamp = 0;
    const requestFrame = window.requestAnimationFrame.bind(window);
    const cancelFrame = window.cancelAnimationFrame.bind(window);
    window.requestAnimationFrame = callback => { callbacks.set(++id, callback); return id; };
    window.cancelAnimationFrame = handle => callbacks.delete(handle);
    window.restoreTestFrames = () => {
      window.requestAnimationFrame = requestFrame;
      window.cancelAnimationFrame = cancelFrame;
      for (const callback of callbacks.values()) requestFrame(callback);
      callbacks.clear();
    };
    window.advanceTestFrames = count => {
      for (let i = 0; i < count; i++) {
        timestamp += 1000 / 60;
        const pending = [...callbacks.values()];
        callbacks.clear();
        pending.forEach(callback => callback(timestamp));
      }
    };
  });
  await openOcean(page);
  const ocean = page.locator('#ocean');
  await ocean.focus();
  await page.keyboard.press('Space');
  await page.evaluate(() => window.advanceTestFrames(2500));
  await expect(ocean).toHaveAttribute('data-state', 'finished');
  await expect(page.locator('#status-text')).toHaveText('Model shore reached');
  await expect(page.locator('#replay-panel')).toBeVisible();
  await expect(page.locator('#session-summary')).toContainText('nearest model separation');
  await page.locator('#start-btn').evaluate(button => button.click());
  await page.evaluate(() => window.advanceTestFrames(15));
  await expect(ocean).toHaveAttribute('data-state', 'running');
  await expect(page.locator('#replay-panel')).toBeHidden();
  expect(Number(await ocean.getAttribute('data-elapsed'))).toBeLessThan(1);
  await page.locator('#reset-btn').evaluate(button => button.click());
  await page.evaluate(() => window.restoreTestFrames());
  await page.goto('about:blank');
});
