/**
 * Description:  The main part of a match: the gift tag with the recipient's letter under it, and
 *               whatever goes beside them.
 * Author:       Alex
 * Dependencies: react, domain/types.ts, components/gift-tag.tsx, components/letter.tsx
 * @packageDocumentation
 */
'use client';
import { useState } from 'react';
import type { ExchangeDetail } from '@/domain/types';
import { GiftTag } from './gift-tag';
import { Letter } from './letter';
/** Shows who the person is giving to. Turning the tag face down also closes the letter. */
export function MatchBoard({
  data,
  recipient,
  startOpen,
  children,
}: {
  data: Pick<ExchangeDetail, 'exchange' | 'questions'>;
  recipient: NonNullable<ExchangeDetail['recipient']>;
  startOpen: boolean;
  /** Goes beside the letter, or under it on narrow screens. */
  children?: React.ReactNode;
}) {
  const [open, setOpen] = useState(startOpen),
    done = data.exchange.status === 'completed';
  return (
    <div className={`board ${done ? 'done' : ''}`}>
      <section className="board-match" aria-label="Your match">
        <GiftTag
          exchangeId={data.exchange.id}
          person={recipient}
          done={done}
          open={open}
          onTurn={setOpen}
        />
        <Letter
          name={recipient.display_name}
          items={recipient.wishlist}
          questions={data.questions}
          exchange={data.exchange}
          sealed={!open}
        />
      </section>
      <div className="board-side">{children}</div>
    </div>
  );
}
