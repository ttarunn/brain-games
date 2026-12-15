import { test, expect, type Page } from '@playwright/test';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const axePath = require.resolve('axe-core');

async function axe(page: Page) {
  await page.addScriptTag({ path: axePath });
  return page.evaluate(async () => {
    // @ts-expect-error axe is injected above
    const result = await window.axe.run(document, { runOnly: ['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa', 'best-practice'] });
    return result.violations.map((v: { id: string; impact: string; nodes: { target: string[] }[] }) => ({
      id: v.id, impact: v.impact, targets: v.nodes.slice(0, 3).map((n) => n.target.join(' ')),
    }));
  });
}

async function visibleAds(page: Page) {
  return page.locator('.ad-slot:visible').count();
}

/** Tap the glowing diamond until the practice round ends. */
async function finishPracticeRound(page: Page) {
  for (let i = 0; i < 6; i++) {
    await page.locator('.practice-target.is-lit').click();
  }
}

test('landing page offers both languages', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('a[href="/hi/"]')).toBeVisible();
  await expect(page.locator('a[href="/en/"]')).toBeVisible();
});

for (const lang of ['hi', 'en']) {
  test(`home (${lang}) has a labelled ad below real content and passes axe`, async ({ page }) => {
    await page.goto(`/${lang}/`);
    await expect(page.locator('h1')).toBeVisible();
    const ad = page.locator('.ad-slot').first();
    await expect(ad.locator('.ad-slot-label')).toHaveText(lang === 'hi' ? 'विज्ञापन' : 'Advertisement');
    // The featured game (with its Play link) comes before the first ad.
    const playBox = await page.locator('.featured .btn').boundingBox();
    const adBox = await ad.boundingBox();
    expect(playBox!.y).toBeLessThan(adBox!.y);
    expect(await axe(page)).toEqual([]);
  });
}

test('language picker keeps you on the same page', async ({ page }) => {
  await page.goto('/hi/games/');
  await page.locator('[data-site-header] .lang-picker a[hreflang="en"]').click();
  await expect(page).toHaveURL(/\/en\/games\/$/);
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
});

test('library filters by skill, length and language, with an empty state', async ({ page }) => {
  await page.goto('/en/games/');
  const cards = page.locator('[data-filter-item]:visible');
  await expect(cards).toHaveCount(5);

  await page.locator('label.opt', { hasText: 'Numbers' }).click();
  await expect(cards).toHaveCount(1);
  await expect(page.locator('[data-filter-count]')).toHaveText('1 game shown');

  await page.locator('label.opt', { hasText: 'Up to 2 min' }).click();
  await expect(cards).toHaveCount(0);
  await expect(page.locator('#library-empty')).toBeVisible();
  expect(await visibleAds(page)).toBe(0);

  await page.locator('[data-filter-clear]').click();
  await expect(cards).toHaveCount(5);
  await expect(page.locator('#library-empty')).toBeHidden();

  await page.locator('label.opt', { hasText: 'हिंदी' }).click();
  await expect(cards).toHaveCount(5);
  expect(await axe(page)).toEqual([]);
});

test('skill page with no games shows an empty state and is noindex', async ({ page }) => {
  await page.goto('/en/skills/logic/');
  await expect(page.locator('.empty-state')).toBeVisible();
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', /noindex/);
  expect(await visibleAds(page)).toBe(0);
});

test('game round: no ads while playing, pause works, results show replay, next games and a separated ad', async ({ page }) => {
  await page.goto('/en/games/memory-market/');
  const shell = page.locator('[data-game-shell]');
  await expect(shell).toHaveAttribute('data-state', 'ready');
  // The content ad sits well below the Play button.
  const play = await page.locator('[data-play]').boundingBox();
  const contentAd = await page.locator('[data-ad-slot="game-content"]').boundingBox();
  expect(contentAd!.y - (play!.y + play!.height)).toBeGreaterThan(200);

  await page.locator('[data-play]').click();
  await expect(shell).toHaveAttribute('data-state', 'playing');
  await expect(page.locator('html')).toHaveAttribute('data-game-state', 'playing');
  expect(await visibleAds(page)).toBe(0);
  await expect(page.locator('[data-site-header]')).toHaveAttribute('inert', '');
  await expect(page.locator('[data-progress]')).toHaveText('1 of 6');

  await page.keyboard.press('Escape');
  await expect(shell).toHaveAttribute('data-state', 'paused');
  await expect(page.locator('[data-pause-dialog]')).toBeVisible();
  expect(await visibleAds(page)).toBe(0);
  await page.locator('[data-resume]').click();
  await expect(shell).toHaveAttribute('data-state', 'playing');

  await finishPracticeRound(page);
  await expect(shell).toHaveAttribute('data-state', 'results');
  await expect(page.locator('[data-score]')).toHaveText('6 of 6');
  await expect(page.locator('[data-best]')).toHaveText('First round played. Nice start.');
  await expect(page.locator('[data-site-header]')).not.toHaveAttribute('inert', '');

  const next = page.locator('[data-next-list] a');
  await expect(next).toHaveCount(3);
  const resultsAd = page.locator('[data-ad-slot="game-results"]');
  await expect(resultsAd).toBeVisible();
  // At least 48px between the last next-game card and the ad.
  const lastCard = await next.last().boundingBox();
  const adBox = await resultsAd.boundingBox();
  expect(adBox!.y - (lastCard!.y + lastCard!.height)).toBeGreaterThanOrEqual(48);
  expect(await axe(page)).toEqual([]);

  // Play again: ads disappear again for the new round.
  await page.locator('[data-play-again]').click();
  await expect(shell).toHaveAttribute('data-state', 'playing');
  expect(await visibleAds(page)).toBe(0);
  await finishPracticeRound(page);
  await expect(page.locator('[data-best]')).toHaveText(/Your best: 6|A new personal best/);

  // The next-game choice is a real link the player chooses.
  const href = await next.first().getAttribute('href');
  await next.first().click();
  await expect(page).toHaveURL(new RegExp(`${href}$`));
});

test('leave game from pause returns to the ready state', async ({ page }) => {
  await page.goto('/hi/games/number-bazaar/');
  await page.locator('[data-play]').click();
  await page.locator('[data-pause]').click();
  await page.locator('[data-leave]').click();
  await expect(page.locator('[data-game-shell]')).toHaveAttribute('data-state', 'ready');
  await expect(page.locator('[data-play]')).toBeFocused();
});

test('game load failure shows an error state with a working retry', async ({ page }) => {
  let fail = true;
  await page.route('**/practice-round*', (route) => (fail ? route.abort() : route.continue()));
  await page.goto('/en/games/pattern-pop/');
  await page.locator('[data-play]').click();
  await expect(page.locator('[data-game-shell]')).toHaveAttribute('data-state', 'error');
  await expect(page.locator('[data-error] h3')).toHaveText("The game didn't load");
  fail = false;
  await page.locator('[data-retry]').click();
  await expect(page.locator('[data-game-shell]')).toHaveAttribute('data-state', 'playing');
});

test('keyboard: Play, then play the round with Tab and Enter', async ({ page }) => {
  await page.goto('/en/games/focus-filter/');
  await page.locator('[data-play]').focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('[data-game-shell]')).toHaveAttribute('data-state', 'playing');
  await page.locator('.practice-target.is-lit').focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('[data-progress]')).toHaveText('2 of 6');
});

test('settings persist on the device and apply site-wide', async ({ page }) => {
  await page.goto('/en/games/mirror-match/');
  await page.locator('#game-settings summary').click();
  await page.locator('input[name="reducedMotion"]').check();
  await page.locator('input[name="largeText"]').check();
  await page.goto('/en/');
  await expect(page.locator('html')).toHaveAttribute('data-motion', 'reduce');
  await expect(page.locator('html')).toHaveAttribute('data-text', 'large');
  await page.goto('/en/ads-and-cookies/');
  await page.locator('[data-clear-button]').click();
  await expect(page.locator('[data-clear-status]')).toContainText('cleared');
  await expect(page.locator('html')).not.toHaveAttribute('data-motion', 'reduce');
});

test('no third-party requests and no cookies', async ({ page, context }) => {
  const hosts = new Set<string>();
  page.on('request', (r) => hosts.add(new URL(r.url()).host));
  for (const path of ['/', '/hi/', '/en/games/', '/hi/games/memory-market/', '/en/privacy/']) {
    await page.goto(path);
  }
  await page.goto('/hi/games/memory-market/');
  await page.locator('[data-play]').click();
  await finishPracticeRound(page);
  expect([...hosts]).toEqual(['localhost:4321']);
  expect(await context.cookies()).toEqual([]);
});

for (const path of ['/hi/games/pattern-pop/', '/en/about/', '/hi/privacy/', '/hi/skills/memory/', '/missing-page/']) {
  test(`axe passes on ${path}`, async ({ page }) => {
    await page.goto(path);
    expect(await axe(page)).toEqual([]);
  });
}
