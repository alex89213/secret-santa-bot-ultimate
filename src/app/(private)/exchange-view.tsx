/**
 * Description:  One exchange in full: the person's match, their own wishlist and everyone taking
 *               part, or how it went once it's done. Home and each exchange's own page show this.
 * Author:       Alex
 * Dependencies: next, server/pages.ts, domain/types.ts, domain/current.ts, domain/event.ts,
 *               domain/money.ts, components/ui.tsx, components/avatar.tsx, components/decor.tsx,
 *               components/gift-day.tsx, components/match-board.tsx, components/own-wishes.tsx,
 *               components/keep-first.tsx, components/random.ts, components/snowy-mountain.tsx,
 *               components/switcher.tsx,
 *               app/(private)/recap-view.tsx
 * @packageDocumentation
 */
import Link from 'next/link';
import { openTags, resource } from '@/server/pages';
import type { Context, ExchangeDetail, WishlistItem } from '@/domain/types';
import { currentExchanges, isRunning } from '@/domain/current';
import { longDate, shortDate, today } from '@/domain/event';
import { formatMoney } from '@/domain/money';
import { PageHeading, Status, budgetText, exchangeMeta } from '@/components/ui';
import { Avatar, ServerIcon } from '@/components/avatar';
import { OpenHatArt } from '@/components/decor';
import { GiftDay } from '@/components/gift-day';
import { KeepFirst } from '@/components/keep-first';
import { MatchBoard } from '@/components/match-board';
import { OwnWishes } from '@/components/own-wishes';
import { newSeed } from '@/components/random';
import { SnowyMountain } from '@/components/snowy-mountain';
import { Switcher } from '@/components/switcher';
import { RecapView } from './recap-view';
/** Shows an exchange the person can see, with tags for switching to their other current ones. */
export async function ExchangeView({ id, ctx }: { id: string; ctx: Context }) {
  const group = ctx.groups.find((g) => g.exchanges.some((e) => e.id === id));
  const [data, open, wishes] = await Promise.all([
    resource<ExchangeDetail>('exchange', { exchange_id: id }),
    openTags(),
    // the owner has no wishlist in a server they aren't part of
    group?.own_member_id ? resource<WishlistItem[]>('wishlist', { group_id: group.id }) : null,
  ]);
  const { exchange: e, recipient } = data,
    serverToday = today(new Date(), true),
    current = currentExchanges(ctx.groups, serverToday),
    // the tags above the title already show the icon
    tagged = current.length > 1 && current.some((c) => c.exchange.id === id);
  const ownWishes = wishes && <OwnWishes groupId={e.group_id} items={wishes} status={e.status} />;
  const manage = data.admin && (
    <>
      {' '}
      <Link className="btn link" href={`/exchanges/${e.id}/manage`}>
        Manage
      </Link>
    </>
  );
  if (e.historical)
    return (
      <>
        <PageHeading
          title={e.name}
          crumbs={[{ href: `/servers/${e.group_id}`, label: data.group_name }]}
          meta={
            <>
              {exchangeMeta(data)}. {e.history_complete ? 'Every' : 'Not every'} match is on record.
              {manage}
            </>
          }
        >
          <Status exchange={e} />
        </PageHeading>
        <SnowyMountain people={data.participants} seed={newSeed()} over />
      </>
    );
  if (data.recap)
    return (
      <RecapView
        data={data}
        recap={data.recap}
        canStart={data.admin && !group?.exchanges.some(isRunning)}
      >
        {ownWishes}
      </RecapView>
    );
  return (
    <>
      {tagged && (
        <Switcher
          label="Your exchanges"
          tags={current.map((c) => ({
            id: c.exchange.id,
            href: `/exchanges/${c.exchange.id}`,
            server: c.group,
            name: c.exchange.name,
            detail: c.exchange.opens_on ? shortDate(c.exchange.opens_on) : c.group.name,
            attention: !c.group.wish_count && 'Wishlist empty',
            current: c.exchange.id === id,
          }))}
        />
      )}
      <PageHeading
        title={e.name}
        meta={
          <span className="with-icon">
            {!tagged && (
              <ServerIcon server={{ name: data.group_name, icon: data.group_icon }} size="small" />
            )}
            <span>
              {[data.group_name, budgetText(e)].filter(Boolean).join(', ')}
              {manage}
            </span>
          </span>
        }
        aside={<GiftDay event={e} serverToday={serverToday} />}
      />
      {recipient ? (
        <MatchBoard
          key={`match-${e.id}`}
          data={data}
          recipient={recipient}
          startOpen={open.has(e.id)}
        >
          {ownWishes}
        </MatchBoard>
      ) : (
        <div className="board waiting">
          <HatCard data={data} />
          <div className="board-side">
            {ownWishes}
            <HowItWorks data={data} />
          </div>
        </div>
      )}
      {data.participants.length > 0 && (
        <KeepFirst key={`people-${e.id}`}>
          <SnowyMountain people={data.participants} seed={newSeed()} />
        </KeepFirst>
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
