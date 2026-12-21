/**
 * Description:  Snow piled along the top of a page: a dim drift behind, a shadow, and a bright drift
 *               in front.
 * Author:       Alex
 * Dependencies: react, components/drift.ts
 * Usage:        <SnowEdge seed={newSeed()} /> inside a positioned element
 */
import { useId } from 'react';
import { driftPath, type DriftOptions } from './drift';
const HEIGHT = 48;
export function SnowEdge({
  seed,
  amount = 1,
  drips = 0.35,
  width = 2400,
  limit = 42,
}: DriftOptions) {
  const id = useId();
  const front = driftPath({ seed, amount, drips, width, limit });
  // a second drift from a nearby seed, a little deeper so it peeks out below the first
  const back = driftPath({ seed: seed + 1, amount: amount * 1.08, drips: 0, width, limit });
  return (
    <svg className="drift" width="100%" height={HEIGHT} aria-hidden="true" focusable="false">
      <defs>
        <pattern id={id} width={width} height={HEIGHT} patternUnits="userSpaceOnUse">
          <path className="drift-back" d={back} transform="translate(0 3)" />
          <path className="drift-shadow" d={front} transform="translate(0 2.5)" />
          <path className="drift-front" d={front} />
        </pattern>
      </defs>
      <rect width="100%" height={HEIGHT} fill={`url(#${id})`} />
    </svg>
  );
}
