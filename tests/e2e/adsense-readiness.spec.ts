// AdSense readiness checks that can be automated. They do not (and cannot)
// show the site will be approved; see the launch checklist in the report.
import { test, expect } from '@playwright/test';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';

const dist = join(process.cwd(), 'dist');
function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((f) => {
    const p = join(dir, f);
    return statSync(p).isDirectory() ? walk(p) : p.endsWith('.html') ? [p] : [];
  });
}
const pages = walk(dist).map((f) => ({ path: '/' + relative(dist, f).replace(/index\.html$/, ''), html: readFileSync(f, 'utf8') }));
const sitemap = [...readFileSync(join(dist, 'sitemap.xml'), 'utf8').matchAll(/<loc>https:\/\/example\.com([^<]+)<\/loc>/g)].map((m) => m[1]);

test('every public route in the sitemap loads', async ({ request }) => {
  for (const path of [...sitemap, '/offline/']) {
    const res = await request.get(path);
    expect(res.status(), path).toBe(200);
  }
  expect((await request.get('/no-such-page/')).status()).toBe(404);
});

test('no ad network, tracking or consent script is loaded anywhere', () => {
  for (const p of pages) {
    const external = [...p.html.matchAll(/<script[^>]+src="(https?:)?\/\/[^"]+"/g)].map((m) => m[0]);
    expect(external, p.path).toEqual([]);
    expect(/googlesyndication|adsbygoogle|googletagmanager|google-analytics|doubleclick/.test(p.html), p.path).toBe(false);
  }
});

test('ad placeholders only on indexed pages with real content, never on stand-ins or empty pages', () => {
  for (const p of pages) {
    const ads = (p.html.match(/data-ad-slot="(?!game-break)/g) ?? []).length;
    if (!ads) continue;
    expect(p.html.includes('noindex'), `${p.path} has an ad but is noindex`).toBe(false);
    const text = p.html.replace(/<(script|style)[\s\S]*?<\/\1>/g, '').replace(/<[^>]+>/g, ' ');
    expect(text.split(/\s+/).filter(Boolean).length, p.path).toBeGreaterThan(150);
    expect(ads, p.path).toBeLessThanOrEqual(2);
  }
});

test('About names the publisher, Contact gives a way to reach us, with marked placeholders until filled in', () => {
  for (const lang of ['en', 'hi']) {
    const about = pages.find((p) => p.path === `/${lang}/about/`)!.html;
    const contact = pages.find((p) => p.path === `/${lang}/contact/`)!.html;
    expect(about).toContain('id="publisher-title"');
    expect(contact).toMatch(/class="contact-email"/);
    for (const html of [about, contact]) {
      expect(html).not.toMatch(/example\.(com|org)<|@example\./); // no made-up address shown as real
      // Anything unknown is a visibly marked placeholder, not invented text.
      for (const [, inner] of html.matchAll(/<mark class="todo"[^>]*>([^<]+)<\/mark>/g)) expect(inner).toMatch(/^\[.+\]$/);
    }
  }
});

test('Privacy and Ads pages describe the actual ad setup: none connected, no cookies', () => {
  for (const lang of ['en', 'hi']) {
    for (const page of ['privacy', 'ads-and-cookies']) {
      const html = pages.find((p) => p.path === `/${lang}/${page}/`)!.html;
      expect(html, `${lang} ${page}`).toContain('data-ad-disclosure="none"');
    }
  }
  // The break between games is off, so no page describes it as happening.
  const ads = pages.find((p) => p.path === '/en/ads-and-cookies/')!.html;
  expect(ads).not.toContain('short ad break may appear');
  const home = pages.find((p) => p.path === '/en/')!.html;
  expect(home).not.toContain('an ad may appear between games');
  // Nothing says the site is "supported by ads" while no ads run.
  for (const p of pages) expect(/Supported by ads|विज्ञापनों से चलता है/.test(p.html), p.path).toBe(false);
});

test('navigation only leads to playable games and skills that have them', () => {
  for (const p of pages.filter((x) => /^\/(en|hi)\/(games\/|skills\/memory\/)?$/.test(x.path))) {
    expect(/href="\/(en|hi)\/games\/(pattern-pop|mirror-match|glow-tap)\/"/.test(p.html), p.path).toBe(false);
    expect(/href="\/(en|hi)\/skills\/(logic|planning|words|pattern|spatial)\/"/.test(p.html), p.path).toBe(false);
  }
});
