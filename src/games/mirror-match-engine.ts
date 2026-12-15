// Mirror Match shape engine (catalog #16). Pure functions, no DOM.
// Shapes are polyominoes: squares joined edge to edge, generated in code.
// Every target is "chiral": its mirror image can't be turned to match it,
// so a flipped decoy is always truly wrong and the answer is unique.

export type Cell = [number, number];
export type Shape = Cell[];

export const LEVELS = [
  { cells: 4, options: 3, flipped: 1, different: 1 },
  { cells: 5, options: 4, flipped: 2, different: 1 },
  { cells: 6, options: 4, flipped: 3, different: 0 },
  { cells: 7, options: 4, flipped: 3, different: 0 },
  { cells: 8, options: 4, flipped: 3, different: 0 },
] as const;

export function normalize(s: Shape): Shape {
  const minX = Math.min(...s.map((c) => c[0]));
  const minY = Math.min(...s.map((c) => c[1]));
  return s.map(([x, y]) => [x - minX, y - minY] as Cell).sort((a, b) => a[1] - b[1] || a[0] - b[0]);
}
const str = (s: Shape) => normalize(s).map((c) => c.join(',')).join(';');

/** Quarter turns clockwise (screen coordinates, y down). */
export function rotate(s: Shape, quarters: number): Shape {
  let out = s;
  for (let q = 0; q < ((quarters % 4) + 4) % 4; q++) out = out.map(([x, y]) => [-y, x] as Cell);
  return normalize(out);
}
export const mirror = (s: Shape): Shape => normalize(s.map(([x, y]) => [-x, y] as Cell));

/** Same shape after some turn (no flipping)? */
export const sameUpToTurn = (a: Shape, b: Shape) => [0, 1, 2, 3].some((q) => str(rotate(a, q)) === str(b));
export const isChiral = (s: Shape) => !sameUpToTurn(s, mirror(s));

/** Random connected shape of n squares. */
export function grow(n: number, rng: () => number): Shape {
  const cells: Cell[] = [[0, 0]];
  const has = (x: number, y: number) => cells.some((c) => c[0] === x && c[1] === y);
  while (cells.length < n) {
    const [x, y] = cells[Math.floor(rng() * cells.length)];
    const [dx, dy] = [[1, 0], [-1, 0], [0, 1], [0, -1]][Math.floor(rng() * 4)];
    if (!has(x + dx, y + dy)) cells.push([x + dx, y + dy]);
  }
  return normalize(cells);
}

export type OptionKind = 'match' | 'flipped' | 'different';
export interface Item {
  target: Shape;
  options: { shape: Shape; kind: OptionKind; turn: number }[];
  correct: number;
}

function shuffle<T>(items: T[], rng: () => number): T[] {
  const a = [...items];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/** A target and options: one turned copy, flipped copies, maybe a different shape. */
export function makeItem(level: number, rng: () => number = Math.random): Item {
  const spec = LEVELS[Math.min(LEVELS.length, Math.max(1, level)) - 1];
  let target = grow(spec.cells, rng);
  // Wide shapes are easier to read on a phone: at most 4 squares across or down.
  for (let i = 0; i < 400 && (!isChiral(target) || Math.max(...target.flat()) > 3); i++) target = grow(spec.cells, rng);
  const turn = 1 + Math.floor(rng() * 3);
  const options: Item['options'] = [{ shape: rotate(target, turn), kind: 'match', turn }];
  const seen = new Set([str(options[0].shape)]);
  const turns = shuffle([0, 1, 2, 3], rng);
  for (const q of turns) {
    if (options.filter((o) => o.kind === 'flipped').length >= spec.flipped) break;
    const s = rotate(mirror(target), q);
    if (!seen.has(str(s))) { seen.add(str(s)); options.push({ shape: s, kind: 'flipped', turn: q }); }
  }
  // Shapes that look the same after a half turn have only two distinct
  // flipped views; top up with different shapes to keep the option count.
  for (let i = 0; options.length < spec.options && i < 400; i++) {
    const other = grow(spec.cells, rng);
    if (!sameUpToTurn(other, target) && !sameUpToTurn(other, mirror(target)) && Math.max(...other.flat()) <= 3) {
      const s = rotate(other, Math.floor(rng() * 4));
      if (!seen.has(str(s))) { seen.add(str(s)); options.push({ shape: s, kind: 'different', turn: 0 }); }
    }
  }
  const mixed = shuffle(options, rng);
  return { target, options: mixed, correct: mixed.findIndex((o) => o.kind === 'match') };
}

/** Exactly one option matches the target by turning alone. */
export function checkItem(item: Item): boolean {
  return item.options.filter((o) => sameUpToTurn(o.shape, item.target)).length === 1 && item.options[item.correct].kind === 'match';
}
