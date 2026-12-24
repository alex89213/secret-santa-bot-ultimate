/**
 * Description:  Admin tools for an exchange or past year. The admin's own match is left out here,
 *               and has its own page.
 * Author:       Alex
 * Dependencies: next, zod, server/pages.ts, domain/types.ts, domain/event.ts, components/ui.tsx,
 *               components/gift-day.tsx, components/exchange-admin.tsx
 * @packageDocumentation
 */
import { notFound } from 'next/navigation';
import { z } from 'zod';
import { resource } from '@/server/pages';
import { today } from '@/domain/event';
import type { ExchangeDetail, GroupDetail, WishlistStatus } from '@/domain/types';
import { PageHeading, Status, exchangeMeta } from '@/components/ui';
import { GiftDay } from '@/components/gift-day';
import { ExchangeAdmin } from '@/components/exchange-admin';
/** Opens only for admins. */
export default async function ManagePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound();
  const { recipient, ...rest } = await resource<ExchangeDetail>('exchange', { exchange_id: id });
  if (!rest.admin) notFound();
  // everything passed to the browser can be read there, so take out whatever says who the match is
  const data: ExchangeDetail = { ...rest, recipient: null, recap: null, questions: [] };
  const { exchange: e } = data;
  const [group, wishlists] = await Promise.all([
    resource<GroupDetail>('group', { group_id: e.group_id }),
    e.historical || e.status === 'completed'
      ? null
      : resource<WishlistStatus>('wishlist_status', { exchange_id: e.id }),
  ]);
  return (
    <>
      <PageHeading
        title={e.name}
        crumbs={[
          { href: '/servers', label: 'Servers' },
          { href: `/servers/${e.group_id}`, label: data.group_name },
        ]}
        meta={exchangeMeta(data)}
        aside={
          e.status !== 'completed' && <GiftDay event={e} serverToday={today(new Date(), true)} />
        }
      >
        <Status exchange={e} />
      </PageHeading>
      <ExchangeAdmin
        data={data}
        members={group.members}
        exchanges={group.exchanges}
        apart={group.apart}
        wishlists={wishlists}
        hasMatch={recipient !== null}
      />
    </>
  );
}
