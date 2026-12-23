/**
 * Description:  Tests that random mountains are repeatable, fit any number of people and never let
 *               anyone cover someone else.
 * Author:       Alex
 * Dependencies: vitest, components/mountain.ts, components/random.ts
 * Usage:        npm test
 * @packageDocumentation
 */
import { expect, it } from 'vitest';
import { buildMountain } from '@/components/mountain';
import { seedFromId } from '@/components/random';
const sizes = [
  { width: 330, size: 0.7 },
  { width: 600, size: 0.85 },
  { width: 960, size: 0.95 },
];
const cases = sizes.flatMap((layout) =>
  [1, 2, 5, 12, 40, 120].flatMap((people) =>
    [3, 77, 4021].map((seed) => ({ ...layout, people, seed })),
  ),
);
it('gives the same mountain for the same seed and a different one for another', () => {
  const at = (seed: number) => {
    const { spots, sights, hills } = buildMountain({ seed, people: 9, width: 600 });
    return { spots, sights, hills };
  };
  expect(at(5)).toEqual(at(5));
  expect(at(5)).not.toEqual(at(6));
});
it.each(cases)('fits $people people on $width pixels with seed $seed', (layout) => {
  const { spots, height, outline } = buildMountain(layout);
  expect(spots).toHaveLength(layout.people);
  expect(height).toBeLessThan(700 + layout.people * 60);
  expect(Math.max(...outline.map((p) => p.y))).toBeLessThanOrEqual(height);
  spots.forEach((a, i) => {
    // arms should stay on the page, and the name should fit under the feet
    expect(a.x - 48 * a.size).toBeGreaterThanOrEqual(0);
    expect(a.x + 48 * a.size).toBeLessThanOrEqual(layout.width);
    expect(a.y + 42).toBeLessThan(height);
    for (const b of spots.slice(0, i)) {
      const beside = Math.abs(a.x - b.x) >= 50 * (a.size + b.size);
      expect(beside || a.y - b.y >= 149 * a.size + 40).toBe(true);
    }
  });
});
it('keeps trees, cabins and ponds away from people', () => {
  for (const layout of cases) {
    const { spots, sights } = buildMountain(layout);
    for (const s of sights)
      for (const p of spots) {
        const beside = Math.abs(p.x - s.x) > 48 * p.size;
        expect(beside || s.y < p.y - 140 * p.size || s.y > p.y + 40).toBe(true);
      }
  }
});
it('handles nobody at all, and turns an id into a seed', () => {
  expect(buildMountain({ seed: 1, people: 0, width: 330 }).spots).toEqual([]);
  expect(seedFromId('8d8d4baa-7801-455b-9c9b-00af0af8b882')).toBe(0x8d8d4baa);
});
