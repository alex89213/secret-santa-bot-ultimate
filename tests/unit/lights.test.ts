/**
 * Description:  Tests that random light strings are repeatable, cover the page and hang stockings
 *               sensibly.
 * Author:       Alex
 * Dependencies: vitest, components/lights.ts
 * Usage:        npm test
 * @packageDocumentation
 */
import { expect, it } from 'vitest';
import { lightString } from '@/components/lights';
const layouts = Array.from({ length: 200 }, (_, i) => lightString({ seed: i * 7919, reach: 900 }));
it('gives the same layout for the same seed and a different one for another', () => {
  expect(lightString({ seed: 5 })).toEqual(lightString({ seed: 5 }));
  expect(lightString({ seed: 5 })).not.toEqual(lightString({ seed: 6 }));
});
it('covers the whole width and always hangs a stocking in the middle', () => {
  for (const { hooks, stockings } of layouts) {
    expect(hooks[0]).toBeLessThanOrEqual(-900);
    expect(hooks.at(-1)).toBeGreaterThanOrEqual(900);
    expect(stockings.some((s) => s.x === 0)).toBe(true);
  }
});
it('never repeats a design side by side, leaves two hooks empty or hides a bulb', () => {
  for (const { hooks, stockings, bulbs } of layouts) {
    stockings.slice(1).forEach((s, i) => expect(s.design).not.toBe(stockings[i].design));
    const filled = hooks.map((x) => stockings.some((s) => s.x === x));
    filled.slice(1).forEach((f, i) => expect(f || filled[i]).toBe(true));
    for (const b of bulbs)
      expect(Math.min(...stockings.map((s) => Math.abs(s.x - b.x)))).toBeGreaterThan(27);
  }
});
