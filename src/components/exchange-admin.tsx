/**
 * Description:  Admin tools for an exchange: progress steps, picking people, drawing names, locking
 *               in, checking matches, sending them and getting ready for the day.
 * Author:       Alex
 * Dependencies: react, next, domain/types.ts, components/api.ts, components/feedback.tsx,
 *               components/confirm.tsx, components/delete.tsx, components/chain-inspector.tsx,
 *               components/event-editor.tsx, components/exchange-notifications.tsx,
 *               components/exchange-settings.tsx, components/past-year-editor.tsx,
 *               components/people-table.tsx, components/steps.tsx, components/ui.tsx,
 *               components/wishlist-reminder.tsx, components/avatar.tsx, components/hat-draw.tsx,
 *               components/motion.ts, domain/draw.ts, domain/progress.ts
 * @packageDocumentation
 */
'use client';
import { useState, useTransition } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import type { ApartSet, Exchange, ExchangeDetail, Member, WishlistStatus } from '@/domain/types';
import { tooManyApart, type Pair } from '@/domain/draw';
import { stepsDone } from '@/domain/progress';
import { api, useAction } from './api';
import { Feedback } from './feedback';
import { ConfirmButton } from './confirm';
import { Person } from './avatar';
import { DeleteExchange } from './delete';
import { HatDraw } from './hat-draw';
import { sleep } from './motion';
import { ChainInspector } from './chain-inspector';
import { EventEditor } from './event-editor';
import { SendMatches, useSending } from './exchange-notifications';
import { ExchangeSettings } from './exchange-settings';
import { PastYearEditor } from './past-year-editor';
import { PeopleTable } from './people-table';
import { Steps } from './steps';
import { nameList } from './ui';
import { WishlistReminder } from './wishlist-reminder';
const repeatText = (n: number) => (n === 1 ? '1 match repeats' : `${n} matches repeat`);
/**
 * Shows everything an admin can do with an exchange, or the past year tools for a past year. The
 * admin's own match stays off this page, so it's safe to open around others.
 */
export function ExchangeAdmin({
  data,
  members,
  exchanges,
  apart,
  wishlists,
  hasMatch,
}: {
  /** The exchange without the admin's own match. */
  data: ExchangeDetail;
  members: Member[];
  exchanges: Exchange[];
  /** People in this server who never draw each other. */
  apart: ApartSet[];
  /** Wishlist status for a running exchange, or null once it's done. */
  wishlists: WishlistStatus | null;
  /** True when the admin has a match of their own to link to. */
  hasMatch: boolean;
}) {
  const { exchange: e } = data;
  if (e.historical) return <PastYearAdmin data={data} members={members} exchanges={exchanges} />;
  return (
    <div className="grid-lead" role="region" aria-label="Exchange administration">
      {e.status === 'draft' ? (
        <Drawing
          key={data.participants
            .map((p) => p.id)
            .sort()
            .join(':')}
          data={data}
          members={members}
          apart={apart}
        />
      ) : (
        <Matched key={`${e.id}:${e.status}:${e.revision}`} data={data} wishlists={wishlists} />
      )}
      <div className="stack loose">
        {e.status !== 'completed' && (
          <section className="card tools">
            <h2 className="section-title">On the day</h2>
            {e.status === 'finalized' && (
              <div className="tool-row">
                <span>
                  <b>Party page</b>
                  <span className="muted">
                    Put it on a big screen to pick who opens next and reveal who gave it.
                  </span>
                </span>
                <Link
                  className="btn secondary"
                  href={`/party/${e.id}`}
                  aria-label="Open the party page"
                >
                  Open
                </Link>
              </div>
            )}
            <EventEditor exchange={e} />
            <FinishUp exchange={e} />
          </section>
        )}
        {e.status === 'draft' && wishlists && wishlists.people.length > 0 && (
          <WishlistReminder exchangeId={e.id} status={wishlists} />
        )}
        <ExchangeSettings exchange={e} />
        {hasMatch && (
          <section className="card tools" aria-label="Your own match">
            <div className="tool-row">
              <span>
                <b>Your own match</b>
                <span className="muted">
                  Kept off this page, so it’s safe to open around others.
                </span>
              </span>
              <Link
                className="btn secondary"
                href={`/exchanges/${e.id}`}
                aria-label="Open your own match"
              >
                Open
              </Link>
            </div>
          </section>
        )}
      </div>
    </div>
  );
}
/** Shows picking people and drawing names. */
function Drawing({
  data,
  members,
  apart,
}: {
  data: ExchangeDetail;
  members: Member[];
  apart: ApartSet[];
}) {
  const saved = data.participants.map((p) => p.id);
  const [selected, setSelected] = useState(saved);
  const changed = selected.length !== saved.length || selected.some((id) => !saved.includes(id));
  return (
    <div className="stack loose">
      <section className="card status-card">
        <Steps done={stepsDone(data)} />
        <DrawCard data={data} apart={apart} unsavedPeople={changed} />
      </section>
      <PeoplePicker data={data} members={members} selected={selected} setSelected={setSelected} />
    </div>
  );
}
/** Shows sending matches, and how each person is doing. */
function Matched({ data, wishlists }: { data: ExchangeDetail; wishlists: WishlistStatus | null }) {
  const sending = useSending(data),
    [checking, setChecking] = useState(false);
  const finished = data.exchange.status === 'completed';
  const check = !checking && (
    <button type="button" className="btn secondary" onClick={() => setChecking(true)}>
      Check matches
    </button>
  );
  return (
    <div className="stack loose">
      <section className="card status-card" aria-label="Progress">
        <Steps done={finished ? 5 : sending.complete ? 4 : 3} />
        {finished ? (
          <>
            <div className="stack">
              <h2 className="section-title">All done</h2>
              <p className="muted">
                Everyone in the server can see who gave to whom. These matches count when the next
                draw avoids repeats.
              </p>
            </div>
            <div className="row">
              <Link className="btn primary" href={`/exchanges/${data.exchange.id}`}>
                Look back
              </Link>
              {check}
            </div>
          </>
        ) : (
          <SendMatches data={data} sending={sending}>
            {check}
          </SendMatches>
        )}
      </section>
      {checking && <ChainInspector data={data} />}
      <PeopleTable data={data} deliveries={sending.status.deliveries} wishlists={wishlists} />
    </div>
  );
}
/**
 * Draws names, redraws, and locks in the draw. Locking in sends the time of the draw on screen, so
 * it fails if someone redrew in the meantime.
 */
function DrawCard({
  data,
  apart,
  unsavedPeople,
}: {
  data: ExchangeDetail;
  apart: ApartSet[];
  unsavedPeople: boolean;
}) {
  const router = useRouter(),
    action = useAction();
  const { exchange: e } = data,
    report = data.validation?.report,
    // the old draw stays on screen until the page has the new one, so keep it from being locked in
    [refreshing, refresh] = useTransition(),
    [drawing, setDrawing] = useState(false);
  const names = new Map(data.participants.map((p) => [p.id, p.display_name]));
  const sets = apart
      .map((set) => [...names.keys()].filter((id) => set.members.includes(id)))
      .filter((set) => set.length > 1),
    tooMany = tooManyApart([...names.keys()], sets);
  const listed = (ids: string[]) => nameList(ids.map((id) => names.get(id)!));
  const run = async (fn: () => Promise<unknown>, message: string) => {
    await action.run(fn, message);
    refresh(() => router.refresh());
  };
  return (
    <>
      <h2 className="section-title">{data.candidate_available ? 'Draw ready' : 'Draw names'}</h2>
      {drawing ? (
        <HatDraw people={data.participants} />
      ) : data.candidate_available && report ? (
        <>
          <p className={`check-line ${report.valid ? '' : 'warn'}`}>
            <i aria-hidden="true">{report.valid ? '✓' : '!'}</i>
            <span>
              {!report.valid
                ? 'This draw didn’t pass its checks. Redraw before locking in.'
                : report.historicalRepeats === 0
                  ? 'Everyone gives and gets one gift, with no repeats from past years.'
                  : `Everyone gives and gets one gift. ${repeatText(report.historicalRepeats)} ${
                      e.mode === 'recent'
                        ? 'an older year, which this repeat rule allows.'
                        : data.validation?.optimal === false
                          ? 'a past year, the fewest found in the time available.'
                          : 'a past year, the fewest possible.'
                    }`}
            </span>
          </p>
          <p className="meta">
            Locking in is permanent. Nobody is messaged until you send matches.
          </p>
        </>
      ) : (
        <p className="muted">
          {data.participants.length < 2
            ? 'Pick at least two people, then draw names.'
            : `Draw names for ${data.participants.length} people. You can check the draw before locking it in.`}
        </p>
      )}
      {sets.length > 0 && (
        <p className={tooMany ? 'check-line warn' : 'meta'}>
          {tooMany && <i aria-hidden="true">!</i>}
          <span>
            {tooMany
              ? `${listed(tooMany)} are kept apart, but they’re more than half of this exchange. Add more people, or `
              : `Kept apart: ${sets.map(listed).join('; ')}. `}
            <Link className="btn link" href={`/servers/${e.group_id}#apart`}>
              {tooMany ? 'change who’s kept apart' : 'Change'}
            </Link>
            {tooMany && '.'}
          </span>
        </p>
      )}
      {unsavedPeople && (
        <p className="notice">
          Save or undo your changes to the people below before drawing or locking in matches.
        </p>
      )}
      {data.candidate_available && !drawing && !unsavedPeople && (
        // start over with nothing shown when there's a new draw
        <ChainInspector
          embedded
          key={`${data.exchange.revision}:${data.validation?.created_at}`}
          data={data}
        />
      )}
      <div className="row">
        {data.candidate_available && (
          <ConfirmButton
            className="btn primary"
            label="Lock in matches"
            title="Lock in these matches?"
            body={
              <>
                <p>
                  Matches can’t be changed after this. Everyone can see their own match on the site.
                </p>
                <p>Discord DMs go out only when you choose “Send everyone their match”.</p>
              </>
            }
            confirmLabel="Lock in"
            disabled={action.busy || refreshing || unsavedPeople || !report?.valid}
            onConfirm={() =>
              run(
                () =>
                  api('finalize', {
                    exchange_id: e.id,
                    candidate_created_at: data.validation?.created_at,
                  }),
                'Matches locked in.',
              )
            }
          />
        )}
        <button
          className={data.candidate_available ? 'btn secondary' : 'btn primary'}
          disabled={
            action.busy || refreshing || unsavedPeople || data.participants.length < 2 || !!tooMany
          }
          onClick={async () => {
            setDrawing(true);
            await run(async () => {
              const [draw] = await Promise.all([
                api('generate', { exchange_id: e.id }),
                // drawing is nearly instant, so give everyone time to hop into the hat
                sleep(1900),
              ]);
              return draw;
            }, '');
            setDrawing(false);
          }}
        >
          {action.busy ? 'Drawing…' : data.candidate_available ? 'Redraw' : 'Draw names'}
        </button>
      </div>
      <Feedback {...action} />
    </>
  );
}
/** Picks who takes part. Saving a different group clears the current draw. */
function PeoplePicker({
  data,
  members,
  selected,
  setSelected,
}: {
  data: ExchangeDetail;
  members: Member[];
  selected: string[];
  setSelected: (ids: string[]) => void;
}) {
  const router = useRouter(),
    action = useAction();
  const saved = data.participants.map((p) => p.id);
  const [query, setQuery] = useState('');
  const eligible = members.filter((m) => m.active);
  const visible = eligible.filter((m) =>
    m.display_name.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase()),
  );
  const changed = selected.length !== saved.length || selected.some((id) => !saved.includes(id));
  return (
    <section className="card">
      <div className="row between">
        <h2 className="section-title">
          People{' '}
          <span className="meta">
            · {selected.length} of {eligible.length} selected
          </span>
        </h2>
        <span className="row">
          <button
            className="btn quiet small"
            onClick={() => setSelected(eligible.map((m) => m.id))}
          >
            Everyone
          </button>
          <button className="btn quiet small" onClick={() => setSelected([])}>
            Nobody
          </button>
        </span>
      </div>
      {eligible.length >= 12 && (
        <label className="field">
          <span>Find someone</span>
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search names"
          />
        </label>
      )}
      {visible.length === 0 && <p className="muted">No matching people.</p>}
      <div className="checklist">
        {visible.map((m) => (
          <label className="choice" key={m.id}>
            <input
              type="checkbox"
              checked={selected.includes(m.id)}
              onChange={(ev) =>
                setSelected(
                  ev.target.checked ? [...selected, m.id] : selected.filter((id) => id !== m.id),
                )
              }
            />
            <Person person={m} />
          </label>
        ))}
      </div>
      {changed && (
        <div className="row">
          <button
            className="btn primary"
            disabled={action.busy}
            onClick={async () => {
              await action.run(
                () => api('participants_set', { exchange_id: data.exchange.id, members: selected }),
                data.candidate_available ? 'Saved. Draw names again for the new group.' : 'Saved.',
              );
              router.refresh();
            }}
          >
            Save people
          </button>
          <button className="btn secondary" onClick={() => setSelected(saved)}>
            Undo
          </button>
        </div>
      )}
      <Feedback {...action} />
    </section>
  );
}
/** Marks an exchange as done, once its matches are locked in. */
function FinishUp({ exchange: e }: { exchange: Exchange }) {
  const router = useRouter(),
    action = useAction();
  if (e.status !== 'finalized') return null;
  return (
    <>
      <div className="tool-row">
        <span>
          <b>Finish up</b>
          <span className="muted">
            Once every gift is open. Everyone’s Home page then shows who gave to whom.
          </span>
        </span>
        <ConfirmButton
          label="Mark as done"
          title="Mark this exchange as done?"
          body={
            <p>
              Everyone in the server will see who gave to whom, so wait until every gift is open.
              This can’t be undone. Any unsent match DMs will be cancelled.
            </p>
          }
          confirmLabel="Mark as done"
          disabled={action.busy}
          onConfirm={async () => {
            await action.run(
              () => api('exchange_status', { exchange_id: e.id, status: 'completed' }),
              '',
            );
            router.refresh();
          }}
        />
      </div>
      <Feedback {...action} />
    </>
  );
}
/**
 * Edits or deletes a past year. Its matches are only loaded after the admin confirms, since editing
 * shows all of them.
 */
function PastYearAdmin({
  data,
  members,
  exchanges,
}: {
  data: ExchangeDetail;
  members: Member[];
  exchanges: Exchange[];
}) {
  const action = useAction(),
    [matches, setMatches] = useState<Pair[] | null>(null);
  return (
    <section className="stack loose" aria-label="Past year administration">
      {matches ? (
        <PastYearEditor
          groupId={data.exchange.group_id}
          members={members}
          exchanges={exchanges}
          existing={{
            id: data.exchange.id,
            name: data.exchange.name,
            participantIds: data.participants.map((p) => p.id),
            matches,
          }}
          onDone={() => setMatches(null)}
        />
      ) : (
        <section className="card">
          <h2 className="section-title">Who gave to whom</h2>
          <p className="muted">
            {data.exchange.history_complete
              ? 'Every match from this year is saved.'
              : 'Some matches from this year are missing.'}{' '}
            Draws use past matches to avoid repeats.
          </p>
          <div className="row">
            <ConfirmButton
              label="Edit this year"
              title="Show who gave to whom?"
              body={<p>Editing shows every match saved for {data.exchange.name}.</p>}
              confirmLabel="Show and edit"
              disabled={action.busy}
              onConfirm={async () => {
                const saved = await action.run(
                  () => api<Pair[]>('history_matches', { exchange_id: data.exchange.id }),
                  '',
                );
                if (saved) setMatches(saved);
              }}
            />
          </div>
          <Feedback {...action} />
        </section>
      )}
      <DeleteExchange exchange={data.exchange} />
    </section>
  );
}
