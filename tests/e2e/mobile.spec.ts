// Modest phones and slow networks: narrow screens, tap targets, sideways play,
// reduced motion, keyboard focus, per-game loading and failed connections.
import { test, expect, type Page } from '@playwright/test';

const BUILT = ['memory-market', 'echo-steps', 'hidden-route', 'chai-counter', 'focus-filter', 'number-bazaar', 'pattern-pop', 'mirror-match'];

async function play(page: Page) {
  await page.click('[data-play]');
  await page.waitForFunction(() => document.querySelector<HTMLElement>('[data-game-shell]')?.dataset.state === 'playing');
}

/** Visible controls smaller than 44 px either way (inline links in text are exempt, as in WCAG 2.5.8). */
function smallTargets(page: Page) {
  return page.evaluate(() => {
    const out: string[] = [];
    for (const e of document.querySelectorAll<HTMLElement>('a[href],button,input,select,summary,[role=button]')) {
      const b = e.getBoundingClientRect();
      const s = getComputedStyle(e);
      if (!b.width || !b.height || s.visibility === 'hidden' || e.closest('[hidden],dialog:not([open])')) continue;
      if (e.tagName === 'A' && s.display === 'inline' && e.closest('p,li,td,dd')) continue;
      // A radio or checkbox inside its label: the whole label is the tap target.
      const label = e.tagName === 'INPUT' ? e.closest('label')?.getBoundingClientRect() : undefined;
      if (label && label.width >= 44 && label.height >= 44) continue;
      // Skill tags draw a larger invisible tap area with ::after (inset -8px).
      const after = getComputedStyle(e, '::after');
      const extra = after.content !== 'none' && after.position === 'absolute' ? Math.max(0, -parseFloat(after.top) || 0) * 2 : 0;
      if (b.width < 44 || b.height + extra < 44) out.push(`${Math.round(b.width)}x${Math.round(b.height)} ${e.tagName} "${(e.textContent ?? '').trim().slice(0, 20)}"`);
    }
    return out;
  });
}

for (const lang of ['hi', 'en']) {
  test(`${lang}: 320 px with large text, no sideways scrolling and 44 px tap targets`, async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 640 });
    await page.addInitScript(() => localStorage.setItem('bg.prefs', JSON.stringify({ largeText: true })));
    const paths = ['', 'games/', 'skills/memory/', 'about/', 'ads-and-cookies/'].map((p) => `/${lang}/${p}`);
    for (const path of [...paths, ...BUILT.map((g) => `/${lang}/games/${g}/`)]) {
      await page.goto(path);
      const width = await page.evaluate(() => document.documentElement.scrollWidth);
      expect(width, path).toBeLessThanOrEqual(320);
      expect(await smallTargets(page), path).toEqual([]);
    }
    for (const g of BUILT) {
      await page.goto(`/${lang}/games/${g}/`);
      await play(page);
      const start = page.locator('[data-game-mount] :is(.g-primary, .nb-start):visible').first();
      if (await start.count()) await start.click();
      expect(await page.evaluate(() => document.querySelector('[data-stage]')!.scrollWidth <= innerWidth), g).toBe(true);
      expect(await smallTargets(page), `${g} playing`).toEqual([]);
    }
  });
}

test('sideways on a short phone, the first boards fit without scrolling', async ({ page }) => {
  await page.setViewportSize({ width: 740, height: 360 });
  await page.goto('/hi/games/echo-steps/');
  await expect(page.locator('.rotate-hint')).toBeVisible();
  for (const [game, board] of [['echo-steps', '.es-pads'], ['hidden-route', '.hr-grid'], ['memory-market', '[data-game-mount]'], ['pattern-pop', '.pp-options'], ['mirror-match', '.mm2-options']] as const) {
    await page.goto(`/hi/games/${game}/`);
    await play(page);
    await page.waitForTimeout(300);
    const bottom = await page.locator(board).first().evaluate((e) => e.getBoundingClientRect().bottom);
    expect(bottom, game).toBeLessThanOrEqual(360);
  }
  await page.setViewportSize({ width: 360, height: 800 });
  await expect(page.locator('.rotate-hint')).toBeHidden();
});

test('with reduced motion, nothing keeps moving in any game', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  for (const g of [...BUILT, 'glow-tap']) {
    await page.goto(`/en/games/${g}/`);
    await play(page);
    const start = page.locator('[data-game-mount] :is(.g-primary, .nb-start):visible').first();
    if (await start.count()) await start.click();
    await page.waitForTimeout(600);
    const moving = await page.evaluate(() =>
      document.getAnimations().filter((a) => a.playState === 'running' && Number(a.effect?.getComputedTiming().duration) > 50).map((a) => (a as CSSAnimation).animationName ?? 'transition'),
    );
    expect(moving, g).toEqual([]);
  }
});

test('keyboard focus is always visible', async ({ page }) => {
  for (const path of ['/hi/', '/en/games/chai-counter/']) {
    await page.goto(path);
    for (let i = 0; i < 18; i++) {
      await page.keyboard.press('Tab');
      const shown = await page.evaluate(() => {
        const e = document.activeElement as HTMLElement | null;
        if (!e || e === document.body) return 'none';
        // The ring may be on the element or, for whole-card links, on the card (:focus-within).
        const ringOn = (el: Element) => { const s = getComputedStyle(el); return (s.outlineStyle !== 'none' && parseFloat(s.outlineWidth) >= 2) || s.boxShadow !== 'none'; };
        const ring = ringOn(e) || [e.parentElement, e.parentElement?.parentElement, e.closest('.game-card')].some((a) => a && a.matches(':focus-within') && ringOn(a));
        return ring ? 'ok' : `${e.tagName}.${e.className} "${e.textContent?.trim().slice(0, 20)}"`;
      });
      expect(shown, `${path} tab ${i + 1}`).toBe('ok');
    }
  }
});

test('game styles and code load only for the game being played', async ({ page }) => {
  await page.goto('/en/about/');
  expect(await page.evaluate(() => document.documentElement.outerHTML.includes('nb-card'))).toBe(false);

  const chunk = page.waitForRequest(/\/_astro\/memory-market\.[\w-]+\.js$/);
  await page.goto('/en/games/memory-market/');
  // Fetched ahead of the tap on a normal connection, and nothing for other games.
  await chunk;
  await play(page);
  const styles = await page.evaluate(() => [...document.querySelectorAll<HTMLElement>('style[data-game-styles]')].map((s) => s.dataset.gameStyles));
  expect(styles.sort()).toEqual(['kit', 'memory-market']);
});

test('a slow game download says so, and an offline failure retries when the connection returns', async ({ page, context }) => {
  // Slow: hold the game's code for 8 s.
  await page.route(/\/_astro\/number-bazaar\.[\w-]+\.js$/, async (route) => {
    await new Promise((r) => setTimeout(r, 8000));
    await route.continue();
  });
  await page.goto('/en/games/number-bazaar/');
  await page.click('[data-play]');
  await expect(page.locator('[data-loading-text]')).toHaveText(/slow/, { timeout: 7500 });
  await page.waitForFunction(() => document.querySelector<HTMLElement>('[data-game-shell]')?.dataset.state === 'playing', null, { timeout: 15000 });
  await page.unrouteAll({ behavior: 'ignoreErrors' });

  // Offline: the download fails, the message says so, and play starts on reconnect.
  await page.route(/\/_astro\/echo-steps\.[\w-]+\.js$/, (route) => route.abort('internetdisconnected'));
  await page.goto('/en/games/echo-steps/');
  await context.setOffline(true);
  await page.click('[data-play]');
  await expect(page.locator('[data-error] p')).toHaveText(/offline/);
  await page.unrouteAll({ behavior: 'ignoreErrors' });
  await context.setOffline(false);
  await page.waitForFunction(() => document.querySelector<HTMLElement>('[data-game-shell]')?.dataset.state === 'playing', null, { timeout: 10000 });
});
