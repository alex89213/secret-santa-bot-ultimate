/**
 * Description:  Tests that random mountains are repeatable, fit any number of people and never let
 *               anyone cover someone else.
 * Author:       Alex
 * Dependencies: vitest, components/mountain.ts
 * Usage:        npm test
 * @packageDocumentation
 */
import { expect, it } from 'vitest';
import { buildMountain } from '@/components/mountain';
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
  expect(height).toBeLessThan(880 + layout.people * 60);
  expect(Math.max(...outline.map((p) => p.y))).toBe(height);
  const base = outline.filter((p) => p.y === height);
  expect(Math.min(...base.map((p) => p.x))).toBeLessThan(-layout.width);
  expect(Math.max(...base.map((p) => p.x))).toBeGreaterThan(layout.width * 2);
  expect(height - Math.max(...spots.map((p) => p.y))).toBeGreaterThanOrEqual(120);
  spots.forEach((a, i) => {
    // arms should stay on the page, and nobody should stand past the end of the snow
    expect(a.x - 48 * a.size).toBeGreaterThanOrEqual(0);
    expect(a.x + 48 * a.size).toBeLessThanOrEqual(layout.width);
    expect(a.y + 14).toBeLessThan(height);
    for (const b of spots.slice(0, i)) {
      const beside = Math.abs(a.x - b.x) >= 50 * (a.size + b.size);
      expect(beside || a.y - b.y >= 149 * a.size + 13).toBe(true);
    }
  });
});
it('keeps trees, cabins and ponds away from people', () => {
  for (const layout of cases) {
    const { spots, sights } = buildMountain(layout);
    for (const s of sights)
      for (const p of spots) {
        const beside = Math.abs(p.x - s.x) > 48 * p.size;
        expect(beside || s.y < p.y - 140 * p.size || s.y > p.y + 13).toBe(true);
      }
  }
});
it('sets the summit guest on a rounded snowbank with room for the contact shadow', () => {
  for (const layout of cases) {
    const { spots, outline } = buildMountain(layout);
    const highest = Math.min(...outline.map((p) => p.y));
    expect(highest).toBeCloseTo(spots[0].y - 22);
    // only one place should be that high, so the top is never flat
    const peak = outline.filter((p) => p.y === highest);
    expect(new Set(peak.map((p) => p.x))).toEqual(new Set([spots[0].x]));
    const foot = spots[0];
    // the shadow should be narrower than the snowbank at the person's feet
    const edges = outline.flatMap((a, i) => {
      const b = outline[(i + 1) % outline.length];
      if (foot.y < Math.min(a.y, b.y) || foot.y >= Math.max(a.y, b.y)) return [];
      return [a.x + ((b.x - a.x) * (foot.y - a.y)) / (b.y - a.y)];
    });
    expect(Math.min(...edges)).toBeLessThan(foot.x - 34 * foot.size);
    expect(Math.max(...edges)).toBeGreaterThan(foot.x + 34 * foot.size);
  }
});
it('handles nobody at all', () => {
  expect(buildMountain({ seed: 1, people: 0, width: 330 }).spots).toEqual([]);
});
