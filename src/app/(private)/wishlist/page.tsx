/**
 * Description:  Wishlist page where people edit and reorder their own wishlist and answer questions
 *               from their Santa.
 * Author:       Alex
 * Dependencies: server/pages.ts, domain/types.ts, components/ui.tsx,
 *               components/santa-questions.tsx, components/wishlist-editor.tsx
 * @packageDocumentation
 */
import { pageContext, resource } from '@/server/pages';
import type { SantaQuestion, WishlistItem } from '@/domain/types';
import { PageHeading, Empty } from '@/components/ui';
import { SantaQuestions } from '@/components/santa-questions';
import { WishlistEditor } from '@/components/wishlist-editor';
export default async function Wishlist() {
  const ctx = await pageContext();
  if (!ctx.owner && !ctx.groups.length)
    return (
      <>
        <PageHeading title="My wishlist" />
        <Empty title="Not available yet">
          Your wishlist opens once a server admin adds your Discord account.
        </Empty>
      </>
    );
  const [items, questions] = await Promise.all([
    resource<WishlistItem[]>('wishlist'),
    resource<SantaQuestion[]>('questions'),
  ]);
  // wishes have no currency of their own, so show the one their Santa sees
  const live = ctx.groups.flatMap((g) => g.exchanges).filter((e) => !e.historical);
  const currency = (live.find((e) => e.status !== 'completed') ?? live[0])?.currency;
  return (
    <>
      <PageHeading
        title="My wishlist"
        meta="Most wanted first. Only you and whoever draws your name can see it."
      />
      <SantaQuestions questions={questions} />
      <WishlistEditor initial={items} currency={currency} />
    </>
  );
}
