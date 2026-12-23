/**
 * Description:  Row of people strung together in giving order, each one giving to the next. Used to
 *               enter past years, check a draw and look back at a done exchange.
 * Author:       Alex
 * Dependencies: domain/types.ts, components/avatar.tsx
 * @packageDocumentation
 */
import type { Face } from '@/domain/types';
import { Avatar } from './avatar';
type Bead = Face & { id: string };
/**
 * Shows people in giving order. A closed garland ends by pointing back at the first person. With
 * `onPick`, each person is a button and `activeId` marks the picked one.
 */
export function Garland({
  people,
  closed = false,
  stagger = false,
  activeId,
  onPick,
}: {
  people: Bead[];
  closed?: boolean;
  /** Hangs people up one after another when the garland first shows. */
  stagger?: boolean;
  activeId?: string | null;
  onPick?: (id: string) => void;
}) {
  const inText = (name: string) => (name === 'You' ? 'you' : name);
  return (
    <ol className="garland">
      {people.map((p, i) => {
        const next = people[i + 1] ?? (closed ? people[0] : undefined);
        const face = (
          <>
            <Avatar person={p} size="medium" />
            <span className="name">{p.display_name}</span>
          </>
        );
        return (
          <li
            key={p.id}
            className={next ? 'tied' : undefined}
            style={stagger ? ({ '--i': i } as React.CSSProperties) : undefined}
          >
            {onPick ? (
              <button type="button" aria-pressed={p.id === activeId} onClick={() => onPick(p.id)}>
                {face}
              </button>
            ) : (
              <span>{face}</span>
            )}
            {next && <span className="sr-only">gives to {inText(next.display_name)}</span>}
          </li>
        );
      })}
      {closed && (
        <li
          className="back"
          aria-hidden="true"
          style={stagger ? ({ '--i': people.length } as React.CSSProperties) : undefined}
        >
          <span>
            <Avatar person={people[0]} size="medium" />
            <span className="name">back to {inText(people[0].display_name)}</span>
          </span>
        </li>
      )}
    </ol>
  );
}
