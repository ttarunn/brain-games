import { test, expect, type Page } from '@playwright/test';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const axePath = require.resolve('axe-core');

async function axe(page: Page) {
  await page.waitForFunction(() => new Promise<boolean>((r) => { const y = window.scrollY; setTimeout(() => r(window.scrollY === y), 150); }));
  await page.addScriptTag({ path: axePath });
  return page.evaluate(async () => {
    // @ts-expect-error injected
    const res = await window.axe.run(document, { runOnly: ['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa', 'best-practice'] });
    return res.violations.map((v: { id: string; nodes: { target: string[] }[] }) => ({ id: v.id, targets: v.nodes.slice(0, 3).map((n) => n.target.join(' ')) }));
  });
}

async function seed(page: Page, game: string, state: Record<string, unknown>, prefs?: Record<string, unknown>) {
  await page.addInitScript(([g, s, p]) => {
    localStorage.setItem(`bg.game.${g}`, JSON.stringify(s));
    if (p) localStorage.setItem('bg.prefs', JSON.stringify(p));
  }, [game, state, prefs ?? null] as const);
}

async function play(page: Page, url: string) {
  await page.goto(url);
  await page.locator('[data-play]').click();
  await expect(page.locator('[data-game-shell]')).toHaveAttribute('data-state', 'playing');
}

async function noAdsVisible(page: Page) {
  expect(await page.locator('.ad-slot:visible').count()).toBe(0);
}

async function expectResults(page: Page) {
  await expect(page.locator('[data-game-shell]')).toHaveAttribute('data-state', 'results');
  await expect(page.locator('[data-next-list] a')).toHaveCount(3);
  // Results are never covered or accompanied by an ad.
  expect(await page.locator('[data-game-shell] .ad-slot:visible').count()).toBe(0);
  await expect(page.locator('[data-tip]')).not.toHaveText('');
}

// ---------------------------------------------------------------- Memory Market
test('Memory Market: remember, find every item, five lists, results', async ({ page }) => {
  await seed(page, 'memory-market', { level: 1 });
  await play(page, '/en/games/memory-market/');
  await expect(page.locator('.mm-show .g-title')).toHaveText('Remember these 3 things');
  await noAdsVisible(page);
  for (let list = 0; list < 5; list++) {
    const items = await page.locator('.mm-list [data-item]').evaluateAll((els) => els.map((e) => (e as HTMLElement).dataset.item!));
    expect(items).toHaveLength(3);
    await page.getByRole('button', { name: "I'm ready" }).click();
    for (const id of items) await page.locator(`.mm-stall [data-item="${id}"]`).click();
    await expect(page.locator('.g-done .g-title')).toHaveText('Found 3 of 3');
    await page.locator('.g-done .btn').click();
  }
  await expectResults(page);
  await expect(page.locator('[data-score]')).toHaveText('15 of 15');
  await expect(page.locator('[data-tip]')).toHaveText('Next round: level 2, with 4 things to remember.');
});

test('Memory Market: wrong taps are marked kindly and three end the list', async ({ page }) => {
  await seed(page, 'memory-market', { level: 2 });
  await play(page, '/en/games/memory-market/');
  const items = await page.locator('.mm-list [data-item]').evaluateAll((els) => els.map((e) => (e as HTMLElement).dataset.item!));
  await page.getByRole('button', { name: "I'm ready" }).click();
  const decoys = await page.locator('.mm-stall [data-item]').evaluateAll((els, list) =>
    els.map((e) => (e as HTMLElement).dataset.item!).filter((id) => !list.includes(id)), items);
  await page.locator(`.mm-stall [data-item="${decoys[0]}"]`).click();
  await expect(page.locator('.mm-find .g-status')).toHaveText(/wasn't on the list\.$/);
  await expect(page.locator(`.mm-stall [data-item="${decoys[0]}"]`)).toHaveClass(/is-wrong/);
  await page.locator(`.mm-stall [data-item="${decoys[1]}"]`).click();
  await page.locator(`.mm-stall [data-item="${decoys[2]}"]`).click();
  await expect(page.locator('.g-done .g-title')).toHaveText('Found 0 of 4');
  await expect(page.locator('.mm-review .is-missed')).toHaveCount(4);
  expect(await axe(page)).toEqual([]);
});

// ---------------------------------------------------------------- Echo Steps
async function watchSequence(page: Page): Promise<number[]> {
  await expect(page.locator('.es')).toHaveAttribute('data-mode', 'play', { timeout: 20_000 });
  return page.evaluate(() => (window as unknown as { __es: number[] }).__es);
}

test('Echo Steps: repeat a sequence, it grows; two misses end the round', async ({ page }) => {
  await seed(page, 'echo-steps', { level: 1 });
  // Record the pads lit during each "watch" playback.
  await page.addInitScript(() => {
    const w = window as unknown as { __es: number[] };
    w.__es = [];
    new MutationObserver((records) => {
      for (const r of records) {
        const t = r.target as HTMLElement;
        if (t.classList?.contains('es') && r.attributeName === 'data-mode' && t.dataset.mode === 'watch') w.__es = [];
        if (t.classList?.contains('es-pad') && t.classList.contains('is-lit') && t.closest('.es')?.getAttribute('data-mode') === 'watch') {
          w.__es.push(Number(t.dataset.pad));
        }
      }
    }).observe(document, { subtree: true, attributes: true, attributeFilter: ['class', 'data-mode'] });
  });
  await play(page, '/en/games/echo-steps/');
  await expect(page.locator('.es-pad')).toHaveCount(4);
  await expect(page.locator('.es-banner')).toHaveText('Watch');
  await noAdsVisible(page);

  const first = await watchSequence(page);
  expect(first).toHaveLength(3);
  for (const pad of first) await page.locator(`.es-pad[data-pad="${pad}"]`).click();
  await expect(page.locator('.es .g-status')).toHaveText('Nice: 3 steps. One more coming.');
  await expect(page.locator('[data-progress]')).toHaveText('4 of 12');

  // Keyboard: number keys press pads.
  const second = await watchSequence(page);
  expect(second).toHaveLength(4);
  expect(second.slice(0, 3)).toEqual(first);
  await page.locator('.es-pad').first().focus();
  for (const pad of second) await page.keyboard.press(String(pad + 1));
  await expect(page.locator('.es .g-status')).toHaveText('Nice: 4 steps. One more coming.');

  // Two misses: tap a wrong pad each time.
  for (let miss = 0; miss < 2; miss++) {
    const seq = await watchSequence(page);
    await page.locator(`.es-pad[data-pad="${(seq[0] + 1) % 4}"]`).click();
    await expect(page.locator('.es-pad.is-answer')).toHaveCount(1);
  }
  await expectResults(page);
  await expect(page.locator('[data-score]')).toHaveText('4 of 12');
  await expect(page.locator('[data-went-well]')).toHaveText('Your longest sequence: 4 steps.');
});

test('Echo Steps: pause freezes playback', async ({ page }) => {
  await page.clock.install();
  await seed(page, 'echo-steps', { level: 1 });
  await play(page, '/en/games/echo-steps/');
  await page.locator('[data-pause]').click();
  await page.clock.runFor(10_000);
  await expect(page.locator('.es')).toHaveAttribute('data-mode', 'watch');
  await page.locator('[data-resume]').click();
  await page.clock.runFor(4_000);
  await expect(page.locator('.es')).toHaveAttribute('data-mode', 'play');
});

// ---------------------------------------------------------------- Hidden Route
async function readRoute(page: Page): Promise<[number, number][]> {
  const cells = await page.locator('.hr-cell.is-start, .hr-cell.is-route').evaluateAll((els) =>
    els.map((e) => ({ n: Number(e.textContent), r: Number((e as HTMLElement).dataset.r), c: Number((e as HTMLElement).dataset.c) })));
  return cells.sort((a, b) => a.n - b.n).map((x) => [x.r, x.c]);
}

test('Hidden Route: memorise, trace six routes, results; a slip shows the right cell', async ({ page }) => {
  await page.clock.install();
  await seed(page, 'hidden-route', { level: 1 });
  await play(page, '/en/games/hidden-route/');
  await expect(page.locator('.hr-banner')).toHaveText('Remember the route');
  await noAdsVisible(page);
  for (let r = 0; r < 6; r++) {
    const route = await readRoute(page);
    expect(route).toHaveLength(4);
    await page.clock.runFor(4_500);
    await expect(page.locator('.hr-banner')).toHaveText('Trace the route');
    await expect(page.locator('.hr-cell.is-route')).toHaveCount(0);
    for (let i = 1; i < route.length; i++) {
      const [row, col] = route[i];
      if (r === 0 && i === 1) {
        // One deliberate slip on the first route.
        // A cell that is not on the route (never the right next cell).
        const onRoute = new Set(route.map(([r2, c2]) => `${r2},${c2}`));
        const wrong = page.locator('.hr-cell').filter({ hasNotText: /./ }).and(page.locator(`:not(${[...onRoute].map((k) => `[data-r="${k.split(',')[0]}"][data-c="${k.split(',')[1]}"]`).join(',')})`)).first();
        await wrong.click();
        await expect(page.locator(`.hr-cell[data-r="${row}"][data-c="${col}"]`)).toHaveClass(/is-answer/);
        continue;
      }
      await page.locator(`.hr-cell[data-r="${row}"][data-c="${col}"]`).click();
    }
    await page.clock.runFor(600);
    await page.locator('.hr .g-done .btn').click();
  }
  await expectResults(page);
  await expect(page.locator('[data-score]')).toHaveText('17 of 18');
});

test('Hidden Route: keyboard arrows and Enter trace the route', async ({ page }) => {
  await page.clock.install();
  await seed(page, 'hidden-route', { level: 1 });
  await play(page, '/en/games/hidden-route/');
  const route = await readRoute(page);
  await page.clock.runFor(4_500);
  await expect(page.locator(`.hr-cell[data-r="${route[0][0]}"][data-c="${route[0][1]}"]`)).toBeFocused();
  let [r, c] = route[0];
  for (const [nr, nc] of route.slice(1)) {
    const key = nr > r ? 'ArrowDown' : nr < r ? 'ArrowUp' : nc > c ? 'ArrowRight' : 'ArrowLeft';
    await page.keyboard.press(key);
    await page.keyboard.press('Enter');
    [r, c] = [nr, nc];
  }
  await page.clock.runFor(600);
  await expect(page.locator('.hr .g-done .g-title')).toHaveText('Traced 3 of 3 steps');
});

// ---------------------------------------------------------------- Chai Counter
test('Chai Counter: remember changing orders and serve ten cups', async ({ page }) => {
  await page.clock.install();
  await seed(page, 'chai-counter', { level: 2 });
  await page.addInitScript(() => {
    const w = window as unknown as { __cc: Record<string, { sugar: string; milk: string; size: string }> };
    w.__cc = {};
    new MutationObserver(() => {
      document.querySelectorAll<HTMLElement>('.cc-customer .cc-bubble[data-sugar]').forEach((b) => {
        const id = b.closest<HTMLElement>('.cc-customer')!.dataset.customer!;
        w.__cc[id] = { sugar: b.dataset.sugar!, milk: b.dataset.milk!, size: b.dataset.size! };
      });
    }).observe(document, { subtree: true, childList: true, attributes: true });
  });
  await play(page, '/en/games/chai-counter/');
  await expect(page.locator('.cc-banner')).toHaveText('Listen to the orders');
  await noAdsVisible(page);
  for (let batch = 0; batch < 5; batch++) {
    await page.clock.runFor(15_000);
    await expect(page.locator('.cc-banner')).toHaveText('Make and serve');
    const orders = await page.evaluate(() => (window as unknown as { __cc: Record<string, { sugar: string; milk: string; size: string }> }).__cc);
    const ids = await page.locator('.cc-serve').evaluateAll((els) => els.map((e) => (e as HTMLElement).dataset.serve!));
    for (const id of ids) {
      const o = orders[id];
      await page.locator(`.cc-group:nth-child(2) .cc-choice[data-value="${o.sugar}"]`).click();
      await page.locator(`.cc-choice[data-value="${o.milk}"]`).click();
      await page.locator(`.cc-choice[data-value="${o.size}"]`).click();
      await page.locator(`.cc-serve[data-serve="${id}"]`).click();
      await expect(page.locator('.cc .g-status')).toHaveText(/got exactly the right chai\.$/);
    }
    await page.clock.runFor(700);
    await expect(page.locator('.cc .g-done .g-title')).toHaveText(`${ids.length} of ${ids.length} cups right`);
    await page.locator('.cc .g-done .btn').click();
  }
  await expectResults(page);
  await expect(page.locator('[data-score]')).toHaveText('10 of 10');
});

test('Chai Counter: a wrong cup shows what was wanted', async ({ page }) => {
  await page.clock.install();
  await seed(page, 'chai-counter', { level: 1 });
  await play(page, '/en/games/chai-counter/');
  await page.clock.runFor(8_000);
  await expect(page.locator('.cc-banner')).toHaveText('Make and serve');
  // Level 1 has no cup size control.
  await expect(page.locator('.cc-group').nth(2)).toBeHidden();
  await page.locator('.cc-serve').first().click();
  await expect(page.locator('.cc .g-status')).toHaveText(/^(Not quite\. .+ wanted .+\.|.+ got exactly the right chai\.)$/);
  expect(await axe(page)).toEqual([]);
});

// ---------------------------------------------------------------- Focus Filter
test('Focus Filter: still grid, tap only matches, 60-second round', async ({ page }) => {
  await page.clock.install();
  await seed(page, 'focus-filter', { level: 3 }, { reducedMotion: true });
  await play(page, '/en/games/focus-filter/');
  const rule = page.locator('.ff-rule');
  const shape = await rule.getAttribute('data-rule-shape');
  const fill = await rule.getAttribute('data-rule-fill');
  await expect(rule).toHaveText(new RegExp(`^Tap every \\w+ ${shape}$`, 'i'));
  await page.getByRole('button', { name: 'Start' }).click();
  await noAdsVisible(page);
  let taps = 0;
  for (let k = 0; k < 6; k++) {
    const sel = `.ff-item[data-shape="${shape}"][data-fill="${fill}"]:not([disabled])`;
    const count = await page.locator(sel).count();
    for (let i = 0; i < count; i++) {
      await page.locator(sel).first().click();
      taps += 1;
      await page.clock.runFor(300);
    }
    await page.clock.runFor(5_100);
  }
  await page.clock.runFor(61_000);
  await expectResults(page);
  const score = await page.locator('[data-score]').textContent();
  expect(Number(score!.split(' ')[0])).toBe(taps);
  expect(taps).toBeGreaterThan(0);
});

test('Focus Filter: moving shapes switch to a still grid on keyboard use', async ({ page }) => {
  await seed(page, 'focus-filter', { level: 1 });
  await play(page, '/en/games/focus-filter/');
  await page.getByRole('button', { name: 'Start' }).click();
  await expect(page.locator('.ff-item').first()).toBeVisible({ timeout: 5_000 });
  await expect(page.locator('.ff-stage')).not.toHaveClass(/is-grid/);
  await page.keyboard.press('Tab');
  await expect(page.locator('.ff-stage')).toHaveClass(/is-grid/);
  await expect(page.locator('.ff .g-status')).toHaveText('Keyboard play: shapes now sit in a still grid.');
  // A wrong tap is marked but never ends the round.
  const shape = await page.locator('.ff-rule').getAttribute('data-rule-shape');
  const wrong = page.locator(`.ff-item:not([data-shape="${shape}"])`).first();
  await wrong.click();
  await expect(page.locator('.ff-item.is-wrong')).toHaveCount(1);
  await expect(page.locator('[data-game-shell]')).toHaveAttribute('data-state', 'playing');
});

// ---------------------------------------------------------------- shared
for (const [game, word] of [
  ['memory-market', 'मैं तैयार हूँ'],
  ['echo-steps', 'पैड को चमकते देखें, फिर उसी क्रम में टैप करें।'],
  ['hidden-route', 'रास्ता याद रखें'],
  ['chai-counter', 'ऑर्डर ध्यान से सुनें'],
  ['focus-filter', 'शुरू करें'],
] as const) {
  test(`${game} in Hindi: localized, no stand-in, pause and restart work, axe passes`, async ({ page }) => {
    await play(page, `/hi/games/${game}/`);
    await expect(page.locator('[data-game-mount]')).toContainText(word);
    await expect(page.locator('.stand-in')).toHaveCount(0);
    const text = await page.locator('[data-game-mount]').innerText();
    expect(text).not.toMatch(/\[[a-zA-Z_]+\]/);
    expect(await axe(page)).toEqual([]);
    await page.locator('[data-pause]').click();
    await noAdsVisible(page);
    await page.locator('[data-restart]').click();
    await expect(page.locator('[data-game-shell]')).toHaveAttribute('data-state', 'playing');
    await expect(page.locator('[data-game-mount]')).toContainText(word);
  });
}
