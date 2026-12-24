/**
 * Description:  Everyone in an exchange as snowmen on a snowy mountain, each with their own picture
 *               for a face and a name that shows up when they're pointed at.
 * Author:       Alex
 * Dependencies: react, domain/types.ts, components/avatar.tsx, components/mountain.ts,
 *               components/random.ts, components/show-more.tsx
 * @packageDocumentation
 */
import { useId, type CSSProperties } from 'react';
import type { Face } from '@/domain/types';
import { Avatar } from './avatar';
import { buildMountain } from './mountain';
import { seededRandom } from './random';
import { ShowMore } from './show-more';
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
const HAT_TILTS = [-8, 6, -10] as const;
const round = (n: number) => Number(n.toFixed(1));
type Point = { x: number; y: number };
const path = (points: Point[]) => `M${points.map((p) => `${round(p.x)} ${round(p.y)}`).join('L')}`;
/** Draws the outline with rounded corners. The snowy faces inside it keep their sharp edges. */
function softOutline(points: Point[]) {
  const point = (p: Point) => `${round(p.x)} ${round(p.y)}`;
  const near = (a: Point, b: Point) => ({
    x: a.x + (b.x - a.x) * 0.14,
    y: a.y + (b.y - a.y) * 0.14,
  });
  return `M${point(near(points[0], points.at(-1)!))}${points
    .map((p, i) => {
      const previous = points[(i + points.length - 1) % points.length],
        next = points[(i + 1) % points.length];
      return `L${point(near(p, previous))}Q${point(p)} ${point(near(p, next))}`;
    })
    .join('')}Z`;
}

/** The same colors as the rest of the site, with one winter blue among the Christmas colors. */
const SCARVES = [
  'var(--berry)',
  'var(--pine)',
  'var(--gold)',
  'var(--ice)',
  'var(--ink)',
  'var(--ink-red)',
] as const;
/** Shows everyone in an exchange on a mountain. The same seed always gives the same one. */
export function SnowyMountain({
  people,
  seed,
  over = false,
}: {
  people: (Face & { id: string })[];
  seed: number;
  /** Set for an exchange that has already happened. */
  over?: boolean;
}) {
  const id = useId().replace(/[^\w-]/g, '');
  const random = seededRandom(seed);
  // mix everyone up, so the summit isn't always the first name on the list
  const mixed = people
    .map((person) => ({ person, order: random() }))
    .sort((a, b) => a.order - b.order);
  // start with the three Christmas colors, then use the rest before repeating
  const firstScarf = Math.floor(random() * 3);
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
        {over ? 'Who was in' : 'Who’s in'} <span className="meta">· {people.length}</span>
      </h2>
      <ShowMore
        className={['mountain', ...layouts.map((l) => (l.long ? `long-${l.name}` : ''))].join(' ')}
        more={`Show all ${people.length}`}
        footerClassName="mountain-controls"
        riseOnView
      >
        <Drawings id={id} />
        {layouts.map(({ name, width, mountain }) => (
          <Scenery key={name} name={name} width={width} mountain={mountain} id={id} />
        ))}
        <ul>
          {mixed.map(({ person }, i) => {
            const index = i % SCARVES.length;
            const scarf = SCARVES[index < 3 ? (firstScarf + index) % 3 : index];
            const low = layouts
              .filter(({ mountain, cut, long }) => long && mountain.spots[i].y > cut - 150)
              .map(({ name }) => name)
              .join(' ');
            const spots = layouts.map(({ name, width, mountain }) => {
              const spot = mountain.spots[i],
                x = round((spot.x / width) * 100);
              return {
                [`--${name}-x`]: `${x}%`,
                [`--${name}-name-room`]: `${round(2 * Math.min(x, 100 - x))}cqw`,
                [`--${name}-y`]: `${round(spot.y)}px`,
                [`--${name}-size`]: spot.size.toFixed(3),
              };
            });
            return (
              <li
                key={person.id}
                // lets the name show for a tap or the tab key too
                tabIndex={0}
                data-low={low || undefined}
                style={Object.assign({ '--scarf': scarf }, ...spots) as CSSProperties}
              >
                <span className="snowman">
                  <svg
                    className="snowman-ground"
                    viewBox="-52 0 104 146"
                    aria-hidden="true"
                    focusable="false"
                  >
                    <use href={`#${id}-snowman-ground`} />
                  </svg>
                  <span className="snowman-piece snowman-arm-left">
                    <svg viewBox="-52 0 104 146" aria-hidden="true" focusable="false">
                      <use href={`#${id}-arm-left`} />
                    </svg>
                  </span>
                  <span className="snowman-piece snowman-arm-right">
                    <svg viewBox="-52 0 104 146" aria-hidden="true" focusable="false">
                      <use href={`#${id}-arm-right`} />
                    </svg>
                  </span>
                  <span className="snowman-piece snowman-body">
                    <svg viewBox="-52 0 104 146" aria-hidden="true" focusable="false">
                      <use href={`#${id}-body`} />
                    </svg>
                  </span>
                  <span className="snowman-piece snowman-head">
                    <svg viewBox="-52 0 104 146" aria-hidden="true" focusable="false">
                      <use href={`#${id}-head`} />
                    </svg>
                    <Avatar person={person} />
                  </span>
                  {/* the scarf moves with the body, but stays in front of the head */}
                  <span className="snowman-piece snowman-body snowman-scarf">
                    <svg viewBox="-52 0 104 146" aria-hidden="true" focusable="false">
                      <use href={`#${id}-scarf`} />
                    </svg>
                  </span>
                  <span className="snowman-piece snowman-hat">
                    <svg viewBox="-52 0 104 146" aria-hidden="true" focusable="false">
                      <use
                        href={`#${id}-hat`}
                        transform={`translate(0 53)${i % 3 === 1 ? ' scale(-1 1)' : ''} rotate(${-Math.abs(HAT_TILTS[i % 3])})`}
                      />
                    </svg>
                  </span>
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
  const clip = `${id}-${name}`,
    ground = softOutline(outline);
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
          <path d={ground} />
        </clipPath>
        <path className="ground" fill={`url(#${id}-ground)`} d={ground} />
        <g clipPath={`url(#${clip})`}>
          <path className="snowcap" d={`${path(cap)}Z`} />
          <path className="shade" d={`${path(shade)}Z`} />
          {hills.map((hill) => (
            <g key={hill[0].y}>
              <path
                fill={`url(#${id}-hill)`}
                d={`${path(hill)}V${round(Math.min(height, hill[0].y + 230))}H${round(hill[0].x)}Z`}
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
          <stop className="stop-bright" />
          <stop className="stop-light" offset="0.32" />
          <stop className="stop-shaded" offset="0.72" />
          <stop className="stop-light" offset="1" />
        </linearGradient>
        <linearGradient id={`${id}-hill`} x1="0" x2="0" y1="0" y2="1">
          <stop className="stop-bright" stopOpacity="0.85" />
          <stop className="stop-bright" offset="1" stopOpacity="0" />
        </linearGradient>
        <radialGradient id={`${id}-snowball`} cx="0.32" cy="0.2" r="0.9">
          <stop className="stop-white" offset="0.4" />
          <stop className="stop-bright" offset="0.72" />
          <stop className="stop-shaded" offset="1" />
        </radialGradient>
        <g id={`${id}-snowman-ground`}>
          <ellipse className="contact-shadow" cx="2" cy="141" rx="34" ry="5" />
          <ellipse className="contact-shadow core" cx="1" cy="141" rx="22" ry="2.7" />
          <path className="snowbank" d="M-32 141Q-23 133 -10 136Q7 132 32 141Q0 146 -32 141Z" />
        </g>
        <g id={`${id}-arm-left`}>
          <path className="twig" d="M-26 92L-44 78M-38 83L-47 86" />
        </g>
        <g id={`${id}-arm-right`}>
          <path className="twig" d="M26 92L44 78M38 83L47 86" />
        </g>
        <g id={`${id}-body`}>
          <circle className="outlined" fill={`url(#${id}-snowball)`} cy="106" r="33" />
          <circle className="button" cy="100" r="2.6" />
          <circle className="button" cy="111" r="2.6" />
          <circle className="button" cy="122" r="2.6" />
        </g>
        <g id={`${id}-head`}>
          <circle className="outlined" fill={`url(#${id}-snowball)`} cy="53" r="27" />
        </g>
        <g id={`${id}-scarf`}>
          <path className="scarf-end" d="M10 82Q14 96 17 107L27 103Q21 92 19 79Z" />
          <path className="scarf-stitch" d="M15 98L23 95M17 103L25 100" />
          <path className="scarf" d="M-22 71C-12 80 12 80 22 71L25 79C13 90 -13 90 -25 79Z" />
          <path className="scarf-stitch" d="M-23 76Q0 94 23 76" />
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
          <path className="tree-green" d="M0 -36L18 -7H-18Z" />
          <path
            className="snow"
            d="M0 -38L15 -13Q11 -8.5 7.5 -13Q3.5 -8 0 -13Q-3.5 -8 -7.5 -13Q-11 -8.5 -15 -13Z"
          />
          <path className="tree-green" d="M0 -47L14 -23H-14Z" />
          <path
            className="snow"
            d="M0 -49L11.5 -28Q8 -23.5 4 -28Q0 -23 -4 -28Q-8 -23.5 -11.5 -28Z"
          />
          <path className="fill-pine" d="M0 -57L10 -39H-10Z" />
          <path className="snow" d="M0 -59L8 -44Q4 -39.5 0 -44Q-4 -39.5 -8 -44Z" />
        </g>
        <g id={`${id}-festiveTree`}>
          <use href={`#${id}-tree`} />
          <path className="fill-gold" d="M0 -67L2 -61L8 -59L2 -57L0 -51L-2 -57L-8 -59L-2 -61Z" />
          <circle className="fill-berry" cx="-4" cy="-38" r="2.3" />
          <circle className="fill-gold" cx="7" cy="-23" r="2.3" />
          <circle className="fill-berry" cx="-10" cy="-11" r="2.3" />
          <circle className="fill-gold" cx="10" cy="-11" r="2.3" />
        </g>
        <g id={`${id}-drift`}>
          <path className="snow-ripple-shade" d="M-29 2Q-10 -9 12 -3Q22 0 29 2Q4 10 -29 2Z" />
          <path className="snow-ripple" d="M-26 1Q-7 -8 19 -1" />
        </g>
        <g id={`${id}-cabin`}>
          <ellipse className="shadow" cx="6" rx="42" ry="6" />
          <rect className="log" x="14" y="-58" width="9" height="20" />
          <rect className="snow" x="13" y="-60" width="11" height="4" rx="2" />
          <path className="chimney-smoke" d="M19 -64Q13 -68 20 -72Q24 -76 20 -79" />
          <rect className="fill-trunk" x="-30" y="-32" width="60" height="32" />
          <path className="log-line" d="M-30 -21H30M-30 -10H30" />
          <path
            className="snow outlined"
            d="M-42 -27Q-42 -31 -38 -33L0 -60L38 -33Q42 -31 42 -27Q35 -23 28 -27Q21 -23 14 -27Q7 -23 0 -27Q-7 -23 -14 -27Q-21 -23 -28 -27Q-35 -23 -42 -27Z"
          />
          <rect className="fill-gold" x="-22" y="-23" width="17" height="15" rx="1" />
          <path className="window-light" d="M-20 -21H-14V-17H-20ZM-12 -14H-7V-10H-12Z" />
          <path className="log-line" d="M-13.5 -23V-8M-22 -15.5H-5" />
          <path className="snow" d="M-23 -8H-4V-6H-23Z" />
          <rect className="door" x="6" y="-23" width="13" height="23" />
          <circle className="fill-gold" cx="16" cy="-11" r="1.3" />
        </g>
        <g id={`${id}-fence`}>
          <ellipse className="contact-shadow" cx="2" rx="38" ry="3" />
          <path className="fence-rail" d="M-36 -14H36M-36 -7H36" />
          {[-34, 0, 34].map((x) => (
            <g key={x}>
              <rect className="fill-trunk" x={x - 2.6} y="-22" width="5.2" height="24" rx="1" />
              <path className="snow" d={`M${x - 3.6} -22q3.6 -4 7.2 0v2h-7.2Z`} />
            </g>
          ))}
          <path className="fence-snow" d="M-35 -16H35" />
        </g>
        <g id={`${id}-sled`}>
          <ellipse className="contact-shadow" cx="2" cy="1" rx="25" ry="4" />
          <path
            className="sled-runner"
            d="M-23 -6Q-24 1 -15 0H19Q25 0 26 -7M-18 -3V-11M16 -2V-11"
          />
          <path className="fill-berry" d="M-19 -14L21 -17L24 -11L-18 -8Z" />
          <path className="sled-slat" d="M-10 -14L-8 -9M1 -15L3 -10M12 -16L14 -11" />
          <path className="sled-rope" d="M23 -15Q31 -22 27 -12" />
        </g>
        <g id={`${id}-tracks`}>
          {[-2, -1, 0, 1, 2].map((i) => (
            <g key={i} transform={`translate(${i * 9} ${i * i - 6}) rotate(${i * 13 - 15})`}>
              <ellipse className="footprint" cx="-2.5" cy="1" rx="1.8" ry="3.5" />
              <ellipse className="footprint" cx="2.5" cy="-3" rx="1.8" ry="3.5" />
            </g>
          ))}
        </g>
        <g id={`${id}-pond`}>
          <ellipse className="snow" rx="50" ry="15" />
          <ellipse className="pond-edge" cy="1" rx="46" ry="12" />
          <ellipse className="ice" cy="2" rx="42" ry="9" />
          <path className="ice-shine" d="M-26 -2L-8 -5M4 5L24 1" />
        </g>
      </defs>
    </svg>
  );
}
