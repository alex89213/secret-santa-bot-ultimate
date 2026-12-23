/**
 * Description:  Home page. Shows the exchange that matters most right now in full, with tags for
 *               switching to any others. Between exchanges, it looks back at the last one.
 * Author:       Alex
 * Dependencies: next, server/pages.ts, domain/types.ts, domain/current.ts, domain/event.ts,
 *               components/ui.tsx, components/decor.tsx, components/own-wishes.tsx,
 *               app/(private)/exchange-view.tsx
 * @packageDocumentation
 */
import Link from 'next/link';
import { pageContext, resource } from '@/server/pages';
import type { SantaQuestion, WishlistItem } from '@/domain/types';
import { currentExchanges, finishedExchanges, isRunning } from '@/domain/current';
import { today } from '@/domain/event';
import { PageHeading, ExchangeList, ServerName, plural, wishCount } from '@/components/ui';
import { OpenHatArt } from '@/components/decor';
import { OwnWishes } from '@/components/own-wishes';
import { ExchangeView } from '../exchange-view';
export default async function Home() {
  const ctx = await pageContext();
  const joined = ctx.groups.filter((g) => g.own_member_id);
  const running = currentExchanges(ctx.groups, today(new Date(), true));
  const finished = finishedExchanges(ctx.groups);
  // an admin who isn't in any exchange still sees one that's going on
  const main =
    running[0]?.exchange ??
    ctx.groups
      .filter((g) => g.admin)
      .flatMap((g) => g.exchanges)
      .find(isRunning) ??
    finished[0];
  // looking back at an exchange already lists the earlier ones from its server
  const others =
    main?.status === 'completed' ? finished.filter((e) => e.group_id !== main.group_id) : finished;
  const [questions, wishes] = await Promise.all([
    resource<SantaQuestion[]>('questions'),
    // only the page without an exchange lists wishes, and only when there's a single list
    main || joined.length !== 1
      ? []
      : resource<WishlistItem[]>('wishlist', { group_id: joined[0].id }),
  ]);
  const own = ctx.groups.filter((g) => g.admin);
  const manages = own.length
    ? {
        href: own.length === 1 ? `/servers/${own[0].id}` : '/servers',
        label: 'Start an exchange',
      }
    : ctx.owner && { href: '/servers', label: 'Add a server' };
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
          <div className="board waiting">
            <section className="card hat-card">
              <div className="hat-ring quiet" aria-hidden="true">
                <OpenHatArt />
              </div>
              <h2>{ctx.groups.length ? 'The hat is empty' : 'You’re not in a server yet'}</h2>
              <p className="muted">
                {ctx.groups.length
                  ? 'When an admin starts an exchange that includes you, it shows up here.'
                  : 'Ask your server’s admin to add your Discord account. Your exchanges show up here after that.'}
              </p>
              {manages && (
                <Link className="btn primary" href={manages.href}>
                  {manages.label}
                </Link>
              )}
            </section>
            {ctx.groups.length > 0 && (
              <div className="board-side">
                {joined.length === 1 && (
                  <OwnWishes groupId={joined[0].id} items={wishes} status="draft" />
                )}
                {joined.length > 1 && (
                  <section className="card">
                    <h2 className="section-title">Your wishlists</h2>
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
                <section className="card">
                  <h2 className="section-title">Your servers</h2>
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
                </section>
              </div>
            )}
          </div>
        </>
      )}
      {others.length > 0 && (
        <section className="stack">
          <h2 className="section-title">Finished exchanges</h2>
          <ExchangeList exchanges={others} />
        </section>
      )}
    </>
  );
}
