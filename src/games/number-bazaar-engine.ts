// Number Bazaar puzzle engine. Pure and DOM-free, so it is unit-tested directly.
//
// A puzzle is a set of number cards and a target. The player picks a card, an
// operation and a second card; the two merge into one new card. A target is
// made when a newly made card equals it. Rules keep every value a positive
// whole number: no zero, no negatives, division only when exact.
//
// Every target is built by actually combining the cards, so it can always be
// reached, and the generator rejects targets that can be made in fewer steps
// than intended, so difficulty is honest.

export type Op = '+' | '-' | '*' | '/';
export const ALL_OPS: Op[] = ['+', '-', '*', '/'];

export interface Step {
  a: number;
  op: Op;
  b: number;
  result: number;
}

export type ApplyResult = { ok: true; value: number } | { ok: false; reason: 'below-one' | 'not-whole' };

/** Combine a (first card) and b (second card) in that order. */
export function apply(a: number, op: Op, b: number): ApplyResult {
  switch (op) {
    case '+':
      return { ok: true, value: a + b };
    case '*':
      return { ok: true, value: a * b };
    case '-':
      return a - b >= 1 ? { ok: true, value: a - b } : { ok: false, reason: 'below-one' };
    case '/':
      return a % b === 0 ? { ok: true, value: a / b } : { ok: false, reason: 'not-whole' };
  }
}

export interface LevelSpec {
  level: number;
  cards: number;
  ops: Op[];
  /** Small cards are drawn from 1..maxSmall. */
  maxSmall: number;
  /** Optional big cards; one is added from this list. */
  big: number[];
  minSteps: number;
  maxSteps: number;
  maxTarget: number;
}

/**
 * Five levels. Each step up changes one or two understandable things:
 * more cards, one more operation, bigger numbers, or one more step needed.
 */
export const LEVELS: LevelSpec[] = [
  { level: 1, cards: 3, ops: ['+', '-'], maxSmall: 9, big: [], minSteps: 1, maxSteps: 2, maxTarget: 20 },
  { level: 2, cards: 4, ops: ['+', '-', '*'], maxSmall: 9, big: [], minSteps: 1, maxSteps: 2, maxTarget: 40 },
  { level: 3, cards: 4, ops: ALL_OPS, maxSmall: 10, big: [], minSteps: 2, maxSteps: 3, maxTarget: 60 },
  { level: 4, cards: 5, ops: ALL_OPS, maxSmall: 10, big: [10, 25], minSteps: 2, maxSteps: 3, maxTarget: 100 },
  { level: 5, cards: 6, ops: ALL_OPS, maxSmall: 10, big: [25, 50], minSteps: 3, maxSteps: 3, maxTarget: 200 },
];

export const MIN_LEVEL = 1;
export const MAX_LEVEL = LEVELS.length;
export const TARGETS_PER_ROUND = 5;

export function levelSpec(level: number): LevelSpec {
  return LEVELS[Math.min(MAX_LEVEL, Math.max(MIN_LEVEL, Math.round(level))) - 1];
}

/** Steps wanted for target i (0-based) of a round: easy start, harder finish. */
export function stepsFor(spec: LevelSpec, index: number): number {
  if (index < 2) return spec.minSteps;
  if (index < 4) return Math.round((spec.minSteps + spec.maxSteps) / 2);
  return spec.maxSteps;
}

/** Small seeded random generator (mulberry32), so puzzles can be reproduced in tests. */
export function seededRandom(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const pick = <T>(rng: () => number, list: readonly T[]): T => list[Math.floor(rng() * list.length)];

/** Ordered pairs worth trying: + and × are symmetric, − and ÷ are not. */
function* moves(values: number[], ops: readonly Op[]): Generator<[number, number, Op, number]> {
  for (let i = 0; i < values.length; i++) {
    for (let j = 0; j < values.length; j++) {
      if (i === j) continue;
      for (const op of ops) {
        if ((op === '+' || op === '*') && j < i) continue;
        const r = apply(values[i], op, values[j]);
        if (r.ok) yield [i, j, op, r.value];
      }
    }
  }
}

/**
 * Find a shortest way to make target from values within maxDepth steps.
 * Depth 3 with 6 cards is about 200,000 states: fine on a modest phone.
 */
export function solve(values: number[], target: number, maxDepth: number, ops: readonly Op[] = ALL_OPS): Step[] | null {
  for (let depth = 1; depth <= maxDepth; depth++) {
    const found = search(values, target, depth, ops);
    if (found) return found;
  }
  return null;
}

function search(values: number[], target: number, depth: number, ops: readonly Op[]): Step[] | null {
  for (const [i, j, op, value] of moves(values, ops)) {
    const step: Step = { a: values[i], op, b: values[j], result: value };
    if (value === target) return [step];
    if (depth > 1) {
      const rest = values.filter((_, k) => k !== i && k !== j);
      rest.push(value);
      const tail = search(rest, target, depth - 1, ops);
      if (tail) return [step, ...tail];
    }
  }
  return null;
}

export interface Puzzle {
  cards: number[];
  target: number;
  /** One way to make the target (used for "Show a way"). */
  solution: Step[];
  steps: number;
}

function drawCards(spec: LevelSpec, rng: () => number): number[] {
  const cards: number[] = [];
  const smallCount = spec.cards - (spec.big.length ? 1 : 0);
  while (cards.length < smallCount) {
    const n = 1 + Math.floor(rng() * spec.maxSmall);
    // At most two of the same small number, and avoid too many 1s.
    if (cards.filter((c) => c === n).length >= (n === 1 ? 1 : 2)) continue;
    cards.push(n);
  }
  if (spec.big.length) cards.push(pick(rng, spec.big));
  return cards;
}

/**
 * Build a puzzle that needs exactly `steps` steps (no shorter way exists).
 * Avoids dull moves such as ×1 and ÷1, and targets already on a card.
 */
export function generatePuzzle(spec: LevelSpec, steps: number, rng: () => number): Puzzle {
  for (let attempt = 0; attempt < 400; attempt++) {
    const cards = drawCards(spec, rng);
    const pool = [...cards];
    const solution: Step[] = [];
    let failed = false;
    for (let s = 0; s < steps; s++) {
      const options = [...moves(pool, spec.ops)].filter(([i, j, op, value]) => {
        if ((op === '*' || op === '/') && (pool[i] === 1 || pool[j] === 1)) return false;
        if (value > spec.maxTarget * 4) return false;
        // The final step must land inside the target range.
        if (s === steps - 1 && (value > spec.maxTarget || value < 2)) return false;
        return true;
      });
      if (!options.length) {
        failed = true;
        break;
      }
      const [i, j, op, value] = pick(rng, options);
      solution.push({ a: pool[i], op, b: pool[j], result: value });
      const rest = pool.filter((_, k) => k !== i && k !== j);
      rest.push(value);
      pool.splice(0, pool.length, ...rest);
    }
    if (failed) continue;
    const target = solution[solution.length - 1].result;
    if (cards.includes(target)) continue;
    if (steps > 1 && solve(cards, target, steps - 1, spec.ops)) continue;
    return { cards, target, solution, steps };
  }
  // Extremely unlikely; fall back to a simple one-step puzzle.
  const cards = drawCards({ ...spec, big: [] }, rng);
  const target = cards[0] + cards[1];
  return { cards, target, solution: [{ a: cards[0], op: '+', b: cards[1], result: target }], steps: 1 };
}

/** One round: TARGETS_PER_ROUND puzzles that ramp from easy to harder. */
export function generateRound(level: number, rng: () => number): Puzzle[] {
  const spec = levelSpec(level);
  return Array.from({ length: TARGETS_PER_ROUND }, (_, i) => generatePuzzle(spec, stepsFor(spec, i), rng));
}

export interface RoundStats {
  solved: number;
  /** Targets the player gave up on, or ran out of time on. */
  shown: number;
  hints: number;
}

/**
 * Next round's level. Step up after a strong round, step down after a hard
 * one, otherwise stay. Changes are one level at a time and explained.
 */
export function nextLevel(level: number, stats: RoundStats): number {
  if (stats.solved >= 4 && stats.shown === 0 && stats.hints <= 1) return Math.min(MAX_LEVEL, level + 1);
  if (stats.solved <= 2) return Math.max(MIN_LEVEL, level - 1);
  return level;
}

/** Relaxed pace plays one level gentler; the saved level is unchanged. */
export function effectiveLevel(level: number, pace: string): number {
  return pace === 'relaxed' ? Math.max(MIN_LEVEL, level - 1) : level;
}
