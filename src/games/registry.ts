// Maps a game slug to a lazily loaded module, so each game's code downloads
// only when the player taps Play. The real games aren't built yet: every
// MVP slug points at the practice round, which exercises the shell.
// Replace an entry with e.g. () => import('./memory-market') when ready.
import type { GameModule } from './types';

const practice = () => import('./practice-round');

export const gameLoaders: Record<string, () => Promise<GameModule>> = {
  'memory-market': practice,
  'focus-filter': practice,
  'pattern-pop': practice,
  'mirror-match': practice,
  'number-bazaar': practice,
};

/** Which games are still the placeholder practice round. */
export const practiceOnly = new Set(Object.keys(gameLoaders));
