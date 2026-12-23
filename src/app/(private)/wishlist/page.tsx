/**
 * Description:  Wishlist page where people edit and reorder their own wishlist and answer questions
 *               from their Santa.
 * Author:       Alex
 * Dependencies: server/pages.ts, domain/types.ts, domain/event.ts, components/ui.tsx,
 *               components/gift-day.tsx, components/santa-questions.tsx,
 *               components/wishlist-editor.tsx
 * @packageDocumentation
 */
import { pageContext, resource } from '@/server/pages';
import type { SantaQuestion, WishlistItem } from '@/domain/types';
import { today } from '@/domain/event';
import { PageHeading, Empty, budgetText } from '@/components/ui';
import { GiftDay } from '@/components/gift-day';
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
  const next = live.find((e) => e.status !== 'completed'),
    currency = (next ?? live[0])?.currency;
  return (
    <>
      <PageHeading
        title="My wishlist"
        meta="It follows you to every exchange, so keep it fresh."
        aside={next && <GiftDay event={next} serverToday={today(new Date(), true)} />}
      />
      <div className="wishlist-page">
        <div className="asked-side">
          <SantaQuestions questions={questions} />
        </div>
        <WishlistEditor initial={items} currency={currency} />
        <div className="stack loose">
          <section className="card">
            <h2 className="section-title">Who can see this</h2>
            <p className="muted">
              Only whoever draws your name. Admins can see if your list is empty, but not what’s on
              it.
            </p>
          </section>
          <section className="card">
            <h2 className="section-title">Make it easy for them</h2>
            <ul className="tips">
              <li>Add sizes and colors where they matter.</li>
              <li>A link saves them guessing.</li>
              <li>
                {next?.budget
                  ? `Keep a few things under the ${budgetText(next)}.`
                  : 'Mix a few prices, so they can choose.'}
              </li>
            </ul>
          </section>
        </div>
      </div>
    </>
  );
}
