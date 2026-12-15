import { describe, expect, it } from 'vitest';
import { seededRandom } from '../../src/games/number-bazaar-engine';
import { makeList } from '../../src/games/memory-market';
import { extend, gapMatches, type Step } from '../../src/games/echo-steps';
import { makeRoute } from '../../src/games/hidden-route';
import { changeOrder, randomOrder, sameOrder } from '../../src/games/chai-counter';
import { FILLS, makeItem, makeRule, matches, SHAPES } from '../../src/games/focus-filter';
import { familyOf, ICONS, ITEM_IDS } from '../../src/games/icons';
import { stepLevel, playLevel } from '../../src/games/kit';

describe('shared kit', () => {
  it('steps level up at 80%, down at 40%, one at a time', () => {
    expect(stepLevel(2, 0.8, 5)).toBe(3);
    expect(stepLevel(2, 0.6, 5)).toBe(2);
    expect(stepLevel(2, 0.4, 5)).toBe(1);
    expect(stepLevel(5, 1, 5)).toBe(5);
    expect(stepLevel(1, 0, 5)).toBe(1);
    expect(playLevel(3, 'relaxed')).toBe(2);
  });
});

describe('Memory Market', () => {
  it('every icon belongs to a look-alike family', () => {
    for (const id of ITEM_IDS) expect(familyOf(id).length, id).toBeGreaterThan(0);
    expect(Object.keys(ICONS).length).toBeGreaterThanOrEqual(24);
  });
  for (let level = 1; level <= 5; level++) {
    it(`level ${level}: lists are unique and all in the stall`, () => {
      const rng = seededRandom(level);
      for (let n = 0; n < 100; n++) {
        const { list, stall } = makeList(level, rng);
        expect(new Set(list).size).toBe(list.length);
        expect(new Set(stall).size).toBe(stall.length);
        for (const id of list) expect(stall).toContain(id);
      }
    });
  }
  it('higher levels use look-alike decoys', () => {
    const rng = seededRandom(9);
    let similar = 0;
    for (let n = 0; n < 50; n++) {
      const { list, stall } = makeList(4, rng);
      const decoys = stall.filter((id) => !list.includes(id));
      similar += decoys.filter((d) => list.some((l) => familyOf(l).includes(d))).length / decoys.length;
    }
    expect(similar / 50).toBeGreaterThan(0.3);
  });
});

describe('Echo Steps', () => {
  it('never shows the same pad three times in a row', () => {
    const rng = seededRandom(3);
    let seq: Step[] = [];
    for (let i = 0; i < 500; i++) seq = extend(seq, 4, false, rng);
    for (let i = 2; i < seq.length; i++) {
      expect(seq[i].pad === seq[i - 1].pad && seq[i].pad === seq[i - 2].pad).toBe(false);
    }
    expect(seq.every((s) => s.pad >= 0 && s.pad < 4 && !s.long)).toBe(true);
  });
  it('judges rhythm generously around 1.5 beats', () => {
    expect(gapMatches(600, 600, false)).toBe(true);
    expect(gapMatches(850, 600, false)).toBe(true);
    expect(gapMatches(1000, 600, false)).toBe(false);
    expect(gapMatches(1000, 600, true)).toBe(true);
    expect(gapMatches(1400, 600, true)).toBe(true);
    expect(gapMatches(700, 600, true)).toBe(false);
  });
});

describe('Hidden Route', () => {
  const specs = [[4, 4, 1], [5, 5, 1], [5, 7, 2], [6, 9, 3], [6, 12, 4]] as const;
  for (const [size, length, minTurns] of specs) {
    it(`${size}×${size}, ${length} cells: connected, inside the grid, no repeats`, () => {
      const rng = seededRandom(size * 100 + length);
      for (let n = 0; n < 200; n++) {
        const route = makeRoute(size, length, minTurns, rng);
        expect(route).toHaveLength(length);
        expect(new Set(route.map(([r, c]) => `${r},${c}`)).size).toBe(length);
        for (const [r, c] of route) {
          expect(r >= 0 && r < size && c >= 0 && c < size).toBe(true);
        }
        for (let i = 1; i < route.length; i++) {
          const d = Math.abs(route[i][0] - route[i - 1][0]) + Math.abs(route[i][1] - route[i - 1][1]);
          expect(d).toBe(1);
        }
      }
    });
  }
});

describe('Chai Counter', () => {
  it('a change always alters exactly one thing', () => {
    const rng = seededRandom(5);
    for (let n = 0; n < 300; n++) {
      const sizes = n % 2 === 0;
      const order = randomOrder(sizes, rng);
      const { order: next, attr } = changeOrder(order, sizes, rng);
      expect(sameOrder(order, next)).toBe(false);
      const diffs = (['sugar', 'milk', 'size'] as const).filter((k) => order[k] !== next[k]);
      expect(diffs).toEqual([attr]);
      if (!sizes) expect(next.size).toBe('small');
    }
  });
});

describe('Focus Filter', () => {
  it('rules never use colour, and fill rules never use "solid"', () => {
    const rng = seededRandom(8);
    for (let n = 0; n < 100; n++) {
      for (const kind of ['shape', 'fill', 'both']) {
        const rule = makeRule(kind, rng);
        expect(Object.keys(rule).every((k) => k === 'shape' || k === 'fill')).toBe(true);
        if (rule.fill) expect(rule.fill).not.toBe('solid');
      }
    }
  });
  it('items match at about the intended rate and near misses share one feature', () => {
    const rng = seededRandom(11);
    const rule = { shape: 'circle', fill: 'striped' } as const;
    let hits = 0;
    let near = 0;
    for (let n = 0; n < 2000; n++) {
      const item = makeItem(rule, 0.3, 0.6, rng);
      expect(SHAPES).toContain(item.shape);
      expect(FILLS).toContain(item.fill);
      if (matches(item, rule)) hits += 1;
      else if (item.shape === rule.shape || item.fill === rule.fill) near += 1;
    }
    expect(hits / 2000).toBeGreaterThan(0.25);
    expect(hits / 2000).toBeLessThan(0.35);
    expect(near).toBeGreaterThan(600);
  });
});
