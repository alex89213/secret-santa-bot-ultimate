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
  const router = useRouter(),
    action = useAction(),
    field = useRef<HTMLInputElement>(null);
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
        <form
          onSubmit={async (ev) => {
            ev.preventDefault();
            const title = field.current!.value;
            await action.run(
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
            router.refresh();
          }}
        >
          <label className="field">
            <span>What would you love?</span>
            <span className="quick-add">
              <input ref={field} id="first-wish" name="title" required maxLength={120} />
              <button className="btn primary" disabled={action.busy}>
                Add
              </button>
            </span>
          </label>
        </form>
        <Feedback {...action} />
        <ul className="tips">
          <li>Add sizes and colors where they matter.</li>
          <li>Links clarify what you want.</li>
          <li>Mix a few prices, so they can choose.</li>
        </ul>
      </section>
    );
  return (
    <section className="card own-wishes">
      <h2 className="section-title">
        {status === 'completed' ? 'Your wishlist rolls over' : 'What your Santa sees'}
      </h2>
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
      <Link className="btn primary" href={`/wishlist?server=${groupId}`}>
        {status === 'completed' ? 'Tidy my wishlist' : 'Add a wish'}
      </Link>
    </section>
  );
}
