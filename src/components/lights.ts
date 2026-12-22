/**
 * Description:  Lays out a random string of lights with stockings hanging from it. The same seed
 *               always gives the same layout.
 * Author:       Alex
 * Dependencies: components/random.ts
 * @packageDocumentation
 */
import { seededRandom } from './random';
export const BULB_COLORS = ['berry', 'gold', 'pine', 'cream'] as const;
/**
 * Each design is a body color, a color for the heel and toe, and a knitted pattern. Add a stocking
 * by adding an entry.
 */
export const STOCKINGS = [
  { body: 'berry', patch: 'cream', knit: 'plain' },
  { body: 'pine', patch: 'gold', knit: 'dots' },
  { body: 'cream', patch: 'berry', knit: 'stripes' },
  { body: 'berry', patch: 'pine', knit: 'stripes' },
  { body: 'pine', patch: 'cream', knit: 'plain' },
  { body: 'gold', patch: 'berry', knit: 'dots' },
] as const;
export const FILLINGS = ['none', 'cane', 'gift'] as const;
/** How many groups of bulbs twinkle at their own time. */
export const TWINKLES = 5;
export type Bulb = {
  x: number;
  y: number;
  tilt: number;
  color: (typeof BULB_COLORS)[number];
  twinkle: number;
};
export type Stocking = {
  x: number;
  design: (typeof STOCKINGS)[number];
  filling: (typeof FILLINGS)[number];
  /** Turns the foot to the left. */
  flip: boolean;
  /** Seconds one swing takes, different for each so they don't move together. */
  swing: number;
};
/**
 * Lays out lights from `-reach` to at least `reach` around the middle of the page, in pixels. There
 * is always a stocking in the middle, so phones get one too.
 */
export function lightString({ seed, reach = 2000 }: { seed: number; reach?: number }) {
  const random = seededRandom(seed);
  const between = (min: number, max: number) => min + random() * (max - min);
  const from = <T>(list: readonly T[]) => list[Math.floor(random() * list.length)];
  const hooks = [0];
  while (hooks.at(-1)! < reach) hooks.push(hooks.at(-1)! + between(150, 235));
  while (hooks[0] > -reach) hooks.unshift(hooks[0] - between(150, 235));
  const bulbs: Bulb[] = [];
  const wire = hooks.slice(1).map((end, i) => {
    const start = hooks[i],
      width = end - start,
      // longer stretches hang lower
      sag = width * between(0.1, 0.15),
      count = Math.round(width / 34);
    for (let n = 0; n < count; n++) {
      const t = (n + 0.5) / count;
      bulbs.push({
        x: start + width * t,
        y: 4 * sag * t * (1 - t),
        // lean each bulb with the wire, plus a little of its own
        tilt: Math.atan((4 * sag * (1 - 2 * t)) / width) * 40 + between(-9, 9),
        color: BULB_COLORS[bulbs.length % BULB_COLORS.length],
        twinkle: Math.floor(random() * TWINKLES),
      });
    }
    return `M${start.toFixed(1)} 0Q${(start + width / 2).toFixed(1)} ${(sag * 2).toFixed(1)} ${end.toFixed(1)} 0`;
  });
  const stockings: Stocking[] = [];
  let last: Stocking['design'] | null = null,
    empty = 0;
  for (const x of hooks) {
    // never leave more than one hook in a row empty
    if (x !== 0 && !empty && random() < 0.45) {
      empty++;
      continue;
    }
    empty = 0;
    const design: Stocking['design'] = from(STOCKINGS.filter((s) => s !== last));
    last = design;
    stockings.push({
      x,
      design,
      filling: from(FILLINGS),
      flip: random() < 0.35,
      swing: between(3.4, 5.6),
    });
  }
  return {
    hooks,
    wire: wire.join(''),
    // leave out bulbs that would hide behind a stocking
    bulbs: bulbs.filter((b) => stockings.every((s) => Math.abs(s.x - b.x) > 27)),
    stockings,
  };
}
