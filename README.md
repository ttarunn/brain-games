# Brain Games

Free, mobile-first HTML5 brain games in Hindi and English. Static site built
with Astro 7: every page is plain HTML that works before JavaScript loads, and
the only scripts are the game shell, the library filters and a settings helper.

## Commands

| Command | What it does |
| --- | --- |
| `npm install` | Install dependencies |
| `npm run dev` | Local dev server at http://localhost:4321 |
| `npm run build` | Content check, then build to `dist/` |
| `npm run preview` | Serve the built site |
| `npm run check` | TypeScript/Astro check plus content check |
| `npm run check:content:release` | Content check that also fails on unreviewed drafts and open review notes |
| `npm run test:e2e` | Playwright tests on a 360 x 800 phone profile (build first) |

## Structure

```
src/
  i18n/            locales.ts (languages), t.ts (translator), ui/<lang>.json (all interface text)
  data/            games.ts (language-neutral facts for all 25 catalog games), skills.ts
  content/         games/<lang>/<slug>.json, skills/<lang>.json, pages/<lang>/<page>.md
  components/      Header, Footer, LanguagePicker, GameCard, SkillTag, AdSlot, GameShell, ...
  layouts/         BaseLayout.astro (meta, hreflang, canonical, JSON-LD, header, footer)
  pages/           index (bilingual landing), [lang]/ home, games/, games/[slug]/,
                   skills/[skill]/, [page]/ info pages, 404, sitemap.xml, robots.txt, llms.txt
  games/           types.ts (game contract), registry.ts, practice-round.ts (placeholder)
  scripts/         game-shell.ts, library-filter.ts, prefs.ts (on-device settings)
  styles/          tokens.css (Kite paper design tokens), fonts.css, base.css
scripts/check-content.mjs   runs before every build
tests/site.spec.ts          end-to-end, accessibility (axe) and ad-rule tests
```

## Conventions

- **No hard-coded player-facing text.** Interface text lives in `src/i18n/ui/<lang>.json`;
  `t('key')` throws at build time if a key is missing, so no page can ship half-translated.
  Game, skill and info-page text lives in `src/content/`.
- **Ads.** Only `AdSlot.astro` renders ad space. No ad-network or tracking script is
  loaded anywhere. While a round is playing or paused, `<html data-game-state>` hides
  every `.ad-slot`, and the stage covers the screen with the rest of the page made inert.
  The results ad is revealed only on the results screen, 48 px plus a divider below the
  next-game choices.
- **Colours.** Use tokens from `tokens.css`. `--ad-surface` grey is reserved for ad frames.
- **Storage.** Settings and best scores live in `localStorage` only (`src/scripts/prefs.ts`).
  No cookies, accounts or network calls.

## Adding a real game

1. Write `src/games/<slug>.ts` exporting `mount(ctx): GameInstance` (see `src/games/types.ts`).
2. Point its entry in `src/games/registry.ts` at the new module.
3. The shell handles controls, pause, help, results, replay, next-game choice and ads.

## Adding a game page or a language

- New live game: set `status: 'live'` in `src/data/games.ts` and add
  `src/content/games/<lang>/<slug>.json`. The content check enforces the limits.
- New language: add it to `src/i18n/locales.ts`, add `ui/<lang>.json`,
  `content/skills/<lang>.json`, `content/pages/<lang>/*.md`, and a heading font in
  `styles/fonts.css`.

## Before launch

- Replace placeholders: site URL (`astro.config.mjs`), site name (`ui/*.json`,
  `public/manifest.webmanifest`), contact email and owner details (`content/pages/*`).
- All game and page text is marked `draft` and needs native-speaker review;
  privacy and ads pages need legal review. `npm run check:content:release` lists them.
- Choose the ad network, then update the ads and privacy pages and add consent before
  any ad script is loaded.

Heading font: Baloo 2 by Ek Type, SIL Open Font License (`public/fonts/OFL-Baloo2.txt`).
