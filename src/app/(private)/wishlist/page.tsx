/**
 * Description:  Opens the wishlist that matters most right now. Older reminder DMs link here with
 *               the server after a question mark.
 * Author:       Alex
 * Dependencies: next, server/pages.ts, domain/current.ts, domain/event.ts, components/ui.tsx
 * @packageDocumentation
 */
import { redirect } from 'next/navigation';
import { pageContext } from '@/server/pages';
import { wishlistGroup } from '@/domain/current';
import { today } from '@/domain/event';
import { PageHeading, Empty } from '@/components/ui';
export default async function AnyWishlist({
  searchParams,
}: {
  searchParams: Promise<{ server?: string }>;
}) {
  const [ctx, { server }] = await Promise.all([pageContext(), searchParams]);
  const group =
    ctx.groups.find((g) => g.id === server && g.own_member_id) ??
    wishlistGroup(ctx.groups, today(new Date(), true));
  if (group) redirect(`/wishlist/${group.id}`);
  return (
    <>
      <PageHeading title="My wishlist" />
      <Empty title="Not available yet">
        {ctx.owner
          ? 'Your wishlist opens once you’re in a server’s people list.'
          : 'Your wishlist opens once a server admin adds your Discord account.'}
      </Empty>
    </>
  );
}
