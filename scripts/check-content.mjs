#!/usr/bin/env node
// Content check: runs before every build (npm run build).
//
//   node scripts/check-content.mjs            errors fail; drafts are warnings
//   node scripts/check-content.mjs --release  drafts and review notes also fail
//
// Checks: UI strings match across languages, every playable game and skill
// has complete text within the length limits, in-game strings have the same
// keys in every language, every playable game is registered with a module,
// banned "brain-boost" claims are absent, and info pages exist everywhere.
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const release = process.argv.includes('--release');
const errors = [];
const warnings = [];
const err = (m) => errors.push(m);
const warn = (m) => (release ? errors : warnings).push(m);

const locales = ['hi', 'en'];
const skills = ['memory', 'attention', 'pattern', 'logic', 'spatial', 'planning', 'numbers', 'words'];
const infoPages = ['about', 'contact', 'privacy', 'ads-and-cookies', 'accessibility'];

const json = (p) => JSON.parse(readFileSync(join(root, p), 'utf8'));
const words = (s) => s.trim().split(/\s+/).filter(Boolean).length;

// Claims the site must never make (English and Hindi).
const banned = [
  /\bIQ\b/i, /\bgenius\b/i, /\bsmarter\b/i, /brain training/i,
  /(improve|boost|sharpen|increase) your (brain|memory|intelligence|iq|mind)/i,
  /test your (intelligence|iq|brain)/i, /(detect|diagnose|prevent|treat)s? (dementia|alzheimer|adhd|autism)/i,
  /आईक्यू/, /जीनियस/, /दिमाग़? ?तेज़ कर/, /बुद्धि बढ़ा/, /होशियार बना(एँ|ए|ता)/,
];
function lint(where, text) {
  for (const re of banned) if (re.test(text)) err(`${where}: banned claim matches ${re}`);
}

// 1. UI strings: same keys in every language.
function keys(obj, prefix = '') {
  return Object.entries(obj).flatMap(([k, v]) =>
    typeof v === 'object' && !('one' in v || 'other' in v) ? keys(v, `${prefix}${k}.`) : [`${prefix}${k}`],
  );
}
const ui = Object.fromEntries(locales.map((l) => [l, json(`src/i18n/ui/${l}.json`)]));
const base = new Set(keys(ui.en));
for (const l of locales) {
  const set = new Set(keys(ui[l]));
  for (const k of base) if (!set.has(k)) err(`ui/${l}.json: missing "${k}"`);
  for (const k of set) if (!base.has(k)) err(`ui/${l}.json: extra key "${k}" not in en.json`);
  const flat = JSON.stringify(ui[l]);
  lint(`ui/${l}.json`, flat);
}

// 2. Skills.
for (const l of locales) {
  const s = json(`src/content/skills/${l}.json`);
  for (const id of skills) {
    if (!s[id]?.name) err(`skills/${l}.json: missing name for "${id}"`);
    const n = s[id]?.intro ? words(s[id].intro) : 0;
    if (n < 30 || n > 120) err(`skills/${l}.json: "${id}" intro is ${n} words (30–120)`);
    if (s[id]) lint(`skills/${l}.json ${id}`, JSON.stringify(s[id]));
  }
}

// 3. Games. Playable (live and placeholder) slugs come from src/data/games.ts.
const gamesSrc = readFileSync(join(root, 'src/data/games.ts'), 'utf8');
const live = [...gamesSrc.matchAll(/slug: '([a-z-]+)'[^}]*status: '(?:live|placeholder)'/g)].map((m) => m[1]);
if (live.length === 0) err('games.ts: no playable games found');

// 3a. Registration: every playable game maps to a module file.
const registrySrc = readFileSync(join(root, 'src/games/registry.ts'), 'utf8');
const registered = Object.fromEntries(
  [...registrySrc.matchAll(/'([a-z0-9-]+)':\s*\{\s*module:\s*'([a-z0-9-]+)'/g)].map((m) => [m[1], m[2]]),
);
for (const slug of live) {
  const module = registered[slug];
  if (!module) err(`registry.ts: playable game "${slug}" is not registered`);
  else if (!existsSync(join(root, `src/games/${module}.ts`))) err(`registry.ts: "${slug}" uses module "${module}" but src/games/${module}.ts does not exist`);
}

for (const slug of live) {
  const have = locales.filter((l) => existsSync(join(root, `src/content/games/${l}/${slug}.json`)));
  if (have.length === 0) err(`game "${slug}" is playable but has no text in any language`);
  for (const l of have) {
    const g = json(`src/content/games/${l}/${slug}.json`);
    const where = `games/${l}/${slug}.json`;
    const siteName = ui[l].site.name;
    const req = ['name', 'pitch', 'metaTitle', 'metaDescription', 'answerFirst', 'howTo', 'controlsText', 'accessibilityText', 'tips', 'practises', 'questions', 'review'];
    for (const f of req) if (!g[f] || (Array.isArray(g[f]) && g[f].length === 0)) err(`${where}: missing "${f}"`);
    if (g.name?.length > 24) err(`${where}: name is ${g.name.length} characters (max 24)`);
    if (g.pitch?.length > 90) err(`${where}: pitch is ${g.pitch.length} characters (max 90)`);
    const title = `${g.metaTitle} | ${siteName}`;
    if (title.length > 60) err(`${where}: full title "${title}" is ${title.length} characters (max 60)`);
    if (g.metaDescription?.length > 155) err(`${where}: metaDescription is ${g.metaDescription.length} characters (max 155)`);
    const a = g.answerFirst ? words(g.answerFirst) : 0;
    if (a < 35 || a > 75) err(`${where}: answerFirst is ${a} words (35–75)`);
    if (g.howTo?.length !== 3) err(`${where}: howTo must have exactly 3 steps`);
    g.howTo?.forEach((s, i) => words(s) > 15 && err(`${where}: howTo step ${i + 1} is over 15 words`));
    if (g.tips && (g.tips.length < 3 || g.tips.length > 5)) err(`${where}: tips must have 3–5 items`);
    g.tips?.forEach((s, i) => words(s) > 25 && err(`${where}: tip ${i + 1} is over 25 words`));
    if (g.questions && (g.questions.length < 3 || g.questions.length > 5)) err(`${where}: questions must have 3–5 items`);
    g.questions?.forEach((q, i) => (!q.q || !q.a) && err(`${where}: question ${i + 1} needs q and a`));
    if (g.ui !== undefined) {
      if (typeof g.ui !== 'object' || Array.isArray(g.ui)) err(`${where}: "ui" must be an object of strings`);
      for (const [k, v] of Object.entries(g.ui ?? {})) {
        if (typeof v === 'object' && typeof v.other !== 'string') err(`${where}: ui "${k}" plural needs an "other" form`);
        if (typeof v !== 'object' && typeof v !== 'string') err(`${where}: ui "${k}" must be text`);
      }
    }
    lint(where, JSON.stringify(g));
    if (g.review?.status !== 'native-reviewed') warn(`${where}: not yet reviewed by a native speaker (status "${g.review?.status}")`);
  }
}

// 3b. In-game strings: same keys in every language that has the game.
for (const slug of live) {
  const sets = locales
    .filter((l) => existsSync(join(root, `src/content/games/${l}/${slug}.json`)))
    .map((l) => [l, new Set(Object.keys(json(`src/content/games/${l}/${slug}.json`).ui ?? {}))]);
  for (const [l, keysA] of sets) {
    for (const [m, keysB] of sets) {
      if (l === m) continue;
      for (const k of keysA) if (!keysB.has(k)) err(`games/${m}/${slug}.json: ui is missing "${k}" (present in ${l})`);
    }
  }
}

// 4. Info pages.
for (const l of locales) {
  for (const slug of infoPages) {
    const p = join(root, `src/content/pages/${l}/${slug}.md`);
    if (!existsSync(p)) { err(`pages/${l}/${slug}.md: missing`); continue; }
    const fm = readFileSync(p, 'utf8').match(/^---\n([\s\S]*?)\n---/)?.[1] ?? '';
    for (const f of ['title', 'description', 'updated']) if (!new RegExp(`^${f}:`, 'm').test(fm)) err(`pages/${l}/${slug}.md: missing ${f}`);
    const note = fm.match(/^reviewNeeded:\s*(.+)$/m)?.[1];
    if (note) warn(`pages/${l}/${slug}.md: ${note}`);
  }
}
for (const l of locales) {
  const extra = readdirSync(join(root, `src/content/pages/${l}`)).filter((f) => !infoPages.includes(f.replace(/\.md$/, '')));
  if (extra.length) warn(`pages/${l}: unlisted files ${extra.join(', ')}`);
}

// 5. Launch details (AdSense readiness). Placeholders are fine while
// building; a release build fails until they are real.
const site = json('src/config/site.json');
for (const [key, value] of Object.entries({ 'publisher.name': site.publisher.name, 'publisher.city': site.publisher.city, 'publisher.state': site.publisher.state, contactEmail: site.contactEmail, hostingProvider: site.hostingProvider })) {
  if (!value) warn(`config/site.json: ${key} is still a placeholder`);
}
if (site.contactEmail && /@example\.(com|org|net)$/i.test(site.contactEmail)) err('config/site.json: contactEmail is an example address');
const astroConfig = readFileSync(join(root, 'astro.config.mjs'), 'utf8');
if (/site:\s*'https:\/\/example\.com'/.test(astroConfig)) warn('astro.config.mjs: site is still https://example.com (canonical URLs, sitemap and share images use it)');
const ads = readFileSync(join(root, 'src/config/ads.ts'), 'utf8');
const network = ads.match(/^\s*network:\s*(null|'[\w-]+')/m)?.[1];
if (/^\s*enabled:\s*true/m.test(ads)) warn('config/ads.ts: breaks.enabled is true; full-screen ads between games need H5 Games Ads approval (Ad Placement API), never a display unit');
if (network && network !== 'null' && /^\s*eeaConsent:\s*false/m.test(ads)) warn('config/ads.ts: an ad network is on but eeaConsent is false; Google requires a certified CMP (IAB TCF) for EEA, UK and Swiss traffic');

for (const w of warnings) console.warn(`warn  ${w}`);
for (const e of errors) console.error(`error ${e}`);
console.log(`Content check: ${live.length} playable games, ${errors.length} errors, ${warnings.length} warnings${release ? ' (release mode)' : ''}.`);
process.exit(errors.length ? 1 : 0);
