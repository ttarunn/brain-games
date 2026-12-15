// Game cover art: one small original scene per game, drawn in code as SVG.
// Used on game cards, the game page, the home page, share cards and promo
// banners, so every place shows the same picture. Colours come from the
// skill palette passed in (CSS variables on the site, hex values in the
// image scripts). Pictures carry meaning in shape and pattern, never in
// colour alone, and are decorative (aria-hidden) wherever they appear.
import { ICONS } from '../games/icons.ts';

export interface Palette {
  skill: string;
  tint: string;
  ink: string;
  paper: string;
  accent: string;
}

// Same paths as src/components/SkillIcon.astro.
export const SKILL_ICON: Record<string, string> = {
  memory: '<rect x="3" y="7" width="12" height="14" rx="2"/><path d="M9 3h10a2 2 0 0 1 2 2v12"/>',
  attention: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1.5" fill="currentColor"/>',
  pattern: '<circle cx="5.5" cy="12" r="3"/><rect x="9.5" y="9" width="6" height="6" rx="1"/><path d="M18.5 9l3 6h-6z"/>',
  logic: '<rect x="3" y="3" width="18" height="18" rx="2"/><path d="M12 3v18M3 12h18"/><path d="M5.5 7.5l1.5 1.5 3-3"/>',
  spatial: '<path d="M12 4l6 6-6 6-6-6z"/><path d="M19 15a8 8 0 0 1-11 5"/><path d="M8 17v3h3"/>',
  planning: '<circle cx="5" cy="19" r="2"/><path d="M7 19h6a3 3 0 0 0 0-6H11a3 3 0 0 1 0-6h7"/><path d="M16 4l3 3-3 3"/>',
  numbers: '<path d="M6 4v6M3 7h6"/><path d="M15 4.5l5 5M20 4.5l-5 5"/><path d="M3 17h6"/><path d="M15 15h5M15 19h5"/>',
  words: '<path d="M4 19L9 5l5 14"/><path d="M6 14h6"/><path d="M16 9h5M16 13h5M16 17h3"/>',
};

const icon = (id: string, x: number, y: number, size: number, stroke: string) =>
  `<g transform="translate(${x} ${y}) scale(${size / 24})" fill="none" stroke="${stroke}" stroke-width="${(1.8 * 24) / size > 2.4 ? 2.4 : 1.8}" stroke-linecap="round" stroke-linejoin="round">${ICONS[id] ?? SKILL_ICON.memory}</g>`;

const card = (x: number, y: number, w: number, h: number, p: Palette, extra = '') =>
  `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="6" fill="${p.paper}" stroke="${p.ink}" stroke-width="2" ${extra}/>`;

const patterns = (p: Palette) => `<defs>
<pattern id="cv-stripe" width="5" height="5" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="2" height="5" fill="${p.ink}"/></pattern>
<pattern id="cv-dot" width="5" height="5" patternUnits="userSpaceOnUse"><circle cx="2.5" cy="2.5" r="1.1" fill="${p.ink}"/></pattern>
</defs>`;

const MOTIFS: Record<string, (p: Palette) => string> = {
  'memory-market': (p) =>
    // A shopping list beside a stall of goods; one listed item is found.
    `${card(10, 14, 46, 72, p)}
<path d="M18 30h30M18 44h30M18 58h22" stroke="${p.ink}" stroke-width="2.5" stroke-linecap="round"/>
<path d="M18 72l5 5 9-10" fill="none" stroke="${p.skill}" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>
${[0, 1, 2, 3, 4, 5].map((i) => card(66 + (i % 3) * 30, 18 + Math.floor(i / 3) * 36, 26, 30, p, i === 1 ? `stroke-width="3.5"` : '')).join('')}
${['cup', 'kite', 'ball', 'umbrella', 'chilli', 'key'].map((id, i) => icon(id, 69 + (i % 3) * 30, 21 + Math.floor(i / 3) * 36, 20, i === 1 ? p.skill : p.ink)).join('')}`,
  'echo-steps': (p) =>
    // Four numbered pads; two lit in turn, with step marks between them.
    `${[0, 1, 2, 3].map((i) => {
      const x = 30 + (i % 2) * 56, y = 8 + Math.floor(i / 2) * 44;
      const lit = i === 0 || i === 3;
      return `<rect x="${x}" y="${y}" width="46" height="38" rx="7" fill="${lit ? p.accent : p.paper}" stroke="${p.ink}" stroke-width="${lit ? 4 : 2}"/><text x="${x + 6}" y="${y + 13}" font-size="10" font-weight="700" fill="${p.ink}" font-family="system-ui, sans-serif">${i + 1}</text>`;
    }).join('')}
<circle cx="53" cy="27" r="9" fill="none" stroke="${p.ink}" stroke-width="2.5"/><rect x="100" y="18" width="18" height="18" rx="2" fill="none" stroke="${p.ink}" stroke-width="2.5"/>
<path d="M53 72l9-14h-18z" fill="none" stroke="${p.ink}" stroke-width="2.5" stroke-linejoin="round"/><path d="M109 59l9 9-9 9-9-9z" fill="none" stroke="${p.ink}" stroke-width="2.5"/>
<path d="M78 27h8M78 73h8" stroke="${p.skill}" stroke-width="3" stroke-linecap="round"/>`,
  'hidden-route': (p) =>
    // A grid with a numbered route traced through it.
    `${Array.from({ length: 15 }, (_, i) => {
      const c = i % 5, r = Math.floor(i / 5);
      const order: Record<string, number> = { '0,0': 1, '1,0': 2, '1,1': 3, '2,1': 4, '3,1': 5, '3,2': 6 };
      const n = order[`${c},${r}`];
      const x = 22 + c * 24, y = 14 + r * 24;
      return `<rect x="${x}" y="${y}" width="21" height="21" rx="3" fill="${n ? (n === 1 ? p.accent : p.tint) : p.paper}" stroke="${p.ink}" stroke-width="${n ? 2.5 : 1.2}"/>${n ? `<text x="${x + 10.5}" y="${y + 15}" text-anchor="middle" font-size="11" font-weight="700" fill="${p.ink}" font-family="system-ui, sans-serif">${n}</text>` : ''}`;
    }).join('')}`,
  'chai-counter': (p) =>
    // A cup of chai with steam, and an order bubble with sugar and milk marks.
    `<path d="M22 44h44v18a16 16 0 0 1-16 16h-12a16 16 0 0 1-16-16z" fill="${p.paper}" stroke="${p.ink}" stroke-width="3"/>
<path d="M66 50h6a7 7 0 0 1 0 14h-6" fill="none" stroke="${p.ink}" stroke-width="3"/>
<path d="M24 52h40" stroke="${p.skill}" stroke-width="5"/>
<path d="M34 36c-4-5 4-8 0-13M46 36c-4-5 4-8 0-13" fill="none" stroke="${p.ink}" stroke-width="2.2" stroke-linecap="round"/>
<path d="M84 18h62a6 6 0 0 1 6 6v30a6 6 0 0 1-6 6h-44l-12 10 3-10h-9a6 6 0 0 1-6-6v-30a6 6 0 0 1 6-6z" fill="${p.paper}" stroke="${p.ink}" stroke-width="2.5"/>
<rect x="92" y="28" width="10" height="10" rx="1.5" fill="${p.ink}"/><rect x="105" y="28" width="10" height="10" rx="1.5" fill="${p.ink}"/>
<path d="M128 26c-4 6-6 9-6 12a6 6 0 0 0 12 0c0-3-2-6-6-12z" fill="${p.tint}" stroke="${p.ink}" stroke-width="2"/>
<path d="M92 48h46" stroke="${p.ink}" stroke-width="2.5" stroke-linecap="round"/>`,
  'focus-filter': (p) =>
    // Striped circles (the target) among outline and dotted shapes; one tapped.
    `${patterns(p)}
<rect x="16" y="10" width="128" height="20" rx="10" fill="${p.paper}" stroke="${p.ink}" stroke-width="2"/>
<circle cx="32" cy="20" r="6" fill="url(#cv-stripe)" stroke="${p.ink}" stroke-width="1.8"/>
<path d="M44 20h86" stroke="${p.ink}" stroke-width="2.5" stroke-linecap="round" stroke-dasharray="0 0"/>
<circle cx="34" cy="62" r="13" fill="url(#cv-stripe)" stroke="${p.ink}" stroke-width="2.5"/>
<rect x="60" y="44" width="24" height="24" rx="3" fill="none" stroke="${p.ink}" stroke-width="2.5"/>
<circle cx="106" cy="70" r="13" fill="url(#cv-stripe)" stroke="${p.ink}" stroke-width="4"/>
<path d="M100 70l4 4 8-9" fill="none" stroke="${p.skill}" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>
<path d="M136 46l12 22h-24z" fill="url(#cv-dot)" stroke="${p.ink}" stroke-width="2.5" stroke-linejoin="round"/>
<circle cx="70" cy="86" r="8" fill="url(#cv-dot)" stroke="${p.ink}" stroke-width="2"/>`,
  'number-bazaar': (p) =>
    // Number cards joined by signs to reach the shopkeeper's price.
    `${[['2', 8], ['3', 46], ['4', 84]].map(([v, x]) => `${card(Number(x), 34, 26, 38, p)}<text x="${Number(x) + 13}" y="60" text-anchor="middle" font-size="19" font-weight="700" fill="${p.ink}" font-family="system-ui, sans-serif">${v}</text>`).join('')}
<text x="40" y="58" text-anchor="middle" font-size="15" font-weight="800" fill="${p.ink}" font-family="system-ui, sans-serif">×</text>
<text x="78" y="58" text-anchor="middle" font-size="15" font-weight="800" fill="${p.ink}" font-family="system-ui, sans-serif">+</text>
<text x="116" y="58" text-anchor="middle" font-size="15" font-weight="800" fill="${p.ink}" font-family="system-ui, sans-serif">=</text>
<rect x="124" y="28" width="30" height="50" rx="7" fill="${p.accent}" stroke="${p.ink}" stroke-width="3"/>
<text x="139" y="60" text-anchor="middle" font-size="17" font-weight="800" fill="${p.ink}" font-family="system-ui, sans-serif">10</text>`,
  'pattern-pop': (p) =>
    // A row of tiles that repeat, with one gap and the right tile ready to pop in.
    `${patterns(p)}
${[0, 1, 2, 3].map((i) => card(8 + i * 37, 16, 32, 32, p, i === 3 ? `stroke-dasharray="5 4" fill="${p.tint}"` : '')).join('')}
<circle cx="24" cy="32" r="9" fill="url(#cv-stripe)" stroke="${p.ink}" stroke-width="2"/>
<path d="M61 24l9 16h-18z" fill="${p.ink}"/>
<circle cx="98" cy="32" r="9" fill="url(#cv-stripe)" stroke="${p.ink}" stroke-width="2"/>
<text x="135" y="38" text-anchor="middle" font-size="16" font-weight="700" fill="${p.ink}" font-family="system-ui, sans-serif">?</text>
${card(118, 58, 34, 34, p, `stroke-width="3.5" fill="${p.accent}"`)}<path d="M135 66l9 16h-18z" fill="${p.ink}"/>
<path d="M135 54v-2" stroke="${p.skill}" stroke-width="3" stroke-linecap="round"/>
<path d="M118 62c-6-2-8-8-6-14" fill="none" stroke="${p.skill}" stroke-width="2.5" stroke-linecap="round"/>`,
  'mirror-match': (p) => {
    // A shape, the same shape turned, and its flipped twin across a mirror line.
    const cells = (pts: [number, number][], ox: number, oy: number, fill: string) => pts.map(([x, y]) => `<rect x="${ox + x * 12}" y="${oy + y * 12}" width="11" height="11" rx="1.5" fill="${fill}"/>`).join('');
    return `${cells([[0, 0], [0, 1], [0, 2], [1, 2]], 14, 26, p.ink)}
<path d="M44 44c8-10 18-10 24 0" fill="none" stroke="${p.skill}" stroke-width="2.5" stroke-linecap="round"/><path d="M68 44l-6-1 4-5" fill="none" stroke="${p.skill}" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/>
<rect x="56" y="54" width="44" height="32" rx="5" fill="${p.accent}" stroke="${p.ink}" stroke-width="2.5"/>
${cells([[0, 0], [1, 0], [2, 0], [0, 1]], 61, 59, p.ink)}
<path d="M114 10v80" stroke="${p.ink}" stroke-width="2" stroke-dasharray="4 4"/>
${cells([[1, 0], [1, 1], [1, 2], [0, 2]], 120, 26, 'none').replace(/fill="none"/g, `fill="${p.paper}" stroke="${p.ink}" stroke-width="2"`)}`;
  },
};

/** Cover SVG for a game. Unknown games get the site diamond with the skill icon. */
export function coverSvg(slug: string, skill: string, p: Palette, attrs = ''): string {
  const motif = MOTIFS[slug];
  const body = motif
    ? motif(p)
    : `<g transform="translate(50 20)"><path d="M30 0 60 30 30 60 0 30Z" fill="${p.tint}" stroke="${p.skill}" stroke-width="3"/><g transform="translate(18 18) scale(1)" fill="none" stroke="${p.skill}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${SKILL_ICON[skill] ?? ''}</g></g>`;
  return `<svg viewBox="0 0 160 100" ${attrs} aria-hidden="true" focusable="false">${body}</svg>`;
}

export const hasCover = (slug: string) => slug in MOTIFS;

/** Site palette as CSS variables, for covers drawn inside pages. */
export const cssPalette: Palette = {
  skill: 'var(--skill)',
  tint: 'var(--skill-tint)',
  ink: 'var(--ink)',
  paper: 'var(--paper)',
  accent: 'var(--marigold)',
};
