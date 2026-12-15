import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createFormatters, createTranslator } from '../../src/games/framework/i18n';
import { createProgressStore, memoryStorage, parseProgress, VISIT_IDLE_MS, type StorageLike } from '../../src/games/framework/progress';
import { pickNextGames, type NextCandidate } from '../../src/games/framework/next-games';
import { onGameEvent, type GameEvent } from '../../src/games/framework/events';
import { RoundController } from '../../src/games/framework/round';
import { defineGame, type GameContext, type GameMeta } from '../../src/games/framework/types';

// ---------------------------------------------------------------- i18n
describe('translator', () => {
  it('fills placeholders and formats numbers', () => {
    const t = createTranslator('en', { score: '{score} of {total}' });
    expect(t('score', { score: 1200, total: 1500 })).toBe('1,200 of 1,500');
  });

  it('chooses plural forms per language', () => {
    const msgs = { n: { one: '{count} round', other: '{count} rounds' } };
    const en = createTranslator('en', msgs);
    expect(en('n', { count: 1 })).toBe('1 round');
    expect(en('n', { count: 3 })).toBe('3 rounds');
    const hi = createTranslator('hi', { n: { one: '{count} राउंड खेला', other: '{count} राउंड खेले' } });
    expect(hi('n', { count: 0 })).toBe('0 राउंड खेला'); // Hindi treats 0 and 1 as "one"
    expect(hi('n', { count: 2 })).toBe('2 राउंड खेले');
  });

  it('returns a visible marker for a missing key instead of throwing', () => {
    const missing: string[] = [];
    const t = createTranslator('en', {}, (k) => missing.push(k));
    expect(t('nope')).toBe('[nope]');
    expect(missing).toEqual(['nope']);
  });

  it('formats durations as m:ss', () => {
    const f = createFormatters('en');
    expect(f.duration(83_400)).toBe('1:23');
    expect(f.duration(5_000)).toBe('0:05');
  });
});

// ---------------------------------------------------------------- progress
describe('progress store', () => {
  let now = 1_000_000;
  let ids = 0;
  const make = (local: StorageLike = memoryStorage(), session: StorageLike = memoryStorage()) =>
    createProgressStore({ local, session, now: () => now, newId: () => `visit-${++ids}` });

  beforeEach(() => {
    now = 1_000_000;
    ids = 0;
  });

  it('migrates the v1 shape', () => {
    const data = parseProgress(JSON.stringify({ played: ['a'], best: { a: 4, b: 2 } }));
    expect(data.v).toBe(2);
    expect(data.games.a).toMatchObject({ completed: 1, best: 4 });
    expect(data.games.b).toMatchObject({ best: 2 });
  });

  it('tracks starts, completions, abandons and personal bests', () => {
    const store = make();
    store.recordStart('g');
    const first = store.recordCompletion('g', 3, 20_000);
    expect(first).toEqual({ previousBest: null, personalBest: false, roundsThisVisit: 1 });
    store.recordStart('g');
    const second = store.recordCompletion('g', 5, 10_000);
    expect(second).toEqual({ previousBest: 3, personalBest: true, roundsThisVisit: 2 });
    store.recordStart('g');
    store.recordAbandon('g');
    expect(store.game('g')).toMatchObject({ started: 3, completed: 2, abandoned: 1, best: 5, totalActiveMs: 30_000 });
    expect(store.playedIds()).toEqual(['g']);
  });

  it('starts a new anonymous visit after 30 minutes idle', () => {
    const store = make();
    const a = store.touch().visitId;
    now += VISIT_IDLE_MS - 1;
    expect(store.touch().visitId).toBe(a);
    now += VISIT_IDLE_MS + 1;
    expect(store.visit().visitId).not.toBe(a);
  });

  it('keeps working in memory when storage throws', () => {
    const broken: StorageLike = {
      getItem: () => { throw new Error('blocked'); },
      setItem: () => { throw new Error('blocked'); },
      removeItem: () => { throw new Error('blocked'); },
    };
    // Default stores wrap real storage; here we pass the broken one through the same wrapper
    // by stubbing globals.
    const g = globalThis as unknown as { localStorage?: StorageLike; sessionStorage?: StorageLike };
    g.localStorage = broken;
    g.sessionStorage = broken;
    try {
      const store = createProgressStore({ now: () => now });
      store.recordStart('g');
      expect(store.recordCompletion('g', 2, 1000).roundsThisVisit).toBe(1);
      expect(store.game('g').best).toBe(2);
    } finally {
      delete g.localStorage;
      delete g.sessionStorage;
    }
  });
});

// ---------------------------------------------------------------- next games
describe('pickNextGames', () => {
  const c = (id: string, skill: string): NextCandidate => ({ id, name: id, skill, skillName: skill, minutes: '~1 min', url: `/${id}/` });
  const candidates = [c('cur', 'memory'), c('m2', 'memory'), c('a1', 'attention'), c('p1', 'pattern'), c('n1', 'numbers')];

  it('offers same skill, other skill and new-to-you, never the current game', () => {
    const picks = pickNextGames({ currentId: 'cur', currentSkill: 'memory', related: ['p1'], candidates, played: ['a1'] });
    // a1 was already played, so "new to you" skips it and offers n1.
    expect(picks.map((p) => [p.candidate.id, p.slot])).toEqual([
      ['m2', 'same_skill'],
      ['p1', 'other_skill'],
      ['n1', 'new_to_you'],
    ]);
  });

  it('fills up to three when there is no same-skill game', () => {
    const picks = pickNextGames({ currentId: 'a1', currentSkill: 'attention', related: [], candidates, played: [] });
    expect(picks).toHaveLength(3);
    expect(picks.every((p) => p.candidate.id !== 'a1')).toBe(true);
  });

  it('returns nothing when there are no other games', () => {
    expect(pickNextGames({ currentId: 'x', currentSkill: 'memory', related: [], candidates: [c('x', 'memory')], played: [] })).toEqual([]);
  });
});

// ---------------------------------------------------------------- round controller
const meta: GameMeta = {
  id: 'test-game',
  name: 'Test',
  description: 'A test',
  skill: 'memory',
  secondarySkills: [],
  duration: { minMinutes: 1, maxMinutes: 1 },
  languages: ['en'],
  inputs: ['tap', 'keyboard'],
  accessibility: { screenReader: 'full', soundRequired: false, reducedMotion: true, notes: '' },
};

function setup(options: { failLoad?: boolean; moduleId?: string } = {}) {
  let clock = 0;
  let ctx: GameContext | null = null;
  const calls: string[] = [];
  const definition = defineGame({
    id: options.moduleId ?? 'test-game',
    version: '7',
    mount(c) {
      ctx = c;
      calls.push('mount');
      c.progress(1, 4);
      return {
        pause: () => calls.push('pause'),
        resume: () => calls.push('resume'),
        setSound: () => calls.push('sound'),
        destroy: () => calls.push('destroy'),
      };
    },
  });
  const mountEl = { replaceChildren: () => undefined } as unknown as HTMLElement;
  const controller = new RoundController({
    meta,
    locale: 'en',
    registration: {
      module: 'test-game',
      standIn: false,
      load: () => (options.failLoad ? Promise.reject(new Error('offline')) : Promise.resolve(definition)),
    },
    mountEl,
    messages: { hello: 'Hello {name}' },
    settings: () => ({ pace: 'relaxed', sound: false, reducedMotion: false }),
    progress: createProgressStore({ local: memoryStorage(), session: memoryStorage(), now: () => 1_000 }),
    clock: () => clock,
  });
  return {
    controller,
    calls,
    ctx: () => ctx!,
    tick: (ms: number) => { clock += ms; },
  };
}

describe('RoundController', () => {
  let events: GameEvent[] = [];
  let off: () => void;
  beforeEach(() => {
    events = [];
    off = onGameEvent((e) => events.push(e));
  });
  afterEach(() => off());
  const names = () => events.map((e) => e.name);

  it('runs a full round and measures active time without pauses', async () => {
    const r = setup();
    await r.controller.start();
    expect(r.controller.state).toBe('playing');
    expect(r.ctx().t('hello', { name: 'Asha' })).toBe('Hello Asha');
    expect(r.ctx().settings.pace).toBe('relaxed');
    r.tick(10_000);
    r.controller.pause();
    expect(r.controller.state).toBe('paused');
    r.tick(60_000); // paused time is not active time
    r.controller.resume();
    r.tick(5_000);
    r.ctx().complete({ score: 3, total: 4 });
    expect(r.controller.state).toBe('results');
    expect(names()).toEqual(['game_started', 'round_completed']);
    const done = events[1] as GameEvent<'round_completed'>;
    expect(done.data).toMatchObject({ score: 3, total: 4, activeMs: 15_000, durationMs: 75_000, pauses: 1, personalBest: false });
    const started = events[0] as GameEvent<'game_started'>;
    expect(started.data).toMatchObject({ attempt: 1, pace: 'relaxed', moduleId: 'test-game', moduleVersion: '7', standIn: false });
    expect(started.gameId).toBe('test-game');
    expect(r.controller.summary).toMatchObject({ firstCompletion: true, roundsThisVisit: 1 });
    expect(r.calls).toEqual(['mount', 'pause', 'resume', 'destroy']);
  });

  it('replay counts attempts and reports a personal best', async () => {
    const r = setup();
    await r.controller.start();
    r.ctx().complete({ score: 2, total: 4 });
    await r.controller.start();
    r.ctx().complete({ score: 4, total: 4 });
    const completed = events.filter((e) => e.name === 'round_completed') as GameEvent<'round_completed'>[];
    expect(completed.map((e) => e.data.personalBest)).toEqual([false, true]);
    expect((events.filter((e) => e.name === 'game_started')[1] as GameEvent<'game_started'>).data.attempt).toBe(2);
  });

  it('restart abandons the open round before starting a new one', async () => {
    const r = setup();
    await r.controller.start();
    r.tick(3_000);
    await r.controller.restart();
    expect(names()).toEqual(['game_started', 'round_abandoned', 'game_started']);
    expect((events[1] as GameEvent<'round_abandoned'>).data).toMatchObject({ reason: 'restart', progressCurrent: 1, progressTotal: 4, activeMs: 3_000 });
  });

  it('exit abandons the round and returns to ready; late completes are ignored', async () => {
    const r = setup();
    await r.controller.start();
    const stale = r.ctx();
    r.controller.exit();
    expect(r.controller.state).toBe('ready');
    stale.complete({ score: 4, total: 4 });
    expect(names()).toEqual(['game_started', 'round_abandoned']);
    expect((events[1] as GameEvent<'round_abandoned'>).data.reason).toBe('exit');
  });

  it('page exit abandons the round and ends the session once', async () => {
    const r = setup();
    await r.controller.start();
    r.tick(2_000);
    r.controller.pageExit();
    r.controller.pageExit();
    expect(names()).toEqual(['game_started', 'round_abandoned', 'session_ended']);
    expect((events[2] as GameEvent<'session_ended'>).data).toMatchObject({ reason: 'page_exit', roundsStarted: 1, roundsCompleted: 0, roundsAbandoned: 1 });
  });

  it('next-game selection is reported, then ends the session', async () => {
    const r = setup();
    await r.controller.start();
    r.ctx().complete({ score: 1, total: 4 });
    r.controller.selectNext('other-game', 'other_skill', 2);
    r.controller.pageExit(); // navigation follows; must not report twice
    expect(names()).toEqual(['game_started', 'round_completed', 'next_game_selected', 'session_ended']);
    expect((events[2] as GameEvent<'next_game_selected'>).data).toEqual({ toGameId: 'other-game', slot: 'other_skill', position: 2 });
    expect((events[3] as GameEvent<'session_ended'>).data.reason).toBe('next_game');
    const sessions = new Set(events.map((e) => e.sessionId));
    expect(sessions.size).toBe(1);
  });

  it('does not report a session when no round was started', () => {
    const r = setup();
    r.controller.pageExit();
    expect(events).toEqual([]);
  });

  it('a failed load shows the error state and emits nothing', async () => {
    const r = setup({ failLoad: true });
    const errors = console.error;
    console.error = () => undefined;
    try {
      await r.controller.start();
    } finally {
      console.error = errors;
    }
    expect(r.controller.state).toBe('error');
    expect(events).toEqual([]);
  });

  it('rejects a module whose id does not match its registration', async () => {
    const r = setup({ moduleId: 'someone-else' });
    const errors = console.error;
    console.error = () => undefined;
    try {
      await r.controller.start();
    } finally {
      console.error = errors;
    }
    expect(r.controller.state).toBe('error');
  });
});

// ---------------------------------------------------------------- ad break schedule
import { breakDue } from '../../src/scripts/ad-break';

describe('ad break schedule', () => {
  const config = { enabled: true, minCompletedRounds: 2, everyCompletedRounds: 2 } as const;
  it('never before the second completed round of a visit, then at most every second round', () => {
    expect(breakDue(0, -Infinity, config)).toBe(false);
    expect(breakDue(1, -Infinity, config)).toBe(false);
    expect(breakDue(2, -Infinity, config)).toBe(true);
    expect(breakDue(3, 2, config)).toBe(false);
    expect(breakDue(4, 2, config)).toBe(true);
  });
  it('can be switched off', () => {
    expect(breakDue(10, -Infinity, { ...config, enabled: false })).toBe(false);
  });
});
