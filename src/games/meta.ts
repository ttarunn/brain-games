// Build-time metadata resolver: joins language-neutral facts with one
// language's words into a GameMeta, and checks the game is registered.
import { locales, type Locale } from '../i18n/locales';
import { gameLanguages, gameText } from '../content';
import type { Game } from '../data/games';
import { registry } from './registry';
import type { GameMeta } from './framework/types';

export function resolveGameMeta(locale: Locale, game: Game): GameMeta {
  const text = gameText(locale, game.slug);
  if (!text) throw new Error(`Game "${game.slug}" has no text in "${locale}"`);
  return {
    id: game.slug,
    name: text.name,
    description: text.pitch,
    skill: game.group,
    secondarySkills: game.secondaryGroups ?? [],
    duration: { minMinutes: game.minutes[0], maxMinutes: game.minutes[1] },
    languages: gameLanguages(game.slug, locales),
    inputs: game.inputs,
    accessibility: {
      screenReader: game.screenReader,
      soundRequired: false,
      reducedMotion: game.reducedMotion ?? true,
      notes: text.accessibilityText,
    },
  };
}

/** Fail the build if a playable game has no registered module. */
export function assertRegistered(game: Game): void {
  const reg = registry[game.slug];
  if (!reg) throw new Error(`Game "${game.slug}" is ${game.status} but not registered in src/games/registry.ts`);
  if (!registry[reg.module] && reg.module !== game.slug) {
    throw new Error(`Game "${game.slug}" uses module "${reg.module}", which is not registered`);
  }
}
