// JSON-LD builders. Only facts the site actually has: no ratings, review
// counts or offers are ever invented.
import type { Game } from '../data/games';
import type { GameText } from '../content';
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

export function websiteLd(site: Site, locale: Locale, name: string, description: string) {
  return {
    '@context': 'https://schema.org',
    '@type': 'WebSite',
    name,
    description,
    url: absolute(site, `/${locale}/`),
    inLanguage: localeInfo[locale].htmlLang,
    publisher: { '@type': 'Organization', name, url: absolute(site, '/'), logo: absolute(site, '/favicon.svg') },
  };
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

export function videoGameLd(site: Site, game: Game, text: GameText, path: string, genre: string, languages: Locale[]) {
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
    ...(game.updatedOn ? { dateModified: game.updatedOn } : {}),
  };
}
