/**
 * Description:  Everyone in an exchange as snowmen on a snowy mountain, each with their own picture
 *               for a face.
 * Author:       Alex
 * Dependencies: react, domain/types.ts, components/avatar.tsx, components/mountain.ts,
 *               components/random.ts, components/show-more.tsx, components/snowfall.tsx
 * @packageDocumentation
 */
import { useId, type CSSProperties } from 'react';
import type { Face } from '@/domain/types';
import { Avatar } from './avatar';
import { buildMountain } from './mountain';
import { seededRandom } from './random';
import { ShowMore } from './show-more';
import { Snowfall } from './snowfall';
/**
 * The page is built before the screen's size is known, so it carries a mountain for phones, tablets
 * and computers, and the styles pick one. Each fits its `width` or anything wider, up to the next.
 * `cut` is how much of a tall one shows at first.
 */
const LAYOUTS = [
  { name: 'phone', width: 330, size: 0.7, crowded: 0.62, cut: 760 },
  { name: 'tablet', width: 600, size: 0.85, crowded: 0.72, cut: 720 },
  { name: 'desktop', width: 960, size: 0.95, crowded: 0.8, cut: 700 },
] as const;
const SCARVES = ['red', 'green', 'gold'] as const;
const HAT_TILTS = [-8, 6, -10] as const;
const round = (n: number) => Number(n.toFixed(1));
const path = (points: { x: number; y: number }[]) =>
  `M${points.map((p) => `${round(p.x)} ${round(p.y)}`).join('L')}`;
/** Shows everyone in an exchange on a mountain. The same seed always gives the same one. */
export function SnowyMountain({
  people,
  seed,
}: {
  people: (Face & { id: string })[];
  seed: number;
}) {
  const id = useId().replace(/[^\w-]/g, '');
  const random = seededRandom(seed);
  // mix everyone up, so the summit isn't always the first name on the list
  const mixed = people
    .map((person) => ({ person, order: random() }))
    .sort((a, b) => a.order - b.order)
    .map(({ person }) => person);
  const layouts = LAYOUTS.map((layout) => {
    const mountain = buildMountain({
      seed,
      people: people.length,
      width: layout.width,
      size: people.length > 40 ? layout.crowded : layout.size,
    });
    // only hide the end when there's plenty of it
    return { ...layout, mountain, long: mountain.height > layout.cut + 260 };
  });
  const heights = Object.fromEntries(
    layouts.flatMap(({ name, mountain, cut }) => [
      [`--${name}-height`, `${mountain.height}px`],
      [`--${name}-cut`, `${cut}px`],
    ]),
  );
  return (
    <section className="whos-in" style={heights as CSSProperties}>
      <h2 className="section-title">
        Who’s in <span className="meta">· {people.length}</span>
      </h2>
      <ShowMore
        className={['mountain', ...layouts.map((l) => (l.long ? `long-${l.name}` : ''))].join(' ')}
        more={`Show all ${people.length}`}
      >
        <Drawings id={id} />
        {layouts.map(({ name, width, mountain }) => (
          <Scenery key={name} name={name} width={width} mountain={mountain} id={id} />
        ))}
        {/* falls in front of the mountain but behind everyone, so it never covers a name */}
        <div className="mountain-snow">
          <Snowfall density={16000} />
        </div>
        <ul>
          {mixed.map((person, i) => {
            const spots = layouts.map(({ name, width, mountain }) => {
              const spot = mountain.spots[i];
              return {
                name,
                style: {
                  [`--${name}-x`]: `${round((spot.x / width) * 100)}%`,
                  [`--${name}-y`]: `${round(spot.y)}px`,
                  [`--${name}-size`]: spot.size.toFixed(3),
                },
                // the summit is too narrow for a name, and so are some spots near the sides
                tagged: i === 0 || !mountain.onSnow(spot, person.display_name.length * 8 + 12),
              };
            });
            return (
              <li
                key={person.id}
                className={spots.map((s) => (s.tagged ? `tagged-${s.name}` : '')).join(' ')}
                style={Object.assign({}, ...spots.map((s) => s.style)) as CSSProperties}
              >
                <span className="snowman">
                  <svg viewBox="-52 0 104 146" aria-hidden="true" focusable="false">
                    <use href={`#${id}-body`} />
                  </svg>
                  <Avatar person={person} />
                  <svg
                    viewBox="-52 0 104 146"
                    aria-hidden="true"
                    focusable="false"
                    className={`scarf-${SCARVES[i % SCARVES.length]}`}
                  >
                    <use href={`#${id}-scarf`} />
                    <use
                      href={`#${id}-hat`}
                      transform={`translate(0 53)${i % 3 === 1 ? ' scale(-1 1)' : ''} rotate(${-Math.abs(HAT_TILTS[i % 3])})`}
                    />
                  </svg>
                </span>
                <span className="name">{person.display_name}</span>
              </li>
            );
          })}
        </ul>
      </ShowMore>
    </section>
  );
}
/** Draws one mountain with its hills, trees, cabins and ponds. */
function Scenery({
  name,
  width,
  mountain: { height, outline, cap, shade, hills, sights },
  id,
}: {
  name: string;
  width: number;
  mountain: ReturnType<typeof buildMountain>;
  id: string;
}) {
  const clip = `${id}-${name}`;
  return (
    <svg className={`scenery on-${name}`} height={height} aria-hidden="true" focusable="false">
      {/* the ground stretches with the page, but the trees and cabins only move apart */}
      <svg
        width="100%"
        height={height}
        viewBox={`0 0 ${width} ${height}`}
        preserveAspectRatio="none"
      >
        <clipPath id={clip}>
          <path d={`${path(outline)}Z`} />
        </clipPath>
        <path className="ground" fill={`url(#${id}-ground)`} d={`${path(outline)}Z`} />
        <path className="snowcap" d={`${path(cap)}Z`} />
        <path className="shade" d={`${path(shade)}Z`} />
        <g clipPath={`url(#${clip})`}>
          {hills.map((hill) => (
            <g key={hill[0].y}>
              <path
                fill={`url(#${id}-hill)`}
                d={`${path(hill)}V${round(hill[0].y + 230)}H${round(hill[0].x)}Z`}
              />
              <path className="ridge" d={path(hill)} />
            </g>
          ))}
        </g>
      </svg>
      {sights.map((s) => (
        <svg key={`${s.x} ${s.y}`} x={`${round((s.x / width) * 100)}%`} y={round(s.y)}>
          <use href={`#${id}-${s.kind}`} transform={`scale(${s.size.toFixed(2)})`} />
        </svg>
      ))}
    </svg>
  );
}
/** Holds each drawing once, so a big group doesn't repeat them for every person. */
function Drawings({ id }: { id: string }) {
  return (
    <svg className="drawings" width="0" height="0" aria-hidden="true" focusable="false">
      <defs>
        <linearGradient id={`${id}-ground`} x1="0" x2="0" y1="0" y2="1">
          <stop className="stop-light" />
          <stop className="stop-shaded" offset="0.6" />
          <stop className="stop-light" offset="1" />
        </linearGradient>
        <linearGradient id={`${id}-hill`} x1="0" x2="0" y1="0" y2="1">
          <stop className="stop-bright" stopOpacity="0.85" />
          <stop className="stop-bright" offset="1" stopOpacity="0" />
        </linearGradient>
        <g id={`${id}-body`}>
          <ellipse className="shadow" cx="7" cy="141" rx="50" ry="8" />
          <path className="twig" d="M-26 92L-44 78M-38 83L-47 86M26 92L44 78M38 83L47 86" />
          <path className="snow" d="M-42 141C-28 128 28 128 42 141Z" />
          <circle className="snow outlined" cy="106" r="33" />
          <path className="snow-shade" d="M12 76A33 33 0 0 1 4 138.5A38 38 0 0 0 12 76Z" />
          <circle className="button" cy="100" r="2.6" />
          <circle className="button" cy="111" r="2.6" />
          <circle className="button" cy="122" r="2.6" />
          <circle className="snow outlined" cy="53" r="27" />
        </g>
        <g id={`${id}-scarf`}>
          <path className="scarf-end" d="M10 82L17 104L25 101L19 80Z" />
          <path className="scarf" d="M-22 71C-12 80 12 80 22 71L25 79C13 90 -13 90 -25 79Z" />
        </g>
        <g id={`${id}-hat`}>
          <path
            className="fill-berry"
            d="M-17 -20C-14 -36 -5 -46 5 -45C16 -44 24 -37 28 -27C23 -31 18 -32 14 -31C16 -28 17 -25 17 -20Z"
          />
          <path className="hat-fold" d="M14 -31C9 -31 5 -34 3 -38" />
          <circle className="fill-cream" cx="29" cy="-25" r="5" />
          <rect className="fill-cream" x="-21" y="-25" width="42" height="9" rx="4.5" />
        </g>
        <g id={`${id}-tree`}>
          <ellipse className="shadow" cx="4" rx="19" ry="4" />
          <rect className="fill-trunk" x="-3" y="-9" width="6" height="9" />
          <path className="fill-pine" d="M0 -36L18 -7H-18Z" />
          <path
            className="snow"
            d="M0 -38L15 -13Q11 -8.5 7.5 -13Q3.5 -8 0 -13Q-3.5 -8 -7.5 -13Q-11 -8.5 -15 -13Z"
          />
          <path className="fill-pine" d="M0 -47L14 -23H-14Z" />
          <path
            className="snow"
            d="M0 -49L11.5 -28Q8 -23.5 4 -28Q0 -23 -4 -28Q-8 -23.5 -11.5 -28Z"
          />
          <path className="fill-pine" d="M0 -57L10 -39H-10Z" />
          <path className="snow" d="M0 -59L8 -44Q4 -39.5 0 -44Q-4 -39.5 -8 -44Z" />
        </g>
        <g id={`${id}-cabin`}>
          <ellipse className="shadow" cx="6" rx="42" ry="6" />
          <rect className="log" x="14" y="-58" width="9" height="20" />
          <rect className="fill-trunk" x="-30" y="-32" width="60" height="32" />
          <path className="log-line" d="M-30 -21H30M-30 -10H30" />
          <path
            className="snow outlined"
            d="M-42 -27Q-42 -31 -38 -33L0 -60L38 -33Q42 -31 42 -27Q35 -23 28 -27Q21 -23 14 -27Q7 -23 0 -27Q-7 -23 -14 -27Q-21 -23 -28 -27Q-35 -23 -42 -27Z"
          />
          <rect className="fill-gold" x="-21" y="-22" width="15" height="13" />
          <path className="log-line" d="M-13.5 -22V-9M-21 -15.5H-6" />
          <rect className="door" x="6" y="-23" width="13" height="23" />
        </g>
        <g id={`${id}-pond`}>
          <ellipse className="snow" rx="50" ry="15" />
          <ellipse className="ice" cy="1" rx="45" ry="12" />
          <path className="ice-shine" d="M-26 -2L-8 -5M4 5L24 1" />
        </g>
      </defs>
    </svg>
  );
}
