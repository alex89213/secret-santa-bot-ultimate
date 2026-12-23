/**
 * Description:  Wishlist page where people edit and reorder their wishlist in each server and answer
 *               questions from their Santa.
 * Author:       Alex
 * Dependencies: next, server/pages.ts, domain/types.ts, domain/event.ts, components/ui.tsx,
 *               components/gift-day.tsx, components/santa-questions.tsx,
 *               components/wishlist-editor.tsx
 * @packageDocumentation
 */
import Link from 'next/link';
import { pageContext, resource } from '@/server/pages';
import type { Exchange, SantaQuestion, WishlistItem } from '@/domain/types';
import { today } from '@/domain/event';
import { PageHeading, Empty, budgetText } from '@/components/ui';
import { GiftDay } from '@/components/gift-day';
import { SantaQuestions } from '@/components/santa-questions';
import { WishlistEditor } from '@/components/wishlist-editor';
const running = (e: Exchange) => !e.historical && e.status !== 'completed';
export default async function Wishlist({
  searchParams,
}: {
  searchParams: Promise<{ server?: string }>;
}) {
  const [ctx, { server }] = await Promise.all([pageContext(), searchParams]);
  const joined = ctx.groups.filter((g) => g.own_member_id);
  // open the server with an exchange going on, unless a link asked for another one
  const group =
    joined.find((g) => g.id === server) ??
    joined.find((g) => g.exchanges.some(running)) ??
    joined[0];
  if (!group)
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
  const [items, questions] = await Promise.all([
    resource<WishlistItem[]>('wishlist', { group_id: group.id }),
    resource<SantaQuestion[]>('questions'),
  ]);
  // wishes have no currency of their own, so show the one their Santa sees
  const next = group.exchanges.find(running),
    currency = (next ?? group.exchanges.find((e) => !e.historical))?.currency;
  return (
    <>
      <PageHeading
        title="My wishlist"
        meta={
          joined.length > 1
            ? 'Each server has its own list. Put different wishes on each one.'
            : 'It carries over to the next exchange, so keep it fresh.'
        }
        aside={next && <GiftDay event={next} serverToday={today(new Date(), true)} />}
      />
      {joined.length > 1 && (
        <nav className="subtabs" aria-label="Servers">
          {joined.map((g) => (
            <Link
              key={g.id}
              href={`/wishlist?server=${g.id}`}
              aria-current={g === group ? 'page' : undefined}
            >
              {g.name}
            </Link>
          ))}
        </nav>
      )}
      <div className="wishlist-page">
        <div className="asked-side">
          <SantaQuestions questions={questions} />
        </div>
        {/* start over with the other list when the server changes */}
        <WishlistEditor key={group.id} groupId={group.id} initial={items} currency={currency} />
        <div className="stack loose">
          <section className="card">
            <h2 className="section-title">Who can see this</h2>
            <p className="muted">
              Only whoever draws your name in {group.name}. Admins can see if your list is empty,
              but not what’s on it.
            </p>
          </section>
          <section className="card">
            <h2 className="section-title">Make it easy for them</h2>
            <ul className="tips">
              <li>Add sizes and colors where they matter.</li>
              <li>Links clarify what you want.</li>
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
