/**
 * Description:  Tests that random snow drifts are repeatable, line up when tiled and stay in bounds.
 * Author:       Alex
 * Dependencies: vitest, components/drift.ts
 * Usage:        npm test
 */
import { expect, it } from 'vitest';
import { driftPath, newSeed, snowAmount } from '@/components/drift';
/** Reads every point the curves end on. */
const points = (path: string) =>
  [...path.matchAll(/ ([\d.]+) ([\d.]+)(?=[CV])/g)].map((m) => ({ x: +m[1], y: +m[2] }));
const seeds = Array.from({ length: 200 }, (_, i) => i * 7919);
it('draws the same drift for the same seed and a different one for another', () => {
  expect(driftPath({ seed: 5 })).toBe(driftPath({ seed: 5 }));
  expect(driftPath({ seed: 5 })).not.toBe(driftPath({ seed: 6 }));
  expect(newSeed()).toBeLessThan(2 ** 31);
});
it('runs left to right, ends at the height it started and never hangs past the limit', () => {
  for (const seed of seeds) {
    const path = driftPath({ seed, amount: 1.5, drips: 1, width: 1200, limit: 40 });
    const line = points(path);
    expect(line.length).toBeGreaterThan(10);
    line.slice(1).forEach((p, i) => expect(p.x).toBeGreaterThan(line[i].x));
    expect(line.at(-1)).toEqual({ x: 1200, y: Number(path.match(/^M0 0V([\d.]+)/)![1]) });
    for (const p of line) {
      expect(p.y).toBeGreaterThan(0);
      expect(p.y).toBeLessThanOrEqual(40);
    }
  }
});
it('piles up through December and stays light the rest of the year', () => {
  const on = (month: number, day: number) => snowAmount(new Date(2026, month - 1, day));
  expect(on(7, 25)).toBe(0.75);
  expect(on(12, 1)).toBeLessThan(on(12, 12));
  expect(on(12, 25)).toBe(1.15);
  expect(on(12, 31)).toBe(1.15);
});
