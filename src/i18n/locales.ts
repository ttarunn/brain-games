// One entry per language. Adding a language: add it here, add
// src/i18n/ui/<code>.json, content under src/content/*/<code>/, and a
// heading font for its script in src/styles/fonts.css.
export const locales = ['hi', 'en'] as const;
export type Locale = (typeof locales)[number];

export const defaultLocale: Locale = 'hi';

export interface LocaleInfo {
  code: Locale;
  /** The language's name in its own script, used by the language picker. */
  nativeName: string;
  htmlLang: string;
  ogLocale: string;
  script: 'Deva' | 'Latn';
  dir: 'ltr' | 'rtl';
}

export const localeInfo: Record<Locale, LocaleInfo> = {
  hi: { code: 'hi', nativeName: 'हिंदी', htmlLang: 'hi', ogLocale: 'hi_IN', script: 'Deva', dir: 'ltr' },
  en: { code: 'en', nativeName: 'English', htmlLang: 'en', ogLocale: 'en_IN', script: 'Latn', dir: 'ltr' },
};

export function isLocale(value: string | undefined): value is Locale {
  return !!value && (locales as readonly string[]).includes(value);
}

/** Static paths for every [lang] route. */
export function localeParams() {
  return locales.map((lang) => ({ params: { lang } }));
}

/** Build a site path such as /hi/games/ for a locale. */
export function localePath(locale: Locale, path = ''): string {
  const clean = path.replace(/^\/+|\/+$/g, '');
  return clean ? `/${locale}/${clean}/` : `/${locale}/`;
}
