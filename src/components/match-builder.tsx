/**
 * Description:  Records who gave to whom in a past year. Asks about one person at a time and moves
 *               on to whoever they gave to, so a whole circle is one tap per person. Used only
 *               inside client components.
 * Author:       Alex
 * Dependencies: react, domain/types.ts, domain/history.ts, components/avatar.tsx,
 *               components/garland.tsx
 * @packageDocumentation
 */
import { useRef, useState } from 'react';
import type { Face } from '@/domain/types';
import { strands } from '@/domain/history';
import { Person } from './avatar';
import { Garland } from './garland';
/** Above this many choices, a search box shows up. */
const SEARCH_FROM = 12;
/** Who each person gave to, by member id. Undefined when it isn't known. */
export type Gives = Record<string, string | undefined>;
/**
 * Asks who gave to whom, one person at a time. Each answer moves on to whoever just received, so a
 * full circle takes one tap per person.
 */
export function MatchBuilder({
  people,
  gives,
  onChange,
}: {
  people: (Face & { id: string })[];
  gives: Gives;
  onChange: (gives: Gives) => void;
}) {
  const [picked, setPicked] = useState<string | null>(null),
    [skipped, setSkipped] = useState<Set<string>>(new Set()),
    [filter, setFilter] = useState('');
  const question = useRef<HTMLParagraphElement>(null);
  const byId = new Map(people.map((p) => [p.id, p]));
  const line = (g: Gives) => strands([...byId.keys()], g);
  const all = line(gives);
  // the last person on an open strand is the next one to ask about
  const ends = all.filter((s) => !s.closed).map((s) => s.ids.at(-1)!);
  const activeId =
    picked && byId.has(picked) ? picked : (ends.find((id) => !skipped.has(id)) ?? null);
  const active = activeId ? byId.get(activeId)! : null;
  const current = activeId ? gives[activeId] : undefined;
  const taken = new Set(Object.values(gives));
  const choices = people.filter((p) => p.id !== activeId && (!taken.has(p.id) || p.id === current));
  const shown = choices.filter((p) =>
    p.display_name.toLowerCase().includes(filter.trim().toLowerCase()),
  );
  // the person this strand starts with, whose turn to receive ties it into a circle
  const first = all.find((s) => !s.closed && s.ids.length > 1 && s.ids.at(-1) === activeId)?.ids[0];
  function pick(id: string | null) {
    setPicked(id);
    setFilter('');
    // the tapped button is gone, so move keyboard and screen reader users to the next question
    question.current?.focus({ preventScroll: true });
    question.current?.scrollIntoView({ block: 'nearest' });
  }
  function choose(recipient: string) {
    if (!activeId) return;
    const next = { ...gives, [activeId]: recipient };
    onChange(next);
    const strand = line(next).find((s) => s.ids.includes(recipient));
    const end = strand && !strand.closed ? strand.ids.at(-1)! : null;
    pick(end && !skipped.has(end) ? end : null);
  }
  function forget() {
    if (!activeId) return;
    onChange({ ...gives, [activeId]: undefined });
    setSkipped(new Set([...skipped, activeId]));
    pick(null);
  }
  const strung = all.filter((s) => s.ids.length > 1);
  const loose = all.filter((s) => s.ids.length === 1).map((s) => byId.get(s.ids[0])!);
  return (
    <div className="builder">
      <div className="ask" role="group" aria-labelledby="ask-title">
        <p id="ask-title" ref={question} tabIndex={-1} aria-live="polite">
          {active ? (
            <>
              Who did <b>{active.display_name}</b> give to?
            </>
          ) : (
            'That’s everyone. Tap a person below to change who they gave to.'
          )}
        </p>
        {active && (
          <>
            {choices.length > SEARCH_FROM && (
              <input
                type="search"
                aria-label="Search people"
                value={filter}
                onChange={(e) => setFilter(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key !== 'Enter') return;
                  // enter would otherwise save the whole past year
                  e.preventDefault();
                  if (filter.trim() && shown.length) choose(shown[0].id);
                }}
              />
            )}
            <div className="chips">
              {shown.map((p) => (
                <button
                  type="button"
                  key={p.id}
                  className="chip"
                  aria-pressed={p.id === current}
                  onClick={() => choose(p.id)}
                >
                  <Person person={p} />
                  {p.id === first && <span className="tag">Closes the circle</span>}
                </button>
              ))}
              {!shown.length && <span className="muted">Nobody matches.</span>}
              <button type="button" className="chip add" onClick={forget}>
                {current ? 'Clear this match' : 'Don’t know'}
              </button>
            </div>
          </>
        )}
      </div>
      {strung.map((s) => (
        <Garland
          key={s.ids[0]}
          people={s.ids.map((id) => byId.get(id)!)}
          closed={s.closed}
          activeId={activeId}
          onPick={pick}
        />
      ))}
      {loose.length > 0 && (
        <div className="loose">
          <span className="meta">No matches yet</span>
          <div className="chips">
            {loose.map((p) => (
              <button
                type="button"
                key={p.id}
                className="chip"
                aria-pressed={p.id === activeId}
                onClick={() => pick(p.id)}
              >
                <Person person={p} />
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
