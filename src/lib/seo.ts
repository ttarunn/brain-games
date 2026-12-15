// JSON-LD builders. Only facts the site actually has: no ratings, review
// counts or offers are ever invented.
import type { Game } from '../data/games';
import type { GameText } from '../content';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { localeInfo, type Locale } from '../i18n/locales';

type Site = URL;

export function absolute(site: Site, path: string): string {
  return new URL(path, site).href;
}

export function breadcrumbLd(site: Site, items: { name: string; path: string }[]) {
  return {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: items.map((item, i) => ({
      '@type': 'ListItem',
      position: i + 1,
      name: item.name,
      item: absolute(site, item.path),
    })),
  };
}

/**
 * WebSite markup for the site name in Google results. Google reads it only on
 * the domain's home page, so it goes on "/" alone, with the Hindi name as the
 * main name and the English one as an alternate (both are visible there).
 */
export function websiteLd(site: Site, name: string, alternateName: string[], languages: Locale[]) {
  return {
    '@context': 'https://schema.org',
    '@type': 'WebSite',
    name,
    alternateName,
    url: absolute(site, '/'),
    inLanguage: languages.map((l) => localeInfo[l].htmlLang),
  };
}

/** Site path of a game's share image, if one was generated (npm run share-images). */
export function gameShareImage(locale: Locale, slug: string): string | undefined {
  const path = `/og/${locale}/games/${slug}.png`;
  return existsSync(join(process.cwd(), 'public', path)) ? path : undefined;
}

export function itemListLd(site: Site, items: { name: string; path: string }[]) {
  return {
    '@context': 'https://schema.org',
    '@type': 'ItemList',
    itemListElement: items.map((item, i) => ({
      '@type': 'ListItem',
      position: i + 1,
      name: item.name,
      url: absolute(site, item.path),
    })),
  };
}

// VideoGame is not a Google rich result type; it's kept because every field
// restates what the page shows (name, description, skill, languages, free,
// played in the browser) and other engines and AI assistants read it.
// Deliberately absent: ratings, reviews, author, offers, player counts.
export function videoGameLd(site: Site, game: Game, text: GameText, path: string, genre: string, languages: Locale[], image?: string) {
  return {
    '@context': 'https://schema.org',
    '@type': 'VideoGame',
    name: text.name,
    description: text.metaDescription,
    url: absolute(site, path),
    inLanguage: languages.map((l) => localeInfo[l].htmlLang),
    genre,
    gamePlatform: 'Web browser',
    applicationCategory: 'Game',
    isAccessibleForFree: true,
    playMode: 'SinglePlayer',
    ...(image ? { image: absolute(site, image) } : {}),
    ...(game.updatedOn ? { dateModified: game.updatedOn } : {}),
  };
}
