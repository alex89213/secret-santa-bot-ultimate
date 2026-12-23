/**
 * Description:  A done exchange in full: the person's match, their Santa, who gave to whom, and
 *               their own matches from earlier years. Home shows it until something new starts.
 * Author:       Alex
 * Dependencies: next, react, domain/types.ts, domain/event.ts, domain/recap.ts, components/ui.tsx,
 *               components/avatar.tsx, components/decor.tsx, components/garland.tsx,
 *               components/keep-first.tsx, components/random.ts, components/show-more.tsx,
 *               components/snowy-mountain.tsx
 * @packageDocumentation
 */
import Link from 'next/link';
import type { ReactNode } from 'react';
import type { ExchangeDetail, Face, OwnYear } from '@/domain/types';
import { calendarPage, whenAndWhere } from '@/domain/event';
import { giftCircle, yearOf } from '@/domain/recap';
import { PageHeading } from '@/components/ui';
import { Avatar, ServerIcon } from '@/components/avatar';
import { TagString } from '@/components/decor';
import { Garland } from '@/components/garland';
import { KeepFirst } from '@/components/keep-first';
import { newSeed } from '@/components/random';
import { ShowMore } from '@/components/show-more';
import { SnowyMountain } from '@/components/snowy-mountain';
/** The most people in a circle that goes beside the wishlist. A bigger one gets the full width. */
const SMALL = 24;
/** Shows how a done exchange went. Someone who wasn't in it sees it without the tags. */
export function RecapView({
  data,
  recap,
  canStart,
  children,
}: {
  data: ExchangeDetail;
  recap: NonNullable<ExchangeDetail['recap']>;
  /** True for an admin whose server has nothing else going on. */
  canStart: boolean;
  /** The person's own wishlist, or nothing if they don't have one here. */
  children?: ReactNode;
}) {
  const { exchange: e, participants, own_member_id: own } = data;
  const people = new Map(participants.map((p) => [p.id, p]));
  const circle = giftCircle(recap.matches, own).flatMap((id) => people.get(id) ?? []);
  const santa = people.get(recap.matches.find((m) => m.recipient === own)?.giver ?? '');
  const small = circle.length <= SMALL;
  const page = e.opens_on && calendarPage(e.opens_on);
  const garland = (
    <Garland
      people={circle.map(({ id, display_name, avatar }) => ({
        id,
        display_name: id === own ? 'You' : display_name,
        avatar,
      }))}
      closed
      // hanging a big group up one by one takes too long
      stagger={small}
    />
  );
  const together = (
    <section className="card">
      <h2 className="section-title">How it all fit together</h2>
      <p className="muted">
        {santa
          ? `Follow the arrows. ${santa.display_name} gave to you, which closes the circle.`
          : 'Follow the arrows to see who gave to whom.'}
      </p>
      {small ? (
        garland
      ) : (
        <ShowMore className="long-circle" more={`Show all ${circle.length}`}>
          {garland}
        </ShowMore>
      )}
    </section>
  );
  // goes in whichever column is shorter
  const next = canStart && (
    <section className="card">
      <h2 className="section-title">Next time</h2>
      <p className="muted">The next draw can avoid giving anyone the same match again.</p>
      <div className="row">
        <Link className="btn secondary" href={`/servers/${e.group_id}`}>
          Start another exchange
        </Link>
      </div>
    </section>
  );
  return (
    <>
      <PageHeading
        title="That’s a wrap"
        meta={
          <span className="with-icon">
            <ServerIcon server={{ name: data.group_name, icon: data.group_icon }} size="small" />
            <span>
              {e.name} with {data.group_name}
              {data.admin && (
                <>
                  {' '}
                  <Link className="btn link" href={`/exchanges/${e.id}/manage`}>
                    Manage
                  </Link>
                </>
              )}
            </span>
          </span>
        }
        aside={
          <div className="gift-day">
            {page && (
              <span className="calendar" aria-hidden="true">
                <small>{page.month}</small>
                <b>{page.day}</b>
              </span>
            )}
            <span>
              <b>{circle.length} gifts, one full circle</b>
              <span className="muted">{whenAndWhere(e)}</span>
            </span>
          </div>
        }
      />
      {data.recipient && santa && (
        <div className="recap-tags">
          <StillTag label="You gave to" person={data.recipient} />
          <StillTag label="Your Santa was" person={santa} red />
        </div>
      )}
      {!small && together}
      <div className="board done">
        <div className="board-side">
          {small && together}
          {recap.years.length > 0 && <PastYears years={recap.years} />}
          {!recap.years.length && next}
        </div>
        <div className="board-side">
          {children}
          {recap.years.length > 0 && next}
        </div>
      </div>
      <KeepFirst key={`people-${e.id}`}>
        <SnowyMountain people={participants} seed={newSeed()} over />
      </KeepFirst>
    </>
  );
}
/** Shows a gift tag that's already face up. */
function StillTag({ label, person, red }: { label: string; person: Face; red?: boolean }) {
  return (
    <section className="tag-hanger">
      <TagString />
      <div className="gift-tag open still">
        <div className={`tag-side tag-front ${red ? 'red' : ''}`}>
          <Avatar person={person} size="large" />
          <span>
            <small>{label}</small>
            <b>{person.display_name}</b>
          </span>
        </div>
      </div>
    </section>
  );
}
/** Lists who the person gave to and got from in earlier years. */
function PastYears({ years }: { years: OwnYear[] }) {
  return (
    <section className="stack">
      <h2 className="section-title">Your past years</h2>
      <ul className="plain-list own-years">
        {years.map((year) => {
          const { id, name, gave_to, santa } = year,
            number = yearOf(year);
          return (
            <li key={id}>
              <Link className="row-link" href={`/exchanges/${id}`}>
                {number && <span className="year">{number}</span>}
                <Avatar person={(gave_to ?? santa)!} size="medium" />
                <span className="two-lines">
                  <span className="name">
                    {gave_to
                      ? `You gave to ${gave_to.display_name}`
                      : `${santa!.display_name} gave to you`}
                  </span>
                  <span className="meta">
                    {!number && `${name}. `}
                    {!gave_to
                      ? 'Who you gave to isn’t on record'
                      : santa
                        ? `${santa.display_name} gave to you`
                        : 'Your Santa isn’t on record'}
                  </span>
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
