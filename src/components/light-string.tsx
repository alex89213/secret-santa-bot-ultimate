/**
 * Description:  Twinkling lights and swinging stockings strung across the top of a page.
 * Author:       Alex
 * Dependencies: react, components/lights.ts
 * Usage:        <LightString seed={newSeed()} /> inside a positioned element
 */
import { useId } from 'react';
import { BULB_COLORS, lightString, TWINKLES, type Stocking } from './lights';
const SOCK =
  'M6 9H28V29C28 33 31 35 36 37C43 39 46 43 45 47C44 52 39 54 32 53L15 51C8 50 6 46 6 41Z';
function Sock({ stocking: s, clip }: { stocking: Stocking; clip: string }) {
  const patch = `fill-${s.design.patch}`;
  return (
    // the outer group places the stocking and the inner one swings it from its loop
    <g transform={`translate(${s.x.toFixed(1)} 0)${s.flip ? ' scale(-1 1)' : ''}`}>
      <g
        className="stocking"
        style={{ animationDuration: `${s.swing.toFixed(2)}s`, animationDelay: `-${s.swing}s` }}
      >
        <path className="stocking-loop" d="M0 -1C-5 4 -5 8 0 10C5 8 5 4 0 -1Z" />
        <g transform="translate(-17 9)">
          {s.filling === 'cane' && (
            <g transform="translate(1 -14) rotate(-8 10 10) scale(0.62)">
              <path className="cane-base" d="M30 44V16a8 8 0 0 0-16 0v3" />
              <path className="cane-stripe" d="M30 44V16a8 8 0 0 0-16 0v3" />
            </g>
          )}
          {s.filling === 'gift' && (
            <g transform="rotate(9 14 0)">
              <rect
                className={s.design.body === 'gold' ? 'fill-pine' : 'fill-gold'}
                x="7"
                y="-8"
                width="14"
                height="14"
                rx="1.5"
              />
              <rect className="fill-berry" x="12.5" y="-8" width="3" height="14" />
            </g>
          )}
          <path className={`fill-${s.design.body}`} d={SOCK} />
          <g clipPath={`url(#${clip})`}>
            {s.design.knit === 'stripes' &&
              [15, 24, 33].map((y) => (
                <rect key={y} className={patch} x="4" y={y} width="28" height="4" />
              ))}
            {s.design.knit === 'dots' &&
              [
                [12, 17],
                [22, 20],
                [13, 27],
                [22, 31],
                [30, 42],
              ].map(([x, y]) => <circle key={y} className={patch} cx={x} cy={y} r="2" />)}
            <circle className={patch} cx="6" cy="48" r="10" />
            <circle className={patch} cx="46" cy="47" r="10" />
          </g>
          <rect
            className={s.design.body === 'cream' ? 'fill-berry' : 'fill-cream'}
            x="3"
            y="0"
            width="28"
            height="11"
            rx="4"
          />
        </g>
      </g>
    </g>
  );
}
export function LightString({ seed }: { seed: number }) {
  const clip = useId().replace(/[^\w-]/g, '');
  const { wire, hooks, bulbs, stockings } = lightString({ seed });
  return (
    <div className="lights" aria-hidden="true">
      <svg width="1" height="1" focusable="false">
        <clipPath id={clip}>
          <path d={SOCK} />
        </clipPath>
        {BULB_COLORS.map((color) => (
          <radialGradient key={color} id={`${clip}-${color}`}>
            <stop className={`stop-${color}`} offset="0.2" stopOpacity="0.5" />
            <stop className={`stop-${color}`} offset="1" stopOpacity="0" />
          </radialGradient>
        ))}
        <path className="wire" d={wire} />
        {/* bulbs twinkle in a few groups, which costs far less than one animation each */}
        {Array.from({ length: TWINKLES }, (_, group) => (
          <g key={group} className="twinkle" style={{ animationDelay: `${group * -0.83}s` }}>
            {bulbs
              .filter((b) => b.twinkle === group)
              .map((b) => (
                <g
                  key={b.x}
                  className={`fill-${b.color}`}
                  transform={`translate(${b.x.toFixed(1)} ${b.y.toFixed(1)}) rotate(${b.tilt.toFixed(1)})`}
                >
                  <circle cy="12" r="19" fill={`url(#${clip}-${b.color})`} />
                  <path d="M0 3C7 6 6.5 14 0 22C-6.5 14 -7 6 0 3Z" />
                  <ellipse className="shine" cx="-1.8" cy="9.5" rx="1.1" ry="2.6" />
                </g>
              ))}
          </g>
        ))}
        {bulbs.map((b) => (
          <rect
            key={b.x}
            className="socket"
            x="-3"
            y="-1.5"
            width="6"
            height="6"
            rx="1"
            transform={`translate(${b.x.toFixed(1)} ${b.y.toFixed(1)}) rotate(${b.tilt.toFixed(1)})`}
          />
        ))}
        {stockings.map((s) => (
          <Sock key={s.x} stocking={s} clip={clip} />
        ))}
        {hooks.map((x) => (
          <circle key={x} className="hook" cx={x.toFixed(1)} r="3" />
        ))}
      </svg>
    </div>
  );
}
