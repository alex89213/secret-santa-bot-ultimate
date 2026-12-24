/**
 * Description:  The person's own wishlist in one server as a letter in an envelope, with a quick
 *               way to add a wish.
 * Author:       Alex
 * Dependencies: react, next, domain/types.ts, components/api.ts, components/feedback.tsx,
 *               components/stationery.tsx
 * @packageDocumentation
 */
'use client';
import { useRef } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import type { Exchange, WishlistItem } from '@/domain/types';
import { api, useAction } from './api';
import { Feedback } from './feedback';
import { BlankLines, Envelope } from './stationery';
/** How many wishes a phone shows. The styles hide the rest. */
const PHONE_WISHES = 3;
/** What the letter says under its greeting at each stage of an exchange. */
const NOTES: Record<Exchange['status'], string> = {
  draft: 'This is your list. Whoever draws you starts here.',
  finalized: 'This is your list. Someone is shopping for you with it.',
  completed: 'Your list rolls over. Take off anything you unwrapped.',
};
const EMPTY_NOTES: Record<Exchange['status'], string> = {
  draft: 'Your list is empty. Whoever draws you starts here.',
  finalized: 'Your list is empty, so your Santa has nothing to go on.',
  completed: 'Your list is empty. Start it now for next time.',
};
/** Shows the signed-in person's wishlist in a server, with a box for adding to it. */
export function OwnWishes({
  groupId,
  items,
  status,
}: {
  groupId: string;
  items: WishlistItem[];
  status: Exchange['status'];
}) {
  return (
    <Envelope label="Your wishlist">
      <header>
        <h2>Dear Santa,</h2>
        <Link className="ink-link" href={`/wishlist/${groupId}`}>
          {items.length ? 'Edit my list' : 'Open my list'}
        </Link>
        <p>{items.length ? NOTES[status] : EMPTY_NOTES[status]}</p>
      </header>
      <div className="letter-scroll" tabIndex={0} role="region" aria-label="Your wishes">
        <ol className="letter-wishes">
          {items.map((item) => (
            <li key={item.id}>
              <b>{item.title}</b>
            </li>
          ))}
        </ol>
        <BlankLines />
      </div>
      {items.length > PHONE_WISHES && (
        <Link className="ink-btn filled show-all" href={`/wishlist/${groupId}`}>
          See all {items.length} wishes
        </Link>
      )}
      <AddWish groupId={groupId} label={items.length ? 'What else?' : 'What would you love?'} />
    </Envelope>
  );
}
/** Adds a wish by its title alone. The rest can be filled in on the wishlist page. */
function AddWish({ groupId, label }: { groupId: string; label: string }) {
  const router = useRouter(),
    action = useAction(),
    field = useRef<HTMLInputElement>(null);
  return (
    <form
      className="add-wish"
      onSubmit={async (ev) => {
        ev.preventDefault();
        const box = field.current!,
          title = box.value;
        const added = await action.run(
          () =>
            api('wishlist_save', {
              group_id: groupId,
              title,
              description: '',
              url: '',
              price: null,
            }),
          '',
        );
        if (!added) return;
        // keep anything typed while this one was saving
        if (box.value === title) box.value = '';
        router.refresh();
      }}
    >
      <label htmlFor="add-wish">{label}</label>
      <div className="quick-add">
        <input ref={field} id="add-wish" type="text" required maxLength={120} />
        <button className="ink-btn filled" disabled={action.busy}>
          Add
        </button>
      </div>
      <Feedback {...action} />
    </form>
  );
}
