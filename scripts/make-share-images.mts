// Builds the social-sharing images in public/og/ (1200×630 PNG):
//   og/<lang>/default.png       for the home, library, skill and info pages
//   og/<lang>/games/<slug>.png  one per live game, in that language
// Text comes from the same content files as the pages, so a card never says
// anything the page doesn't. Run after changing a game's name or pitch:
//   npm run share-images
// The images are committed; the site build does not run this.
import { chromium } from '@playwright/test';
import { mkdirSync, readFileSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { games } from '../src/data/games.ts';
import { coverSvg } from '../src/data/covers.ts';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (p: string) => JSON.parse(readFileSync(join(root, p), 'utf8'));
const locales = ['hi', 'en'] as const;
const fontUrl = (f: string) => pathToFileURL(join(root, 'public/fonts', f)).href;

const colours: Record<string, [string, string]> = {};
for (const line of readFileSync(join(root, 'src/styles/tokens.css'), 'utf8').split('\n')) {
  const m = line.match(/--(\w+): (#[0-9a-f]{6});\s+--\1-tint: (#[0-9a-f]{6})/);
  if (m) colours[m[1]] = [m[2], m[3]];
}

// Same paths as src/components/SkillIcon.astro and Diamond.astro.
const icons: Record<string, string> = {
  memory: '<rect x="3" y="7" width="12" height="14" rx="2"/><path d="M9 3h10a2 2 0 0 1 2 2v12"/>',
  attention: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1.5" fill="currentColor"/>',
  pattern: '<circle cx="5.5" cy="12" r="3"/><rect x="9.5" y="9" width="6" height="6" rx="1"/><path d="M18.5 9l3 6h-6z"/>',
  logic: '<rect x="3" y="3" width="18" height="18" rx="2"/><path d="M12 3v18M3 12h18"/><path d="M5.5 7.5l1.5 1.5 3-3"/>',
  spatial: '<path d="M12 4l6 6-6 6-6-6z"/><path d="M19 15a8 8 0 0 1-11 5"/><path d="M8 17v3h3"/>',
  planning: '<circle cx="5" cy="19" r="2"/><path d="M7 19h6a3 3 0 0 0 0-6H11a3 3 0 0 1 0-6h7"/><path d="M16 4l3 3-3 3"/>',
  numbers: '<path d="M6 4v6M3 7h6"/><path d="M15 4.5l5 5M20 4.5l-5 5"/><path d="M3 17h6"/><path d="M15 15h5M15 19h5"/>',
  words: '<path d="M4 19L9 5l5 14"/><path d="M6 14h6"/><path d="M16 9h5M16 13h5M16 17h3"/>',
};
const icon = (skill: string, size: number) =>
  `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${icons[skill]}</svg>`;
const diamond = (size: number) =>
  `<svg width="${size}" height="${size}" viewBox="0 0 24 24"><path d="M12 1.5 22.5 12 12 22.5 1.5 12Z" fill="currentColor" fill-opacity="0.18" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/><path d="M12 1.5V22.5M1.5 12H22.5" stroke="currentColor" stroke-width="1" opacity="0.5"/></svg>`;
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');

function page(lang: string, o: { colour: string; tint: string; art: string; cover?: string; title: string; text: string; facts: string[]; site: string }) {
  return `<!doctype html><html lang="${lang}"><head><meta charset="utf-8"><style>
@font-face { font-family: 'Baloo 2'; font-weight: 600; src: url(${fontUrl('baloo2-latin-600.woff2')}) format('woff2'); }
@font-face { font-family: 'Baloo 2'; font-weight: 600; src: url(${fontUrl('baloo2-deva-600.woff2')}) format('woff2'); unicode-range: U+0900-097F, U+1CD0-1CFF, U+200C-200D, U+25CC, U+A830-A83F, U+A8E0-A8FF; }
* { box-sizing: border-box; margin: 0; }
body { width: 1200px; height: 630px; background: #fff; color: #1e2440; font-family: system-ui, 'Noto Sans', 'Noto Sans Devanagari', sans-serif; }
.card { position: absolute; inset: 40px; border-radius: 40px; background: ${o.tint}; border: 6px solid ${o.colour}; display: grid; grid-template-columns: ${o.cover ? '400px' : '300px'} 1fr; gap: ${o.cover ? '40px' : '0'}; align-items: center; padding: 48px 64px 48px 40px; }
.cover { background: #fff; border-radius: 24px; padding: 16px; border: 3px solid ${o.colour}; }
.cover svg { display: block; width: 100%; height: auto; }
.art { position: relative; color: ${o.colour}; display: grid; place-items: center; }
.art .icon { position: absolute; inset: 0; display: grid; place-items: center; }
h1 { font-family: 'Baloo 2', sans-serif; font-weight: 600; font-size: 84px; line-height: 1.05; margin-bottom: 20px; }
p { font-size: 34px; line-height: 1.4; color: #2b3150; max-width: 720px; }
.facts { display: flex; gap: 16px; flex-wrap: wrap; margin-top: 28px; }
.facts span { font-size: 26px; font-weight: 600; padding: 6px 20px; border-radius: 999px; background: #fff; border: 2px solid ${o.colour}; color: ${o.colour}; }
.site { position: absolute; left: 0; right: 0; bottom: 0; height: 40px; display: flex; align-items: center; justify-content: flex-end; padding-right: 56px; gap: 10px; font-family: 'Baloo 2', sans-serif; font-weight: 600; font-size: 26px; color: #0f6e68; }
</style></head><body>
<div class="card">${o.cover ? `<div class="cover">${o.cover}</div>` : `<div class="art">${diamond(240)}<span class="icon">${o.art}</span></div>`}
<div><h1>${esc(o.title)}</h1><p>${esc(o.text)}</p><div class="facts">${o.facts.map((f) => `<span>${esc(f)}</span>`).join('')}</div></div></div>
<div class="site">${diamond(28)} ${esc(o.site)}</div>
</body></html>`;
}

const browser = await chromium.launch();
const tab = await browser.newPage({ viewport: { width: 1200, height: 630 } });
let made = 0;
async function shoot(html: string, out: string) {
  mkdirSync(dirname(out), { recursive: true });
  await tab.setContent(html, { waitUntil: 'load' });
  await tab.evaluate(() => document.fonts.ready);
  await tab.screenshot({ path: out, type: 'png' });
  made++;
}

for (const lang of locales) {
  const ui = read(`src/i18n/ui/${lang}.json`);
  const skills = read(`src/content/skills/${lang}.json`);
  const site = ui.site.name;
  const free = ui.game.factCostValue;
  await shoot(
    page(lang, { colour: '#0f6e68', tint: '#e2f3f1', art: '', title: site, text: ui.home.h1, facts: [free], site: lang === 'hi' ? 'हिंदी और English' : 'English and हिंदी' }),
    join(root, `public/og/${lang}/default.png`),
  );
  for (const g of games.filter((x) => x.status === 'live')) {
    const file = `src/content/games/${lang}/${g.slug}.json`;
    if (!existsSync(join(root, file))) continue;
    const text = read(file);
    const [colour, tint] = colours[g.group];
    const [a, b] = g.minutes;
    const time = (a === b ? ui.card.minutes : ui.card.minutesRange).replace('{min}', String(a)).replace('{max}', String(b));
    await shoot(
      page(lang, { colour, tint, art: icon(g.group, 96), cover: coverSvg(g.slug, g.group, { skill: colour, tint, ink: '#1e2440', paper: '#ffffff', accent: '#f2a900' }), title: text.name, text: text.pitch, facts: [skills[g.group].name, time, free], site }),
      join(root, `public/og/${lang}/games/${g.slug}.png`),
    );
  }
}
await browser.close();
console.log(`Share images: ${made} written to public/og/`);
