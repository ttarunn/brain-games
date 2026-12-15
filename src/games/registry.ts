// Game registration: maps a game id to the module that plays it. Modules load
// lazily, so a game's code downloads only when the player taps Play.
//
// MVP games that aren't built yet are registered with the Glow Tap
// placeholder as a stand-in. The shell then shows a "practice round"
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
const numberBazaar = () => import('./number-bazaar').then((m) => m.default);
const memoryMarket = () => import('./memory-market').then((m) => m.default);
const echoSteps = () => import('./echo-steps').then((m) => m.default);
const hiddenRoute = () => import('./hidden-route').then((m) => m.default);
const chaiCounter = () => import('./chai-counter').then((m) => m.default);
const focusFilter = () => import('./focus-filter').then((m) => m.default);
const patternPop = () => import('./pattern-pop').then((m) => m.default);
const mirrorMatch = () => import('./mirror-match').then((m) => m.default);

export const registry: Record<string, Registration> = {
  'glow-tap': { module: 'glow-tap', standIn: false, load: glowTap },
  'memory-market': { module: 'memory-market', standIn: false, load: memoryMarket },
  'echo-steps': { module: 'echo-steps', standIn: false, load: echoSteps },
  'hidden-route': { module: 'hidden-route', standIn: false, load: hiddenRoute },
  'chai-counter': { module: 'chai-counter', standIn: false, load: chaiCounter },
  'focus-filter': { module: 'focus-filter', standIn: false, load: focusFilter },
  'pattern-pop': { module: 'pattern-pop', standIn: false, load: patternPop },
  'mirror-match': { module: 'mirror-match', standIn: false, load: mirrorMatch },
  'number-bazaar': { module: 'number-bazaar', standIn: false, load: numberBazaar },
};

export function registrationFor(gameId: string): Registration | undefined {
  return registry[gameId];
}
