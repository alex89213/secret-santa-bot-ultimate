/**
 * Description:  Card with the person's own wishlist in one server as their Santa sees it, or a quick
 *               way to add a first wish.
 * Author:       Alex
 * Dependencies: react, next, domain/types.ts, components/api.ts, components/feedback.tsx
 * @packageDocumentation
 */
'use client';
import { useRef } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import type { Exchange, WishlistItem } from '@/domain/types';
import { api, useAction } from './api';
import { Feedback } from './feedback';
/** Shows the signed-in person's wishlist in a server, or a quick way to add a first wish. */
export function OwnWishes({
  groupId,
  items,
  status,
}: {
  groupId: string;
  items: WishlistItem[];
  status: Exchange['status'];
}) {
  if (!items.length)
    return (
      <section className="card first-wish">
        <h2 className="section-title">
          {status === 'draft' ? 'Get your list in early' : 'Your list is empty'}
        </h2>
        <p className="muted">
          {status === 'draft'
            ? 'Whoever draws you starts here.'
            : status === 'finalized'
              ? 'Your Santa has nothing to go on yet.'
              : 'Start it now for next time.'}
        </p>
        <AddWish groupId={groupId} label="What would you love?" />
        <ul className="tips">
          <li>Add sizes and colors where they matter.</li>
          <li>Links clarify what you want.</li>
          <li>Mix a few prices, so they can choose.</li>
        </ul>
      </section>
    );
  return (
    <section className="card own-wishes">
      <div className="row between">
        <h2 className="section-title">
          {status === 'completed' ? 'Your wishlist rolls over' : 'What your Santa sees'}
        </h2>
        <Link className="btn link" href={`/wishlist/${groupId}`}>
          Edit
        </Link>
      </div>
      <p className="muted">
        {status === 'completed'
          ? 'Take off anything you unwrapped, and keep the rest for next year.'
          : status === 'finalized'
            ? 'Someone is shopping for you with this list.'
            : 'Whoever draws you starts here.'}
      </p>
      <ol className="mini-wishes" tabIndex={0} aria-label="Your wishlist">
        {items.map((item) => (
          <li key={item.id}>{item.title}</li>
        ))}
      </ol>
      <AddWish groupId={groupId} label="What else?" />
    </section>
  );
}
/** Adds a wish by its title alone. The rest can be filled in on the wishlist page. */
function AddWish({ groupId, label }: { groupId: string; label: string }) {
  const router = useRouter(),
    action = useAction(),
    field = useRef<HTMLInputElement>(null);
  return (
    <form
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
      <label className="field">
        <span>{label}</span>
        <span className="quick-add">
          <input ref={field} name="title" required maxLength={120} />
          <button className="btn primary" disabled={action.busy}>
            Add
          </button>
        </span>
      </label>
      <Feedback {...action} />
    </form>
  );
}
