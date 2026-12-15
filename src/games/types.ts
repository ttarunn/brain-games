// Contract between the shared game shell and each game. A game only draws
// inside `root` and reports progress; the shell owns everything around it:
// controls bar, pause, help, results, next-game choice and ad visibility.
import type { Pace } from '../scripts/prefs';

export interface RoundResult {
  score: number;
  total: number;
  /** One thing that went well, in the page's language. */
  wentWell: string;
  /** One gentle tip, in the page's language. */
  tip: string;
}

export interface GameContext {
  root: HTMLElement;
  locale: string;
  pace: Pace;
  reducedMotion: boolean;
  sound: boolean;
  /** This game's own UI strings, already in the page's language. */
  strings: Record<string, string>;
  onProgress(current: number, total: number): void;
  onComplete(result: RoundResult): void;
}

export interface GameInstance {
  pause(): void;
  resume(): void;
  setSound(on: boolean): void;
  destroy(): void;
}

export interface GameModule {
  mount(ctx: GameContext): GameInstance;
}
