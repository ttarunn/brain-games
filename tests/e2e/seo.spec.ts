// Search and sharing checks on the built HTML in dist/ (run `npm run build`
// first; the Playwright web server does). Reads files directly: no browser.
import { test, expect } from '@playwright/test';
import { readFileSync, readdirSync, statSync, existsSync } from 'node:fs';
import { join, relative } from 'node:path';
import { registry } from '../../src/games/registry';

const dist = join(process.cwd(), 'dist');
const SITE = 'https://example.com';

interface Page {
  path: string;
  html: string;
  title: string;
  description: string;
  robots: string;
  canonical: string;
  ld: Record<string, unknown>[];
}

function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((f) => {
    const p = join(dir, f);
    return statSync(p).isDirectory() ? walk(p) : p.endsWith('.html') ? [p] : [];
  });
}
const attr = (html: string, re: RegExp) => html.match(re)?.[1] ?? '';
const decode = (s: string) => s.replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;/g, "'");

const pages: Page[] = walk(dist)
  .filter((f) => !f.endsWith('404.html'))
  .map((f) => {
    const html = readFileSync(f, 'utf8');
    const path = '/' + relative(dist, f).replace(/index\.html$/, '');
    return {
      path,
      html,
      title: decode(attr(html, /<title>([^<]*)<\/title>/)),
      description: decode(attr(html, /<meta name="description" content="([^"]*)"/)),
      robots: attr(html, /<meta name="robots" content="([^"]*)"/),
      canonical: attr(html, /<link rel="canonical" href="([^"]*)"/),
      ld: [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map((m) => JSON.parse(m[1])),
    };
  });
const indexed = pages.filter((p) => !p.robots.includes('noindex'));
const sitemap = [...readFileSync(join(dist, 'sitemap.xml'), 'utf8').matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
const meta = (p: Page, prop: string) => decode(attr(p.html, new RegExp(`<meta (?:property|name)="${prop}" content="([^"]*)"`)));

test('every indexed page has a unique title and description of a sensible length', () => {
  expect(indexed.length).toBeGreaterThan(25);
  for (const key of ['title', 'description'] as const) {
    const seen = new Map<string, string>();
    for (const p of indexed) {
      expect(seen.get(p[key]), `${p.path} repeats the ${key} of ${seen.get(p[key])}`).toBeUndefined();
      seen.set(p[key], p.path);
    }
  }
  for (const p of indexed) {
    expect([...p.title].length, p.path).toBeLessThanOrEqual(60);
    expect(p.description.length, p.path).toBeGreaterThanOrEqual(50);
    expect(p.description.length, p.path).toBeLessThanOrEqual(170);
  }
});

test('canonical points at the page itself; the sitemap lists exactly the indexed pages', () => {
  for (const p of pages) expect(p.canonical, p.path).toBe(SITE + p.path);
  expect(new Set(sitemap)).toEqual(new Set(indexed.map((p) => SITE + p.path)));
  for (const p of pages.filter((x) => x.robots.includes('noindex'))) expect(sitemap).not.toContain(SITE + p.path);
});

test('robots.txt allows crawling and names the sitemap', () => {
  const robots = readFileSync(join(dist, 'robots.txt'), 'utf8');
  expect(robots).toMatch(/User-agent: \*\nAllow: \//);
  expect(robots).not.toMatch(/Disallow: \/\s*$/m);
  expect(robots).toContain(`Sitemap: ${SITE}/sitemap.xml`);
});

test('every page has one h1, and sharing metadata whose image exists', () => {
  for (const p of pages) {
    expect(p.html.match(/<h1[\s>]/g)?.length ?? 0, p.path).toBe(1);
    if (p.path === '/offline/') continue; // service-worker fallback, never shared or indexed
    const image = meta(p, 'og:image');
    expect(image, p.path).toMatch(new RegExp(`^${SITE}/og/(hi|en)/.+\\.png$`));
    expect(existsSync(join(dist, image.slice(SITE.length))), `${p.path}: ${image}`).toBe(true);
    expect(meta(p, 'og:image:alt'), p.path).not.toBe('');
    expect(meta(p, 'twitter:card'), p.path).toBe('summary_large_image');
    expect(meta(p, 'og:url'), p.path).toBe(p.canonical);
  }
});

test('structured data: only allowed types, nothing invented', () => {
  const allowed = new Set(['BreadcrumbList', 'ItemList', 'VideoGame', 'WebSite']);
  for (const p of pages) {
    for (const ld of p.ld) expect(allowed, `${p.path}: ${ld['@type']}`).toContain(ld['@type'] as string);
    expect(/aggregateRating|"review"|"author"|"offers"|FAQPage|HowTo/.test(p.html), p.path).toBe(false);
  }
  // One WebSite block, on the domain's home page, for the site name.
  expect(pages.filter((p) => p.ld.some((l) => l['@type'] === 'WebSite')).map((p) => p.path)).toEqual(['/']);
  // VideoGame only on indexed pages of games that really play (not stand-ins).
  for (const p of pages.filter((x) => x.ld.some((l) => l['@type'] === 'VideoGame'))) {
    expect(p.robots, p.path).not.toContain('noindex');
    const slug = p.path.split('/')[3];
    expect(registry[slug]?.standIn, `${p.path} is a stand-in`).toBe(false);
  }
});

test('breadcrumb markup matches the visible breadcrumb trail and the h1', () => {
  for (const p of pages.filter((x) => x.ld.some((l) => l['@type'] === 'BreadcrumbList'))) {
    const ld = p.ld.find((l) => l['@type'] === 'BreadcrumbList') as { itemListElement: { name: string; item: string }[] };
    const nav = p.html.match(/<nav class="breadcrumbs"[\s\S]*?<\/nav>/)![0];
    const visible = [...nav.matchAll(/<a href="([^"]+)"[^>]*>([^<]+)<\/a>/g)].map((m) => [decode(m[2]), SITE + m[1]]);
    // Ancestors match the visible links exactly; the last item is this page.
    const items = ld.itemListElement.map((i) => [i.name, i.item]);
    expect(items.slice(0, -1), p.path).toEqual(visible);
    expect(items.at(-1)![1], p.path).toBe(p.canonical);
    expect(p.html.includes(`>${items.at(-1)![0]}<`) || p.html.includes(`> ${items.at(-1)![0]}<`), `${p.path}: last crumb name is visible`).toBe(true);
  }
});

test('internal links point at pages that exist', () => {
  const missing: string[] = [];
  for (const p of pages) {
    for (const [, href] of p.html.matchAll(/<a [^>]*href="(\/[^"#?]*)/g)) {
      const file = href.endsWith('/') ? join(dist, href, 'index.html') : join(dist, href);
      if (!existsSync(file)) missing.push(`${p.path} → ${href}`);
    }
  }
  expect(missing).toEqual([]);
});

test('game rules, controls, skill, languages, round length and ad policy are readable HTML', () => {
  const games = indexed.filter((p) => /^\/en\/games\/[^/]+\/$/.test(p.path));
  expect(games.length).toBeGreaterThanOrEqual(6);
  for (const p of games) {
    expect(/<h2 id="howto-title"[^>]*>How to play<\/h2>/.test(p.html), p.path).toBe(true);
    for (const row of ['Time per round', 'Skill', 'Controls', 'Languages', 'Account', 'Ads']) {
      expect(new RegExp(`<th scope="row"[^>]*>${row}</th>`).test(p.html), `${p.path}: ${row}`).toBe(true);
    }
    expect(p.html.includes('Never during a round.'), p.path).toBe(true);
  }
});

test('home pages answer the common questions in visible text', () => {
  for (const [path, words] of [['/en/', ['Do I need an account?', 'Will an ad interrupt my game?']], ['/hi/', ['क्या खाता बनाना ज़रूरी है?', 'क्या विज्ञापन खेल के बीच में आएगा?']]] as const) {
    const p = pages.find((x) => x.path === path)!;
    for (const w of words) expect(p.html.includes(w), `${path}: ${w}`).toBe(true);
    expect(p.html.includes(`href="${path}ads-and-cookies/"`), path).toBe(true);
  }
});
