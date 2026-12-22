/**
 * Description:  A giver's side of an exchange: the gift tag with the recipient's letter under it, a
 *               to-do list and the giver's own wishlist. Turning the tag over hides everything that
 *               says who it is.
 * Author:       Alex
 * Dependencies: react, domain/types.ts, domain/event.ts, components/api.ts,
 *               components/feedback.tsx, components/gift-tag.tsx, components/letter.tsx,
 *               components/use-today.ts
 * @packageDocumentation
 */
'use client';
import { useState } from 'react';
import { deadline } from '@/domain/event';
import type { ExchangeDetail, GiftPlan } from '@/domain/types';
import { api, useAction } from './api';
import { Feedback } from './feedback';
import { GiftTag } from './gift-tag';
import { Letter } from './letter';
import { useToday } from './use-today';
/**
 * Shows a giver's match: the gift tag, the letter and a to-do list. While the tag is face down,
 * nothing here says who the recipient is. What the giver picks is never shown to anyone else.
 */
export function MatchBoard({
  data,
  recipient,
  startOpen,
  serverToday,
  children,
}: {
  data: Pick<ExchangeDetail, 'exchange' | 'plan' | 'questions'>;
  recipient: NonNullable<ExchangeDetail['recipient']>;
  startOpen: boolean;
  serverToday: string;
  /** Goes under the to-do list. */
  children?: React.ReactNode;
}) {
  const { exchange: e } = data,
    running = e.status !== 'completed',
    name = recipient.display_name;
  const [open, setOpen] = useState(startOpen),
    [plan, setPlan] = useState<GiftPlan>(
      data.plan ?? { wish_id: null, picked: false, wrapped: false },
    ),
    action = useAction(),
    now = useToday(serverToday);
  const save = async (next: GiftPlan) => {
    setPlan(next);
    const saved = await action.run(() => api('gift_plan_save', { exchange_id: e.id, ...next }), '');
    // show what's really saved when it didn't work
    if (!saved) setPlan(plan);
  };
  return (
    <div className="board">
      <section className="board-match" aria-label="Your match">
        <GiftTag exchangeId={e.id} person={recipient} open={open} onTurn={setOpen} />
        <Letter
          name={name}
          items={recipient.wishlist}
          questions={data.questions}
          exchange={e}
          sealed={!open}
          getting={plan.wish_id}
          busy={action.busy}
          onPick={(id) => void save({ ...plan, wish_id: id, picked: id !== null })}
        />
      </section>
      <div className="board-side">
        {running && (
          <section className="card">
            <h2 className="section-title">{deadline(e.opens_on, now)}</h2>
            <div className="todo">
              <p className={open ? 'done' : undefined}>
                <i aria-hidden="true">{open && '✓'}</i>
                See who you have
                {open && <span className="sr-only">, done</span>}
              </p>
              <label>
                <input
                  type="checkbox"
                  checked={plan.picked}
                  disabled={action.busy}
                  onChange={(ev) =>
                    void save({ ...plan, picked: ev.target.checked, wish_id: null })
                  }
                />
                Pick {open ? `${name}’s` : 'their'} gift
              </label>
              <label>
                <input
                  type="checkbox"
                  checked={plan.wrapped}
                  disabled={action.busy}
                  onChange={(ev) => void save({ ...plan, wrapped: ev.target.checked })}
                />
                Wrap it and hide it
              </label>
            </div>
            <Feedback error={action.error} />
          </section>
        )}
        {children}
      </div>
    </div>
  );
}
