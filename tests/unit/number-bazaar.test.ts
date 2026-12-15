import { describe, expect, it } from 'vitest';
import {
  apply,
  effectiveLevel,
  generatePuzzle,
  generateRound,
  LEVELS,
  levelSpec,
  nextLevel,
  seededRandom,
  solve,
  stepsFor,
  TARGETS_PER_ROUND,
  type Puzzle,
} from '../../src/games/number-bazaar-engine';

/** Replay a solution on the starting cards and check every step is legal. */
function replay(p: Puzzle): boolean {
  const pool = [...p.cards];
  for (const s of p.solution) {
    const ia = pool.indexOf(s.a);
    if (ia < 0) return false;
    pool.splice(ia, 1);
    const ib = pool.indexOf(s.b);
    if (ib < 0) return false;
    pool.splice(ib, 1);
    const r = apply(s.a, s.op, s.b);
    if (!r.ok || r.value !== s.result) return false;
    pool.push(r.value);
  }
  return p.solution.at(-1)!.result === p.target;
}

describe('apply', () => {
  it('keeps every value a positive whole number', () => {
    expect(apply(8, '-', 3)).toEqual({ ok: true, value: 5 });
    expect(apply(3, '-', 3)).toEqual({ ok: false, reason: 'below-one' });
    expect(apply(3, '-', 8)).toEqual({ ok: false, reason: 'below-one' });
    expect(apply(12, '/', 4)).toEqual({ ok: true, value: 3 });
    expect(apply(12, '/', 5)).toEqual({ ok: false, reason: 'not-whole' });
    expect(apply(6, '*', 7)).toEqual({ ok: true, value: 42 });
  });
});

describe('solve', () => {
  it('finds a shortest solution', () => {
    const steps = solve([2, 3, 4], 10, 3)!;
    expect(steps).toHaveLength(2);
    expect(steps.at(-1)!.result).toBe(10);
  });
  it('respects the allowed operations', () => {
    expect(solve([2, 3], 6, 2, ['+', '-'])).toBeNull();
    expect(solve([2, 3], 6, 2, ['*'])).not.toBeNull();
  });
  it('returns null when the target cannot be made', () => {
    expect(solve([1, 1], 50, 3)).toBeNull();
  });
});

describe('generatePuzzle', () => {
  for (const spec of LEVELS) {
    it(`level ${spec.level}: 200 puzzles are all fair`, () => {
      const rng = seededRandom(spec.level * 1000 + 7);
      for (let n = 0; n < 200; n++) {
        const steps = n % 2 ? spec.maxSteps : spec.minSteps;
        const p = generatePuzzle(spec, steps, rng);
        expect(p.cards).toHaveLength(spec.cards);
        expect(p.cards).not.toContain(p.target);
        expect(p.target).toBeGreaterThanOrEqual(2);
        expect(p.target).toBeLessThanOrEqual(spec.maxTarget);
        expect(p.solution).toHaveLength(steps);
        expect(p.solution.every((s) => spec.ops.includes(s.op))).toBe(true);
        expect(replay(p)).toBe(true);
        // No shortcut: it really needs the intended number of steps.
        if (steps > 1) expect(solve(p.cards, p.target, steps - 1, spec.ops)).toBeNull();
      }
    });
  }

  it('is reproducible with the same seed', () => {
    const a = generateRound(3, seededRandom(42));
    const b = generateRound(3, seededRandom(42));
    expect(a).toEqual(b);
  });

  it('builds a full round quickly even at the top level', () => {
    const started = performance.now();
    for (let i = 0; i < 10; i++) generateRound(5, seededRandom(i));
    expect((performance.now() - started) / 10).toBeLessThan(250);
  });
});

describe('difficulty', () => {
  it('ramps within a round: easy first targets, harder last target', () => {
    const spec = levelSpec(3);
    const plan = Array.from({ length: TARGETS_PER_ROUND }, (_, i) => stepsFor(spec, i));
    expect(plan).toEqual([2, 2, 3, 3, 3]);
    expect(Array.from({ length: 5 }, (_, i) => stepsFor(levelSpec(1), i))).toEqual([1, 1, 2, 2, 2]);
  });

  it('each level changes one or two understandable things', () => {
    for (let i = 1; i < LEVELS.length; i++) {
      const a = LEVELS[i - 1];
      const b = LEVELS[i];
      const changes = [
        b.cards !== a.cards,
        b.ops.length !== a.ops.length,
        b.maxTarget !== a.maxTarget,
        b.minSteps !== a.minSteps || b.maxSteps !== a.maxSteps,
        b.big.join() !== a.big.join(),
      ].filter(Boolean).length;
      expect(b.cards).toBeGreaterThanOrEqual(a.cards);
      expect(b.ops.length).toBeGreaterThanOrEqual(a.ops.length);
      expect(changes).toBeGreaterThan(0);
    }
  });

  it('steps up after a strong round, down after a hard one, else stays', () => {
    expect(nextLevel(2, { solved: 5, shown: 0, hints: 1 })).toBe(3);
    expect(nextLevel(2, { solved: 4, shown: 1, hints: 0 })).toBe(2);
    expect(nextLevel(2, { solved: 5, shown: 0, hints: 3 })).toBe(2);
    expect(nextLevel(2, { solved: 2, shown: 3, hints: 0 })).toBe(1);
    expect(nextLevel(1, { solved: 0, shown: 5, hints: 0 })).toBe(1);
    expect(nextLevel(5, { solved: 5, shown: 0, hints: 0 })).toBe(5);
  });

  it('Relaxed pace plays one level gentler', () => {
    expect(effectiveLevel(3, 'relaxed')).toBe(2);
    expect(effectiveLevel(1, 'relaxed')).toBe(1);
    expect(effectiveLevel(3, 'brisk')).toBe(3);
  });
});
