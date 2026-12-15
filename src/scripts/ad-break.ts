// Optional ad break between completed games (placeholder only; no ad script).
//
// Shown only when the player leaves a results screen by choosing Play again
// or a next game, never during or before a round. Continue and close are
// available immediately (no countdown), Esc also continues, and the player's
// choice always goes ahead afterwards: no ad is ever required to keep playing.
import { adConfig, type AdBreakConfig } from '../config/ads';

const KEY = 'bg.adBreak';

interface BreakState {
  /** Completed rounds this visit when the last break was shown. */
  lastAt: number;
}

function read(): BreakState {
  try {
    return { lastAt: -Infinity, ...JSON.parse(sessionStorage.getItem(KEY) ?? '{}') };
  } catch {
    return { lastAt: -Infinity };
  }
}

/** The live config, or the break switched on for a placement preview (see src/config/ads.ts). */
function previewConfig(): Readonly<AdBreakConfig> {
  try {
    if (sessionStorage.getItem('bg.preview.adBreak') === '1') return { ...adConfig.breaks, enabled: true };
  } catch {
    /* no storage: no preview */
  }
  return adConfig.breaks;
}

/** Pure rule, exported for tests. */
export function breakDue(roundsThisVisit: number, lastAt: number, config: Readonly<AdBreakConfig> = adConfig.breaks): boolean {
  if (!config.enabled) return false;
  if (roundsThisVisit < config.minCompletedRounds) return false;
  return roundsThisVisit - lastAt >= config.everyCompletedRounds;
}

/**
 * Run `then` straight away, or after the player continues past a break.
 * The dialog must contain [data-break-continue] and [data-break-close].
 */
export function withAdBreak(dialog: HTMLDialogElement | null, roundsThisVisit: number, then: () => void): void {
  if (!dialog || !breakDue(roundsThisVisit, read().lastAt, previewConfig())) {
    then();
    return;
  }
  try {
    sessionStorage.setItem(KEY, JSON.stringify({ lastAt: roundsThisVisit }));
  } catch {
    /* without storage the break may show a little more often; still optional */
  }
  let done = false;
  const finish = () => {
    if (done) return;
    done = true;
    if (dialog.open) dialog.close();
    then();
  };
  dialog.querySelector('[data-break-continue]')?.addEventListener('click', finish, { once: true });
  dialog.querySelector('[data-break-close]')?.addEventListener('click', finish, { once: true });
  dialog.addEventListener('cancel', (e) => {
    e.preventDefault();
    finish();
  }, { once: true });
  document.documentElement.dataset.gameState = 'break';
  dialog.showModal();
  dialog.querySelector<HTMLElement>('[data-break-continue]')?.focus();
}
