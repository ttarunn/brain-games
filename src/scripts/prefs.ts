// Player preferences and progress, stored only in this browser.
// No accounts, cookies or network calls. Every read and write is wrapped,
// because storage can be blocked (private mode, full storage, policy).

export type Pace = 'relaxed' | 'standard' | 'brisk';

export interface Prefs {
  pace: Pace;
  sound: boolean;
  reducedMotion: boolean;
  largeText: boolean;
}

export interface Progress {
  /** Slugs of games the player has finished at least one round of. */
  played: string[];
  /** Best score per game slug. */
  best: Record<string, number>;
}

// The inline script in BaseLayout reads PREFS_KEY too; keep the names in sync.
export const PREFS_KEY = 'bg.prefs';
export const PROGRESS_KEY = 'bg.progress';

const defaultPrefs: Prefs = { pace: 'standard', sound: false, reducedMotion: false, largeText: false };
const defaultProgress: Progress = { played: [], best: {} };

function read<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? { ...fallback, ...JSON.parse(raw) } : { ...fallback };
  } catch {
    return { ...fallback };
  }
}

function write(key: string, value: unknown): boolean {
  try {
    localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

export function getPrefs(): Prefs {
  return read(PREFS_KEY, defaultPrefs);
}

export function setPrefs(patch: Partial<Prefs>): Prefs {
  const next = { ...getPrefs(), ...patch };
  write(PREFS_KEY, next);
  applyPrefs(next);
  return next;
}

/** Reflect display preferences on <html> so CSS can respond. */
export function applyPrefs(prefs: Prefs = getPrefs()): void {
  const root = document.documentElement;
  if (prefs.reducedMotion) root.dataset.motion = 'reduce';
  else delete root.dataset.motion;
  if (prefs.largeText) root.dataset.text = 'large';
  else delete root.dataset.text;
}

export function prefersReducedMotion(): boolean {
  return getPrefs().reducedMotion || window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

export function getProgress(): Progress {
  return read(PROGRESS_KEY, defaultProgress);
}

/** Record a finished round. Returns the previous best (undefined if none). */
export function recordRound(slug: string, score: number): number | undefined {
  const progress = getProgress();
  const previous = progress.best[slug];
  if (!progress.played.includes(slug)) progress.played.push(slug);
  if (previous === undefined || score > previous) progress.best[slug] = score;
  write(PROGRESS_KEY, progress);
  return previous;
}

/** Remove everything this site stored on the device. */
export function clearAll(): boolean {
  try {
    localStorage.removeItem(PREFS_KEY);
    localStorage.removeItem(PROGRESS_KEY);
    applyPrefs(defaultPrefs);
    return true;
  } catch {
    return false;
  }
}
