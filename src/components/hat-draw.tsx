/**
 * Description:  Shows people hopping into an upside-down Santa hat while names are being drawn.
 * Author:       Alex
 * Dependencies: domain/types.ts, components/avatar.tsx, components/decor.tsx
 * @packageDocumentation
 */
import type { Face } from '@/domain/types';
import { Avatar } from './avatar';
import { OpenHatArt } from './decor';
/** Shows up to seven people, since more than that blur together. */
export function HatDraw({ people }: { people: (Face & { id: string })[] }) {
  return (
    <div className="hat-draw" role="status">
      <div className="hat-stage" aria-hidden="true">
        {people.slice(0, 7).map((p, i) => (
          <span key={p.id} className="hopper" style={{ '--i': i } as React.CSSProperties}>
            <Avatar person={p} size="medium" />
          </span>
        ))}
        <OpenHatArt className="hat" />
      </div>
      <p className="muted">Mixing up {people.length} names…</p>
    </div>
  );
}
