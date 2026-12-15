import { test, expect, type Page } from '@playwright/test';
import { createRequire } from 'node:module';
import { solve, type Op } from '../../src/games/number-bazaar-engine';

const require = createRequire(import.meta.url);
const axePath = require.resolve('axe-core');
const URL_EN = '/en/games/number-bazaar/';
const URL_HI = '/hi/games/number-bazaar/';
const OP_LABEL: Record<Op, string> = { '+': 'plus', '-': 'minus', '*': 'times', '/': 'divided by' };

async function axe(page: Page) {
  await page.waitForFunction(() => new Promise<boolean>((r) => { const y = window.scrollY; setTimeout(() => r(window.scrollY === y), 150); }));
  await page.addScriptTag({ path: axePath });
  return page.evaluate(async () => {
    // @ts-expect-error injected
    const res = await window.axe.run(document, { runOnly: ['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa', 'best-practice'] });
    return res.violations.map((v: { id: string; nodes: { target: string[] }[] }) => ({ id: v.id, targets: v.nodes.slice(0, 3).map((n) => n.target.join(' ')) }));
  });
}

/** Skip the first-play example by saving it as seen (and an optional level). */
async function seed(page: Page, state: Record<string, unknown>) {
  await page.addInitScript((s) => localStorage.setItem('bg.game.number-bazaar', JSON.stringify(s)), state);
}

async function start(page: Page, url = URL_EN) {
  await page.goto(url);
  await page.locator('[data-play]').click();
  await expect(page.locator('[data-game-shell]')).toHaveAttribute('data-state', 'playing');
}

async function readBoard(page: Page) {
  const target = Number(await page.locator('.nb-target-value').textContent());
  const values = await page.locator('.nb-card').evaluateAll((els) => els.map((e) => Number((e as HTMLElement).dataset.value)));
  const ops = (await page.locator('.nb-op:visible').evaluateAll((els) => els.map((e) => (e as HTMLElement).dataset.op))) as Op[];
  return { target, values, ops };
}

/** Make the current target by tapping cards and signs, using the engine's solver. */
async function solveTarget(page: Page) {
  const { target, values, ops } = await readBoard(page);
  const steps = solve(values, target, 3, ops)!;
  expect(steps, `no solution for ${target} from ${values}`).not.toBeNull();
  for (const s of steps) {
    await page.locator(`.nb-card[data-value="${s.a}"]`).first().click();
    await page.locator(`.nb-op[data-op="${s.op}"]`).click();
    // Second card: same value as the first needs the other card.
    const second = page.locator(`.nb-card[data-value="${s.b}"][aria-pressed="false"]`).first();
    await second.click();
  }
  await expect(page.locator('.nb-done-title')).toBeVisible();
}

async function playRound(page: Page) {
  for (let i = 0; i < 5; i++) {
    await solveTarget(page);
    await page.locator('.nb-next').click();
  }
  await expect(page.locator('[data-game-shell]')).toHaveAttribute('data-state', 'results');
}

test('first play shows a short example, then level 1 with + and − only', async ({ page }) => {
  await start(page);
  await expect(page.locator('.nb-intro-title')).toBeFocused();
  await expect(page.locator('.nb-intro')).toContainText('make 10 using the cards 2, 3 and 4');
  expect(await axe(page)).toEqual([]);
  await page.locator('.nb-start').click();
  await expect(page.locator('.nb-intro')).toBeHidden();
  await expect(page.locator('.nb-level')).toHaveText('Level 1');
  await expect(page.locator('.nb-op:visible')).toHaveCount(2);
  await expect(page.locator('.nb-card')).toHaveCount(3);
  await expect(page.locator('[data-progress]')).toHaveText('1 of 5');
  expect(await page.locator('.ad-slot:visible').count()).toBe(0);
  expect(await axe(page)).toEqual([]);
  // The example is remembered: not shown on the next round.
  await page.reload();
  await page.locator('[data-play]').click();
  await expect(page.locator('.nb-card').first()).toBeVisible();
  await expect(page.locator('.nb-intro')).toBeHidden();
});

test('a clean round levels up, explains why, and the next round is harder', async ({ page }) => {
  await seed(page, { seenExample: true, level: 1 });
  await start(page);
  await playRound(page);
  await expect(page.locator('[data-score]')).toHaveText('5 of 5');
  await expect(page.locator('[data-went-well]')).toHaveText('You made all 5 targets without a hint.');
  await expect(page.locator('[data-tip]')).toHaveText('Next round: level 2 adds × and a fourth card.');
  // Results are never covered or accompanied by an ad.
  expect(await page.locator('[data-game-shell] .ad-slot:visible').count()).toBe(0);
  await expect(page.locator('[data-next-list] a')).toHaveCount(3);

  await page.locator('[data-play-again]').click();
  await expect(page.locator('.nb-level')).toHaveText('Level 2');
  await expect(page.locator('.nb-card')).toHaveCount(4);
  await expect(page.locator('.nb-op[data-op="*"]')).toBeVisible();
  expect(await page.locator('.ad-slot:visible').count()).toBe(0);
});

test('kind feedback for impossible moves, undo, hint and show a way', async ({ page }) => {
  await seed(page, { seenExample: true, level: 3 });
  await start(page);
  const { values } = await readBoard(page);
  const sorted = [...values].sort((a, b) => a - b);
  const small = sorted[0];
  const big = sorted.find((v) => v > small);
  if (big !== undefined) {
    // Smaller minus bigger would go below 1.
    await page.locator(`.nb-card[data-value="${small}"]`).first().click();
    await page.locator('.nb-op[data-op="-"]').click();
    await page.locator(`.nb-card[data-value="${big}"]`).first().click();
    await expect(page.locator('.nb-status')).toHaveText(`${small} minus ${big} would go below 1. Try the other order.`);
    await expect(page.locator('.nb-card')).toHaveCount(4);
  }

  // A legal move, then undo restores the cards.
  await page.locator(`.nb-card[data-value="${sorted[3]}"]`).first().click();
  await page.locator('.nb-op[data-op="+"]').click();
  await page.locator(`.nb-card[data-value="${sorted[0]}"][aria-pressed="false"]`).first().click();
  await expect(page.locator('.nb-card')).toHaveCount(3);
  await expect(page.locator('.nb-card.is-made')).toHaveCount(1);
  await expect(page.locator('.nb-log li')).toHaveCount(1);
  await page.locator('.nb-tool', { hasText: 'Undo' }).click();
  await expect(page.locator('.nb-card')).toHaveCount(4);
  await expect(page.locator('.nb-status')).toHaveText('Last step undone.');

  // Hint marks a first card, a sign and a second card, and says it in words.
  await page.locator('.nb-tool', { hasText: 'Hint' }).click();
  await expect(page.locator('.nb-status')).toHaveText(/^Hint: try \d+ (plus|minus|times|divided by) \d+\.$/);
  await expect(page.locator('[data-hint="first"]')).toHaveCount(1);
  await expect(page.locator('[data-hint="op"]')).toHaveCount(1);
  await expect(page.locator('[data-hint="second"]')).toHaveCount(1);

  // Show a way: gives a full solution and moves on kindly.
  await page.locator('.nb-tool', { hasText: 'Show a way' }).click();
  await expect(page.locator('.nb-done-title')).toHaveText(/^Here's one way to make \d+:$/);
  await expect(page.locator('.nb-way li').first()).toHaveText(/\d+ [+−×÷] \d+ = \d+/);
  await page.locator('.nb-next').click();
  await expect(page.locator('[data-progress]')).toHaveText('2 of 5');
});

test('keyboard only: pick cards with Enter, signs with keys, undo with Backspace', async ({ page }) => {
  await seed(page, { seenExample: true, level: 1 });
  await page.goto(URL_EN);
  await page.locator('[data-play]').focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('.nb-card').first()).toBeVisible();
  const { target, values, ops } = await readBoard(page);
  const cardsEl = page.locator('.nb-card');

  // A move that doesn't make the target, then undo it with Backspace.
  const pairs = [[0, 1], [0, 2], [1, 2]].filter(([i, j]) => values[i] + values[j] !== target);
  const [i, j] = pairs[0];
  await cardsEl.nth(i).focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('.nb-status')).toHaveText(`${values[i]} picked. Now pick a sign.`);
  await page.keyboard.press('+');
  await expect(page.locator('.nb-status')).toHaveText(`${values[i]} plus. Now pick the second card.`);
  await cardsEl.nth(j).focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('.nb-log li')).toHaveCount(1);
  await expect(page.locator('.nb-card.is-made')).toBeFocused();
  await page.keyboard.press('Backspace');
  await expect(page.locator('.nb-log li')).toHaveCount(0);

  // Solve with the keyboard; focus moves to the result, then Next target.
  const s = solve(values, target, 3, ops)!.at(0)!;
  await page.locator(`.nb-card[data-value="${s.a}"]`).first().focus();
  await page.keyboard.press('Enter');
  await page.keyboard.press(s.op);
  await page.locator(`.nb-card[data-value="${s.b}"][aria-pressed="false"]`).first().focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('.nb-done-title')).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(page.locator('.nb-next')).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.locator('[data-progress]')).toHaveText('2 of 5');
});

test('pause and restart: paused rounds ignore taps; restart gives a fresh first target', async ({ page }) => {
  await seed(page, { seenExample: true, level: 2 });
  await start(page);
  await page.locator('[data-pause]').click();
  await expect(page.locator('[data-pause-dialog]')).toBeVisible();
  expect(await page.locator('.ad-slot:visible').count()).toBe(0);
  await page.locator('[data-restart]').click();
  await expect(page.locator('[data-game-shell]')).toHaveAttribute('data-state', 'playing');
  await expect(page.locator('[data-progress]')).toHaveText('1 of 5');
  await expect(page.locator('.nb-card')).toHaveCount(4);
});

test('Brisk pace: 60-second timer that stops while paused, then shows a way', async ({ page }) => {
  await page.clock.install();
  await seed(page, { seenExample: true, level: 1 });
  await page.addInitScript(() => localStorage.setItem('bg.prefs', JSON.stringify({ pace: 'brisk' })));
  await start(page);
  await expect(page.locator('.nb-timer')).toHaveText('1:00 left');
  await page.clock.runFor(10_000);
  await expect(page.locator('.nb-timer')).toHaveText('0:50 left');
  await page.locator('[data-pause]').click();
  await page.clock.runFor(30_000);
  await page.locator('[data-resume]').click();
  await page.clock.runFor(1_000);
  await expect(page.locator('.nb-timer')).toHaveText('0:49 left');
  await page.clock.runFor(50_000);
  await expect(page.locator('.nb-done-title')).toHaveText(/^Time's up\. Here's one way to make \d+:$/);
});

test('Relaxed pace has no timer and plays one level gentler', async ({ page }) => {
  await seed(page, { seenExample: true, level: 3 });
  await page.addInitScript(() => localStorage.setItem('bg.prefs', JSON.stringify({ pace: 'relaxed' })));
  await start(page);
  await expect(page.locator('.nb-timer')).toBeHidden();
  await expect(page.locator('.nb-level')).toHaveText('Level 2');
});

test('Hindi: all game text is localized', async ({ page }) => {
  await start(page, URL_HI);
  await expect(page.locator('.nb-intro-title')).toHaveText('कैसे खेलें');
  await page.locator('.nb-start').click();
  await expect(page.locator('.nb-target-label')).toHaveText('लक्ष्य');
  await expect(page.locator('.nb-level')).toHaveText('स्तर 1');
  await expect(page.locator('.nb-op[data-op="+"]')).toHaveAttribute('aria-label', 'जोड़');
  await expect(page.locator('.nb-tool').nth(0)).toHaveText('वापस लें');
  await page.locator('.nb-tool', { hasText: 'संकेत' }).click();
  await expect(page.locator('.nb-status')).toHaveText(/^संकेत: \d+ (जोड़|घटा) \d+ आज़माएँ।$/);
  // No English or untranslated keys leak into the game area.
  const text = await page.locator('[data-game-mount]').innerText();
  expect(text).not.toMatch(/\[[a-zA-Z]+\]/);
  expect(await axe(page)).toEqual([]);
});

test('Number Bazaar is no longer a stand-in', async ({ page }) => {
  await seed(page, { seenExample: true });
  await start(page);
  await expect(page.locator('.stand-in')).toHaveCount(0);
});
