import { test, expect, type Page } from '@playwright/test';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const axePath = require.resolve('axe-core');

async function axe(page: Page) {
  // Let any smooth scroll finish: mid-scroll, the sticky header briefly
  // overlaps links, which axe would report as small targets.
  await page.waitForFunction(() => new Promise<boolean>((resolve) => {
    const y = window.scrollY;
    setTimeout(() => resolve(window.scrollY === y), 150);
  }));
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

/** Tap the glowing diamond until the round ends (Glow Tap, any pace). */
async function finishPracticeRound(page: Page) {
  const shell = page.locator('[data-game-shell]');
  await expect(shell).toHaveAttribute('data-state', 'playing');
  for (let i = 0; i < 12 && (await shell.getAttribute('data-state')) === 'playing'; i++) {
    await page.locator('.glow-tap-target.is-lit').click();
  }
  await expect(shell).toHaveAttribute('data-state', 'results');
}

/** Collect framework events (the bg:game-event CustomEvent) in Node, so they survive navigation. */
async function collectEvents(page: Page) {
  const events: { name: string; gameId: string; sessionId: string; data: Record<string, unknown> }[] = [];
  await page.exposeFunction('__reportGameEvent', (e: (typeof events)[number]) => events.push(e));
  await page.addInitScript(() => {
    window.addEventListener('bg:game-event', (e) => {
      (window as unknown as { __reportGameEvent: (d: unknown) => void }).__reportGameEvent((e as CustomEvent).detail);
    });
  });
  return async () => {
    await page.waitForTimeout(50);
    return events;
  };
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
    await expect(ad.locator('.ad-slot-label')).toHaveText(lang === 'hi' ? 'विज्ञापन / Advertisement' : 'Advertisement');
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
  // Every built game: memory, attention, pattern, spatial and numbers.
  await expect(cards).toHaveCount(8);

  await page.locator('label.opt', { hasText: 'Numbers' }).click();
  await expect(cards).toHaveCount(1);
  await expect(page.locator('[data-filter-count]')).toHaveText('1 game shown');

  await page.locator('label.opt', { hasText: 'Up to 2 min' }).click();
  await expect(cards).toHaveCount(0);
  await expect(page.locator('#library-empty')).toBeVisible();
  expect(await visibleAds(page)).toBe(0);

  await page.locator('[data-filter-clear]').click();
  await expect(cards).toHaveCount(8);
  await expect(page.locator('#library-empty')).toBeHidden();

  await page.locator('label.opt', { hasText: 'हिंदी' }).click();
  await expect(cards).toHaveCount(8);
  expect(await axe(page)).toEqual([]);
});

test('skill page with no games shows an empty state and is noindex', async ({ page }) => {
  await page.goto('/en/skills/logic/');
  await expect(page.locator('.empty-state')).toBeVisible();
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', /noindex/);
  expect(await visibleAds(page)).toBe(0);
});

test('game round: no ads while playing, pause works, results show replay, next games and a separated ad', async ({ page }) => {
  // On a built game the content ad sits well below the game: Google advises
  // at least 150 px between ads and a game.
  await page.goto('/en/games/memory-market/');
  const stage = await page.locator('[data-stage]').boundingBox();
  const contentAd = await page.locator('[data-ad-slot="game-content"]').boundingBox();
  expect(contentAd!.y - (stage!.y + stage!.height)).toBeGreaterThanOrEqual(150);

  // The internal practice game (Glow Tap) carries no ads at all.
  await page.addInitScript(() => sessionStorage.setItem('bg.preview.adBreak', '1'));
  await page.goto('/en/games/glow-tap/');
  const shell = page.locator('[data-game-shell]');
  await expect(shell).toHaveAttribute('data-state', 'ready');
  expect(await page.locator('.ad-slot:visible').count()).toBe(0);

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
  // No ad on the results screen; the first round of a visit never gets a break.
  expect(await page.locator('[data-game-shell] .ad-slot:visible').count()).toBe(0);
  // Scan from the top: results scroll the page so the tags under the title sit
  // behind the sticky header, which axe reports as an obscured target.
  await page.evaluate(() => window.scrollTo(0, 0));
  expect(await axe(page)).toEqual([]);

  // Play again: no break yet (only one round completed this visit).
  await page.locator('[data-play-again]').click();
  await expect(page.locator('[data-ad-break]')).toBeHidden();
  await expect(shell).toHaveAttribute('data-state', 'playing');
  expect(await visibleAds(page)).toBe(0);
  await finishPracticeRound(page);
  await expect(page.locator('[data-best]')).toHaveText(/Your best: 6|A new personal best/);

  // The next-game choice is a real link the player chooses. After two
  // completed rounds an optional break may come first, with Continue
  // (previewed here: breaks are off until H5 Games Ads is approved).
  const href = await next.first().getAttribute('href');
  await next.first().click();
  await expect(page.locator('[data-ad-break]')).toBeVisible();
  await page.locator('[data-break-continue]').click();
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
  await page.route('**/glow-tap*', (route) => (fail ? route.abort() : route.continue()));
  await page.goto('/en/games/glow-tap/');
  await page.locator('[data-play]').click();
  await expect(page.locator('[data-game-shell]')).toHaveAttribute('data-state', 'error');
  await expect(page.locator('[data-error] h3')).toHaveText("The game didn't load");
  fail = false;
  await page.locator('[data-retry]').click();
  await expect(page.locator('[data-game-shell]')).toHaveAttribute('data-state', 'playing');
});

test('keyboard: Play, then play the round with Tab and Enter', async ({ page }) => {
  await page.goto('/en/games/glow-tap/');
  await page.locator('[data-play]').focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('[data-game-shell]')).toHaveAttribute('data-state', 'playing');
  await page.locator('.glow-tap-target.is-lit').focus();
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
  for (const path of ['/', '/hi/', '/en/games/', '/hi/games/memory-market/', '/en/games/chai-counter/', '/en/privacy/']) {
    await page.goto(path);
  }
  await page.goto('/hi/games/glow-tap/');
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

test('events: started, abandoned (restart and exit), completed, next game, session ended', async ({ page }) => {
  const events = await collectEvents(page);
  await page.goto('/en/games/glow-tap/');
  await page.locator('[data-play]').click();
  await page.locator('[data-pause]').click();
  await page.locator('[data-restart]').click();
  await expect(page.locator('[data-game-shell]')).toHaveAttribute('data-state', 'playing');
  await page.locator('[data-pause]').click();
  await page.locator('[data-leave]').click();
  await page.locator('[data-play]').click();
  await finishPracticeRound(page);
  const before = await events();
  expect(before.map((e) => e.name)).toEqual([
    'game_started', 'round_abandoned', 'game_started', 'round_abandoned', 'game_started', 'round_completed',
  ]);
  expect(before[1].data.reason).toBe('restart');
  expect(before[3].data.reason).toBe('exit');
  expect(before[0].data).toMatchObject({ moduleId: 'glow-tap', standIn: false, attempt: 1, pace: 'standard' });
  expect(before[5].data).toMatchObject({ score: 6, total: 6 });
  expect(new Set(before.map((e) => e.gameId))).toEqual(new Set(['glow-tap']));
  expect(new Set(before.map((e) => e.sessionId)).size).toBe(1);

  // Choosing a next game reports the choice, then ends the session.
  const link = page.locator('[data-next-list] a').first();
  const to = await link.getAttribute('data-next-game');
  await link.click();
  await expect(page).toHaveURL(new RegExp(`/${to}/$`));
  const after = await events();
  expect(after.slice(-2).map((e) => e.name)).toEqual(['next_game_selected', 'session_ended']);
  expect(after.at(-2)!.data).toMatchObject({ toGameId: to, position: 1 });
  expect(after.at(-1)!.data).toMatchObject({ reason: 'next_game', roundsStarted: 3, roundsCompleted: 1, roundsAbandoned: 2 });
});

test('events: leaving the page mid-round abandons it and ends the session', async ({ page }) => {
  const events = await collectEvents(page);
  await page.goto('/hi/games/glow-tap/');
  await page.locator('[data-play]').click();
  await page.locator('.glow-tap-target.is-lit').click();
  await page.evaluate(() => window.dispatchEvent(new PageTransitionEvent('pagehide', { persisted: false })));
  const list = await events();
  expect(list.map((e) => e.name)).toEqual(['game_started', 'round_abandoned', 'session_ended']);
  expect(list[1].data).toMatchObject({ reason: 'page_exit', progressCurrent: 2, progressTotal: 6 });
  expect(list[0].data).toMatchObject({ moduleId: 'glow-tap', standIn: false });
});

test('placeholder game has its own noindex page and is never listed or suggested', async ({ page, request }) => {
  await page.goto('/hi/games/glow-tap/');
  await expect(page.locator('h1')).toHaveText('चमक टैप');
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', /noindex/);
  await expect(page.locator('.stand-in')).toHaveCount(0);
  await page.locator('[data-play]').click();
  await expect(page.locator('.glow-tap-prompt')).toHaveText('चमकते हीरे पर टैप करें');
  await expect(page.locator('[data-progress]')).toHaveText('6 में से 1');
  await finishPracticeRound(page);
  await expect(page.locator('[data-score]')).toHaveText('6 में से 6');
  await expect(page.locator('[data-visit-rounds]')).toHaveText(/इस बार 1 राउंड खेला/);
  await expect(page.locator('[data-next-list] a[data-next-game="glow-tap"]')).toHaveCount(0);

  const sitemap = await (await request.get('/sitemap.xml')).text();
  expect(sitemap).not.toContain('glow-tap');
  await page.goto('/en/games/');
  await expect(page.locator('a[href*="glow-tap"]')).toHaveCount(0);
});

test('every MVP game now plays its own game: no practice-round notice', async ({ page }) => {
  for (const g of ['pattern-pop', 'mirror-match']) {
    await page.goto(`/en/games/${g}/`);
    await page.locator('[data-play]').click();
    await expect(page.locator('[data-game-shell]')).toHaveAttribute('data-stand-in', 'false');
    await expect(page.locator('.stand-in')).toHaveCount(0);
  }
});

test('pace setting reaches the game, and results offer exit back to the start', async ({ page }) => {
  await page.goto('/en/games/glow-tap/');
  await page.locator('#game-settings summary').click();
  await page.locator('input[name="pace"][value="relaxed"]').check();
  await page.locator('[data-play]').click();
  await expect(page.locator('[data-progress]')).toHaveText('1 of 5');
  await finishPracticeRound(page);
  await expect(page.locator('[data-score]')).toHaveText('5 of 5');
  await expect(page.locator('[data-time]')).toHaveText(/^Time: \d+:\d\d$/);
  await page.locator('[data-exit-results]').click();
  await expect(page.locator('[data-game-shell]')).toHaveAttribute('data-state', 'ready');
  await expect(page.locator('[data-play]')).toBeFocused();
});

test('game metadata is shown on the page: inputs and accessibility notes', async ({ page }) => {
  await page.goto('/en/games/glow-tap/');
  await expect(page.locator('.facts')).toContainText('Tap, Keyboard');
  await expect(page.locator('.facts')).toContainText('Fully playable');
  await expect(page.locator('.instructions')).toContainText('Fully playable with a screen reader');
  expect(await axe(page)).toEqual([]);
});
