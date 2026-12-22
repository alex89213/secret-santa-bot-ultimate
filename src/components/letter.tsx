/**
 * Description:  Letter that hangs under the gift tag. Shows the recipient's wishlist or the
 *               questions the giver has asked, and stays the same size however long either gets.
 * Author:       Alex
 * Dependencies: react, domain/types.ts, domain/money.ts, components/ask-form.tsx, components/ui.tsx
 * @packageDocumentation
 */
'use client';
import { useState } from 'react';
import type { AskedQuestion, Exchange, WishlistItem } from '@/domain/types';
import { formatMoney } from '@/domain/money';
import { AskForm } from './ask-form';
import { plural } from './ui';
/** How many wishes a phone shows before "Show all". The styles hide the rest. */
const PHONE_WISHES = 3;
/**
 * Shows the recipient's wishlist as a letter, or the questions for them. A recipient with an empty
 * list opens on the questions. On wide screens the letter keeps its height and long lists scroll
 * inside. On phones it grows instead, since a box that scrolls inside a page is easy to get stuck
 * in.
 */
export function Letter({
  name,
  items,
  questions,
  exchange,
  sealed,
  getting,
  busy,
  onPick,
}: {
  name: string;
  items: WishlistItem[];
  questions: AskedQuestion[];
  exchange: Exchange;
  /** Hides the letter while the tag above it is face down. */
  sealed: boolean;
  /** The wish the giver is getting. */
  getting: string | null;
  busy: boolean;
  onPick: (id: string | null) => void;
}) {
  const running = exchange.status !== 'completed';
  const [asking, setAsking] = useState(!items.length),
    [all, setAll] = useState(false);
  if (sealed)
    return (
      <div className="letter sealed">
        <i className="seal" aria-hidden="true" />
        <p>Turn the tag over to read the letter.</p>
      </div>
    );
  if (asking)
    return (
      <div className="letter">
        <header>
          <h2>{items.length ? 'Ask a question' : `${name} hasn’t written a list yet`}</h2>
          {items.length > 0 && (
            <button type="button" className="ink-link" onClick={() => setAsking(false)}>
              Back to the wishlist
            </button>
          )}
        </header>
        <AskForm name={name} questions={questions} exchangeId={exchange.id} running={running} />
      </div>
    );
  const latest = questions.filter((q) => q.answer).at(-1);
  return (
    <div className="letter">
      <header>
        <h2>{name}’s wishlist</h2>
        <span>{items.length === 1 ? '1 wish' : `${items.length} wishes`}</span>
      </header>
      {/* reachable by keyboard, since it scrolls */}
      <div className="letter-scroll" tabIndex={0} role="region" aria-label={`${name}’s wishlist`}>
        {latest && (
          <p className="reply">
            <span>{latest.question}</span>
            <b>{latest.answer}</b>
          </p>
        )}
        <ol className={`letter-wishes ${all ? 'all' : ''}`}>
          {items.map((item) => (
            <li key={item.id}>
              <div>
                <b>{item.title}</b>
                {item.description && <p className="preserve">{item.description}</p>}
                {item.url && (
                  <a href={item.url} target="_blank" rel="noopener noreferrer">
                    View item
                  </a>
                )}
              </div>
              <div className="choose">
                {item.price !== null && <b>{formatMoney(item.price, exchange.currency)}</b>}
                {running && (
                  <button
                    type="button"
                    className="ink-btn"
                    aria-pressed={getting === item.id}
                    aria-label={`${getting === item.id ? 'Getting this' : 'I’ll get this'}: ${item.title}`}
                    disabled={busy}
                    onClick={() => onPick(getting === item.id ? null : item.id)}
                  >
                    {getting === item.id ? 'Getting this' : 'I’ll get this'}
                  </button>
                )}
              </div>
            </li>
          ))}
        </ol>
      </div>
      {!all && items.length > PHONE_WISHES && (
        <button type="button" className="ink-btn filled show-all" onClick={() => setAll(true)}>
          Show all {items.length} wishes
        </button>
      )}
      <footer>
        <span>{running && 'Only you can see what you’re getting.'}</span>
        {(running || questions.length > 0) && (
          <button type="button" className="ink-link" onClick={() => setAsking(true)}>
            {questions.length ? plural(questions.length, 'question') : 'Ask a question'}
          </button>
        )}
      </footer>
    </div>
  );
}
