/**
 * Description:  Home page. Shows the exchange that matters most right now in full, with tags for
 *               switching to any others.
 * Author:       Alex
 * Dependencies: next, server/pages.ts, domain/types.ts, domain/current.ts, domain/event.ts,
 *               components/ui.tsx, app/(private)/exchange-view.tsx
 * @packageDocumentation
 */
import Link from 'next/link';
import { pageContext, resource } from '@/server/pages';
import type { SantaQuestion, WishlistItem } from '@/domain/types';
import { currentExchanges, isRunning } from '@/domain/current';
import { today } from '@/domain/event';
import {
  PageHeading,
  Empty,
  ExchangeList,
  ServerName,
  WishlistList,
  plural,
  wishCount,
} from '@/components/ui';
import { ExchangeView } from '../exchange-view';
export default async function Home() {
  const ctx = await pageContext();
  const joined = ctx.groups.filter((g) => g.own_member_id);
  const running = currentExchanges(ctx.groups, today(new Date(), true));
  // an admin who isn't in any exchange still sees one that's going on
  const main =
    running[0]?.exchange ??
    ctx.groups
      .filter((g) => g.admin)
      .flatMap((g) => g.exchanges)
      .find(isRunning);
  const finished = ctx.groups
    .flatMap((g) => g.exchanges)
    .filter((e) => e.joined && !e.historical && e.status === 'completed')
    .sort((a, b) => b.sequence - a.sequence);
  const [questions, lists] = await Promise.all([
    resource<SantaQuestion[]>('questions'),
    // only the page without an exchange lists wishes
    main
      ? []
      : Promise.all(joined.map((g) => resource<WishlistItem[]>('wishlist', { group_id: g.id }))),
  ]);
  return (
    <>
      {ctx.setup_available && (
        <p className="notice">
          This site has no owner yet. Sign in with the Discord account that owns the bot. If that’s
          this one, check DISCORD_BOT_TOKEN in the site’s settings, then reload.
        </p>
      )}
      {questions.length > 0 && (
        <p className="notice asked">
          <span>
            Your Santa has {questions.length === 1 ? 'a question' : `${questions.length} questions`}{' '}
            for you.
          </span>
          <Link className="btn link" href="/wishlist">
            Answer
          </Link>
        </p>
      )}
      {main ? (
        <ExchangeView id={main.id} ctx={ctx} />
      ) : (
        <>
          <PageHeading title="Your exchanges" />
          <Empty title="No exchanges right now">
            {ctx.groups.length
              ? 'When an admin starts an exchange that includes you, it shows up here.'
              : 'Ask your server’s admin to add your Discord account.'}
          </Empty>
          <div className="grid-2">
            <section className="stack">
              <div className="row between">
                <h2 className="section-title">Servers</h2>
                {ctx.owner && (
                  <Link className="btn link" href="/servers">
                    Add a server
                  </Link>
                )}
              </div>
              {ctx.groups.length ? (
                <ul className="plain-list">
                  {ctx.groups.map((g) => (
                    <li key={g.id}>
                      <Link className="row-link" href={`/servers/${g.id}`}>
                        <ServerName server={g} meta={plural(g.member_count, 'member')} />
                        {g.admin && <span className="pill">Admin</span>}
                      </Link>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="muted">You’re not in any servers yet.</p>
              )}
            </section>
            {joined.length === 1 && (
              <section className="stack">
                <div className="row between">
                  <h2 className="section-title">My wishlist</h2>
                  <Link className="btn link" href="/wishlist">
                    {lists[0].length ? 'Edit' : 'Add wishes'}
                  </Link>
                </div>
                <WishlistList items={lists[0].slice(0, 5)} compact />
              </section>
            )}
            {joined.length > 1 && (
              <section className="stack">
                <h2 className="section-title">My wishlists</h2>
                <ul className="plain-list">
                  {joined.map((group) => (
                    <li key={group.id}>
                      <Link className="row-link" href={`/wishlist/${group.id}`}>
                        <ServerName server={group} meta={wishCount(group.wish_count)} />
                      </Link>
                    </li>
                  ))}
                </ul>
              </section>
            )}
          </div>
        </>
      )}
      {finished.length > 0 && (
        <section className="stack">
          <h2 className="section-title">Finished exchanges</h2>
          <ExchangeList exchanges={finished} />
        </section>
      )}
    </>
  );
}
