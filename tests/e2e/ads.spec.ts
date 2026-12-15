import { test, expect, type Page } from '@playwright/test';

// Ad placeholder rules, checked on a 360 x 800 phone.

interface AdCheck {
  label: string;
  frameHeight: number;
  position: string;
  overflow: string;
  minGap: number;
  closest: string;
  belowH1: boolean;
}

/** For each visible ad: label, reserved height, positioning and the nearest tappable thing. */
async function auditAds(page: Page): Promise<AdCheck[]> {
  return page.evaluate(() => {
    const tappable = Array.from(document.querySelectorAll<HTMLElement>('a[href], button, input, select, summary, [role="button"], [tabindex="0"]'))
      .filter((el) => el.offsetParent !== null && !el.closest('.ad-slot') && !el.closest('[inert]'));
    const h1 = document.querySelector('h1')!.getBoundingClientRect();
    return Array.from(document.querySelectorAll<HTMLElement>('.ad-slot'))
      .filter((ad) => ad.offsetParent !== null)
      .map((ad) => {
        const a = ad.getBoundingClientRect();
        let minGap = Infinity;
        let closest = '';
        for (const el of tappable) {
          const r = el.getBoundingClientRect();
          if (r.width === 0 || r.height === 0) continue;
          const overlapX = r.left < a.right && r.right > a.left;
          if (!overlapX) continue;
          const gap = r.bottom <= a.top ? a.top - r.bottom : r.top >= a.bottom ? r.top - a.bottom : -1;
          if (gap < minGap) {
            minGap = gap;
            closest = `${el.tagName.toLowerCase()} "${(el.textContent ?? '').trim().slice(0, 30)}"`;
          }
        }
        const style = getComputedStyle(ad);
        return {
          label: ad.querySelector('.ad-slot-label')?.textContent ?? '',
          frameHeight: ad.querySelector<HTMLElement>('[data-ad-frame]')!.getBoundingClientRect().height,
          position: style.position,
          overflow: style.overflow,
          minGap,
          closest,
          belowH1: a.top > h1.bottom,
        };
      });
  });
}

const WITH_ADS = [
  ['/en/', 1], ['/hi/', 1], ['/en/games/', 1], ['/hi/games/', 1], ['/en/skills/memory/', 1],
  ['/en/about/', 1], ['/hi/accessibility/', 1], ['/en/games/number-bazaar/', 1], ['/hi/games/chai-counter/', 1],
] as const;

for (const [path, count] of WITH_ADS) {
  test(`ads on ${path}: labelled, reserved, inline, 48px from anything tappable`, async ({ page }) => {
    await page.goto(path);
    const ads = await auditAds(page);
    expect(ads).toHaveLength(count);
    for (const ad of ads) {
      expect(ad.label).toMatch(/Advertisement$/);
      expect(ad.frameHeight).toBeGreaterThanOrEqual(100);
      expect(['static', 'relative']).toContain(ad.position);
      expect(ad.overflow).toBe('hidden');
      expect(ad.belowH1).toBe(true);
      expect(ad.minGap, `closest: ${ad.closest}`).toBeGreaterThanOrEqual(48);
    }
  });
}

for (const path of ['/en/contact/', '/en/privacy/', '/hi/ads-and-cookies/', '/en/skills/logic/', '/']) {
  test(`no ads on ${path}`, async ({ page }) => {
    await page.goto(path);
    expect(await page.locator('.ad-slot:visible').count()).toBe(0);
  });
}

test('nothing that is not an ad uses the ad grey', async ({ page }) => {
  for (const path of ['/en/', '/en/games/', '/en/games/memory-market/']) {
    await page.goto(path);
    const lookalikes = await page.evaluate(() => {
      const adGrey = getComputedStyle(document.querySelector('.ad-slot')!).backgroundColor;
      return Array.from(document.querySelectorAll<HTMLElement>('a, button, article, nav, header, section, li'))
        .filter((el) => !el.closest('.ad-slot') && getComputedStyle(el).backgroundColor === adGrey)
        .map((el) => el.className);
    });
    expect(lookalikes).toEqual([]);
  }
});

test('library: ads stay between visible groups of cards when filtering', async ({ page }) => {
  await page.goto('/en/games/');
  const ad = page.locator('.ad-slot');
  await expect(ad).toBeVisible();
  // Memory is the first group; filtering to it alone leaves no group after the ad.
  await page.locator('label.opt', { hasText: 'Memory' }).click();
  await expect(ad).toBeHidden();
  await page.locator('label.opt', { hasText: 'Numbers' }).click();
  await expect(ad).toBeHidden();
});

// ---------------------------------------------------------------- break between games

async function finishGlowTap(page: Page) {
  const shell = page.locator('[data-game-shell]');
  await expect(shell).toHaveAttribute('data-state', 'playing');
  for (let i = 0; i < 12 && (await shell.getAttribute('data-state')) === 'playing'; i++) {
    expect(await page.locator('.ad-slot:visible').count()).toBe(0);
    await expect(page.locator('[data-ad-break]')).toBeHidden();
    await page.locator('.glow-tap-target.is-lit').click();
  }
  await expect(shell).toHaveAttribute('data-state', 'results');
  // Results are never covered by an ad.
  await expect(page.locator('[data-ad-break]')).toBeHidden();
  expect(await page.locator('[data-game-shell] .ad-slot:visible').count()).toBe(0);
}

test('break between games is off by default: no break after two rounds', async ({ page }) => {
  await page.goto('/en/games/glow-tap/');
  await page.locator('[data-play]').click();
  await finishGlowTap(page);
  await page.locator('[data-play-again]').click();
  await finishGlowTap(page);
  await page.locator('[data-play-again]').click();
  await expect(page.locator('[data-ad-break]')).toBeHidden();
  await expect(page.locator('[data-game-shell]')).toHaveAttribute('data-state', 'playing');
});

test('break between games (previewed): optional, labelled, Continue and close work at once, never twice in a row', async ({ page }) => {
  await page.addInitScript(() => sessionStorage.setItem('bg.preview.adBreak', '1'));
  await page.goto('/en/games/glow-tap/');
  await page.locator('[data-play]').click();
  await finishGlowTap(page);

  // Round 1 done: no break yet.
  await page.locator('[data-play-again]').click();
  await expect(page.locator('[data-ad-break]')).toBeHidden();
  await finishGlowTap(page);

  // Round 2 done: Play again opens the optional break.
  await page.locator('[data-play-again]').click();
  const dialog = page.locator('[data-ad-break]');
  await expect(dialog).toBeVisible();
  await expect(dialog.locator('.ad-slot-label')).toHaveText('Advertisement');
  const cont = dialog.locator('[data-break-continue]');
  await expect(cont).toBeEnabled();
  await expect(cont).toBeFocused();
  await expect(cont).toHaveText('Continue playing');
  await expect(dialog.locator('[data-break-close]')).toHaveAttribute('aria-label', 'Close the ad and continue');
  // 48px of space between the ad and both controls.
  const close = await dialog.locator('[data-break-close]').boundingBox();
  const frame = await dialog.locator('.ad-break-slot').boundingBox();
  const contBox = await cont.boundingBox();
  expect(frame!.y - (close!.y + close!.height)).toBeGreaterThanOrEqual(48);
  expect(contBox!.y - (frame!.y + frame!.height)).toBeGreaterThanOrEqual(48);
  // Continue is fully visible: nothing sits on top of it.
  const onTop = await page.evaluate(() => {
    const b = document.querySelector('[data-break-continue]')!;
    const r = b.getBoundingClientRect();
    return document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2) === b;
  });
  expect(onTop).toBe(true);
  // Esc continues too.
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await finishGlowTap(page);

  // Round 3: too soon for another break.
  await page.locator('[data-play-again]').click();
  await expect(dialog).toBeHidden();
  await finishGlowTap(page);

  // Round 4: break again; the close button continues as well.
  await page.locator('[data-play-again]').click();
  await expect(dialog).toBeVisible();
  await dialog.locator('[data-break-close]').click();
  await expect(page.locator('[data-game-shell]')).toHaveAttribute('data-state', 'playing');
});
