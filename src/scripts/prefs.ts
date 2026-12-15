// Player preferences, stored only in this browser. Progress (scores, rounds,
// the anonymous visit) lives in src/games/framework/progress.ts.
// Every read and write is wrapped, because storage can be blocked.
import type { GameSettings, Pace } from '../games/framework/types';
import { GAME_STATE_PREFIX, PROGRESS_KEY, VISIT_KEY } from '../games/framework/progress';

export type { Pace };

export interface Prefs {
  pace: Pace;
  sound: boolean;
  reducedMotion: boolean;
  largeText: boolean;
}

// The inline script in BaseLayout reads PREFS_KEY too; keep the names in sync.
export const PREFS_KEY = 'bg.prefs';

const defaultPrefs: Prefs = { pace: 'standard', sound: false, reducedMotion: false, largeText: false };

export function getPrefs(): Prefs {
  try {
    const raw = localStorage.getItem(PREFS_KEY);
    return raw ? { ...defaultPrefs, ...JSON.parse(raw) } : { ...defaultPrefs };
  } catch {
    return { ...defaultPrefs };
  }
}

export function setPrefs(patch: Partial<Prefs>): Prefs {
  const next = { ...getPrefs(), ...patch };
  try {
    localStorage.setItem(PREFS_KEY, JSON.stringify(next));
  } catch {
    /* settings still apply for this page */
  }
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

/** Settings handed to a game when a round starts. */
export function gameSettings(): GameSettings {
  const p = getPrefs();
  return { pace: p.pace, sound: p.sound, reducedMotion: prefersReducedMotion() };
}

/** Remove everything this site stored on the device: settings, progress, visit, game state. */
export function clearAll(): boolean {
  try {
    localStorage.removeItem(PREFS_KEY);
    localStorage.removeItem(PROGRESS_KEY);
    for (const key of Object.keys(localStorage)) {
      if (key.startsWith(GAME_STATE_PREFIX)) localStorage.removeItem(key);
    }
    sessionStorage.removeItem(VISIT_KEY);
    sessionStorage.removeItem('bg.adBreak');
    // Saved copies of pages and game files (offline support, public/sw.js).
    if ('caches' in window) void caches.keys().then((keys) => Promise.all(keys.map((k) => caches.delete(k)))).catch(() => {});
    applyPrefs(defaultPrefs);
    return true;
  } catch {
    return false;
  }
}
