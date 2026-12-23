/**
 * Description:  Home page. Shows the exchange that matters most right now in full, with any others
 *               listed below it.
 * Author:       Alex
 * Dependencies: next, server/pages.ts, domain/types.ts, domain/event.ts, components/ui.tsx,
 *               components/avatar.tsx, components/decor.tsx, components/gift-day.tsx,
 *               components/match-board.tsx, components/own-wishes.tsx,
 *               components/keep-first.tsx, components/random.ts, components/snowy-mountain.tsx
 * @packageDocumentation
 */
import Link from 'next/link';
import { openTags, pageContext, resource } from '@/server/pages';
import type { ExchangeDetail, SantaQuestion, WishlistItem } from '@/domain/types';
import { longDate, today } from '@/domain/event';
import { formatMoney } from '@/domain/money';
import {
  PageHeading,
  Empty,
  ExchangeList,
  Status,
  WishlistList,
  budgetText,
  plural,
} from '@/components/ui';
import { Avatar } from '@/components/avatar';
import { OpenHatArt } from '@/components/decor';
import { GiftDay } from '@/components/gift-day';
import { KeepFirst } from '@/components/keep-first';
import { MatchBoard } from '@/components/match-board';
import { OwnWishes } from '@/components/own-wishes';
import { newSeed } from '@/components/random';
import { SnowyMountain } from '@/components/snowy-mountain';
/** Puts exchanges with a match first, then ones the person is in, then the soonest date. */
function byImportance(a: ExchangeDetail, b: ExchangeDetail) {
  const rank = (d: ExchangeDetail) => (d.recipient ? 0 : d.own_member_id ? 1 : 2);
  return (
    rank(a) - rank(b) ||
    (a.exchange.opens_on ?? '9999').localeCompare(b.exchange.opens_on ?? '9999')
  );
}
export default async function Home() {
  const ctx = await pageContext();
  const joined = ctx.groups.filter((g) => g.own_member_id);
  const current = ctx.groups
    .flatMap((g) => g.exchanges)
    .filter((e) => !e.historical && e.status !== 'completed');
  const finished = ctx.groups
    .flatMap((g) => g.exchanges)
    .filter((e) => !e.historical && e.status === 'completed')
    .sort((a, b) => b.sequence - a.sequence);
  // load each current exchange to get the person's match, there are only ever a few
  const [open, details, lists, questions] = await Promise.all([
    openTags(),
    Promise.all(current.map((e) => resource<ExchangeDetail>('exchange', { exchange_id: e.id }))),
    Promise.all(joined.map((g) => resource<WishlistItem[]>('wishlist', { group_id: g.id }))),
    resource<SantaQuestion[]>('questions'),
  ]);
  const wishlists = joined.map((group, i) => ({ group, items: lists[i] }));
  const [main, ...others] = details.sort(byImportance);
  // the owner has no wishlist in a server they aren't part of
  const own = wishlists.find((w) => w.group.id === main?.exchange.group_id);
  const ownWishes = own && (
    <OwnWishes groupId={own.group.id} items={own.items} status={main.exchange.status} />
  );
  const serverToday = today(new Date(), true);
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
        <>
          <PageHeading
            title={main.exchange.name}
            meta={
              <>
                {[main.group_name, budgetText(main.exchange)].filter(Boolean).join(', ')}
                {main.admin && (
                  <>
                    {' '}
                    <Link className="btn link" href={`/exchanges/${main.exchange.id}/manage`}>
                      Manage
                    </Link>
                  </>
                )}
              </>
            }
            aside={<GiftDay event={main.exchange} serverToday={serverToday} />}
          />
          {main.recipient ? (
            <MatchBoard
              key={main.exchange.id}
              data={main}
              recipient={main.recipient}
              startOpen={open.has(main.exchange.id)}
              serverToday={serverToday}
            >
              {ownWishes}
            </MatchBoard>
          ) : (
            <div className="board waiting">
              <HatCard data={main} />
              <div className="board-side">
                {ownWishes}
                <HowItWorks data={main} />
              </div>
            </div>
          )}
          {main.participants.length > 0 && (
            <KeepFirst key={main.exchange.id}>
              <SnowyMountain people={main.participants} seed={newSeed()} />
            </KeepFirst>
          )}
          {others.length > 0 && (
            <section className="stack">
              <h2 className="section-title">Your other exchanges</h2>
              <ul className="plain-list">
                {others.map(({ exchange: e, group_name }) => (
                  <li key={e.id}>
                    <Link className="row-link" href={`/exchanges/${e.id}`}>
                      <span>
                        <span className="name">{e.name}</span>
                        <span className="meta"> · {group_name}</span>
                      </span>
                      <Status exchange={e} />
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </>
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
                      <Link className="row-link" href={`/groups/${g.id}`}>
                        <span>
                          <span className="name">{g.name}</span>
                          <span className="meta"> · {plural(g.member_count, 'member')}</span>
                        </span>
                        {g.admin && <span className="pill">Admin</span>}
                      </Link>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="muted">You’re not in any servers yet.</p>
              )}
            </section>
            {wishlists.length === 1 && (
              <section className="stack">
                <div className="row between">
                  <h2 className="section-title">My wishlist</h2>
                  <Link className="btn link" href="/wishlist">
                    {wishlists[0].items.length ? 'Edit' : 'Add wishes'}
                  </Link>
                </div>
                <WishlistList items={wishlists[0].items.slice(0, 5)} compact />
              </section>
            )}
            {wishlists.length > 1 && (
              <section className="stack">
                <h2 className="section-title">My wishlists</h2>
                <ul className="plain-list">
                  {wishlists.map(({ group, items }) => (
                    <li key={group.id}>
                      <Link className="row-link" href={`/wishlist?server=${group.id}`}>
                        <span>
                          <span className="name">{group.name}</span>
                          <span className="meta">
                            {' '}
                            · {items.length ? plural(items.length, 'wish', 'wishes') : 'Empty'}
                          </span>
                        </span>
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
/** Fills the gift tag's place until the person has a match. */
function HatCard({ data }: { data: ExchangeDetail }) {
  const { exchange: e, participants, own_member_id, admin } = data,
    drawing = e.status === 'draft';
  return (
    <section className="card hat-card">
      <div className="hat-ring" aria-hidden="true">
        {participants.slice(0, 5).map((p) => (
          <Avatar key={p.id} person={p} size="medium" />
        ))}
        <OpenHatArt />
      </div>
      <h2>{drawing ? 'Names go in the hat soon' : 'Names are drawn'}</h2>
      <p className="muted">
        {!own_member_id
          ? drawing
            ? 'You’re not in this one yet. Ask an admin to add you.'
            : 'You’re not taking part in this one.'
          : 'Once an admin draws names, you’ll get a Discord DM and your gift tag will hang right here.'}
      </p>
      {admin && drawing && (
        <Link className="btn primary" href={`/exchanges/${e.id}/manage`}>
          Pick people and draw names
        </Link>
      )}
    </section>
  );
}
/** Shows the exchange's rules in three steps until names are drawn. */
function HowItWorks({ data }: { data: ExchangeDetail }) {
  const { exchange: e } = data;
  return (
    <section className="card">
      <h2 className="section-title">How it works</h2>
      <ol className="mini-wishes">
        <li>
          {e.mode === 'strict'
            ? 'Everyone gets one name, and nobody repeats a past match.'
            : 'Everyone gets one name.'}
        </li>
        <li>
          {e.budget !== null
            ? `Shop for around ${formatMoney(e.budget, e.currency)} and keep it secret.`
            : 'Find a gift and keep it secret.'}
        </li>
        <li>
          {e.opens_on
            ? `On ${longDate(e.opens_on)}, open gifts and find out who had you.`
            : 'Open gifts together and find out who had you.'}
        </li>
      </ol>
    </section>
  );
}
