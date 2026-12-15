// Game events: one consistent shape for every game, emitted by the framework
// (never by individual games) so they can't drift apart.
//
// No analytics provider is connected. Events go to:
//   1. listeners added with onGameEvent() — where a provider adapter would
//      plug in later, after consent;
//   2. a "bg:game-event" CustomEvent on window (used by the e2e tests);
//   3. the browser console, only when localStorage "bg.debugEvents" is "1".
// Events carry random anonymous ids only: no names, contact details,
// device fingerprints or free text.

export const EVENT_SCHEMA_VERSION = 1;

export type AbandonReason = 'exit' | 'restart' | 'page_exit';
export type SessionEndReason = 'page_exit' | 'next_game';
export type NextSlot = 'same_skill' | 'other_skill' | 'new_to_you';

export interface GameEventPayloads {
  game_started: {
    roundId: string;
    /** 1 for the first round started on this page, 2 for the next, and so on. */
    attempt: number;
    pace: string;
    /** Module actually running; differs from gameId while a stand-in is used. */
    moduleId: string;
    moduleVersion: string;
    standIn: boolean;
  };
  round_completed: {
    roundId: string;
    score: number;
    total: number;
    durationMs: number;
    /** Time spent playing, excluding pauses. */
    activeMs: number;
    pauses: number;
    personalBest: boolean;
  };
  round_abandoned: {
    roundId: string;
    reason: AbandonReason;
    progressCurrent: number | null;
    progressTotal: number | null;
    durationMs: number;
    activeMs: number;
  };
  next_game_selected: {
    toGameId: string;
    slot: NextSlot;
    /** 1-based position in the next-game list. */
    position: number;
  };
  session_ended: {
    reason: SessionEndReason;
    durationMs: number;
    roundsStarted: number;
    roundsCompleted: number;
    roundsAbandoned: number;
  };
}

export type GameEventName = keyof GameEventPayloads;

export interface GameEventBase {
  v: typeof EVENT_SCHEMA_VERSION;
  name: GameEventName;
  eventId: string;
  /** ISO timestamp. */
  at: string;
  /** Anonymous id for this browsing visit (ends after 30 minutes idle). */
  visitId: string;
  /** Anonymous id for this play session: one game page, from load to leaving it. */
  sessionId: string;
  gameId: string;
  locale: string;
}

export type GameEvent<N extends GameEventName = GameEventName> = GameEventBase & { name: N; data: GameEventPayloads[N] };
export type GameEventListener = (event: GameEvent) => void;

const listeners = new Set<GameEventListener>();
const recent: GameEvent[] = [];

/** Subscribe to every game event. Returns an unsubscribe function. */
export function onGameEvent(listener: GameEventListener): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** The last 50 events in this page, for debugging. */
export function recentGameEvents(): readonly GameEvent[] {
  return recent;
}

export function randomId(): string {
  const c = globalThis.crypto;
  if (c?.randomUUID) return c.randomUUID();
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

function debugEnabled(): boolean {
  try {
    return globalThis.localStorage?.getItem('bg.debugEvents') === '1';
  } catch {
    return false;
  }
}

export interface EmitterContext {
  visitId: () => string;
  sessionId: () => string;
  gameId: string;
  locale: string;
  now?: () => Date;
}

/** Create an emitter bound to one game page. */
export function createEmitter(ctx: EmitterContext) {
  return function emit<N extends GameEventName>(name: N, data: GameEventPayloads[N]): GameEvent<N> {
    const event: GameEvent<N> = {
      v: EVENT_SCHEMA_VERSION,
      name,
      eventId: randomId(),
      at: (ctx.now?.() ?? new Date()).toISOString(),
      visitId: ctx.visitId(),
      sessionId: ctx.sessionId(),
      gameId: ctx.gameId,
      locale: ctx.locale,
      data,
    };
    recent.push(event);
    if (recent.length > 50) recent.shift();
    for (const listener of listeners) {
      try {
        listener(event);
      } catch (error) {
        console.error('Game event listener failed', error);
      }
    }
    if (typeof window !== 'undefined' && typeof CustomEvent !== 'undefined') {
      window.dispatchEvent(new CustomEvent('bg:game-event', { detail: event }));
    }
    if (debugEnabled()) console.info(`[game event] ${name}`, event);
    return event;
  };
}

export type Emit = ReturnType<typeof createEmitter>;
