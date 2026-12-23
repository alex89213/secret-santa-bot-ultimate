/**
 * Description:  A server's own page. Admins get what's going on, past years and people in one
 *               place, with a page each for a new exchange, editing people and adding a past year.
 * Author:       Alex
 * Dependencies: next, zod, server/pages.ts, domain/types.ts, components/ui.tsx,
 *               components/avatar.tsx, components/group-admin.tsx,
 *               app/(private)/servers/[id]/overview.tsx
 * @packageDocumentation
 */
import { notFound } from 'next/navigation';
import { z } from 'zod';
import { pageContext, resource } from '@/server/pages';
import type { GroupDetail } from '@/domain/types';
import { PageHeading, ExchangeList, Empty, plural } from '@/components/ui';
import { ServerIcon } from '@/components/avatar';
import { NewExchange, NewPastYear, People } from '@/components/group-admin';
import { Overview, PeopleCard } from './overview';
/** Anything else after `?tab=` opens the overview, including tabs this page used to have. */
const TITLES: Record<string, string> = {
  people: 'People',
  new: 'New exchange',
  year: 'Add a past year',
};
export default async function ServerPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ tab?: string }>;
}) {
  const [{ id }, { tab = '' }] = await Promise.all([params, searchParams]);
  if (!z.uuid().safeParse(id).success) notFound();
  const [data, ctx] = await Promise.all([
    resource<GroupDetail>('group', { group_id: id }),
    pageContext(),
  ]);
  const { group, exchanges, admin } = data;
  if (admin && Object.hasOwn(TITLES, tab))
    return (
      <>
        <PageHeading
          title={TITLES[tab]}
          crumbs={[
            { href: '/servers', label: 'Servers' },
            { href: `/servers/${id}`, label: group.name },
          ]}
        />
        {tab === 'people' ? (
          <People data={data} owner={ctx.owner} />
        ) : tab === 'new' ? (
          <div className="grid-lead">
            <NewExchange groupId={id} />
            <section className="card">
              <h2 className="section-title">What comes next</h2>
              <ol className="mini-wishes">
                <li>Pick who’s taking part.</li>
                <li>Draw names, and look over the draw if you want.</li>
                <li>Lock in the matches, then send everyone their DM.</li>
              </ol>
            </section>
          </div>
        ) : (
          <NewPastYear data={data} />
        )}
      </>
    );
  if (admin) return <Overview data={data} owner={ctx.owner} />;
  const people = data.members.filter((m) => m.active);
  const live = exchanges.filter((e) => !e.historical);
  return (
    <>
      <PageHeading
        title={group.name}
        crumbs={[{ href: '/dashboard', label: 'Home' }]}
        meta={
          <span className="with-icon">
            <ServerIcon server={group} size="small" />
            {plural(people.length, 'person', 'people')}
          </span>
        }
      />
      <div className="board server-board">
        {live.length ? (
          <section className="stack">
            <h2 className="section-title">Exchanges</h2>
            <ExchangeList exchanges={live} />
          </section>
        ) : (
          <Empty title="No exchanges yet">Your server’s admin hasn’t started one.</Empty>
        )}
        <PeopleCard people={people} />
      </div>
    </>
  );
}
