import hi from './ui/hi.json';
import en from './ui/en.json';
import type { Locale } from './locales';

type Messages = { [key: string]: string | Messages };
const catalogs: Record<Locale, Messages> = { hi, en };

export type Vars = Record<string, string | number>;

function lookup(messages: Messages, key: string): string | Messages | undefined {
  return key.split('.').reduce<string | Messages | undefined>(
    (node, part) => (node && typeof node === 'object' ? node[part] : undefined),
    messages,
  );
}

/**
 * Format one message. Supports {name} placeholders and plural objects:
 * { "one": "{count} game", "other": "{count} games" } chosen by vars.count
 * with Intl.PluralRules, so each language gets its own plural forms.
 */
export function format(locale: Locale, message: string | Messages, vars: Vars = {}): string {
  let text: string | Messages = message;
  if (typeof text === 'object') {
    const count = Number(vars.count ?? 0);
    const category = new Intl.PluralRules(locale).select(count);
    text = (text[category] ?? text.other) as string;
  }
  return String(text).replace(/\{(\w+)\}/g, (_, name: string) => {
    const value = vars[name];
    if (value === undefined) return `{${name}}`;
    return typeof value === 'number' ? new Intl.NumberFormat(`${locale}-IN`).format(value) : value;
  });
}

/**
 * Translator for one locale. A missing key throws at build time, so a page
 * can never ship with an untranslated string or silently fall back to
 * another language.
 */
export function useTranslations(locale: Locale) {
  return function t(key: string, vars?: Vars): string {
    const message = lookup(catalogs[locale], key);
    if (message === undefined) {
      throw new Error(`Missing UI string "${key}" for locale "${locale}"`);
    }
    return format(locale, message, vars);
  };
}

/** Raw message subtree, for passing a block of strings to a client script. */
export function messagesFor(locale: Locale, key: string): Messages {
  const node = lookup(catalogs[locale], key);
  if (!node || typeof node !== 'object') {
    throw new Error(`Missing UI message group "${key}" for locale "${locale}"`);
  }
  return node;
}
