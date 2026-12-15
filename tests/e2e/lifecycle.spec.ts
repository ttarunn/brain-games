// Every built game, in both languages: load, play a round to results, exit,
// play again, pause and leave. Results are checked for layout (Hindi at
// 320 px with large text), accessibility and next-game choices.
import { test, expect, type Page } from '@playwright/test';
import { createRequire } from 'node:module';
import { solve, type Op } from '../../src/games/number-bazaar-engine';

const axePath = createRequire(import.meta.url).resolve('axe-core');
const shell = (page: Page) => page.locator('[data-game-shell]');

async function axe(page: Page) {
  await page.addScriptTag({ path: axePath });
  return page.evaluate(async () => {
    // @ts-expect-error injected
    const res = await window.axe.run(document, { runOnly: ['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'] });
    return res.violations.map((v: { id: string; nodes: { target: string[] }[] }) => `${v.id}: ${v.nodes.slice(0, 2).map((n) => n.target.join(' ')).join(', ')}`);
  });
}

async function start(page: Page) {
  await page.locator('[data-play]').click();
  await expect(shell(page)).toHaveAttribute('data-state', 'playing');
}

// Finish one round as quickly as the rules allow (right or wrong answers).
const finish: Record<string, (page: Page) => Promise<void>> = {
  async 'memory-market'(page) {
    for (let list = 0; list < 5; list++) {
      const listed = await page.locator('.mm-list [data-item]').evaluateAll((els) => els.map((e) => (e as HTMLElement).dataset.item!));
      await page.locator('.mm-show .g-primary').click();
      const others = await page.locator('.mm-stall [data-item]').evaluateAll((els, l) => els.map((e) => (e as HTMLElement).dataset.item!).filter((id) => !l.includes(id)), listed);
      for (const id of others.slice(0, 3)) await page.locator(`.mm-stall [data-item="${id}"]`).click();
      await page.locator('.mm .g-done .g-primary').click();
    }
  },
  async 'echo-steps'(page) {
    for (let miss = 0; miss < 2; miss++) {
      await expect(page.locator('.es')).toHaveAttribute('data-mode', 'play', { timeout: 20_000 });
      const seq = await page.evaluate(() => (window as unknown as { __es: number[] }).__es);
      const pads = await page.locator('.es-pad').count();
      await page.locator(`.es-pad[data-pad="${(seq[0] + 1) % pads}"]`).click();
    }
  },
  async 'hidden-route'(page) {
    for (let r = 0; r < 6; r++) {
      const cells = await page.locator('.hr-cell.is-start, .hr-cell.is-route').evaluateAll((els) =>
        els.map((e) => ({ n: Number(e.textContent), r: (e as HTMLElement).dataset.r, c: (e as HTMLElement).dataset.c })));
      const route = cells.sort((a, b) => a.n - b.n);
      await page.clock.runFor(6_000);
      for (const cell of route.slice(1)) await page.locator(`.hr-cell[data-r="${cell.r}"][data-c="${cell.c}"]`).click();
      await page.clock.runFor(600);
      await page.locator('.hr .g-done .btn').click();
    }
  },
  async 'chai-counter'(page) {
    for (let batch = 0; batch < 10 && (await shell(page).getAttribute('data-state')) === 'playing'; batch++) {
      await page.clock.runFor(15_000);
      const serves = page.locator('.cc-serve:not([disabled])');
      while (await serves.count()) await serves.first().click();
      await page.clock.runFor(700);
      await page.locator('.cc .g-done .btn').click();
    }
  },
  async 'focus-filter'(page) {
    await page.locator('.ff .g-primary').click();
    await page.clock.runFor(61_000);
  },
  async 'pattern-pop'(page) {
    for (let i = 0; i < 8; i++) {
      await page.locator('.pp-option').first().click();
      await page.locator('.pp-next').click();
    }
  },
  async 'mirror-match'(page) {
    for (let i = 0; i < 10; i++) {
      await page.locator('.mm2-option').first().click();
      await page.locator('.mm2-next').click();
    }
  },
  async 'number-bazaar'(page) {
    for (let i = 0; i < 5; i++) {
      const target = Number(await page.locator('.nb-target-value').getAttribute('data-value') ?? await page.locator('.nb-target-value').textContent());
      const values = await page.locator('.nb-card').evaluateAll((els) => els.map((e) => Number((e as HTMLElement).dataset.value)));
      const ops = (await page.locator('.nb-op:visible').evaluateAll((els) => els.map((e) => (e as HTMLElement).dataset.op))) as Op[];
      for (const s of solve(values, target, 3, ops)!) {
        await page.locator(`.nb-card[data-value="${s.a}"]`).first().click();
        await page.locator(`.nb-op[data-op="${s.op}"]`).click();
        await page.locator(`.nb-card[data-value="${s.b}"][aria-pressed="false"]`).first().click();
      }
      await page.locator('.nb-next').click();
    }
  },
};

for (const lang of ['en', 'hi'] as const) {
  for (const game of Object.keys(finish)) {
    test(`${lang} ${game}: plays to results, exits, replays, pauses and leaves`, async ({ page }) => {
      test.setTimeout(90_000);
      if (lang === 'hi') await page.setViewportSize({ width: 320, height: 640 });
      await page.clock.install();
      await page.addInitScript(([g, large]) => {
        localStorage.setItem(`bg.game.${g}`, JSON.stringify({ level: 1, seenExample: true }));
        localStorage.setItem('bg.prefs', JSON.stringify({ reducedMotion: g === 'focus-filter', largeText: large }));
        const w = window as unknown as { __es: number[] };
        w.__es = [];
        new MutationObserver((records) => {
          for (const r of records) {
            const t = r.target as HTMLElement;
            if (t.classList?.contains('es') && r.attributeName === 'data-mode' && t.dataset.mode === 'watch') w.__es = [];
            if (t.classList?.contains('es-pad') && t.classList.contains('is-lit') && t.closest('.es')?.getAttribute('data-mode') === 'watch') w.__es.push(Number(t.dataset.pad));
          }
        }).observe(document, { subtree: true, attributes: true, attributeFilter: ['class', 'data-mode'] });
      }, [game, lang === 'hi'] as const);

      await page.goto(`/${lang}/games/${game}/`);
      await expect(page.locator('html')).toHaveAttribute('lang', lang);
      await start(page);
      await finish[game](page);

      // Results: fits the screen, accessible, three next games that really play.
      await expect(shell(page)).toHaveAttribute('data-state', 'results');
      await expect(page.locator('[data-results-title]')).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'no sideways scroll').toBe(true);
      const clipped = await page.locator('[data-game-shell] button, [data-game-shell] .btn').evaluateAll((els) =>
        els.filter((e) => (e as HTMLElement).offsetParent && e.scrollWidth > e.clientWidth + 1).map((e) => e.textContent?.trim()));
      expect(clipped, 'clipped button text').toEqual([]);
      const next = await page.locator('[data-next-list] a').evaluateAll((els) => els.map((e) => e.getAttribute('href')));
      expect(next).toHaveLength(3);
      for (const href of next) expect(href).toMatch(new RegExp(`^/${lang}/games/(memory-market|echo-steps|hidden-route|chai-counter|focus-filter|number-bazaar|pattern-pop|mirror-match)/$`));
      // No ad inside the game area; the page's content ad stays 150 px or more below it.
      expect(await page.locator('[data-game-shell] .ad-slot:visible').count()).toBe(0);
      const stage = (await page.locator('[data-stage]').boundingBox())!;
      const ad = await page.locator('[data-ad-slot="game-content"]').boundingBox();
      if (ad) expect(ad.y - (stage.y + stage.height)).toBeGreaterThanOrEqual(150);
      // From the top, so nothing sits behind the sticky header during the scan.
      await page.evaluate(() => window.scrollTo(0, 0));
      expect(await axe(page)).toEqual([]);

      // Exit from results returns to the start; Play starts a fresh round.
      await page.locator('[data-exit-results]').click();
      await expect(shell(page)).toHaveAttribute('data-state', 'ready');
      await start(page);
      await finish[game](page);
      await expect(shell(page)).toHaveAttribute('data-state', 'results');

      // Replay, then pause and leave mid-round.
      await page.locator('[data-play-again]').click();
      await expect(shell(page)).toHaveAttribute('data-state', 'playing');
      await page.locator('[data-pause]').click();
      await expect(shell(page)).toHaveAttribute('data-state', 'paused');
      expect(await page.locator('.ad-slot:visible').count()).toBe(0);
      await page.locator('[data-leave]').click();
      await expect(shell(page)).toHaveAttribute('data-state', 'ready');
      await expect(page.locator('[data-play]')).toBeFocused();
    });
  }
}
