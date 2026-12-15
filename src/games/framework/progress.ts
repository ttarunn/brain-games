// Local, anonymous progress. No account, no cookies, nothing leaves the device.
//
//  - Lifetime progress (localStorage "bg.progress"): per game, how many rounds
//    were started, completed and abandoned, the best score, total active time
//    and when it was last played.
//  - Visit (sessionStorage "bg.visit"): a random visit id plus counts for the
//    current visit. A visit ends when the tab closes or after 30 minutes idle.
//
// Storage can be blocked (private mode, full disk, policy). Every access is
// wrapped and falls back to memory, so play is never interrupted.

export const PROGRESS_KEY = 'bg.progress';
export const VISIT_KEY = 'bg.visit';
export const VISIT_IDLE_MS = 30 * 60 * 1000;
/** Per-game saved state lives under "bg.game.<moduleId>". */
export const GAME_STATE_PREFIX = 'bg.game.';

export interface GameProgress {
  started: number;
  completed: number;
  abandoned: number;
  best: number | null;
  totalActiveMs: number;
  lastPlayedAt: string | null;
}

export interface ProgressData {
  v: 2;
  games: Record<string, GameProgress>;
}

export interface Visit {
  visitId: string;
  startedAt: number;
  lastActiveAt: number;
  roundsCompleted: number;
  gamesPlayed: string[];
}

export interface CompletionRecord {
  previousBest: number | null;
  personalBest: boolean;
  roundsThisVisit: number;
}

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export function memoryStorage(): StorageLike {
  const map = new Map<string, string>();
  return {
    getItem: (k) => map.get(k) ?? null,
    setItem: (k, v) => void map.set(k, v),
    removeItem: (k) => void map.delete(k),
  };
}

/** A storage that never throws: falls back to memory if the real one fails. */
function resilient(get: () => StorageLike | undefined): StorageLike {
  const memory = memoryStorage();
  const real = (): StorageLike | undefined => {
    try {
      return get();
    } catch {
      return undefined;
    }
  };
  return {
    getItem(k) {
      try {
        return real()?.getItem(k) ?? memory.getItem(k);
      } catch {
        return memory.getItem(k);
      }
    },
    setItem(k, v) {
      memory.setItem(k, v);
      try {
        real()?.setItem(k, v);
      } catch {
        /* keep the in-memory copy */
      }
    },
    removeItem(k) {
      memory.removeItem(k);
      try {
        real()?.removeItem(k);
      } catch {
        /* ignore */
      }
    },
  };
}

const emptyGame = (): GameProgress => ({ started: 0, completed: 0, abandoned: 0, best: null, totalActiveMs: 0, lastPlayedAt: null });

/** Read v2 data, migrating the v1 shape ({ played: [], best: {} }) if found. */
export function parseProgress(raw: string | null): ProgressData {
  if (!raw) return { v: 2, games: {} };
  try {
    const data = JSON.parse(raw);
    if (data?.v === 2 && data.games && typeof data.games === 'object') return data as ProgressData;
    if (Array.isArray(data?.played) || (data?.best && typeof data.best === 'object')) {
      const games: Record<string, GameProgress> = {};
      for (const id of data.played ?? []) games[id] = { ...emptyGame(), started: 1, completed: 1 };
      for (const [id, best] of Object.entries(data.best ?? {})) {
        games[id] = { ...(games[id] ?? { ...emptyGame(), started: 1, completed: 1 }), best: Number(best) };
      }
      return { v: 2, games };
    }
  } catch {
    /* corrupt data: start again */
  }
  return { v: 2, games: {} };
}

export interface ProgressStoreOptions {
  local?: StorageLike;
  session?: StorageLike;
  now?: () => number;
  newId?: () => string;
}

export function createProgressStore(options: ProgressStoreOptions = {}) {
  const local = options.local ?? resilient(() => globalThis.localStorage);
  const session = options.session ?? resilient(() => globalThis.sessionStorage);
  const now = options.now ?? (() => Date.now());
  const newId = options.newId ?? (() => globalThis.crypto?.randomUUID?.() ?? `${now().toString(36)}-${Math.random().toString(36).slice(2)}`);

  const read = (): ProgressData => parseProgress(local.getItem(PROGRESS_KEY));
  const write = (data: ProgressData) => local.setItem(PROGRESS_KEY, JSON.stringify(data));

  function update(gameId: string, change: (g: GameProgress) => void): GameProgress {
    const data = read();
    const game = { ...emptyGame(), ...data.games[gameId] };
    change(game);
    data.games[gameId] = game;
    write(data);
    return game;
  }

  /** The current visit, starting a new one if none exists or it went idle. */
  function visit(): Visit {
    let current: Visit | null = null;
    try {
      current = JSON.parse(session.getItem(VISIT_KEY) ?? 'null');
    } catch {
      current = null;
    }
    const t = now();
    if (!current || typeof current.visitId !== 'string' || t - current.lastActiveAt > VISIT_IDLE_MS) {
      current = { visitId: newId(), startedAt: t, lastActiveAt: t, roundsCompleted: 0, gamesPlayed: [] };
      session.setItem(VISIT_KEY, JSON.stringify(current));
    }
    return current;
  }

  function saveVisit(v: Visit) {
    session.setItem(VISIT_KEY, JSON.stringify(v));
  }

  /** Keep the visit alive; call on any player action. */
  function touch(): Visit {
    const v = visit();
    v.lastActiveAt = now();
    saveVisit(v);
    return v;
  }

  return {
    visit,
    touch,

    game(gameId: string): GameProgress {
      return { ...emptyGame(), ...read().games[gameId] };
    },

    /** Ids of games with at least one completed round. */
    playedIds(): string[] {
      return Object.entries(read().games).filter(([, g]) => g.completed > 0).map(([id]) => id);
    },

    recordStart(gameId: string): void {
      update(gameId, (g) => {
        g.started += 1;
        g.lastPlayedAt = new Date(now()).toISOString();
      });
      const v = touch();
      if (!v.gamesPlayed.includes(gameId)) {
        v.gamesPlayed.push(gameId);
        saveVisit(v);
      }
    },

    recordCompletion(gameId: string, score: number, activeMs: number): CompletionRecord {
      let previousBest: number | null = null;
      update(gameId, (g) => {
        previousBest = g.best;
        g.completed += 1;
        g.totalActiveMs += Math.max(0, Math.round(activeMs));
        if (g.best === null || score > g.best) g.best = score;
        g.lastPlayedAt = new Date(now()).toISOString();
      });
      const v = touch();
      v.roundsCompleted += 1;
      saveVisit(v);
      return {
        previousBest,
        personalBest: previousBest !== null && score > previousBest,
        roundsThisVisit: v.roundsCompleted,
      };
    },

    recordAbandon(gameId: string): void {
      update(gameId, (g) => {
        g.abandoned += 1;
      });
    },

    /** Remove all progress and the visit record from this device. */
    clear(): void {
      local.removeItem(PROGRESS_KEY);
      session.removeItem(VISIT_KEY);
    },
  };
}

export type ProgressStore = ReturnType<typeof createProgressStore>;

/** Saved state for one game module (ctx.storage). Never throws. */
export function createGameStorage(moduleId: string, local: StorageLike = resilient(() => globalThis.localStorage)) {
  const key = `${GAME_STATE_PREFIX}${moduleId}`;
  const read = (): Record<string, unknown> => {
    try {
      const data = JSON.parse(local.getItem(key) ?? '{}');
      return data && typeof data === 'object' ? data : {};
    } catch {
      return {};
    }
  };
  return {
    get<T>(name: string, fallback: T): T {
      const value = read()[name];
      return value === undefined ? fallback : (value as T);
    },
    set(name: string, value: unknown): void {
      const data = read();
      data[name] = value;
      local.setItem(key, JSON.stringify(data));
    },
  };
}
