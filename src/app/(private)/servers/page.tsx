/**
 * Description:  Servers page. Shows what's going on in each server and what to do next, and lets
 *               the owner add one.
 * Author:       Alex
 * Dependencies: next, server/pages.ts, domain/types.ts, domain/current.ts, domain/event.ts,
 *               domain/progress.ts, domain/recap.ts, components/ui.tsx, components/avatar.tsx,
 *               components/running-exchange.tsx
 * @packageDocumentation
 */
import Link from 'next/link';
import { pageContext, resource } from '@/server/pages';
import type { ExchangeDetail, Group, GroupDetail } from '@/domain/types';
import { runningIn } from '@/domain/current';
import { today } from '@/domain/event';
import { nextStep } from '@/domain/progress';
import { yearOf } from '@/domain/recap';
import { PageHeading, Empty, plural } from '@/components/ui';
import { Avatar, ServerIcon } from '@/components/avatar';
import { Dated, RunningExchange } from '@/components/running-exchange';
/** What to say when "Add to Discord" or removing a server comes back without fully working. */
const NOTICES: Record<string, string> = {
  canceled: 'No server was added.',
  expired: 'That took too long or started in another browser. Choose Add to Discord again.',
  failed: 'Couldn’t add the server. Make sure the bot joined it, then choose Add to Discord again.',
  unavailable: 'Couldn’t reach Discord. Check DISCORD_BOT_TOKEN, then try again.',
  'still-there': 'The server is off this site, but the bot couldn’t leave it. Kick it in Discord.',
};
/** How many people's pictures a card shows. */
const FACES = 4;
export default async function Servers({
  searchParams,
}: {
  searchParams: Promise<{ add?: string }>;
}) {
  const { add = '' } = await searchParams;
  const ctx = await pageContext();
  return (
    <>
      <PageHeading title="Servers" />
      {Object.hasOwn(NOTICES, add) && (
        <p role="status" className="notice">
          {NOTICES[add]}
        </p>
      )}
      {!ctx.groups.length && (
        <Empty title="No servers yet">
          {ctx.owner
            ? 'Add your Discord server to start your first exchange.'
            : 'Ask your server’s admin to add your Discord account.'}
        </Empty>
      )}
      <div className="server-cards">
        {ctx.groups.map((group) => (
          <ServerCard key={group.id} group={group} />
        ))}
        {ctx.owner && (
          <section className="add-server">
            <div>
              <h2 className="section-title">Add a Discord server</h2>
              <p className="muted">
                Pick one on Discord, and you’ll come straight back here to add people. The bot asks
                for no permissions. It only reads the member list and sends DMs.
              </p>
            </div>
            {/* a plain link, since this leaves the site and must not be loaded ahead of time */}
            <a className={`btn ${ctx.groups.length ? 'secondary' : 'primary'}`} href="/auth/bot">
              Add to Discord
            </a>
          </section>
        )}
      </div>
    </>
  );
}
/** Shows one server. Only its admins get the next step, everyone else just gets a link. */
async function ServerCard({ group }: { group: Group }) {
  const serverToday = today(new Date(), true);
  const running = runningIn(group.exchanges, serverToday);
  const [{ members }, main] = await Promise.all([
    resource<GroupDetail>('group', { group_id: group.id }),
    group.admin && running.length
      ? resource<ExchangeDetail>('exchange', { exchange_id: running[0].id })
      : null,
  ]);
  const page = `/servers/${group.id}`,
    people = members.filter((m) => m.active),
    next = main && nextStep(main, serverToday);
  return (
    <section className="card server-card" aria-label={group.name}>
      <header>
        <ServerIcon server={group} size="large" />
        <div>
          <h2>{group.name}</h2>
          <p className="muted">
            {plural(people.length, 'person', 'people')}
            {running.length > 1 && `, ${running.length} exchanges going on`}
          </p>
        </div>
        <span className="faces" aria-hidden="true">
          {people.slice(0, FACES).map((m) => (
            <Avatar key={m.id} person={m} />
          ))}
        </span>
      </header>
      {group.admin && (
        <div className="server-now">
          {main ? (
            <RunningExchange data={main} serverToday={serverToday} />
          ) : (
            <Dated title="Nothing going on">
              {people.length < 2 ? 'Add the people who might take part first.' : lastTime(group)}
            </Dated>
          )}
        </div>
      )}
      <footer>
        {group.admin &&
          (next ? (
            <Link className="btn primary" href={next.href}>
              {next.label}
            </Link>
          ) : people.length < 2 ? (
            <Link className="btn primary" href={`${page}?tab=people`}>
              Add people
            </Link>
          ) : (
            <Link className="btn primary" href={`${page}?tab=new`}>
              Start an exchange
            </Link>
          ))}
        <Link className="btn secondary" href={page}>
          Open server
        </Link>
      </footer>
    </section>
  );
}
/** Writes when a server's last exchange was, going by the year. */
function lastTime({ exchanges }: Group) {
  const last = [...exchanges].sort((a, b) => b.sequence - a.sequence)[0];
  const year = last && yearOf(last);
  return !last
    ? 'No exchanges yet.'
    : `The last exchange was ${year ? `in ${year}` : `${last.name}`}.`;
}
