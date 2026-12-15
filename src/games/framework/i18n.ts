// Localization hooks for game code. A game never hard-codes words: it calls
// ctx.t('key', { n: 3 }) and the framework looks the key up in the "ui" block
// of src/content/games/<lang>/<module>.json for the page's language.
import type { Formatters, Translator, Vars } from './types';

export type Messages = Record<string, string | { one?: string; other: string; [k: string]: string | undefined }>;

function numberFormat(locale: string): Intl.NumberFormat {
  return new Intl.NumberFormat(`${locale}-IN`);
}

export function createFormatters(locale: string): Formatters {
  const nf = numberFormat(locale);
  return {
    number: (n) => nf.format(n),
    duration: (ms) => {
      const total = Math.max(0, Math.round(ms / 1000));
      const m = Math.floor(total / 60);
      const s = String(total % 60).padStart(2, '0');
      return `${nf.format(m)}:${s}`;
    },
  };
}

/**
 * {name} placeholders and plural objects ({ one, other }) chosen with
 * Intl.PluralRules for the locale. A missing key returns "[key]" and logs a
 * warning instead of breaking a round in front of a player; the content
 * check catches missing keys before release.
 */
export function createTranslator(locale: string, messages: Messages, onMissing?: (key: string) => void): Translator {
  const nf = numberFormat(locale);
  const plural = new Intl.PluralRules(locale);
  return (key: string, vars: Vars = {}) => {
    let message = messages[key];
    if (message === undefined) {
      (onMissing ?? ((k) => console.warn(`Missing game string "${k}" for locale "${locale}"`)))(key);
      return `[${key}]`;
    }
    if (typeof message === 'object') {
      const category = plural.select(Number(vars.count ?? 0));
      message = message[category] ?? message.other;
    }
    return message.replace(/\{(\w+)\}/g, (_, name: string) => {
      const value = vars[name];
      if (value === undefined) return `{${name}}`;
      return typeof value === 'number' ? nf.format(value) : value;
    });
  };
}
