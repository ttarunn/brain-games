// Round controller: the framework's state machine. One per game page.
//
//   ready ──start──▶ loading ──▶ playing ◀──resume── paused
//     ▲                 │          │  └──pause──────▶  │
//     │                 ▼          │                   │
//     └────exit──── error ◀─(load fails)               │
//     └────exit─────────────────── playing / paused ◀──┘
//   playing ──complete──▶ results ──replay──▶ loading
//
// It mounts the game, measures time (active time excludes pauses), records
// local progress and emits every game event. It never touches the page
// outside the mount element; the shell (src/scripts/game-shell.ts) renders
// the controls, dialogs and results from its state.
import { createEmitter, randomId, type AbandonReason, type Emit, type NextSlot, type SessionEndReason } from './events';
import { createFormatters, createTranslator, type Messages } from './i18n';
import { createGameStorage, type ProgressStore } from './progress';
import type { GameDefinition, GameInstance, GameMeta, GameSettings, GameStorage, RoundResult } from './types';

export type RoundState = 'ready' | 'loading' | 'error' | 'playing' | 'paused' | 'results';

export interface RoundSummary {
  result: RoundResult;
  durationMs: number;
  activeMs: number;
  pauses: number;
  previousBest: number | null;
  personalBest: boolean;
  firstCompletion: boolean;
  roundsThisVisit: number;
}

export interface RoundControllerOptions {
  meta: GameMeta;
  locale: string;
  registration: { module: string; standIn: boolean; load: () => Promise<GameDefinition> };
  mountEl: HTMLElement;
  /** The game module's own strings for this locale. */
  messages: Messages;
  settings: () => GameSettings;
  progress: ProgressStore;
  emit?: Emit;
  clock?: () => number;
  /** Per-game saved state; defaults to localStorage under "bg.game.<module>". */
  gameStorage?: (moduleId: string) => GameStorage;
}

export class RoundController {
  state: RoundState = 'ready';
  summary: RoundSummary | null = null;
  progressNow: { current: number; total: number } | null = null;
  sessionId = randomId();

  private readonly opts: RoundControllerOptions;
  private readonly emit: Emit;
  private readonly clock: () => number;
  private game: GameInstance | null = null;
  private definition: GameDefinition | null = null;
  private roundId = '';
  private roundToken = 0;
  private attempt = 0;
  private roundStartedAt = 0;
  private activeMs = 0;
  private resumedAt = 0;
  private pauses = 0;
  private session = { startedAt: 0, started: 0, completed: 0, abandoned: 0, ended: false };
  private stateListeners = new Set<(state: RoundState, previous: RoundState) => void>();
  private progressListeners = new Set<(current: number, total: number) => void>();

  constructor(opts: RoundControllerOptions) {
    this.opts = opts;
    this.clock = opts.clock ?? (() => performance.now());
    this.emit =
      opts.emit ??
      createEmitter({
        visitId: () => opts.progress.visit().visitId,
        sessionId: () => this.sessionId,
        gameId: opts.meta.id,
        locale: opts.locale,
      });
    this.session.startedAt = this.clock();
  }

  onState(listener: (state: RoundState, previous: RoundState) => void): () => void {
    this.stateListeners.add(listener);
    return () => this.stateListeners.delete(listener);
  }

  onProgress(listener: (current: number, total: number) => void): () => void {
    this.progressListeners.add(listener);
    return () => this.progressListeners.delete(listener);
  }

  private setState(next: RoundState): void {
    const previous = this.state;
    this.state = next;
    for (const l of this.stateListeners) l(next, previous);
  }

  private get roundActive(): boolean {
    return this.state === 'playing' || this.state === 'paused';
  }

  private elapsedActive(): number {
    return this.activeMs + (this.state === 'playing' ? this.clock() - this.resumedAt : 0);
  }

  /** Start a round: from ready, results (replay) or error (retry). */
  async start(): Promise<void> {
    if (this.state === 'loading') return;
    if (this.roundActive) this.abandon('restart');
    this.teardown();
    if (this.session.ended) this.newSession();
    this.setState('loading');
    const token = ++this.roundToken;
    try {
      this.definition = this.definition ?? (await this.opts.registration.load());
      if (this.definition.id !== this.opts.registration.module) {
        throw new Error(`Module id "${this.definition.id}" does not match registration "${this.opts.registration.module}"`);
      }
    } catch (error) {
      if (token !== this.roundToken) return;
      console.error(error);
      this.definition = null;
      this.setState('error');
      return;
    }
    if (token !== this.roundToken) return;

    const settings = this.opts.settings();
    this.roundId = randomId();
    this.attempt += 1;
    this.activeMs = 0;
    this.pauses = 0;
    this.progressNow = null;
    this.summary = null;
    this.roundStartedAt = this.resumedAt = this.clock();
    this.session.started += 1;
    this.opts.progress.recordStart(this.opts.meta.id);
    this.setState('playing');

    const t = createTranslator(this.opts.locale, this.opts.messages);
    try {
      this.game = this.definition.mount({
        root: this.opts.mountEl,
        meta: this.opts.meta,
        locale: this.opts.locale,
        t,
        format: createFormatters(this.opts.locale),
        settings,
        storage: (this.opts.gameStorage ?? ((id: string) => createGameStorage(id)))(this.definition.id),
        progress: (current, total) => {
          if (token !== this.roundToken) return;
          this.progressNow = { current, total };
          for (const l of this.progressListeners) l(current, total);
        },
        complete: (result) => {
          if (token === this.roundToken && this.roundActive) this.complete(result);
        },
      });
    } catch (error) {
      console.error(error);
      this.teardown();
      this.setState('error');
      return;
    }

    this.emit('game_started', {
      roundId: this.roundId,
      attempt: this.attempt,
      pace: settings.pace,
      moduleId: this.definition.id,
      moduleVersion: this.definition.version,
      standIn: this.opts.registration.standIn,
    });
  }

  pause(): void {
    if (this.state !== 'playing') return;
    this.activeMs += this.clock() - this.resumedAt;
    this.pauses += 1;
    this.game?.pause();
    this.setState('paused');
  }

  resume(): void {
    if (this.state !== 'paused') return;
    this.resumedAt = this.clock();
    this.setState('playing');
    this.game?.resume();
  }

  /** Restart the current round from the beginning. */
  restart(): Promise<void> {
    return this.start();
  }

  /** Leave the round and go back to the ready screen. */
  exit(): void {
    if (this.roundActive) this.abandon('exit');
    this.teardown();
    this.setState('ready');
  }

  setSound(on: boolean): void {
    this.game?.setSound(on);
  }

  /** The player chose a next game; call before navigating to it. */
  selectNext(toGameId: string, slot: NextSlot, position: number): void {
    this.emit('next_game_selected', { toGameId, slot, position });
    this.endSession('next_game');
  }

  /** The page is going away (pagehide). Safe to call more than once. */
  pageExit(): void {
    if (this.roundActive) {
      this.abandon('page_exit');
      this.teardown();
      this.setState('ready');
    }
    this.endSession('page_exit');
  }

  /** Start a fresh session, e.g. when the page is restored from the back/forward cache. */
  newSession(): void {
    this.sessionId = randomId();
    this.session = { startedAt: this.clock(), started: 0, completed: 0, abandoned: 0, ended: false };
    this.attempt = 0;
  }

  private complete(result: RoundResult): void {
    const activeMs = this.elapsedActive();
    const durationMs = this.clock() - this.roundStartedAt;
    this.teardown();
    const record = this.opts.progress.recordCompletion(this.opts.meta.id, result.score, activeMs);
    this.session.completed += 1;
    this.summary = {
      result,
      durationMs,
      activeMs,
      pauses: this.pauses,
      previousBest: record.previousBest,
      personalBest: record.personalBest,
      firstCompletion: record.previousBest === null,
      roundsThisVisit: record.roundsThisVisit,
    };
    this.emit('round_completed', {
      roundId: this.roundId,
      score: result.score,
      total: result.total,
      durationMs: Math.round(durationMs),
      activeMs: Math.round(activeMs),
      pauses: this.pauses,
      personalBest: record.personalBest,
    });
    this.setState('results');
  }

  private abandon(reason: AbandonReason): void {
    const activeMs = this.elapsedActive();
    this.session.abandoned += 1;
    this.opts.progress.recordAbandon(this.opts.meta.id);
    this.emit('round_abandoned', {
      roundId: this.roundId,
      reason,
      progressCurrent: this.progressNow?.current ?? null,
      progressTotal: this.progressNow?.total ?? null,
      durationMs: Math.round(this.clock() - this.roundStartedAt),
      activeMs: Math.round(activeMs),
    });
  }

  private endSession(reason: SessionEndReason): void {
    if (this.session.ended) return;
    this.session.ended = true;
    // A session with no rounds is just a page view: nothing to report.
    if (this.session.started === 0) return;
    this.emit('session_ended', {
      reason,
      durationMs: Math.round(this.clock() - this.session.startedAt),
      roundsStarted: this.session.started,
      roundsCompleted: this.session.completed,
      roundsAbandoned: this.session.abandoned,
    });
  }

  private teardown(): void {
    // Invalidate callbacks from the old round (late timers, double completes).
    this.roundToken += 1;
    if (this.game) {
      try {
        this.game.destroy();
      } catch (error) {
        console.error(error);
      }
    }
    this.game = null;
    this.opts.mountEl.replaceChildren();
  }
}
