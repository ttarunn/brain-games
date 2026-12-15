// Service worker: pages and games opened once work offline; anything else
// shows the bilingual offline page, which lists what is saved.
import { test, expect } from '@playwright/test';

test.use({ serviceWorkers: 'allow' });

test('a game opened once can be played offline, and unsaved pages show the offline page', async ({ page, context }) => {
  await page.goto('/hi/games/memory-market/');
  await page.evaluate(() => navigator.serviceWorker.ready);
  // Reload so the worker controls the page and saves it and its files.
  await page.reload();
  await page.waitForFunction(() => !!navigator.serviceWorker.controller);
  await page.click('[data-play]');
  await page.waitForFunction(() => document.querySelector<HTMLElement>('[data-game-shell]')?.dataset.state === 'playing');
  await page.waitForTimeout(500);

  await context.setOffline(true);
  await page.reload();
  await expect(page.locator('h1')).toHaveText('याद बाज़ार');
  await page.click('[data-play]');
  await page.waitForFunction(() => document.querySelector<HTMLElement>('[data-game-shell]')?.dataset.state === 'playing');

  await page.goto('/en/privacy/');
  await expect(page.locator('h1')).toHaveText('आप ऑफ़लाइन हैं');
  await expect(page.locator('[data-saved="hi"] a')).toHaveText(['याद बाज़ार']);
  await context.setOffline(false);
});
