/**
 * Description:  Wishlist page for one server, where people edit and reorder their wishes and answer
 *               questions from their Santa.
 * Author:       Alex
 * Dependencies: next, server/pages.ts, domain/types.ts, domain/current.ts, domain/event.ts,
 *               components/ui.tsx, components/gift-day.tsx, components/santa-questions.tsx,
 *               components/switcher.tsx, components/wishlist-editor.tsx
 * @packageDocumentation
 */
import { notFound } from 'next/navigation';
import { pageContext, resource } from '@/server/pages';
import type { SantaQuestion, WishlistItem } from '@/domain/types';
import { currentExchanges } from '@/domain/current';
import { today } from '@/domain/event';
import { PageHeading, budgetText, wishCount } from '@/components/ui';
import { GiftDay } from '@/components/gift-day';
import { SantaQuestions } from '@/components/santa-questions';
import { Switcher } from '@/components/switcher';
import { WishlistEditor } from '@/components/wishlist-editor';
export default async function Wishlist({ params }: { params: Promise<{ id: string }> }) {
  const [ctx, { id }] = await Promise.all([pageContext(), params]);
  const joined = ctx.groups.filter((g) => g.own_member_id);
  const group = joined.find((g) => g.id === id);
  if (!group) notFound();
  const serverToday = today(new Date(), true);
  const [items, questions] = await Promise.all([
    resource<WishlistItem[]>('wishlist', { group_id: group.id }),
    resource<SantaQuestion[]>('questions'),
  ]);
  // wishes have no currency of their own, so show the one their Santa sees
  const next = currentExchanges([group], serverToday)[0]?.exchange,
    currency = (next ?? group.exchanges.find((e) => !e.historical))?.currency;
  return (
    <>
      <Switcher
        label="Your servers"
        tags={joined.map((g) => ({
          id: g.id,
          href: `/wishlist/${g.id}`,
          server: g,
          name: g.name,
          detail: g.wish_count ? wishCount(g.wish_count) : '',
          attention: !g.wish_count && 'Empty',
          current: g === group,
        }))}
      />
      <PageHeading
        title={joined.length > 1 ? `Wishlist for ${group.name}` : 'My wishlist'}
        meta={
          joined.length > 1
            ? 'Each server has its own list. Put different wishes on each one.'
            : 'It carries over to the next exchange, so keep it fresh.'
        }
        aside={next && <GiftDay event={next} serverToday={serverToday} />}
      />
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
              Only whoever draws your name in {group.name}. The bot tells them when it changes.
              Admins can see if your list is empty, but not what’s on it.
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
