/**
 * Description:  A server at a glance for its admins: what's going on, earlier years, people
 *               and who's kept apart.
 * Author:       Alex
 * Dependencies: next, server/pages.ts, domain/types.ts, domain/current.ts, domain/event.ts,
 *               domain/progress.ts, domain/recap.ts, components/ui.tsx, components/avatar.tsx,
 *               components/decor.tsx, components/delete.tsx, components/keep-apart.tsx,
 *               components/running-exchange.tsx
 * @packageDocumentation
 */
import Link from 'next/link';
import { resource } from '@/server/pages';
import type { Exchange, ExchangeDetail, GroupDetail, Member } from '@/domain/types';
import { isRunning, runningIn } from '@/domain/current';
import { today } from '@/domain/event';
import { nextStep } from '@/domain/progress';
import { yearOf } from '@/domain/recap';
import { PageHeading, YearBadge, nameList, plural } from '@/components/ui';
import { Avatar, ServerIcon } from '@/components/avatar';
import { TreeArt } from '@/components/decor';
import { DeleteServer } from '@/components/delete';
import { KeepApart } from '@/components/keep-apart';
import { Dated, RunningExchange } from '@/components/running-exchange';
/** How many people show before the rest are only counted. */
const SHOWN = 10;
/** Shows a server's overview. Only the owner can remove the server. */
export async function Overview({ data, owner }: { data: GroupDetail; owner: boolean }) {
  const { group, exchanges } = data,
    page = `/servers/${group.id}`,
    serverToday = today(new Date(), true);
  const running = await Promise.all(
    runningIn(exchanges, serverToday).map((e) =>
      resource<ExchangeDetail>('exchange', { exchange_id: e.id }),
    ),
  );
  const past = exchanges.filter((e) => !isRunning(e)).sort((a, b) => b.sequence - a.sequence);
  const people = data.members.filter((m) => m.active),
    ready = people.length > 1;
  return (
    <>
      <PageHeading
        title={group.name}
        icon={<ServerIcon server={group} size="large" />}
        crumbs={[{ href: '/servers', label: 'Servers' }]}
        meta={`${plural(people.length, 'person', 'people')}, ${
          exchanges.length ? `${plural(exchanges.length, 'exchange')} so far` : 'no exchanges yet'
        }`}
        aside={
          running.length > 0 && (
            <Link className="btn secondary" href={`${page}?tab=new`}>
              New exchange
            </Link>
          )
        }
      />
      <div className="stack">
        {running.map((exchange) => {
          const next = nextStep(exchange, serverToday),
            manage = `/exchanges/${exchange.exchange.id}/manage`;
          return (
            <section key={exchange.exchange.id} className="card now" aria-label="Going on now">
              <RunningExchange
                data={exchange}
                serverToday={serverToday}
                actions={
                  <div className="row">
                    <Link className="btn primary" href={next.href}>
                      {next.label}
                    </Link>
                    {next.href !== manage && (
                      <Link className="btn secondary" href={manage}>
                        Manage
                      </Link>
                    )}
                  </div>
                }
              />
            </section>
          );
        })}
        {!running.length && (
          <section className="card now">
            <div className="row between">
              <Dated title={past.length ? 'The hat is empty' : 'Ready for the first one'}>
                {ready
                  ? 'Name it, pick who’s in, and draw names.'
                  : 'Add the people who might take part, then start an exchange.'}
              </Dated>
              <Link className="btn primary" href={`${page}?tab=${ready ? 'new' : 'people'}`}>
                {ready ? 'Start an exchange' : 'Add people'}
              </Link>
            </div>
          </section>
        )}
      </div>
      <div className="board server-board">
        <div className="server-side">
          {past.length ? (
            <section className="stack">
              <div className="row between">
                <h2 className="section-title">Past years</h2>
                <Link className="btn secondary" href={`${page}?tab=year`}>
                  Add a past year
                </Link>
              </div>
              <ul className="plain-list years">
                {past.map((e) => (
                  <PastYear key={e.id} exchange={e} />
                ))}
              </ul>
              <p className="muted">Draws use these to avoid repeats.</p>
            </section>
          ) : (
            <section className="no-years">
              <TreeArt />
              <h2 className="section-title">Has your group done this before?</h2>
              <p className="muted">Add those years, and draws can avoid the same matches.</p>
              <Link className="btn secondary" href={`${page}?tab=year`}>
                Add a past year
              </Link>
            </section>
          )}
          {people.length > 2 && <KeepApart groupId={group.id} people={people} sets={data.apart} />}
        </div>
        <PeopleCard people={people} page={page} />
      </div>
      {owner && <DeleteServer group={group} />}
    </>
  );
}
/** Shows an earlier exchange with a link to edit it. */
function PastYear({ exchange: e }: { exchange: Exchange }) {
  return (
    <li>
      <Link className="row-link" href={`/exchanges/${e.id}`}>
        <YearBadge year={yearOf(e)} />
        <span className="two-lines">
          <span className="name">{e.name}</span>
          <span className="meta">
            {e.historical && !e.history_complete ? 'Some matches missing' : 'Every match on record'}
          </span>
        </span>
      </Link>
      <Link
        className="btn quiet small"
        href={`/exchanges/${e.id}/manage`}
        aria-label={`${e.historical ? 'Edit' : 'Manage'} ${e.name}`}
      >
        {e.historical ? 'Edit' : 'Manage'}
      </Link>
    </li>
  );
}
/** Shows the server's people as faces, with a ring around its admins. */
export function PeopleCard({
  people,
  page,
}: {
  people: Member[];
  /** The server's page, for links that edit its people. Leave it out for anyone but an admin. */
  page?: string;
}) {
  const admins = people.filter((m) => m.role === 'admin');
  // the last spot says how many more there are
  const shown = people.length > SHOWN ? people.slice(0, SHOWN - 1) : people;
  return (
    <section className="card">
      <h2 className="section-title">People</h2>
      {admins.length > 0 && (
        <p className="muted">
          {nameList(admins.map((m) => m.display_name))} can manage this server.
        </p>
      )}
      {people.length > 0 && (
        <ul className="face-grid">
          {shown.map((m) => (
            <li key={m.id} className={m.role === 'admin' ? 'admin' : undefined}>
              <Avatar person={m} size="medium" />
              <span className="name">{m.display_name}</span>
            </li>
          ))}
          {shown.length < people.length && (
            <li>
              <span className="avatar medium" aria-hidden="true">
                +{people.length - shown.length}
              </span>
              <span className="name">more</span>
            </li>
          )}
        </ul>
      )}
      {page && (
        <div className="row">
          <Link className="btn secondary" href={`${page}?tab=people#add`}>
            Add people
          </Link>
          {people.length > 0 && (
            <Link className="btn secondary" href={`${page}?tab=people`}>
              Edit people
            </Link>
          )}
        </div>
      )}
    </section>
  );
}
