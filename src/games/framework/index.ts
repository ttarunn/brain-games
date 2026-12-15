// Public API for game modules. A game imports only from here:
//
//   import { defineGame } from './framework';
//   export default defineGame({ id: 'my-game', version: '1', mount(ctx) { ... } });
export { defineGame } from './types';
export type {
  GameContext,
  GameDefinition,
  GameInstance,
  GameMeta,
  GameSettings,
  GameStorage,
  InputMethod,
  Pace,
  RoundResult,
  ScreenReaderSupport,
  Translator,
} from './types';
export { onGameEvent, recentGameEvents } from './events';
export type { GameEvent, GameEventName, GameEventPayloads } from './events';
