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
| `npm run test:unit` | Vitest unit tests for the game framework |
| `npm run test:e2e` | Playwright tests on a 360 x 800 phone profile (build first) |
| `npm test` | Both |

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
  games/           registry.ts (id → module), meta.ts (build-time metadata), glow-tap.ts (placeholder game)
    framework/     types, round controller, events, progress, i18n hooks, next-game picker
  scripts/         game-shell.ts (shell DOM), library-filter.ts, prefs.ts (on-device settings)
  styles/          tokens.css (Kite paper design tokens), fonts.css, base.css
scripts/check-content.mjs   runs before every build
tests/unit/                 framework unit tests (Vitest)
tests/e2e/                  end-to-end, events, accessibility (axe) and ad-rule tests (Playwright)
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

## Game framework

```
data/games.ts ─┐                     ┌─ registry.ts: id → { module, standIn, load() }
content/games/ ┴─ meta.ts → GameMeta ┤
                                     └─ GameShell.astro (HTML) + scripts/game-shell.ts (DOM)
                                                │ drives
                                   framework/round.ts  RoundController (state machine)
                                     │ mounts          │ records          │ emits
                              game module       framework/progress   framework/events
                              (defineGame)      (local, anonymous)   (no provider)
```

- **Metadata** (`GameMeta`): id, name, description, skill focus, duration, languages,
  input methods and accessibility notes, resolved per language by `games/meta.ts`.
- **Registration**: `games/registry.ts`. A game page fails to build, and the content
  check fails, if a playable game has no registered module.
- **Round controller**: states `ready → loading → playing ⇄ paused → results`, plus
  `error`. Owns start, pause, resume, restart, exit, completion, replay, page exit
  and next-game selection; measures active time (pauses excluded).
- **Progress**: `localStorage "bg.progress"` per game (started, completed, abandoned,
  best, active time, last played) and `sessionStorage "bg.visit"` (anonymous visit id,
  rounds this visit; new visit after 30 minutes idle). Falls back to memory if storage
  is blocked.
- **Saved game state**: `ctx.storage.get(key, fallback)` / `ctx.storage.set(key, value)` keeps small
  per-game values on the device (`localStorage "bg.game.<module>"`), such as a level or whether the
  example was seen. Cleared by "Clear saved data".
- **Localization hooks**: a game calls `ctx.t('key', vars)`; strings come from the
  `ui` block of `content/games/<lang>/<module>.json`. `ctx.format` formats numbers
  and durations. The content check requires the same `ui` keys in every language.
- **Events**: `game_started`, `round_completed`, `round_abandoned` (`exit`, `restart`,
  `page_exit`), `next_game_selected`, `session_ended` (`page_exit`, `next_game`).
  Emitted only by the framework, with one schema (`framework/events.ts`, version 1)
  and anonymous ids. No provider is connected: subscribe with `onGameEvent()` (an
  analytics adapter would go there, after consent), listen for the `bg:game-event`
  DOM event, or set `localStorage.bg.debugEvents = "1"` to log them to the console.
  A *session* is one game page from load until the player leaves it or picks a next game.

## Adding a real game

1. Create `src/games/<id>.ts`:
   ```ts
   import { defineGame } from './framework';
   export default defineGame({ id: '<id>', version: '1', mount(ctx) {
     // draw into ctx.root, use ctx.t / ctx.settings, call ctx.progress() and ctx.complete()
     return { pause() {}, resume() {}, setSound() {}, destroy() {} };
   } });
   ```
2. Add its in-game strings as a `ui` block in `src/content/games/{hi,en}/<id>.json`.
3. Point its entry in `src/games/registry.ts` at the module with `standIn: false`.
4. The shell handles instructions, controls, pause, restart, exit, results, replay,
   next-game choice, progress, events and ads. `src/games/glow-tap.ts` is the smallest complete
   example; `src/games/number-bazaar.ts` is the first real game (puzzle rules in
   `number-bazaar-engine.ts`, unit-tested in `tests/unit/number-bazaar.test.ts`).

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
