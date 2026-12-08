import { test, expect } from '@playwright/test';

test('SOS practice counts real elapsed time independently and never invents a response', async ({ page }) => {
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.clock.install({ time: new Date('2026-12-08T12:00:00Z') });
  await page.goto('/');
  await expect(page.locator('#start-btn')).toBeEnabled();
  await page.clock.pauseAt(new Date('2026-12-08T12:00:10Z'));
  const button = page.getByRole('button', { name: 'Smartwatch SOS', exact: true });
  const timer = page.getByRole('timer');
  await expect(page.locator('#sos-panel')).toBeHidden();
  await button.focus();
  await page.keyboard.press('Enter');
  await expect(button).toHaveAttribute('aria-expanded', 'true');
  await expect(button).toBeDisabled();
  await expect(timer).toHaveText('0:00');
  await expect(page.locator('#sos-status')).toContainText('No call placed');
  await page.clock.fastForward(65000);
  await expect(timer).toHaveText('1:05');
  await expect(page.locator('#sos-status')).toContainText('no responder connected');

  await page.locator('#reset-btn').click();
  await expect(timer).toHaveText('1:05');
  await page.locator('#marine-life').scrollIntoViewIfNeeded();
  await page.clock.fastForward(10000);
  await expect(timer).toHaveText('1:15');
  await page.getByRole('button', { name: 'End practice', exact: true }).click();
  await page.clock.fastForward(30000);
  await expect(timer).toHaveText('1:15');
  await expect(page.locator('#sos-status')).toContainText('not a measured emergency response time');
  await expect(button).toBeEnabled();
  await expect(page.locator('#sos-stop')).toBeDisabled();

  await button.click();
  await expect(timer).toHaveText('0:00');
  await page.clock.fastForward(2000);
  await expect(timer).toHaveText('0:02');
  await page.getByRole('button', { name: 'Reset SOS timer', exact: true }).click();
  await page.clock.fastForward(5000);
  await expect(timer).toHaveText('0:00');
  await expect(page.locator('#sos-status')).toContainText('Timer reset');
  await expect(button).toBeEnabled();
  expect(errors).toEqual([]);
});

test('device and marine guides provide sources and remain usable on narrow screens', async ({ page }) => {
  await page.goto('/');
  await page.locator('#sos-btn').click();
  await expect(page.locator('#sos-panel')).toContainText('No response-time estimate');
  await expect(page.locator('#safety-tech')).toContainText('not time for help to answer or arrive');
  await expect(page.locator('#safety-tech')).toContainText('not a standalone GPS/cellular tracker');
  await expect(page.locator('#marine-life')).toContainText('not bites or unique animals');
  for (const section of ['#safety-tech', '#marine-life']) {
    const articles = page.locator(`${section} article`);
    for (const article of await articles.all()) {
      await expect(article.locator('a').first()).toHaveAttribute('href', /^https:\/\//);
    }
    await page.locator(section).scrollIntoViewIfNeeded();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  }
});
