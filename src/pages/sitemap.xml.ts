import type { APIRoute } from 'astro';
import { locales, localeInfo, localePath, type Locale } from '../i18n/locales';
import { gameLanguages, indexableGamesIn, infoPageSlugs, isBuilt } from '../content';
import { games } from '../data/games';
import { skillIds } from '../data/skills';

// Every indexable page, with hreflang alternates for each language version.
// Noindex pages are left out: skill pages with no built games, stand-in
// games and the internal placeholder.
export const GET: APIRoute = ({ site }) => {
  const base = site ?? new URL('https://example.com');
  const abs = (p: string) => new URL(p, base).href;
  const entries: { paths: Partial<Record<Locale, string>>; lastmod?: string }[] = [];

  entries.push({ paths: Object.fromEntries(locales.map((l) => [l, localePath(l)])) });
  entries.push({ paths: Object.fromEntries(locales.map((l) => [l, localePath(l, 'games')])) });
  for (const skill of skillIds) {
    const paths = Object.fromEntries(
      locales.filter((l) => indexableGamesIn(l).some((g) => g.group === skill)).map((l) => [l, localePath(l, `skills/${skill}`)]),
    );
    if (Object.keys(paths).length) entries.push({ paths });
  }
  for (const game of games.filter((g) => g.status === 'live' && isBuilt(g.slug))) {
    const langs = gameLanguages(game.slug, locales);
    if (langs.length) entries.push({ paths: Object.fromEntries(langs.map((l) => [l, localePath(l, `games/${game.slug}`)])), lastmod: game.updatedOn });
  }
  for (const slug of infoPageSlugs) {
    entries.push({ paths: Object.fromEntries(locales.map((l) => [l, localePath(l, slug)])) });
  }

  const urls = entries.flatMap(({ paths, lastmod }) =>
    (Object.keys(paths) as Locale[]).map((l) => {
      const alternates = (Object.keys(paths) as Locale[])
        .map((a) => `<xhtml:link rel="alternate" hreflang="${localeInfo[a].htmlLang}" href="${abs(paths[a]!)}"/>`)
        .join('');
      return `<url><loc>${abs(paths[l]!)}</loc>${lastmod ? `<lastmod>${lastmod}</lastmod>` : ''}${alternates}<xhtml:link rel="alternate" hreflang="x-default" href="${abs('/')}"/></url>`;
    }),
  );
  urls.unshift(`<url><loc>${abs('/')}</loc></url>`);

  const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">${urls.join('')}</urlset>\n`;
  return new Response(xml, { headers: { 'Content-Type': 'application/xml; charset=utf-8' } });
};
