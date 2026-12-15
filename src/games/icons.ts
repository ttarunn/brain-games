// Everyday-object pictograms for Memory Market (original line drawings,
// 24×24, one colour). Names come from the game's own strings ("item_<id>").
// Items are grouped into look-alike families so harder levels can use
// similar decoys (a cup among glasses and bowls) rather than colour tricks.

export const ICONS: Record<string, string> = {
  apple: '<path d="M12 7c-3-2-8-1-8 5s4 9 6 9c1 0 1.4-.6 2-.6s1 .6 2 .6c2 0 6-3 6-9s-5-7-8-5z"/><path d="M12 7c0-2 1-4 3-4"/>',
  tomato: '<circle cx="12" cy="13" r="8"/><path d="M8 6l2 2 2-3 2 3 2-2"/>',
  ball: '<circle cx="12" cy="12" r="9"/><path d="M3.5 9c5 2 12 2 17 0M3.5 15c5-2 12-2 17 0"/>',
  egg: '<path d="M12 3c-4 0-7 6-7 11a7 7 0 0 0 14 0c0-5-3-11-7-11z"/>',
  banana: '<path d="M4 6c1 8 6 13 15 12 1 0 1-1 0-1.5C12 15 8 11 7 5c0-1-3-1-3 1z"/>',
  chilli: '<path d="M17 4c2 2 2 5 0 8-3 5-8 8-13 8 4-3 7-7 9-12"/><path d="M17 4c1-1 2-1 3 0"/>',
  carrot: '<path d="M14 9 4 20l2-6 2-3"/><path d="M14 9c2 2 3 4 1 6l-5 4"/><path d="M15 8l3-4M16 9l4-1M15 7l1-4"/>',
  cup: '<path d="M5 8h11v6a5 5 0 0 1-5 5h-1a5 5 0 0 1-5-5z"/><path d="M16 10h2a2 2 0 0 1 0 4h-2"/><path d="M4 21h14"/>',
  glass: '<path d="M6 4h12l-2 16H8z"/><path d="M7 9h10"/>',
  bowl: '<path d="M3 11h18a9 7 0 0 1-18 0z"/><path d="M9 20h6"/>',
  bucket: '<path d="M5 9h14l-2 11H7z"/><path d="M6 9c0-5 12-5 12 0"/>',
  plate: '<ellipse cx="12" cy="13" rx="10" ry="6"/><ellipse cx="12" cy="13" rx="5" ry="3"/>',
  spoon: '<ellipse cx="7" cy="7" rx="3.5" ry="4.5" transform="rotate(-45 7 7)"/><path d="M9.5 9.5 20 20"/>',
  key: '<circle cx="7" cy="12" r="4"/><path d="M11 12h10M17 12v3M20 12v2"/>',
  pencil: '<path d="M4 20l1-5L16 4l4 4L9 19z"/><path d="M14 6l4 4"/>',
  umbrella: '<path d="M2 12a10 9 0 0 1 20 0z"/><path d="M12 12v7a2 2 0 0 1-4 0"/>',
  bell: '<path d="M6 17V11a6 6 0 0 1 12 0v6l2 2H4z"/><path d="M10 21h4"/>',
  diya: '<path d="M3 14h18c-1 4-5 6-9 6s-8-2-9-6z"/><path d="M12 13c-2-2-1-5 0-8 1 3 2 6 0 8z"/>',
  kite: '<path d="M12 2l7 8-7 10-7-10z"/><path d="M12 2v18M5 10h14"/><path d="M12 20c-1 1 1 2 0 3"/>',
  book: '<path d="M4 5c3-1 6-1 8 1 2-2 5-2 8-1v14c-3-1-6-1-8 1-2-2-5-2-8-1z"/><path d="M12 6v14"/>',
  bag: '<path d="M5 8h14l-1 13H6z"/><path d="M9 8V6a3 3 0 0 1 6 0v2"/>',
  bottle: '<path d="M10 2h4v4l2 3v12H8V9l2-3z"/><path d="M8 13h8"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  shoe: '<path d="M3 17V9l4 2 3-2 5 5 5 1c1 0 1 3 0 3H3z"/>',
  fish: '<path d="M3 12c4-5 10-5 14 0-4 5-10 5-14 0z"/><path d="M17 12l4-4v8z"/><circle cx="7" cy="11" r=".8"/>',
  leaf: '<path d="M4 20C4 10 10 4 20 4c0 10-6 16-16 16z"/><path d="M4 20 14 10"/>',
  flower: '<circle cx="12" cy="12" r="2.5"/><circle cx="12" cy="6" r="3"/><circle cx="12" cy="18" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="12" r="3"/>',
  star: '<path d="M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1L3.2 9.5l6.1-.9z"/>',
};

/** Look-alike families: decoys at higher levels come from the same family. */
export const FAMILIES: string[][] = [
  ['apple', 'tomato', 'ball', 'egg', 'clock'],
  ['banana', 'chilli', 'carrot', 'leaf'],
  ['cup', 'glass', 'bowl', 'bucket', 'bottle'],
  ['plate', 'spoon', 'key', 'pencil'],
  ['umbrella', 'bell', 'diya', 'kite'],
  ['book', 'bag', 'shoe', 'fish'],
  ['flower', 'star'],
];

export const ITEM_IDS = Object.keys(ICONS);

export function familyOf(id: string): string[] {
  return FAMILIES.find((f) => f.includes(id)) ?? [];
}

export function iconSvg(id: string, size = 40): string {
  return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">${ICONS[id]}</svg>`;
}
