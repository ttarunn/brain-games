// Pattern Pop puzzle engine (catalog #9). Pure functions, no DOM.
//
// A tile has four features: shape, count, turn (only triangles turn) and
// fill. Colour is never a feature: fills are outline, solid, striped and
// dotted, all drawn in ink.
//
// Row puzzles: 5 tiles, one missing. Each varying feature follows a cycle
// (period 2 or 3) or a step (+1 count, a quarter turn); the others stay
// the same. Grid puzzles: 3×3, one feature changes across the columns and
// another down the rows; the missing cell is anywhere.
//
// Checker: every puzzle is solved against all the simple rules a player
// might see in the visible tiles (cycles of 1–3, steps of ±1). If two rules
// that fit the visible tiles predict different missing tiles, the puzzle is
// rejected, so there is always exactly one defensible answer.

export const SHAPES = ['circle', 'square', 'triangle', 'diamond', 'hexagon'] as const;
export const FILLS = ['outline', 'solid', 'striped', 'dotted'] as const;
export const TURNS = [0, 90, 180, 270] as const;
export type Shape = (typeof SHAPES)[number];
export type Fill = (typeof FILLS)[number];
export type Feature = 'shape' | 'count' | 'turn' | 'fill';

export interface Tile {
  shape: Shape;
  count: number; // 1–4
  turn: number; // degrees, 0/90/180/270; only meaningful for triangles
  fill: Fill;
}

export type Rule = { feature: Feature; kind: 'cycle'; values: (string | number)[] } | { feature: Feature; kind: 'step'; start: number; by: number };

export interface Puzzle {
  layout: 'row' | 'grid';
  /** Row: 5 tiles; grid: 9 tiles in reading order. */
  tiles: Tile[];
  missing: number;
  answer: Tile;
  options: Tile[];
  /** Index of the answer in options. */
  correct: number;
  /** What changes, for the "show why" explanation. */
  rules: { feature: Feature; kind: 'cycle' | 'step'; axis?: 'across' | 'down' }[];
}

export const LEVELS = [
  { layout: 'row', features: 1, kinds: ['cycle'], options: 3 },
  { layout: 'row', features: 1, kinds: ['cycle', 'step'], options: 3 },
  { layout: 'row', features: 2, kinds: ['cycle', 'step'], options: 4 },
  { layout: 'grid', features: 2, kinds: ['cycle'], options: 4 },
  { layout: 'grid', features: 3, kinds: ['cycle'], options: 4 },
] as const;

const sameTile = (a: Tile, b: Tile) => a.shape === b.shape && a.count === b.count && a.fill === b.fill && (a.shape !== 'triangle' || a.turn === b.turn);
const key = (t: Tile) => `${t.shape}|${t.count}|${t.shape === 'triangle' ? t.turn : 0}|${t.fill}`;

function pickN<T>(items: readonly T[], n: number, rng: () => number): T[] {
  const pool = [...items];
  const out: T[] = [];
  while (out.length < n && pool.length) out.push(pool.splice(Math.floor(rng() * pool.length), 1)[0]);
  return out;
}

const domain: Record<Feature, (string | number)[]> = {
  shape: [...SHAPES],
  count: [1, 2, 3, 4],
  turn: [...TURNS],
  fill: [...FILLS],
};

/** Value of a feature at position i under a rule. */
function valueAt(rule: Rule, i: number): string | number {
  if (rule.kind === 'cycle') return rule.values[i % rule.values.length];
  if (rule.feature === 'turn') return (((rule.start + rule.by * i) % 360) + 360) % 360;
  return rule.start + rule.by * i;
}

/** All simple rules over a sequence of values (with one unknown) that fit the visible values. */
function fittingPredictions(seq: (string | number | null)[], feature: Feature): Set<string> {
  const predictions = new Set<string>();
  const gap = seq.indexOf(null);
  for (let p = 1; p <= 3; p++) {
    // Cycle of period p: every visible value equals the value p steps away.
    const vals: (string | number | null)[] = Array(p).fill(null);
    let ok = true;
    seq.forEach((v, i) => {
      if (v === null) return;
      const slot = vals[i % p];
      if (slot === null) vals[i % p] = v;
      else if (slot !== v) ok = false;
    });
    if (ok && vals[gap % p] !== null) predictions.add(String(vals[gap % p]));
  }
  if (feature === 'count' || feature === 'turn') {
    const unit = feature === 'turn' ? 90 : 1;
    for (const by of [-unit, unit]) {
      const first = seq.findIndex((v) => v !== null);
      const start = Number(seq[first]) - by * first;
      const fits = seq.every((v, i) => v === null || valueAt({ feature, kind: 'step', start, by }, i) === Number(v));
      const value = valueAt({ feature, kind: 'step', start, by }, gap);
      if (fits && (feature === 'turn' || (Number(value) >= 1 && Number(value) <= 4))) predictions.add(String(value));
    }
  }
  return predictions;
}

function makeRule(feature: Feature, kind: 'cycle' | 'step', rng: () => number, length: number): Rule {
  if (kind === 'step') {
    if (feature === 'turn') return { feature, kind, start: TURNS[Math.floor(rng() * 4)], by: rng() < 0.5 ? 90 : -90 };
    // Count steps must stay within 1–4 over the whole row.
    const up = rng() < 0.6;
    return up ? { feature, kind, start: 1, by: 1 } : { feature, kind, start: 4, by: -1 };
  }
  const period = length >= 5 && rng() < 0.45 ? 3 : 2;
  return { feature, kind, values: pickN(domain[feature], period, rng) };
}

function baseTile(rng: () => number, fixedTriangle: boolean): Tile {
  return {
    shape: fixedTriangle ? 'triangle' : SHAPES[Math.floor(rng() * SHAPES.length)],
    count: 1 + Math.floor(rng() * 2),
    turn: 0,
    fill: FILLS[Math.floor(rng() * FILLS.length)],
  };
}

function apply(tile: Tile, feature: Feature, value: string | number): Tile {
  const t = { ...tile };
  if (feature === 'shape') t.shape = value as Shape;
  if (feature === 'count') t.count = Number(value);
  if (feature === 'turn') t.turn = Number(value);
  if (feature === 'fill') t.fill = value as Fill;
  return t;
}

/** Distractors: the answer with one feature changed to a value seen in the puzzle (most plausible first). */
function makeOptions(answer: Tile, tiles: Tile[], varying: Feature[], n: number, rng: () => number): Tile[] {
  const out: Tile[] = [answer];
  const tried = new Set([key(answer)]);
  const features: Feature[] = [...varying, ...(['shape', 'count', 'fill', 'turn'] as Feature[]).filter((f) => !varying.includes(f))];
  for (const f of features) {
    if (f === 'turn' && answer.shape !== 'triangle') continue;
    const seen = [...new Set(tiles.map((t) => (f === 'shape' ? t.shape : f === 'count' ? t.count : f === 'turn' ? t.turn : t.fill)))];
    for (const v of [...pickN(seen, seen.length, rng), ...pickN(domain[f], domain[f].length, rng)]) {
      const cand = apply(answer, f, v);
      if (out.length >= n) break;
      if (!tried.has(key(cand))) { tried.add(key(cand)); out.push(cand); }
      if (out.length > varying.length && features.indexOf(f) < varying.length) break; // one per varying feature first
    }
    if (out.length >= n) break;
  }
  return pickN(out, out.length, rng);
}

/** Generate a puzzle for a level (1–5) that passes the single-answer check. */
export function makePuzzle(level: number, rng: () => number = Math.random): Puzzle {
  const spec = LEVELS[Math.min(LEVELS.length, Math.max(1, level)) - 1];
  for (let attempt = 0; attempt < 200; attempt++) {
    const p = spec.layout === 'row' ? makeRow(spec, rng) : makeGrid(spec, rng);
    if (p && check(p)) return p;
  }
  throw new Error('Could not generate a single-answer puzzle');
}

type Spec = (typeof LEVELS)[number];

function makeRow(spec: Spec, rng: () => number): Puzzle | null {
  const useTurn = spec.kinds.includes('step' as never) && rng() < 0.35;
  const candidates: Feature[] = useTurn ? ['turn', 'fill', 'count'] : ['shape', 'fill', 'count'];
  const features = pickN(candidates, spec.features, rng);
  const tile0 = baseTile(rng, useTurn);
  const rules: Rule[] = features.map((f) => {
    const canStep = f === 'count' || f === 'turn';
    const kind = canStep && spec.kinds.includes('step' as never) && (f === 'turn' || rng() < 0.6) ? 'step' : 'cycle';
    return makeRule(f, kind, rng, 5);
  });
  if (rules.some((r) => r.kind === 'cycle' && r.feature === 'turn')) return null;
  const tiles = Array.from({ length: 5 }, (_, i) => rules.reduce((t, r) => apply(t, r.feature, valueAt(r, i)), tile0));
  const missing = rules.some((r) => r.kind === 'cycle' && r.values.length === 3) ? 4 : rng() < 0.6 ? 4 : 2 + Math.floor(rng() * 2);
  const answer = tiles[missing];
  const options = makeOptions(answer, tiles, features, spec.options, rng);
  return { layout: 'row', tiles, missing, answer, options, correct: options.findIndex((o) => sameTile(o, answer)), rules: rules.map((r) => ({ feature: r.feature, kind: r.kind })) };
}

function makeGrid(spec: Spec, rng: () => number): Puzzle | null {
  const [across, down, extra] = pickN(['shape', 'fill', 'count'] as Feature[], 3, rng);
  const tile0 = baseTile(rng, false);
  const acrossVals = pickN(domain[across], 3, rng);
  const downVals = pickN(domain[down], 3, rng);
  // Level 5: a third feature also changes across the columns, alongside the first.
  const extraVals = spec.features === 3 ? pickN(domain[extra], 3, rng) : null;
  const tiles: Tile[] = [];
  for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) {
    let t = apply(apply(tile0, across, acrossVals[c]), down, downVals[r]);
    if (extraVals) t = apply(t, extra, extraVals[c]);
    tiles.push(t);
  }
  const missing = Math.floor(rng() * 9);
  const answer = tiles[missing];
  const varying = extraVals ? [across, down, extra] : [across, down];
  const options = makeOptions(answer, tiles, varying, spec.options, rng);
  const rules: Puzzle['rules'] = [{ feature: across, kind: 'cycle', axis: 'across' }, { feature: down, kind: 'cycle', axis: 'down' }];
  if (extraVals) rules.push({ feature: extra, kind: 'cycle', axis: 'across' });
  return { layout: 'grid', tiles, missing, answer, options, correct: options.findIndex((o) => sameTile(o, answer)), rules };
}

const featureValue = (t: Tile, f: Feature): string | number => (f === 'shape' ? t.shape : f === 'count' ? t.count : f === 'turn' ? (t.shape === 'triangle' ? t.turn : 0) : t.fill);

/** True when every simple reading of the visible tiles gives the same, single answer among the options. */
export function check(p: Puzzle): boolean {
  if (p.correct < 0) return false;
  if (new Set(p.options.map(key)).size !== p.options.length) return false;
  const features: Feature[] = ['shape', 'count', 'turn', 'fill'];
  const predicted: Record<string, Set<string>> = {};
  for (const f of features) {
    if (p.layout === 'row') {
      predicted[f] = fittingPredictions(p.tiles.map((t, i) => (i === p.missing ? null : featureValue(t, f))), f);
    } else {
      // In a grid the value must fit its row and its column readings.
      const r = Math.floor(p.missing / 3), c = p.missing % 3;
      const row = [0, 1, 2].map((k) => (k === c ? null : featureValue(p.tiles[r * 3 + k], f)));
      const col = [0, 1, 2].map((k) => (k === r ? null : featureValue(p.tiles[k * 3 + c], f)));
      const fromRow = fittingPredictions(row, f);
      const fromCol = fittingPredictions(col, f);
      // A feature constant along the row or column pins the value; otherwise use the other axis.
      const rowConst = new Set(row.filter((v) => v !== null)).size === 1;
      const colConst = new Set(col.filter((v) => v !== null)).size === 1;
      predicted[f] = rowConst && colConst ? new Set([...fromRow].filter((v) => fromCol.has(v))) : rowConst ? new Set([String(row.find((v) => v !== null))]) : colConst ? new Set([String(col.find((v) => v !== null))]) : new Set(['?']);
    }
    if (predicted[f].size !== 1) return false;
  }
  // The single predicted tile must be the answer, and only the answer among the options.
  const matches = p.options.filter((o) => features.every((f) => predicted[f].has(String(featureValue(o, f)))));
  return matches.length === 1 && sameTile(matches[0], p.answer);
}

/** Plain description of a tile for screen readers ("two triangles, pointing up, striped"). */
export function describe(t: Tile, words: { shape: (s: Shape, n: number) => string; count: (n: number) => string; turn: (deg: number) => string; fill: (f: Fill) => string; join: (parts: string[]) => string }): string {
  const parts = [`${words.count(t.count)} ${words.shape(t.shape, t.count)}`];
  if (t.shape === 'triangle') parts.push(words.turn(t.turn));
  parts.push(words.fill(t.fill));
  return words.join(parts);
}
