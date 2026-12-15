import type { Game } from '../data/games';

type T = (key: string, vars?: Record<string, string | number>) => string;

/** "~2 min" or "~1–2 min". */
export function minutesLabel(t: T, game: Game): string {
  const [min, max] = game.minutes;
  return min === max ? t('card.minutes', { min }) : t('card.minutesRange', { min, max });
}

/** Human date in the page's language, e.g. "15 December 2026" / "15 दिसंबर 2026". */
export function formatDate(locale: string, iso: string): string {
  return new Intl.DateTimeFormat(`${locale}-IN`, { day: 'numeric', month: 'long', year: 'numeric' }).format(new Date(iso));
}
