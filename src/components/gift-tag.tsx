/**
 * Description:  Gift tag that shows who someone is giving to. It hangs face down until it's turned
 *               over, and remembers which side was up.
 * Author:       Alex
 * Dependencies: react, domain/types.ts, components/avatar.tsx
 */
'use client';
import { useState } from 'react';
import { TAGS_COOKIE, type Face } from '@/domain/types';
import { Avatar } from './avatar';
/** How many exchanges the cookie keeps, dropping the oldest first. */
const REMEMBERED = 20;
function remember(id: string, open: boolean) {
  const saved = document.cookie.match(new RegExp(`(?:^|; )${TAGS_COOKIE}=([^;]*)`))?.[1] ?? '';
  const ids = saved.split('.').filter((other) => other && other !== id);
  if (open) ids.push(id);
  document.cookie = `${TAGS_COOKIE}=${ids.slice(-REMEMBERED).join('.')}; path=/; max-age=31536000; samesite=lax`;
}
export function GiftTag({
  exchangeId,
  person,
  startOpen,
}: {
  exchangeId: string;
  person: Face;
  startOpen: boolean;
}) {
  const [open, setOpen] = useState(startOpen);
  return (
    <div className="tag-hanger">
      <svg className="tag-string" viewBox="0 0 60 80" aria-hidden="true" focusable="false">
        <path d="M34 76C6 60 4 26 22 0M34 76C40 52 34 24 22 0" />
      </svg>
      <button
        type="button"
        className={`gift-tag ${open ? 'open' : ''}`}
        onClick={() => {
          setOpen(!open);
          remember(exchangeId, !open);
        }}
      >
        <span className="tag-side tag-front" aria-hidden={!open}>
          <Avatar person={person} size="large" />
          <span>
            <small>You’re giving to</small>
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
