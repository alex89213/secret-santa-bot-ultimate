/**
 * Description:  A person's own match in an exchange, with that person's wishlist. Match DMs link
 *               here, so it opens the match for members and admins alike.
 * Author:       Alex
 * Dependencies: next, zod, server/pages.ts, domain/types.ts, domain/event.ts, components/ui.tsx,
 *               components/gift-day.tsx, components/match-board.tsx, components/own-wishes.tsx
 * @packageDocumentation
 */
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { z } from 'zod';
import { openTags, resource } from '@/server/pages';
import { today } from '@/domain/event';
import type { ExchangeDetail, WishlistItem } from '@/domain/types';
import { Empty, PageHeading, Status, exchangeMeta } from '@/components/ui';
import { GiftDay } from '@/components/gift-day';
import { MatchBoard } from '@/components/match-board';
import { OwnWishes } from '@/components/own-wishes';
/** Says why there's no match to show. */
function noMatch({ exchange: e, own_member_id }: ExchangeDetail) {
  if (e.historical)
    return e.history_complete
      ? 'This is a complete record of a past year.'
      : 'This is a partial record of a past year.';
  if (e.status === 'draft')
    return own_member_id
      ? 'Names haven’t been drawn yet. Your match shows up here once they are.'
      : 'Names haven’t been drawn yet, and you’re not in this one so far.';
  return 'You’re not taking part in this exchange.';
}
export default async function ExchangePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound();
  const data = await resource<ExchangeDetail>('exchange', { exchange_id: id });
  const { exchange: e } = data;
  const serverToday = today(new Date(), true);
  return (
    <>
      <PageHeading
        title={e.name}
        eyebrow={{ href: `/groups/${e.group_id}`, label: data.group_name }}
        meta={
          <>
            {exchangeMeta(data)}
            {data.admin && (
              <>
                {' '}
                <Link className="btn link" href={`/exchanges/${e.id}/manage`}>
                  Manage
                </Link>
              </>
            )}
          </>
        }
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
          <OwnWishes
            groupId={e.group_id}
            items={await resource<WishlistItem[]>('wishlist', { group_id: e.group_id })}
            status={e.status}
          />
        </MatchBoard>
      ) : (
        <Empty title="No match here">{noMatch(data)}</Empty>
      )}
    </>
  );
}
