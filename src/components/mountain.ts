/**
 * Description:  Lays out a random snowy mountain with a spot for each person. It keeps going
 *               downhill, so it fits any number of them. The same seed always gives the same
 *               mountain.
 * Author:       Alex
 * Dependencies: components/random.ts
 * @packageDocumentation
 */
import { seededRandom } from './random';
type Point = { x: number; y: number };
/** Where something stands on the ground, and how big it is. */
type Spot = Point & { size: number };
/** Half the width something takes, then the room above and below the ground, at full size. */
const ROOM = {
  tree: [19, 59, 4],
  festiveTree: [19, 67, 4],
  cabin: [44, 80, 6],
  pond: [52, 16, 18],
  drift: [30, 9, 8],
  fence: [42, 24, 5],
  sled: [32, 22, 6],
  tracks: [27, 18, 13],
} as const;
export type Sight = Spot & { kind: keyof typeof ROOM };
/** Room one snowman takes at full size, and the gap below its feet at any size. */
const SNOWMAN = { half: 51, height: 150, gap: 14 };
/** How far apart the corners on the mountain's sides are. */
const STEP = 62;
/** How many places each person picks from. More places pack tighter but take longer. */
const IDEAS = 22;
/**
 * Scatters people from the summit down, then fills the gaps with trees, cabins and ponds.
 *
 * @param seed - Picks the mountain. Use something that stays the same for an exchange.
 * @param people - How many people to place, with no upper limit.
 * @param width - Room for the people, in pixels. The mountain itself gets wider than that.
 * @param size - Size of the snowmen on the lower slopes, where 1 is full size.
 * @returns A spot for each person from the summit down, everything around them and the height.
 */
export function buildMountain({
  seed,
  people,
  width,
  size = 1,
}: {
  seed: number;
  people: number;
  width: number;
  size?: number;
}) {
  const random = seededRandom(seed);
  const between = (min: number, max: number) => min + random() * (max - min);
  const middle = width / 2,
    summit = size * 0.78,
    // leave a little snow behind the summit guest, rather than balancing them on a point
    top = SNOWMAN.height * summit + 8 - 22,
    slope = Math.max(300, Math.min(width * 0.62, 460));
  // people get bigger on the way down, up to full size
  const sizeAt = (y: number) => summit + (size - summit) * Math.min(1, (y - top) / slope);

  const bumps = seededRandom(seed + 1),
    sides: { left: number[]; right: number[] } = { left: [], right: [] };
  /** Gets where a side of the mountain is at a height. */
  const edge = (side: 'left' | 'right', y: number) => {
    const at = Math.max(0, (y - top) / STEP),
      i = Math.floor(at);
    while (sides.left.length < i + 2) {
      const n = sides.left.length,
        half = width * 0.53 * Math.max(0.03, (n * STEP) / slope) ** 0.7;
      const bumpy = () => half * (n ? 1 + (bumps() - 0.5) * 0.1 : 1);
      sides.left.push(middle - bumpy());
      sides.right.push(middle + bumpy());
    }
    const corners = sides[side];
    return corners[i] + (corners[i + 1] - corners[i]) * (at - i);
  };

  const clash = (a: Spot, b: Spot) => {
    const [upper, lower] = a.y < b.y ? [a, b] : [b, a];
    return (
      Math.abs(a.x - b.x) < SNOWMAN.half * (a.size + b.size) &&
      lower.y - upper.y < SNOWMAN.height * lower.size + SNOWMAN.gap
    );
  };
  const spots: Spot[] = people > 0 ? [{ x: middle, y: top + 22, size: summit }] : [];
  while (spots.length < people) {
    // look for gaps in the last few rows, everything higher up is full
    const start = Math.max(top + 70, Math.max(...spots.map((s) => s.y)) - 330 * size);
    const near = spots.filter((s) => s.y > start - 220 * size);
    let best: Spot | null = null,
      bestScore = Infinity;
    for (let idea = 0; idea < IDEAS; idea++) {
      const x = between(SNOWMAN.half * size, width - SNOWMAN.half * size);
      const put = (y: number): Spot => ({ x, y, size: sizeAt(y) });
      const works = (s: Spot) =>
        s.x > edge('left', s.y) + 30 * s.size &&
        s.x < edge('right', s.y) - 30 * s.size &&
        near.every((other) => !clash(other, s));
      // slide downhill until there's room, then a little more so nobody lines up
      let y = start;
      while (!works(put(y))) y += 9;
      const spot = put(y + between(0, 34) * size),
        score = spot.y + between(0, 50);
      if (score < bestScore && works(spot)) [best, bestScore] = [spot, score];
    }
    if (best) spots.push(best);
  }
  spots.sort((a, b) => a.y - b.y);
  const foot = Math.ceil(Math.max(top + slope, ...spots.map((s) => s.y + SNOWMAN.gap)) + 32),
    height = foot + Math.round(Math.max(120, Math.min(188, width * 0.18)));
  /** Spreads the lower banks beyond the sides of the page, without moving anyone uphill. */
  const bankEdge = (side: 'left' | 'right', y: number) => {
    const progress = Math.max(0, Math.min(1, (y - foot) / (height - foot - 34)));
    return edge(side, y) + (side === 'left' ? -1 : 1) * width * 1.7 * progress ** 1.6;
  };

  const sights: Sight[] = [];
  const free = (s: Sight) => {
    const [half, above, below] = ROOM[s.kind].map((n) => n * s.size);
    return (
      s.x - half > bankEdge('left', s.y) &&
      s.x + half < bankEdge('right', s.y) &&
      spots.every(
        (p) =>
          Math.abs(p.x - s.x) > 50 * p.size + half ||
          s.y + below < p.y - SNOWMAN.height * p.size ||
          s.y - above > p.y + SNOWMAN.gap,
      ) &&
      sights.every((o) => {
        const [otherHalf, otherAbove, otherBelow] = ROOM[o.kind].map((n) => n * o.size);
        return (
          Math.abs(o.x - s.x) > half + otherHalf + 4 ||
          s.y + below < o.y - otherAbove ||
          s.y - above > o.y + otherBelow
        );
      })
    );
  };
  const scatter = (kind: Sight['kind'], count: number, from: number, beside = 0) => {
    // give up after a while, a packed mountain may not have room for all of them
    for (let tries = count * 40; tries > 0 && count > 0; tries--) {
      const y = between(from, height - 44);
      const x = between(-beside, width + beside);
      const sight = { kind, x, y, size: sizeAt(y) * between(0.8, 1.15) };
      if (!free(sight)) continue;
      sights.push(sight);
      count--;
    }
  };
  const area = (width * height) / 100_000;
  // the big ones go first, while there's still room
  scatter('cabin', Math.ceil(area / 4.8), top + slope * 0.6, width > 900 ? width * 0.13 : 0);
  scatter('pond', Math.ceil(area / 7), top + slope * 0.6);
  scatter('fence', Math.ceil(area / 3.4), top + slope * 0.62, width > 900 ? width * 0.25 : 0);
  scatter('sled', Math.ceil(area / 4), top + slope * 0.55);
  scatter('festiveTree', Math.max(1, Math.ceil(area / 3)), top + slope * 0.4);
  scatter('tree', Math.ceil(area * 3.65), top + 50);
  // wide screens show more of the mountain than the part with people on it
  if (width > 900) scatter('tree', Math.ceil(area * 1.6), top + 50, width * 0.4);
  scatter('tracks', Math.ceil(area * 0.9), top + slope * 0.5, width > 900 ? width * 0.2 : 0);
  // little wind-sculpted drifts fill some of the open snow, without crowding anyone
  scatter('drift', Math.ceil(area * 2), top + 64, width > 900 ? width * 0.2 : 0);
  sights.sort((a, b) => a.y - b.y);

  // rolling hills down the slope, each one in front of the last
  const hills: Point[][] = [];
  for (let y = top + slope * 0.56; y < height - 60; y += between(140, 210)) {
    const [tall, small] = [between(14, 34), between(6, 14)],
      [long, short] = [between(0.9, 1.6), between(2.2, 3.4)],
      [shift, wobble] = [between(0, 6.3), between(0, 6.3)];
    hills.push(
      Array.from({ length: 101 }, (_, i) => {
        const t = -2 + i / 20;
        return {
          x: t * width,
          y:
            y +
            tall * Math.sin(t * 6.28 * long + shift) +
            small * Math.sin(t * 6.28 * short + wobble),
        };
      }),
    );
  }

  const down = [
    ...Array.from({ length: Math.ceil((height - 34 - top) / STEP) }, (_, i) => top + i * STEP),
    height - 34,
    height,
  ];
  // the top curves over into the first corner of each side
  const side = (name: 'left' | 'right') => {
    const corner = edge(name, top + STEP);
    const curve = Array.from({ length: 12 }, (_, i) => ({
      x: middle + ((corner - middle) * i) / 12,
      y: top + STEP * (i / 12) ** 1.6,
    }));
    return [...curve, ...down.slice(1).map((y) => ({ x: bankEdge(name, y), y }))];
  };
  const left = side('left'),
    right = side('right');
  // bright snow on the peak, with a jagged lower edge, and one side of the peak in the shade
  const line = top + 104,
    [start, end] = [edge('left', line), edge('right', line)];
  const jagged = [
    [1, 0],
    [0.86, 16],
    [0.72, -8],
    [0.56, 32],
    [0.42, -10],
    [0.26, 24],
    [0.14, -14],
    [0, 0],
  ].map(([t, drop]) => ({ x: start + (end - start) * t, y: line + drop }));
  const peak = (side: Point[]) => side.filter((p) => p.y < line);
  return {
    spots,
    sights,
    hills,
    outline: [...[...left].reverse(), ...right],
    cap: [...peak(left).reverse(), ...peak(right), ...jagged],
    shade: [
      { x: middle + 6, y: top },
      { x: middle + 26, y: top + 90 },
      { x: middle - 12, y: top + 170 },
      { x: middle + 40, y: top + 260 },
      { x: end + 20, y: top + 150 },
      ...peak(right).reverse(),
    ],
    height,
  };
}
