import { describe, expect, it } from 'vitest';
import { check, makePuzzle, LEVELS as PP_LEVELS } from '../../src/games/pattern-pop-engine';
import { checkItem, isChiral, makeItem, mirror, rotate, sameUpToTurn, LEVELS as MM_LEVELS } from '../../src/games/mirror-match-engine';

const seeded = (seed: number) => () => (seed = (seed * 16807) % 2147483647) / 2147483647;

describe('Pattern Pop engine', () => {
  for (let level = 1; level <= PP_LEVELS.length; level++) {
    it(`level ${level}: 300 puzzles, each with exactly one defensible answer among the options`, () => {
      const rng = seeded(level * 101);
      for (let i = 0; i < 300; i++) {
        const p = makePuzzle(level, rng);
        expect(check(p)).toBe(true);
        expect(p.options).toHaveLength(PP_LEVELS[level - 1].options);
        expect(p.tiles).toHaveLength(PP_LEVELS[level - 1].layout === 'grid' ? 9 : 5);
        // Colour is never used: only shape, count, turn and fill vary.
        for (const t of p.options) expect(Object.keys(t).sort()).toEqual(['count', 'fill', 'shape', 'turn']);
      }
    });
  }
  it('rejects a puzzle whose visible tiles allow two readings', () => {
    const p = makePuzzle(1, seeded(3));
    // Hide the information: make the visible tiles all the same shape and count,
    // then claim a different answer. The checker must say no.
    const flat = { ...p, tiles: p.tiles.map(() => p.tiles[0]), answer: p.options.find((o) => o !== p.answer)! };
    expect(check(flat)).toBe(false);
  });
});

describe('Mirror Match engine', () => {
  it('turning and flipping behave', () => {
    const L = [[0, 0], [0, 1], [0, 2], [1, 2]] as [number, number][];
    expect(sameUpToTurn(L, rotate(L, 1))).toBe(true);
    expect(sameUpToTurn(L, mirror(L))).toBe(false);
    expect(isChiral(L)).toBe(true);
    expect(isChiral([[0, 0], [1, 0], [0, 1], [1, 1]])).toBe(false);
  });
  for (let level = 1; level <= MM_LEVELS.length; level++) {
    it(`level ${level}: one turned match, flipped decoys never match, right option count`, () => {
      const rng = seeded(level * 77);
      for (let i = 0; i < 200; i++) {
        const item = makeItem(level, rng);
        expect(checkItem(item)).toBe(true);
        expect(item.options).toHaveLength(MM_LEVELS[level - 1].options);
        expect(item.target).toHaveLength(MM_LEVELS[level - 1].cells);
        expect(isChiral(item.target)).toBe(true);
        for (const o of item.options.filter((x) => x.kind === 'flipped')) expect(sameUpToTurn(o.shape, item.target)).toBe(false);
      }
    });
  }
});
