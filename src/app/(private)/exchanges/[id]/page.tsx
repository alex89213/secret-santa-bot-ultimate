/**
 * Description:  Exchange page with the person's own match and that person's wishlist, plus the
 *               admin tools for admins.
 * Author:       Alex
 * Dependencies: next, zod, server/pages.ts, domain/types.ts, domain/event.ts, components/ui.tsx,
 *               components/gift-day.tsx, components/match-board.tsx, components/own-wishes.tsx,
 *               components/exchange-admin.tsx
 * @packageDocumentation
 */
import { notFound } from 'next/navigation';
import { z } from 'zod';
import { openTags, resource } from '@/server/pages';
import { today } from '@/domain/event';
import type { ExchangeDetail, GroupDetail, WishlistItem, WishlistStatus } from '@/domain/types';
import { PageHeading, Status, budgetText, repeatRule } from '@/components/ui';
import { GiftDay } from '@/components/gift-day';
import { MatchBoard } from '@/components/match-board';
import { OwnWishes } from '@/components/own-wishes';
import { ExchangeAdmin } from '@/components/exchange-admin';
export default async function ExchangePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound();
  const data = await resource<ExchangeDetail>('exchange', { exchange_id: id });
  const { exchange: e } = data;
  const group = data.admin ? await resource<GroupDetail>('group', { group_id: e.group_id }) : null;
  // admins of a running exchange see who still has an empty wishlist
  const wishlists =
    data.admin && !e.historical && e.status !== 'completed'
      ? await resource<WishlistStatus>('wishlist_status', { exchange_id: e.id })
      : null;
  const serverToday = today(new Date(), true);
  const meta = e.historical
    ? `Past year · ${data.participants.length} people`
    : [budgetText(e), repeatRule(e), `${data.participants.length} people`]
        .filter(Boolean)
        .join(' · ');
  return (
    <>
      <PageHeading
        title={e.name}
        eyebrow={{ href: `/groups/${e.group_id}`, label: data.group_name }}
        meta={meta}
        aside={e.status !== 'completed' && <GiftDay event={e} serverToday={serverToday} />}
      >
        <Status exchange={e} />
      </PageHeading>
      {data.recipient ? (
        <MatchBoard
          data={data}
          recipient={data.recipient}
          startOpen={(await openTags()).has(e.id)}
          serverToday={serverToday}
        >
          <OwnWishes items={await resource<WishlistItem[]>('wishlist')} status={e.status} />
        </MatchBoard>
      ) : (
        !data.admin && (
          <p className="muted">
            {e.historical
              ? e.history_complete
                ? 'A complete record of this past year.'
                : 'A partial record of this past year.'
              : e.status === 'draft'
                ? 'Names haven’t been drawn yet. Your match shows up here once they are.'
                : data.own_member_id
                  ? 'This exchange is finished.'
                  : 'You’re not taking part in this exchange.'}
          </p>
        )
      )}
      {data.admin && group && (
        <ExchangeAdmin
          data={data}
          members={group.members}
          exchanges={group.exchanges}
          wishlists={wishlists}
        />
      )}
    </>
  );
}
