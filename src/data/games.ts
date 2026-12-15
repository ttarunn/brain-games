import type { SkillId } from './skills';
import type { InputMethod, ScreenReaderSupport } from '../games/framework/types';

// Language-neutral facts for every game in the catalog. Player-facing words
// live per language in src/content/games/<locale>/<slug>.json, and each
// playable game is registered in src/games/registry.ts.
//
// Status:
//  - live: listed in the library, sitemap and next-game choices.
//  - placeholder: has a page for testing the framework, but is noindex and
//    never listed or suggested.
//  - planned: catalog entry only; no page.

export type Release = 'mvp' | 'r2' | 'r3' | 'internal';
export type GameStatus = 'live' | 'placeholder' | 'planned';
export type { InputMethod, ScreenReaderSupport };
export type ThemeId = 'greed' | 'gluttony' | 'sloth' | 'wrath' | 'envy' | 'pride' | 'curiosity';

export interface Game {
  /** Game id, also its URL slug. */
  slug: string;
  /** Number in the catalog doc; absent for internal placeholder games. */
  catalogNo?: number;
  /** Main skill focus. */
  group: SkillId;
  secondaryGroups?: SkillId[];
  release: Release;
  status: GameStatus;
  /** Typical round length in minutes, [min, max]. */
  minutes: [number, number];
  /** Every game supports keyboard as well as touch. */
  inputs: InputMethod[];
  screenReader: ScreenReaderSupport;
  /** Has a reduced-motion variant. Defaults to true; every game should. */
  reducedMotion?: boolean;
  themes: ThemeId[];
  dailyEligible: boolean;
  /** Hand-picked related games (slugs); the next-game choice fills the rest. */
  related: string[];
  launchedOn?: string;
  updatedOn?: string;
}

export const games: Game[] = [
  // A. Memory
  { slug: 'memory-market', catalogNo: 1, group: 'memory', release: 'mvp', status: 'live', minutes: [1, 2], inputs: ['tap', 'keyboard'], screenReader: 'partial', themes: ['greed'], dailyEligible: false, related: ['focus-filter', 'pattern-pop'], launchedOn: '2026-12-15', updatedOn: '2026-12-15' },
  { slug: 'echo-steps', catalogNo: 2, group: 'memory', release: 'r2', status: 'live', minutes: [1, 2], inputs: ['tap', 'keyboard'], screenReader: 'partial', themes: ['pride'], dailyEligible: false, related: ['hidden-route', 'focus-filter'], launchedOn: '2026-12-15', updatedOn: '2026-12-15' },
  { slug: 'hidden-route', catalogNo: 3, group: 'memory', release: 'r3', status: 'live', minutes: [1, 2], inputs: ['tap', 'keyboard'], screenReader: 'partial', themes: ['curiosity'], dailyEligible: false, related: ['echo-steps', 'mirror-match'], launchedOn: '2026-12-15', updatedOn: '2026-12-15' },
  { slug: 'chai-counter', catalogNo: 4, group: 'memory', release: 'r3', status: 'live', minutes: [2, 3], inputs: ['tap', 'keyboard'], screenReader: 'full', themes: ['gluttony'], dailyEligible: false, related: ['memory-market', 'number-bazaar'], launchedOn: '2026-12-15', updatedOn: '2026-12-15' },
  // B. Attention
  { slug: 'focus-filter', catalogNo: 5, group: 'attention', release: 'mvp', status: 'live', minutes: [1, 1], inputs: ['tap', 'keyboard'], screenReader: 'partial', themes: ['wrath'], dailyEligible: false, related: ['memory-market', 'mirror-match'], launchedOn: '2026-12-15', updatedOn: '2026-12-15' },
  { slug: 'odd-one-out', catalogNo: 6, group: 'attention', release: 'r2', status: 'planned', minutes: [1, 2], inputs: ['tap', 'keyboard'], screenReader: 'partial', themes: ['envy'], dailyEligible: false, related: [] },
  { slug: 'change-detective', catalogNo: 7, group: 'attention', release: 'r3', status: 'planned', minutes: [2, 3], inputs: ['tap', 'keyboard'], screenReader: 'partial', themes: ['curiosity'], dailyEligible: false, related: [] },
  { slug: 'quick-count', catalogNo: 8, group: 'attention', release: 'r2', status: 'planned', minutes: [1, 2], inputs: ['tap', 'keyboard'], screenReader: 'partial', themes: ['gluttony'], dailyEligible: false, related: [] },
  // C. Pattern reasoning
  { slug: 'pattern-pop', catalogNo: 9, group: 'pattern', release: 'mvp', status: 'live', minutes: [2, 3], inputs: ['tap', 'keyboard'], screenReader: 'partial', themes: ['sloth'], dailyEligible: true, related: ['mirror-match', 'number-bazaar'], launchedOn: '2026-12-15', updatedOn: '2026-12-15' },
  { slug: 'rule-switch', catalogNo: 10, group: 'pattern', release: 'r2', status: 'planned', minutes: [1, 2], inputs: ['tap', 'swipe', 'keyboard'], screenReader: 'full', themes: ['greed'], dailyEligible: false, related: [] },
  { slug: 'sequence-story', catalogNo: 11, group: 'pattern', release: 'r3', status: 'planned', minutes: [2, 3], inputs: ['tap', 'drag', 'keyboard'], screenReader: 'full', themes: ['sloth'], dailyEligible: false, related: [] },
  // D. Logic
  { slug: 'logic-ladders', catalogNo: 12, group: 'logic', release: 'r3', status: 'planned', minutes: [2, 3], inputs: ['tap', 'keyboard'], screenReader: 'full', themes: ['envy'], dailyEligible: true, related: [] },
  { slug: 'pixel-paheli', catalogNo: 13, group: 'logic', release: 'r3', status: 'planned', minutes: [2, 3], inputs: ['tap', 'keyboard'], screenReader: 'partial', themes: ['curiosity'], dailyEligible: true, related: [] },
  { slug: 'diya-lights', catalogNo: 14, group: 'logic', release: 'r2', status: 'planned', minutes: [1, 2], inputs: ['tap', 'keyboard'], screenReader: 'full', themes: ['envy'], dailyEligible: true, related: [] },
  { slug: 'balance-builder', catalogNo: 15, group: 'logic', release: 'r3', status: 'planned', minutes: [2, 3], inputs: ['tap', 'keyboard'], screenReader: 'full', themes: ['gluttony'], dailyEligible: false, related: [] },
  // E. Spatial
  { slug: 'mirror-match', catalogNo: 16, group: 'spatial', release: 'mvp', status: 'live', minutes: [1, 2], inputs: ['tap', 'keyboard'], screenReader: 'none', themes: ['pride'], dailyEligible: false, related: ['pattern-pop', 'focus-filter'], launchedOn: '2026-12-15', updatedOn: '2026-12-15' },
  { slug: 'rangoli-mirror', catalogNo: 17, group: 'spatial', release: 'r2', status: 'planned', minutes: [2, 3], inputs: ['tap', 'keyboard'], screenReader: 'partial', themes: ['pride'], dailyEligible: false, related: [] },
  { slug: 'tukda-fit', catalogNo: 18, group: 'spatial', release: 'r3', status: 'planned', minutes: [2, 3], inputs: ['tap', 'drag', 'keyboard'], screenReader: 'none', themes: ['gluttony'], dailyEligible: false, related: [] },
  { slug: 'gali-guide', catalogNo: 19, group: 'spatial', release: 'r3', status: 'planned', minutes: [1, 2], inputs: ['tap', 'keyboard'], screenReader: 'full', themes: ['sloth'], dailyEligible: false, related: [] },
  // F. Planning
  { slug: 'path-finder', catalogNo: 20, group: 'planning', release: 'r2', status: 'planned', minutes: [1, 2], inputs: ['tap', 'swipe', 'keyboard'], screenReader: 'full', themes: ['greed'], dailyEligible: false, related: [] },
  { slug: 'tile-tangle', catalogNo: 21, group: 'planning', release: 'r3', status: 'planned', minutes: [2, 3], inputs: ['tap', 'swipe', 'keyboard'], screenReader: 'full', themes: ['wrath'], dailyEligible: false, related: [] },
  { slug: 'shunting-yard', catalogNo: 22, group: 'planning', release: 'r3', status: 'planned', minutes: [2, 3], inputs: ['tap', 'keyboard'], screenReader: 'full', themes: ['sloth'], dailyEligible: false, related: [] },
  // G. Numbers
  { slug: 'number-bazaar', catalogNo: 23, group: 'numbers', release: 'mvp', status: 'live', minutes: [2, 3], inputs: ['tap', 'keyboard'], screenReader: 'full', themes: ['greed'], dailyEligible: true, related: ['pattern-pop', 'memory-market'], launchedOn: '2026-12-15', updatedOn: '2026-12-15' },
  { slug: 'coin-combo', catalogNo: 24, group: 'numbers', release: 'r2', status: 'planned', minutes: [1, 2], inputs: ['tap', 'keyboard'], screenReader: 'full', themes: ['greed'], dailyEligible: false, related: [] },
  // Internal: proves the game framework works. Not listed anywhere.
  { slug: 'glow-tap', group: 'attention', release: 'internal', status: 'placeholder', minutes: [1, 1], inputs: ['tap', 'keyboard'], screenReader: 'full', themes: [], dailyEligible: false, related: [], launchedOn: '2026-12-15', updatedOn: '2026-12-15' },
  // H. Words
  { slug: 'word-weave', catalogNo: 25, group: 'words', release: 'r3', status: 'planned', minutes: [2, 3], inputs: ['tap', 'drag', 'keyboard'], screenReader: 'full', themes: ['curiosity'], dailyEligible: false, related: [] },
];

export const liveGames = games.filter((g) => g.status === 'live');

/** Games that get a page: live ones plus internal placeholders. */
export const playableGames = games.filter((g) => g.status === 'live' || g.status === 'placeholder');

export function gameBySlug(slug: string): Game | undefined {
  return games.find((g) => g.slug === slug);
}

/** Round-length bucket used by the library filter. */
export function lengthBucket(game: Game): 'short' | 'medium' {
  return game.minutes[1] <= 2 ? 'short' : 'medium';
}

/** "New" badge lasts 21 days after launch, measured at build time. */
export function isNew(game: Game, now = new Date()): boolean {
  if (!game.launchedOn) return false;
  const days = (now.getTime() - new Date(game.launchedOn).getTime()) / 86_400_000;
  return days >= 0 && days <= 21;
}
