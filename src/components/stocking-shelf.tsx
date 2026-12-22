/**
 * Description:  Everyone in an exchange, each peeking out of a stocking that hangs from a shelf.
 * Author:       Alex
 * Dependencies: react, domain/types.ts, components/avatar.tsx, components/lights.ts,
 *               components/stocking.tsx
 * @packageDocumentation
 */
import { useId } from 'react';
import type { Face } from '@/domain/types';
import { Avatar } from './avatar';
import { STOCKINGS } from './lights';
import { STOCKING_SHAPE, StockingArt } from './stocking';
/** Shows everyone in an exchange, each looking out of a stocking. */
export function StockingShelf({ people }: { people: (Face & { id: string })[] }) {
  const clip = useId().replace(/[^\w-]/g, '');
  return (
    <section>
      <h2 className="section-title">Who’s in</h2>
      <ul className="shelf">
        {people.map((p, i) => (
          <li key={p.id}>
            <span className="shelf-stocking">
              <Avatar person={p} />
              <svg viewBox="0 0 48 55" aria-hidden="true" focusable="false">
                <clipPath id={`${clip}-${i}`}>
                  <path d={STOCKING_SHAPE} />
                </clipPath>
                <StockingArt design={STOCKINGS[i % STOCKINGS.length]} clip={`${clip}-${i}`} />
              </svg>
            </span>
            <span className="name">{p.display_name}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}
