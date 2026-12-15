// Types shared by the game framework, the shell and every game module.
// Nothing in here touches the DOM, so it is safe to import at build time.
import type { SkillId } from '../../data/skills';

export type { SkillId };
export type InputMethod = 'tap' | 'swipe' | 'drag' | 'keyboard';
export type ScreenReaderSupport = 'full' | 'partial' | 'none';
export type Pace = 'relaxed' | 'standard' | 'brisk';

/**
 * Everything the site and a game need to know about one game, resolved for
 * one language. Built from src/data/games.ts (language-neutral facts) and
 * src/content/games/<lang>/<id>.json (words). See src/games/meta.ts.
 */
export interface GameMeta {
  id: string;
  name: string;
  description: string;
  skill: SkillId;
  secondarySkills: SkillId[];
  duration: { minMinutes: number; maxMinutes: number };
  /** Languages the game has reviewed or draft text in, e.g. ["hi", "en"]. */
  languages: string[];
  inputs: InputMethod[];
  accessibility: {
    screenReader: ScreenReaderSupport;
    /** Always false: every game must be fully playable with sound off. */
    soundRequired: false;
    /** Whether the game has a reduced-motion variant. */
    reducedMotion: boolean;
    /** Plain-language note shown on the game page. */
    notes: string;
  };
}

export interface GameSettings {
  pace: Pace;
  reducedMotion: boolean;
  sound: boolean;
}

export type Vars = Record<string, string | number>;
export type Translator = (key: string, vars?: Vars) => string;

export interface Formatters {
  number(n: number): string;
  /** 83_000 ms → "1:23". */
  duration(ms: number): string;
}

export interface RoundResult {
  score: number;
  total: number;
  /** One thing that went well, already translated (use ctx.t). */
  wentWell?: string;
  /** One gentle tip, already translated (use ctx.t). */
  tip?: string;
}

/**
 * Small per-game saved state on this device (for example the player's level,
 * or whether they've seen the example). JSON values only; never personal data.
 */
export interface GameStorage {
  get<T>(key: string, fallback: T): T;
  set(key: string, value: unknown): void;
}

/** What the framework gives a game when it mounts a round. */
export interface GameContext {
  /** The element the game draws into. The game owns nothing outside it. */
  root: HTMLElement;
  meta: GameMeta;
  locale: string;
  /** Translator for the game's own strings (the "ui" block of its content file). */
  t: Translator;
  format: Formatters;
  settings: GameSettings;
  /** Saved state for this game module, kept on the device between visits. */
  storage: GameStorage;
  /** Report progress through the round, e.g. progress(3, 10). */
  progress(current: number, total: number): void;
  /** End the round. The framework shows results and records progress. */
  complete(result: RoundResult): void;
}

/** What a mounted round gives back to the framework. */
export interface GameInstance {
  pause(): void;
  resume(): void;
  setSound(on: boolean): void;
  /** Remove listeners and timers. Called on exit, restart, completion and page exit. */
  destroy(): void;
}

/** A game module's default export. Create it with defineGame(). */
export interface GameDefinition {
  /** Module id. Must match the id the module is registered under. */
  id: string;
  /** Bump when scoring changes, so old and new results can be told apart. */
  version: string;
  mount(ctx: GameContext): GameInstance;
}

export function defineGame(definition: GameDefinition): GameDefinition {
  if (!/^[a-z0-9-]+$/.test(definition.id)) throw new Error(`Invalid game id "${definition.id}"`);
  if (!definition.version) throw new Error(`Game "${definition.id}" needs a version`);
  return definition;
}
