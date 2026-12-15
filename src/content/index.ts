import type { Locale } from '../i18n/locales';
import type { SkillId } from '../data/skills';
import { games, type Game } from '../data/games';
import { registry } from '../games/registry';

// Typed access to per-language content files. The content check script
// (scripts/check-content.mjs) validates the same files before every build.

export type ReviewStatus = 'draft' | 'native-reviewed';

export interface GameText {
  name: string;
  pitch: string;
  metaTitle: string;
  metaDescription: string;
  answerFirst: string;
  howTo: [string, string, string];
  controlsText: string;
  accessibilityText: string;
  tips: string[];
  practises: string;
  questions: { q: string; a: string }[];
  /**
   * In-game strings for the game module, read through ctx.t('key').
   * Plural entries use { "one": "...", "other": "..." }.
   * Every language must have the same keys (checked before each build).
   */
  ui?: Record<string, string | { one?: string; other: string }>;
  review: { status: ReviewStatus; reviewer?: string; date?: string };
}

export interface SkillText {
  name: string;
  intro: string;
}

export type SkillTexts = Record<SkillId, SkillText>;

const gameModules = import.meta.glob<GameText>('./games/*/*.json', { eager: true, import: 'default' });
const skillModules = import.meta.glob<SkillTexts>('./skills/*.json', { eager: true, import: 'default' });

export function gameText(locale: Locale, slug: string): GameText | undefined {
  return gameModules[`./games/${locale}/${slug}.json`];
}

/** Languages a game has text in, in the site's language order. */
export function gameLanguages(slug: string, order: readonly Locale[]): Locale[] {
  return order.filter((l) => gameText(l, slug));
}

export function skillTexts(locale: Locale): SkillTexts {
  const texts = skillModules[`./skills/${locale}.json`];
  if (!texts) throw new Error(`Missing skill texts for locale "${locale}"`);
  return texts;
}

/**
 * True when a game runs its own module. Stand-ins (an unbuilt game that
 * plays the Glow Tap practice round) stay playable but are kept out of
 * search: their page text describes a game that isn't there yet.
 */
export function isBuilt(slug: string): boolean {
  const reg = registry[slug];
  return !!reg && !reg.standIn;
}

/** Live, built games with text in this locale: the only game pages that are indexed. */
export function indexableGamesIn(locale: Locale): Game[] {
  return liveGamesIn(locale).filter((g) => isBuilt(g.slug));
}

/** Live games that have text in this locale. */
export function liveGamesIn(locale: Locale): Game[] {
  return games.filter((g) => g.status === 'live' && gameText(locale, g.slug));
}

// Info pages: Markdown per language, e.g. ./pages/hi/about.md
export const infoPageSlugs = ['about', 'contact', 'privacy', 'ads-and-cookies', 'accessibility'] as const;
export type InfoPageSlug = (typeof infoPageSlugs)[number];

export interface InfoFrontmatter {
  title: string;
  description: string;
  updated: string;
  /** Internal flag: text that needs a lawyer or editor before launch. */
  reviewNeeded?: string;
}

interface MarkdownModule {
  frontmatter: InfoFrontmatter;
  Content: (props: Record<string, unknown>) => unknown;
}

const pageModules = import.meta.glob<MarkdownModule>('./pages/*/*.md', { eager: true });

export function infoPage(locale: Locale, slug: InfoPageSlug): MarkdownModule {
  const page = pageModules[`./pages/${locale}/${slug}.md`];
  if (!page) throw new Error(`Missing info page "${slug}" for locale "${locale}"`);
  return page;
}
