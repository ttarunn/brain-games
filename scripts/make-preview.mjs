// Builds preview/ from dist/: the same site with every internal link made
// relative and pointing at an explicit index.html, so it works from any
// folder or host that serves plain files (a shared preview link, a zip
// opened locally). The real site keeps its clean /en/games/ URLs.
//   npm run build && node scripts/make-preview.mjs
import { cpSync, readFileSync, writeFileSync, rmSync, readdirSync, statSync, renameSync } from 'node:fs';
import { join, relative, dirname, posix } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const dist = join(root, 'dist');
const out = join(root, 'preview');
rmSync(out, { recursive: true, force: true });
cpSync(dist, out, { recursive: true });
// Some hosts reserve names starting with "_": serve the build's files from assets/.
renameSync(join(out, '_astro'), join(out, 'assets'));

const walk = (d) => readdirSync(d).flatMap((f) => (statSync(join(d, f)).isDirectory() ? walk(join(d, f)) : [join(d, f)]));
const files = walk(out);
const INTERNAL = /^\/(?!\/)/;

/** "/en/games/x/#a" seen from folder `from` → "../../en/games/x/index.html#a". */
function rel(from, url) {
  const [path, hash = ''] = url.split('#');
  let target = path.replace(/^\//, '');
  if (target === '' || target.endsWith('/')) target += 'index.html';
  let r = posix.relative(from, target) || 'index.html';
  return r + (hash ? `#${hash}` : '');
}

let changed = 0;
for (const file of files) {
  const from = relative(out, dirname(file)).split('\\').join('/');
  if (file.endsWith('.html')) {
    let s = readFileSync(file, 'utf8').replace(/\/_astro\//g, '/assets/');
    s = s.replace(/\b(href|src)="([^"]*)"/g, (m, attr, url) => (INTERNAL.test(url) ? `${attr}="${rel(from, url)}"` : m));
    s = s.replace(/"url":"(\/[^"]*)"/g, (m, url) => `"url":"${rel(from, url)}"`);
    // No service worker in the preview (shared previews don't allow one).
    s = s.replace(/navigator\.serviceWorker\.register\('\/sw\.js'\)/g, "Promise.resolve()");
    writeFileSync(file, s);
    changed++;
  } else if (file.endsWith('.js') && file.includes('/assets/')) {
    // Vite's preload helper joins "/" with "_astro/…"; make it relative to the chunk.
    const s = readFileSync(file, 'utf8').replace(/_astro\//g, 'assets/').replace(/function\(e\)\{return`\/`\+e\}/g, 'function(e){return new URL(`../`+e,import.meta.url).href}');
    writeFileSync(file, s);
  } else if (file.endsWith('.css')) {
    const s = readFileSync(file, 'utf8').replace(/url\((\/[^)]+)\)/g, (m, url) => `url(${rel(from, url)})`);
    writeFileSync(file, s);
  }
}

// The preview's front page: the bilingual landing, with a search summary
// and a share thumbnail for the preview link.
const index = join(out, 'index.html');
let s = readFileSync(index, 'utf8');
s = s.replace(/(<title>[^<]*<\/title>)/, `$1<meta name="claude:search" content="A preview of a free brain-games website for phones, in Hindi and English. Choose a language, browse short original puzzle games by skill, and play memory, attention, pattern, shape and number games in rounds of one to three minutes. Mobile-first pages with labelled ad placeholders."><link rel="artifact-thumbnail" href="og/en/default.png">`);
writeFileSync(index, s);

for (const f of ['sw.js', 'sitemap.xml', 'robots.txt', 'llms.txt']) rmSync(join(out, f), { force: true });
console.log(`Preview: ${changed} pages rewritten in preview/ (${walk(out).length} files)`);
