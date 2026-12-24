/**
 * Description:  Card where admins choose people who should never draw each other, such as a couple
 *               or siblings.
 * Author:       Alex
 * Dependencies: react, next, domain/types.ts, components/api.ts, components/feedback.tsx,
 *               components/avatar.tsx, components/ui.tsx
 * @packageDocumentation
 */
'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import type { ApartSet, Face } from '@/domain/types';
import { api, useAction } from './api';
import { Avatar, Person } from './avatar';
import { Feedback } from './feedback';
import { nameList } from './ui';
/** Above this many people, a search box shows up. */
const SEARCH_FROM = 12;
/** How many pictures a set shows. */
const FACES = 4;
type People = (Face & { id: string })[];
/** Lists a server's sets of people kept apart, or shows the form for one of them. */
export function KeepApart({
  groupId,
  people,
  sets,
}: {
  groupId: string;
  people: People;
  sets: ApartSet[];
}) {
  const router = useRouter(),
    action = useAction(),
    // an empty set is a new one
    [editing, setEditing] = useState<{ id?: string; members: string[] } | null>(null);
  // someone who was removed still counts if they come back, but there's no reason to show them
  const shown = sets
    .map((set) => ({ ...set, people: people.filter((p) => set.members.includes(p.id)) }))
    .filter((set) => set.people.length > 1);
  const save = async (
    operation: 'apart_save' | 'apart_delete',
    payload: object,
    message: string,
  ) => {
    const result = await action.run(
      () => api(operation, { group_id: groupId, ...payload }),
      message,
    );
    if (!result) return;
    setEditing(null);
    router.refresh();
  };
  return (
    <section className="card" id="apart">
      <div className="row between">
        <h2 className="section-title">Kept apart</h2>
        {!editing && shown.length > 0 && (
          <button className="btn secondary" onClick={() => setEditing({ members: [] })}>
            Add more
          </button>
        )}
      </div>
      {editing ? (
        <ApartForm
          key={editing.id}
          people={people}
          members={editing.members}
          busy={action.busy}
          onSave={(members) => void save('apart_save', { id: editing.id, members }, 'Saved.')}
          onCancel={() => setEditing(null)}
        />
      ) : shown.length ? (
        <>
          <p className="muted">They never draw each other, whatever the repeat rule is.</p>
          <ul className="plain-list apart">
            {shown.map((set) => {
              const names = nameList(set.people.map((p) => p.display_name));
              return (
                <li key={set.id}>
                  <span className="faces" aria-hidden="true">
                    {set.people.slice(0, FACES).map((p) => (
                      <Avatar key={p.id} person={p} />
                    ))}
                  </span>
                  <span className="name">{names}</span>
                  <span className="row">
                    <button
                      className="btn quiet small"
                      aria-label={`Edit ${names}`}
                      disabled={action.busy}
                      onClick={() =>
                        setEditing({ id: set.id, members: set.people.map((p) => p.id) })
                      }
                    >
                      Edit
                    </button>
                    <button
                      className="btn quiet small"
                      aria-label={`Stop keeping ${names} apart`}
                      disabled={action.busy}
                      onClick={() => void save('apart_delete', { id: set.id }, 'Removed.')}
                    >
                      Remove
                    </button>
                  </span>
                </li>
              );
            })}
          </ul>
        </>
      ) : (
        <>
          <p className="muted">
            Got a couple, or siblings who already swap gifts? Keep them apart, and they’ll never
            draw each other.
          </p>
          <div className="row">
            <button className="btn secondary" onClick={() => setEditing({ members: [] })}>
              Keep people apart
            </button>
          </div>
        </>
      )}
      <Feedback {...action} />
    </section>
  );
}
/** Picks the people in one set. */
function ApartForm({
  people,
  members,
  busy,
  onSave,
  onCancel,
}: {
  people: People;
  members: string[];
  busy: boolean;
  onSave: (members: string[]) => void;
  onCancel: () => void;
}) {
  const [picked, setPicked] = useState(new Set(members)),
    [filter, setFilter] = useState('');
  const matching = people.filter((p) =>
    p.display_name.toLowerCase().includes(filter.trim().toLowerCase()),
  );
  const toggle = (id: string) => {
    const next = new Set(picked);
    if (!next.delete(id)) next.add(id);
    setPicked(next);
  };
  return (
    <>
      <p className="muted">Pick everyone who shouldn’t draw each other.</p>
      {people.length > SEARCH_FROM && (
        <input
          type="search"
          aria-label="Search people"
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
        />
      )}
      <div className="chips" role="group" aria-label="People to keep apart">
        {matching.map((p) => (
          <button
            key={p.id}
            type="button"
            className="chip"
            aria-pressed={picked.has(p.id)}
            onClick={() => toggle(p.id)}
          >
            <Person person={p} />
          </button>
        ))}
        {!matching.length && <span className="muted">Nobody matches.</span>}
      </div>
      {picked.size * 2 > people.length && (
        <p className="muted">
          That’s more than half of this server. An exchange needs at least as many other people as
          there are people kept apart.
        </p>
      )}
      <div className="row">
        <button
          type="button"
          className="btn primary"
          disabled={busy || picked.size < 2}
          onClick={() => onSave([...picked])}
        >
          {picked.size < 2 ? 'Pick at least two' : `Keep ${picked.size} apart`}
        </button>
        <button type="button" className="btn secondary" disabled={busy} onClick={onCancel}>
          Cancel
        </button>
      </div>
    </>
  );
}
