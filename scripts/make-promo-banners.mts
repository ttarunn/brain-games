// Promo banners for sharing outside the site (WhatsApp status, social posts).
// Not deployed. Writes to marketing/promo/<lang>/:
//   site-square.png  1080×1080   site-story.png  1080×1920
//   games/<slug>.png 1080×1080, one per live game
// Text comes from the site's own strings and game content, so a banner never
// promises anything the site doesn't say. No claims about brain benefits.
//   npm run promo-banners
import { chromium } from '@playwright/test';
import { mkdirSync, readFileSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { games } from '../src/data/games.ts';
import { registry } from '../src/games/registry.ts';
import { coverSvg } from '../src/data/covers.ts';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (p: string) => JSON.parse(readFileSync(join(root, p), 'utf8'));
const fontUrl = (f: string) => pathToFileURL(join(root, 'public/fonts', f)).href;
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');
const INK = '#1e2440';
const TEAL = '#0f6e68';

const colours: Record<string, [string, string]> = {};
for (const line of readFileSync(join(root, 'src/styles/tokens.css'), 'utf8').split('\n')) {
  const m = line.match(/--(\w+): (#[0-9a-f]{6});\s+--\1-tint: (#[0-9a-f]{6})/);
  if (m) colours[m[1]] = [m[2], m[3]];
}
const live = games.filter((g) => g.status === 'live' && registry[g.slug] && !registry[g.slug].standIn);
const cover = (slug: string, group: string) => {
  const [skill, tint] = colours[group];
  return coverSvg(slug, group, { skill, tint, ink: INK, paper: '#ffffff', accent: '#f2a900' });
};
const diamond = (size: number) =>
  `<svg width="${size}" height="${size}" viewBox="0 0 24 24"><path d="M12 1.5 22.5 12 12 22.5 1.5 12Z" fill="${TEAL}" fill-opacity="0.18" stroke="${TEAL}" stroke-width="1.8" stroke-linejoin="round"/><path d="M12 1.5V22.5M1.5 12H22.5" stroke="${TEAL}" stroke-width="1" opacity="0.5"/></svg>`;

const base = (lang: string, w: number, h: number, body: string, css: string) => `<!doctype html><html lang="${lang}"><head><meta charset="utf-8"><style>
@font-face { font-family: 'Baloo 2'; font-weight: 600; src: url(${fontUrl('baloo2-latin-600.woff2')}) format('woff2'); }
@font-face { font-family: 'Baloo 2'; font-weight: 600; src: url(${fontUrl('baloo2-deva-600.woff2')}) format('woff2'); unicode-range: U+0900-097F, U+1CD0-1CFF, U+200C-200D, U+25CC, U+A830-A83F, U+A8E0-A8FF; }
* { box-sizing: border-box; margin: 0; }
body { width: ${w}px; height: ${h}px; overflow: hidden; color: ${INK}; font-family: system-ui, 'Noto Sans', 'Noto Sans Devanagari', sans-serif; background: #fff; }
h1, h2, .brand { font-family: 'Baloo 2', sans-serif; font-weight: 600; }
.brand { display: flex; align-items: center; gap: 16px; font-size: 44px; color: ${TEAL}; }
.chips { display: flex; flex-wrap: wrap; gap: 16px; }
.chips span { font-size: 34px; font-weight: 600; padding: 10px 28px; border-radius: 999px; background: #fff; border: 3px solid currentColor; }
.tile { background: #fff; border-radius: 28px; padding: 14px; border: 4px solid; }
.tile svg { display: block; width: 100%; height: auto; }
${css}
</style></head><body>${body}</body></html>`;

const browser = await chromium.launch();
const tab = await browser.newPage();
let made = 0;
async function shoot(html: string, w: number, h: number, out: string) {
  mkdirSync(dirname(out), { recursive: true });
  await tab.setViewportSize({ width: w, height: h });
  await tab.setContent(html, { waitUntil: 'load' });
  await tab.evaluate(() => document.fonts.ready);
  await tab.screenshot({ path: out, type: 'png' });
  made++;
}

for (const lang of ['hi', 'en']) {
  const ui = read(`src/i18n/ui/${lang}.json`);
  const skills = read(`src/content/skills/${lang}.json`);
  const out = (f: string) => join(root, 'marketing/promo', lang, f);
  const languages = lang === 'hi' ? 'हिंदी और English' : 'English और हिंदी';
  const facts = [ui.game.factCostValue, languages];
  const tiles = (n: number) =>
    live.slice(0, n).map((g) => `<div class="tile" style="border-color:${colours[g.group][0]};background:${colours[g.group][1]}">${cover(g.slug, g.group)}</div>`).join('');

  // Site, square: headline, the games as a grid of covers, facts.
  await shoot(base(lang, 1080, 1080, `
<main><div class="brand">${diamond(64)} ${esc(ui.site.name)}</div>
<h1>${esc(ui.home.h1)}</h1>
<div class="grid">${tiles(6)}</div>
<div class="chips" style="color:${TEAL}">${facts.map((f) => `<span>${esc(f)}</span>`).join('')}</div></main>`,
    `main { height: 100%; padding: 72px; display: grid; grid-template-rows: auto auto 1fr auto; gap: 32px; background: #e2f3f1; }
     h1 { font-size: 76px; line-height: 1.1; }
     .grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 24px; align-content: center; }`), 1080, 1080, out('site-square.png'));

  // Site, story (9:16): one game a row, with names.
  await shoot(base(lang, 1080, 1920, `
<main><div class="brand">${diamond(72)} ${esc(ui.site.name)}</div>
<h1>${esc(ui.home.h1)}</h1>
<p class="lead">${esc(ui.landing.lead)}</p>
<ul>${live.slice(0, 9).map((g) => {
      const text = read(`src/content/games/${lang}/${g.slug}.json`);
      return `<li><div class="tile" style="border-color:${colours[g.group][0]};background:${colours[g.group][1]}">${cover(g.slug, g.group)}</div><h2>${esc(text.name)}</h2></li>`;
    }).join('')}</ul>
<div class="chips" style="color:${TEAL}">${facts.map((f) => `<span>${esc(f)}</span>`).join('')}</div></main>`,
    `main { height: 100%; padding: 96px 72px; display: grid; grid-template-rows: auto auto auto 1fr auto; gap: 28px; background: #e2f3f1; }
     h1 { font-size: 84px; line-height: 1.08; }
     .lead { font-size: 40px; line-height: 1.35; color: #2b3150; }
     ul { list-style: none; padding: 0; display: grid; grid-template-columns: repeat(3, 1fr); gap: 24px 20px; align-content: center; min-height: 0; }
     li { display: grid; gap: 8px; align-content: start; }
     li h2 { font-size: 32px; line-height: 1.1; }
     .tile { padding: 10px; }`), 1080, 1920, out('site-story.png'));

  // One square per game.
  for (const g of live) {
    const file = `src/content/games/${lang}/${g.slug}.json`;
    if (!existsSync(join(root, file))) continue;
    const text = read(file);
    const [colour, tint] = colours[g.group];
    const [a, b] = g.minutes;
    const time = (a === b ? ui.card.minutes : ui.card.minutesRange).replace('{min}', String(a)).replace('{max}', String(b));
    await shoot(base(lang, 1080, 1080, `
<main style="background:${tint}"><div class="brand">${diamond(56)} ${esc(ui.site.name)}</div>
<div class="tile big" style="border-color:${colour}">${cover(g.slug, g.group)}</div>
<h1>${esc(text.name)}</h1>
<p class="pitch">${esc(text.pitch)}</p>
<div class="chips" style="color:${colour}">${[skills[g.group].name, time, ui.game.factCostValue].map((f) => `<span>${esc(f)}</span>`).join('')}</div></main>`,
      `main { height: 100%; padding: 64px 72px; display: grid; grid-template-rows: auto 1fr auto auto auto; gap: 24px; }
       .big { padding: 24px; min-height: 0; overflow: hidden; }
       .big svg { width: 100%; height: 100%; }
       h1 { font-size: 96px; line-height: 1; }
       .pitch { font-size: 40px; line-height: 1.35; color: #2b3150; }`), 1080, 1080, out(`games/${g.slug}.png`));
  }
}
await browser.close();
console.log(`Promo banners: ${made} written to marketing/promo/`);
