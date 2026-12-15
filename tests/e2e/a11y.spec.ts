// axe (WCAG 2.2 AA) on every built page, and on the in-game dialogs, in
// Hindi at 320 px with large text where layouts are tightest.
import { test, expect, type Page } from '@playwright/test';
import { createRequire } from 'node:module';
import { readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';

const axePath = createRequire(import.meta.url).resolve('axe-core');
async function axe(page: Page, include?: string) {
  await page.addScriptTag({ path: axePath });
  return page.evaluate(async (sel) => {
    // @ts-expect-error injected
    const res = await window.axe.run(sel ? { include: [sel] } : document, { runOnly: ['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'] });
    return res.violations.map((v: { id: string; nodes: { target: string[] }[] }) => `${v.id}: ${v.nodes.slice(0, 2).map((n) => n.target.join(' ')).join(', ')}`);
  }, include);
}

const dist = join(process.cwd(), 'dist');
const walk = (d: string): string[] => readdirSync(d).flatMap((f) => (statSync(join(d, f)).isDirectory() ? walk(join(d, f)) : f === 'index.html' ? [join(d, f)] : []));
const paths = walk(dist).map((f) => '/' + relative(dist, f).replace(/index\.html$/, ''));

test('every page passes axe', async ({ page }) => {
  test.setTimeout(180_000);
  expect(paths.length).toBeGreaterThan(40);
  const failures: string[] = [];
  for (const path of paths) {
    await page.goto(path);
    for (const v of await axe(page)) failures.push(`${path} ${v}`);
  }
  expect(failures).toEqual([]);
});

for (const lang of ['hi', 'en']) {
  test(`${lang}: settings, help and pause dialogs fit and pass axe at 320 px with large text`, async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 640 });
    await page.addInitScript(() => localStorage.setItem('bg.prefs', JSON.stringify({ largeText: true })));
    await page.goto(`/${lang}/games/chai-counter/`);
    await page.locator('#game-settings summary').click();
    expect(await axe(page, '#game-settings')).toEqual([]);

    await page.locator('[data-play]').click();
    await page.locator('[data-help]').click();
    const help = page.locator('[data-help-dialog]');
    await expect(help).toBeVisible();
    const box = (await help.boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(320);
    expect(await axe(page, '[data-help-dialog]')).toEqual([]);
    await page.keyboard.press('Escape');

    await page.locator('[data-pause]').click();
    const pause = page.locator('[data-pause-dialog]');
    await expect(pause).toBeVisible();
    const p = (await pause.boundingBox())!;
    expect(p.x + p.width).toBeLessThanOrEqual(320);
    expect(await axe(page, '[data-pause-dialog]')).toEqual([]);
    // Focus starts inside the dialog, on Resume.
    await expect(page.locator('[data-resume]')).toBeFocused();
  });
}
