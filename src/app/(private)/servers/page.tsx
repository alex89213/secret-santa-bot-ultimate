/**
 * Description:  Servers page listing the person's servers, where the owner adds one.
 * Author:       Alex
 * Dependencies: next, server/pages.ts, domain/types.ts, components/ui.tsx
 * @packageDocumentation
 */
import Link from 'next/link';
import { pageContext } from '@/server/pages';
import type { Group } from '@/domain/types';
import { PageHeading, Empty, ServerName, plural } from '@/components/ui';
/** What to say when "Add to Discord" or removing a server comes back without fully working. */
const NOTICES: Record<string, string> = {
  canceled: 'No server was added.',
  expired: 'That took too long or started in another browser. Choose Add to Discord again.',
  failed: 'Couldn’t add the server. Make sure the bot joined it, then choose Add to Discord again.',
  unavailable: 'Couldn’t reach Discord. Check DISCORD_BOT_TOKEN, then try again.',
  'still-there': 'The server is off this site, but the bot couldn’t leave it. Kick it in Discord.',
};
/** Writes how many exchanges a server has had on this site. */
function exchangeCount(group: Group) {
  const count = group.exchanges.filter((e) => !e.historical).length;
  return count ? plural(count, 'exchange') : 'no exchanges yet';
}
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
      <div className="grid-lead">
        <section className="stack">
          {ctx.groups.length ? (
            <ul className="plain-list">
              {ctx.groups.map((g) => (
                <li key={g.id}>
                  <Link className="row-link" href={`/servers/${g.id}`}>
                    <ServerName
                      server={g}
                      meta={`${plural(g.member_count, 'member')}, ${exchangeCount(g)}`}
                    />
                    {g.admin && <span className="pill">Admin</span>}
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <Empty title="No servers yet">
              {ctx.owner
                ? 'Add your Discord server to start your first exchange.'
                : 'Ask your server’s admin to add your Discord account.'}
            </Empty>
          )}
        </section>
        {ctx.owner && (
          <section className="card">
            <h2 className="section-title">Add a Discord server</h2>
            <p className="muted">
              Pick a server on Discord, and you’ll come straight back here to add people. You need
              permission to manage that server.
            </p>
            {/* a plain link, since this leaves the site and must not be loaded ahead of time */}
            <a className="btn primary" href="/auth/bot">
              Add to Discord
            </a>
            <p className="meta">
              The bot asks for no permissions. It only reads the member list and sends DMs.
            </p>
          </section>
        )}
      </div>
    </>
  );
}
