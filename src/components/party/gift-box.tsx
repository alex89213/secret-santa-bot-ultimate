/**
 * Description:  Wrapped gift box that drops in, shakes, and opens to show who the gift is from.
 * Author:       Alex
 * Dependencies: domain/types.ts, components/avatar.tsx, components/decor.tsx
 * @packageDocumentation
 */
import type { Face } from '@/domain/types';
import { Avatar } from '../avatar';
import { HatArt } from '../decor';
export type BoxState = 'closed' | 'shaking' | 'open';
/** Shows the box as a button until it opens, then the person inside wearing a Santa hat. */
export function GiftBox({
  to,
  from,
  state,
  onOpen,
}: {
  to: Face;
  from: Face | null;
  state: BoxState;
  onOpen: () => void;
}) {
  return (
    <button
      type="button"
      className={`gift ${state}`}
      disabled={state !== 'closed'}
      onClick={onOpen}
      aria-label={`Open the box to see who ${to.display_name}’s gift is from`}
    >
      <span className="gift-shadow" />
      <svg className="gift-rays" viewBox="-100 -100 200 200" aria-hidden="true">
        {Array.from({ length: 12 }, (_, i) => (
          <path key={i} d="M0 0L-9 -98H9Z" transform={`rotate(${i * 30})`} />
        ))}
      </svg>
      {from && state === 'open' && (
        <span className="gift-santa">
          <HatArt />
          <Avatar person={from} size="large" />
        </span>
      )}
      <svg className="gift-base" viewBox="0 0 240 170" aria-hidden="true">
        <path className="gift-inside" d="M14 0H226V26H14Z" />
        <path
          className="fill-berry"
          d="M14 14H226V158A12 12 0 0 1 214 170H26A12 12 0 0 1 14 158Z"
        />
        <path className="gift-shade" d="M150 14H226V158A12 12 0 0 1 214 170H150Z" />
        <path className="fill-cream" d="M102 14H138V170H102Z" />
      </svg>
      <svg className="gift-lid" viewBox="0 0 240 104" aria-hidden="true">
        <path className="fill-cream" d="M118 56C96 60 58 50 60 26C62 4 104 12 120 54Z" />
        <path className="fill-cream" d="M122 56C144 60 182 50 180 26C178 4 136 12 120 54Z" />
        <path className="gift-loop" d="M110 47C96 46 76 41 77 29C78 19 100 27 110 47Z" />
        <path className="gift-loop" d="M130 47C144 46 164 41 163 29C162 19 140 27 130 47Z" />
        <rect className="fill-berry" x="4" y="56" width="232" height="44" rx="9" />
        <path className="gift-shade" d="M150 56H227A9 9 0 0 1 236 65V91A9 9 0 0 1 227 100H150Z" />
        <rect className="fill-cream" x="102" y="56" width="36" height="44" />
        <rect className="gift-knot" x="104" y="38" width="32" height="24" rx="9" />
      </svg>
      <span className="gift-label">
        <Avatar person={to} />
        <span className="name">{to.display_name}</span>
      </span>
    </button>
  );
}
