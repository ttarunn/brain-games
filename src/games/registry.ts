// Game registration: maps a game id to the module that plays it. Modules load
// lazily, so a game's code downloads only when the player taps Play.
//
// The five MVP games aren't built yet, so they are registered with the Glow
// Tap placeholder as a stand-in. The shell then shows a "practice round"
// notice and events report moduleId "glow-tap" with standIn true.
// When a real game is ready: add src/games/<id>.ts (export default
// defineGame({...})) and point its entry at it with standIn: false.
//
// scripts/check-content.mjs and the game page build both fail if a playable
// game in src/data/games.ts has no entry here.
import type { GameDefinition } from './framework/types';

export interface Registration {
  /** Id of the module that runs this game (its own id unless a stand-in). */
  module: string;
  standIn: boolean;
  load: () => Promise<GameDefinition>;
}

const glowTap = () => import('./glow-tap').then((m) => m.default);

export const registry: Record<string, Registration> = {
  'glow-tap': { module: 'glow-tap', standIn: false, load: glowTap },
  'memory-market': { module: 'glow-tap', standIn: true, load: glowTap },
  'focus-filter': { module: 'glow-tap', standIn: true, load: glowTap },
  'pattern-pop': { module: 'glow-tap', standIn: true, load: glowTap },
  'mirror-match': { module: 'glow-tap', standIn: true, load: glowTap },
  'number-bazaar': { module: 'glow-tap', standIn: true, load: glowTap },
};

export function registrationFor(gameId: string): Registration | undefined {
  return registry[gameId];
}
