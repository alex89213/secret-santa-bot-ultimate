/**
 * Description:  Server page listing its exchanges, with the Exchanges, People and History tabs for
 *               admins.
 * Author:       Alex
 * Dependencies: next, zod, server/pages.ts, domain/types.ts, components/ui.tsx,
 *               components/avatar.tsx, components/group-admin.tsx
 * @packageDocumentation
 */
import { notFound } from 'next/navigation';
import { z } from 'zod';
import { pageContext, resource } from '@/server/pages';
import type { GroupDetail } from '@/domain/types';
import { PageHeading, ExchangeList, Empty, plural } from '@/components/ui';
import { ServerIcon } from '@/components/avatar';
import { GroupAdmin } from '@/components/group-admin';
export default async function ServerPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ tab?: string }>;
}) {
  const [{ id }, { tab }] = await Promise.all([params, searchParams]);
  if (!z.uuid().safeParse(id).success) notFound();
  const [data, ctx] = await Promise.all([
    resource<GroupDetail>('group', { group_id: id }),
    pageContext(),
  ]);
  const live = data.exchanges.filter((e) => !e.historical);
  return (
    <>
      <PageHeading
        title={data.group.name}
        crumbs={[
          data.admin
            ? { href: '/servers', label: 'Servers' }
            : { href: '/dashboard', label: 'Home' },
        ]}
        meta={
          <span className="with-icon">
            <ServerIcon server={data.group} size="small" />
            {plural(data.members.filter((m) => m.active).length, 'member')}
          </span>
        }
      />
      {data.admin ? (
        <GroupAdmin data={data} owner={ctx.owner} initialTab={tab} />
      ) : live.length ? (
        <ExchangeList exchanges={live} />
      ) : (
        <Empty title="No exchanges yet">Your server’s admin hasn’t started one.</Empty>
      )}
    </>
  );
}
