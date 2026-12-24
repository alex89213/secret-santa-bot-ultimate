/**
 * Description:  Table of everyone in an exchange, with whether they have a wishlist and whether
 *               their match was sent. It never says who anyone has.
 * Author:       Alex
 * Dependencies: domain/types.ts, components/avatar.tsx, components/wishlist-reminder.tsx
 * @packageDocumentation
 */
'use client';
import type { Delivery, ExchangeDetail, WishlistStatus } from '@/domain/types';
import { Person } from './avatar';
import { RemindButton } from './wishlist-reminder';
const STATUS: Record<Delivery['status'], string> = {
  pending: 'Waiting',
  sending: 'Sending',
  sent: 'Sent',
  failed: 'Not sent',
};
const REASON: Record<string, string> = {
  uncertain_delivery: 'might have been sent',
  member_inactive: 'access removed',
  exchange_completed: 'exchange ended before sending',
  dm_forbidden: 'DMs closed',
  rate_limited: 'Discord asked us to wait',
  discord_unavailable: 'Discord unavailable',
};
/** Shows how each person in an exchange is doing. */
export function PeopleTable({
  data,
  deliveries,
  wishlists,
}: {
  data: ExchangeDetail;
  /** The newest status of each person's DM. */
  deliveries: Delivery[];
  /** Leaves the wishlist column out when null. */
  wishlists: WishlistStatus | null;
}) {
  const sent = new Map(deliveries.map((d) => [d.giver, d]));
  const wishes = new Map(wishlists?.people.map((p) => [p.id, p.has_wishes]));
  return (
    <section className="card">
      <div className="row between">
        <h2 className="section-title">
          Everyone <span className="meta">· {data.participants.length}</span>
        </h2>
        {wishlists && <RemindButton exchangeId={data.exchange.id} status={wishlists} />}
      </div>
      <table className="people-table">
        <thead>
          <tr>
            <th scope="col">Person</th>
            {wishlists && <th scope="col">Wishlist</th>}
            <th scope="col">Match sent</th>
          </tr>
        </thead>
        <tbody>
          {data.participants.map((p) => {
            const delivery = sent.get(p.id);
            return (
              <tr key={p.id}>
                <th scope="row">
                  <Person person={p} />
                </th>
                {wishlists && (
                  <td>{wishes.get(p.id) ? 'Added' : <span className="attention">Empty</span>}</td>
                )}
                <td>
                  {delivery ? (
                    <span key={delivery.status} className={`status-${delivery.status}`}>
                      {STATUS[delivery.status]}
                      {delivery.error_code && (
                        <small>
                          {REASON[delivery.error_code] ?? delivery.error_code.replaceAll('_', ' ')}
                        </small>
                      )}
                    </span>
                  ) : (
                    <span className="muted">Not yet</span>
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </section>
  );
}
