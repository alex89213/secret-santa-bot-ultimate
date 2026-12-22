/**
 * Description:  A stocking without its loop, shared by the lights and the shelf on Home.
 * Author:       Alex
 * Dependencies: components/lights.ts
 * @packageDocumentation
 */
import type { Stocking } from './lights';
/** Outline on a grid about 47 wide and 54 tall. */
export const STOCKING_SHAPE =
  'M6 9H28V29C28 33 31 35 36 37C43 39 46 43 45 47C44 52 39 54 32 53L15 51C8 50 6 46 6 41Z';
/** Draws a stocking. `clip` is the id of a clipPath on the page that holds STOCKING_SHAPE. */
export function StockingArt({ design, clip }: { design: Stocking['design']; clip: string }) {
  const patch = `fill-${design.patch}`;
  return (
    <>
      <path className={`fill-${design.body}`} d={STOCKING_SHAPE} />
      <g clipPath={`url(#${clip})`}>
        {design.knit === 'stripes' &&
          [15, 24, 33].map((y) => (
            <rect key={y} className={patch} x="4" y={y} width="28" height="4" />
          ))}
        {design.knit === 'dots' &&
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
        className={design.body === 'cream' ? 'fill-berry' : 'fill-cream'}
        x="3"
        y="0"
        width="28"
        height="11"
        rx="4"
      />
    </>
  );
}
