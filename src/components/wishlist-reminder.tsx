/**
 * Description:  Reminder DMs for people with an empty wishlist, at most once an hour, and the card
 *               that lists those people while names are still being drawn.
 * Author:       Alex
 * Dependencies: react, next, domain/types.ts, components/api.ts, components/feedback.tsx,
 *               components/confirm.tsx, components/avatar.tsx
 * @packageDocumentation
 */
'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import type { WishlistStatus } from '@/domain/types';
import { api, useAction } from './api';
import { Feedback } from './feedback';
import { ConfirmButton } from './confirm';
import { Person } from './avatar';
/** Who got a reminder, who couldn't be reached, and how many are left to try. */
type Result = { sent: string[]; failed: string[]; waiting: number };

/** Shows the button that reminds people with an empty wishlist, then who it reached. */
export function RemindButton({
  exchangeId,
  status,
}: {
  exchangeId: string;
  status: WishlistStatus;
}) {
  const router = useRouter(),
    action = useAction();
  const [result, setResult] = useState<Result | null>(null);
  const empty = status.people.filter((p) => !p.has_wishes).length;
  const recent = status.reminded_recently;
  return (
    <>
      {empty > 0 && (
        <ConfirmButton
          label={`Remind ${empty} about ${empty === 1 ? 'their wishlist' : 'wishlists'}`}
          title="Send wishlist reminders?"
          body={
            <p>
              {empty === 1 ? 'This person gets' : `These ${empty} people get`} a Discord DM asking
              them to add a few ideas, with a link to their wishlist. Each person can be reminded
              once an hour.
            </p>
          }
          confirmLabel="Send reminders"
          disabled={action.busy || recent}
          onConfirm={async () => {
            const sent = await action.run(
              () => api<Result>('wishlist_remind', { exchange_id: exchangeId }),
              '',
            );
            if (sent) {
              setResult(sent);
              router.refresh();
            }
          }}
        />
      )}
      {empty > 0 && recent && !result && (
        <p className="meta wide">A reminder went out less than an hour ago.</p>
      )}
      {result && (
        <p className="notice success wide" role="status">
          {result.sent.length === 1 ? 'Sent 1 reminder.' : `Sent ${result.sent.length} reminders.`}
          {result.failed.length > 0 &&
            ` Couldn’t reach ${result.failed.join(', ')}. Their Discord DMs may be closed.`}
          {result.waiting > 0 &&
            ` Discord asked us to slow down, so ${result.waiting} ${result.waiting === 1 ? 'person is' : 'people are'} still waiting. Send again in a minute to reach them.`}
        </p>
      )}
      <Feedback error={action.error} />
    </>
  );
}
/** Shows the people without wishlist items and a button to remind them on Discord. */
export function WishlistReminder({
  exchangeId,
  status,
}: {
  exchangeId: string;
  status: WishlistStatus;
}) {
  const empty = status.people.filter((p) => !p.has_wishes);
  return (
    <section className="card" aria-label="Wishlists">
      <h2 className="section-title">Wishlists</h2>
      {empty.length === 0 ? (
        <p className="check-line">
          <i aria-hidden="true">✓</i>
          <span>Everyone has added something to their wishlist.</span>
        </p>
      ) : (
        <>
          <p className="muted">
            {empty.length === status.people.length
              ? `Nobody has added anything yet.`
              : `${empty.length} of ${status.people.length} people haven’t added anything yet.`}
          </p>
          <div className="people">
            {empty.map((p) => (
              <Person key={p.id} person={p} />
            ))}
          </div>
        </>
      )}
      <div className="row">
        <RemindButton exchangeId={exchangeId} status={status} />
      </div>
    </section>
  );
}
