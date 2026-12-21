/**
 * Description:  Draws a random snow drift that hangs from the top of the page. The same seed always
 *               gives the same drift, and the right end lines up with the left so it can repeat.
 * Author:       Alex
 */
/** Returns a repeatable random number function, each call giving a number from 0 up to 1. */
export function seededRandom(seed: number): () => number {
  let state = seed | 0;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), state | 1);
    t = (t + Math.imul(t ^ (t >>> 7), t | 61)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32;
  };
}
/** Picks a new seed. Call it on the server, so the browser draws the same drift it was sent. */
export const newSeed = () => Math.floor(Math.random() * 2 ** 31);
export type DriftOptions = {
  seed: number;
  /** How much snow there is. 1 is a normal drift, 0.5 a dusting and 1.5 a heavy one. */
  amount?: number;
  /** How often a mound ends in a drip, from 0 for never to 1 for nearly always. */
  drips?: number;
  /** Length in pixels before the drift repeats. */
  width?: number;
  /** Deepest the snow may hang, in pixels. */
  limit?: number;
};
type Point = { x: number; y: number };
/**
 * Draws a drift as an SVG path, measured in pixels from the top edge. Slow waves make the snow
 * deeper in some places than others, and rounded mounds and slim drips hang along its lower edge.
 */
export function driftPath({
  seed,
  amount = 1,
  drips = 0.35,
  width = 2400,
  limit = 42,
}: DriftOptions): string {
  const random = seededRandom(seed);
  const between = (min: number, max: number) => min + random() * (max - min);
  // whole waves only, so the snow is as deep at the right end as at the left
  const waves = [3, 5, 8].map((cycles) => ({ cycles, phase: random() * Math.PI * 2 }));
  /** How piled up the snow is at a spot, from 0 to 1. */
  const pile = (x: number) =>
    waves.reduce((sum, w) => sum + Math.sin((x / width) * w.cycles * Math.PI * 2 + w.phase), 3) / 6;
  const at = (x: number, extra: number): Point => ({
    x,
    // ease into the limit, so deep spots don't all stop at the same line
    y: limit * Math.tanh(((5 + pile(x) * 23 + extra) * amount) / limit),
  });
  const points: Point[] = [at(0, 0)];
  let x = 0;
  while (true) {
    const drip = random() < drips * (0.35 + pile(x) * 1.3);
    const half = drip ? between(11, 18) : between(20, 46),
      hang = drip ? between(11, 25) : between(6, 13),
      // things crowd together where the snow is deep and spread out where it's thin
      gap = between(2, 16) + (1 - pile(x)) * between(0, 70);
    if (x + gap + half * 2 > width - 12) break;
    // lift the edge a little in wide gaps, so no stretch is ever a straight line
    if (gap > 34) points.push(at(x + gap / 2, -between(1.5, 4)));
    const start = x + gap,
      tip = start + half * between(0.85, 1.15);
    points.push(at(start, -1), at(tip, hang), at(start + half * 2, -1));
    x = start + half * 2;
  }
  points.push({ x: width, y: points[0].y });
  // every point is a high or low spot, so flat handles join the curves without a kink
  const n = (value: number) => Number(value.toFixed(1));
  const curves = points.slice(1).map((to, i) => {
    const from = points[i],
      middle = n((from.x + to.x) / 2);
    return `C${middle} ${n(from.y)} ${middle} ${n(to.y)} ${n(to.x)} ${n(to.y)}`;
  });
  return `M0 0V${n(points[0].y)}${curves.join('')}V0Z`;
}
/** Gets how much snow to show on a date. It builds up through December and peaks at Christmas. */
export function snowAmount(date: Date): number {
  const day = date.getMonth() === 11 ? Math.min(25, date.getDate()) : 0;
  return 0.75 + (day / 25) * 0.4;
}
