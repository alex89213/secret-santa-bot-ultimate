/**
 * Description:  Gift tag that shows who someone is giving to. It hangs face down until it's turned
 *               over, and remembers which side was up.
 * Author:       Alex
 * Dependencies: domain/types.ts, components/avatar.tsx
 * @packageDocumentation
 */
'use client';
import { TAGS_COOKIE, type Face } from '@/domain/types';
import { Avatar } from './avatar';
/** How many exchanges the cookie keeps, dropping the oldest first. */
const REMEMBERED = 20;
/** Saves whether an exchange's tag is face up in a cookie, so the server draws the right side. */
function remember(id: string, open: boolean) {
  const saved = document.cookie.match(new RegExp(`(?:^|; )${TAGS_COOKIE}=([^;]*)`))?.[1] ?? '';
  const ids = saved.split('.').filter((other) => other && other !== id);
  if (open) ids.push(id);
  document.cookie = `${TAGS_COOKIE}=${ids.slice(-REMEMBERED).join('.')}; path=/; max-age=31536000; samesite=lax`;
}
/**
 * Shows the tag that says who someone is giving to. It hangs face down until it's turned over, so
 * nobody nearby sees the name by accident.
 */
export function GiftTag({
  exchangeId,
  person,
  done,
  open,
  onTurn,
}: {
  exchangeId: string;
  person: Face;
  /** Set once the exchange is over, so the tag looks back. */
  done: boolean;
  open: boolean;
  onTurn: (open: boolean) => void;
}) {
  return (
    <div className="tag-hanger">
      <svg className="tag-string" viewBox="0 0 60 80" aria-hidden="true" focusable="false">
        <path d="M34 76C6 60 4 26 22 0M34 76C40 52 34 24 22 0" />
      </svg>
      <button
        type="button"
        className={`gift-tag ${open ? 'open' : ''}`}
        onClick={() => {
          onTurn(!open);
          remember(exchangeId, !open);
        }}
      >
        <span className="tag-side tag-front" aria-hidden={!open}>
          <Avatar person={person} size="large" />
          <span>
            <small>{done ? 'You gave to' : 'You’re giving to'}</small>
            <b>{person.display_name}</b>
          </span>
          {open && <span className="sr-only">Turn the tag over to hide it</span>}
        </span>
        <span className="tag-side tag-back" aria-hidden={open}>
          <span>
            <b>Your match is in</b>
            <small>Turn the tag over to see who you have</small>
          </span>
        </span>
      </button>
    </div>
  );
}
