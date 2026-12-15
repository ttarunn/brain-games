// @ts-check
import { defineConfig } from 'astro/config';

// Static site: every page is plain HTML that works before JavaScript loads.
// Language routing is done with /[lang]/ folders rather than Astro's i18n
// helper, so adding a language is a data change (see src/i18n/locales.ts).
export default defineConfig({
  // Placeholder until the production domain is chosen.
  site: 'https://example.com',
  trailingSlash: 'always',
  build: { format: 'directory' },
  compressHTML: true,
  devToolbar: { enabled: false },
});
