/**
 * Description:  A person's own wishlist as a letter to Santa. Wishes are dragged into order, edited
 *               in place, and added from a single box at the bottom.
 * Author:       Alex
 * Dependencies: react, next, lucide-react, domain/types.ts, domain/money.ts, components/api.ts,
 *               components/feedback.tsx, components/confirm.tsx, components/stationery.tsx,
 *               components/use-slide.ts
 * @packageDocumentation
 */
'use client';
import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { GripVertical } from 'lucide-react';
import type { WishlistItem } from '@/domain/types';
import { CURRENCIES, currencyLabel, formatWishPrice } from '@/domain/money';
import { api, useAction, formValues } from './api';
import { Feedback } from './feedback';
import { ConfirmButton } from './confirm';
import { BlankLines } from './stationery';
import { useSlide } from './use-slide';
/** The most wishes one person can have, also enforced by the database. */
const LIMIT = 100;
/** How close to the edge of the window a dragged wish has to be to scroll the page, in pixels. */
const EDGE = 70;
/** Edits the signed-in person's wishlist in one server. */
export function WishlistEditor({
  groupId,
  initial,
  currency,
}: {
  groupId: string;
  initial: WishlistItem[];
  /** Suggests this currency for a new price, without changing saved prices. */
  currency?: string;
}) {
  const [items, setItems] = useState(initial),
    [editing, setEditing] = useState<string | null>(null),
    [held, setHeld] = useState<string | null>(null),
    [moved, setMoved] = useState('');
  const router = useRouter(),
    action = useAction(),
    list = useSlide<HTMLOListElement>(),
    more = useRef<HTMLInputElement>(null);
  // the newest order, since a drag moves wishes faster than the page renders
  const order = useRef(initial),
    saved = useRef(initial),
    saving = useRef(false),
    drop = useRef<(() => void) | null>(null);
  useEffect(() => () => drop.current?.(), []);
  function show(next: WishlistItem[]) {
    order.current = next;
    setItems(next);
  }
  /** Shows the list the server returned after a change. */
  function accept(next: WishlistItem[] | undefined) {
    if (!next) return false;
    // the server's tag shows how many wishes there are
    if (next.length !== saved.current.length) router.refresh();
    saved.current = next;
    show(next);
    return true;
  }
  function move(id: string, to: number) {
    const next = [...order.current];
    const from = next.findIndex((w) => w.id === id);
    if (from < 0 || to < 0 || to >= next.length || to === from) return;
    next.splice(to, 0, ...next.splice(from, 1));
    show(next);
    setMoved(`${next[to].title} is now number ${to + 1} of ${next.length}.`);
  }
  /** Saves the order on screen, one request at a time so an older one can't arrive last. */
  async function saveOrder() {
    const ids = () => order.current.map((w) => w.id).join();
    if (saving.current) return;
    saving.current = true;
    while (ids() !== saved.current.map((w) => w.id).join()) {
      const sent = order.current;
      const result = await action.run(
        () =>
          api<WishlistItem[]>('wishlist_reorder', {
            group_id: groupId,
            ids: sent.map((w) => w.id),
          }),
        '',
      );
      if (!result) {
        show(saved.current);
        break;
      }
      saved.current = result;
    }
    saving.current = false;
  }
  function grab(id: string) {
    const rows = list.current!;
    const drag = (ev: PointerEvent) => {
      if (ev.clientY < EDGE) window.scrollBy(0, -12);
      else if (ev.clientY > window.innerHeight - EDGE) window.scrollBy(0, 12);
      // offsetTop ignores the slide a wish may still be in the middle of
      const y = ev.clientY - rows.getBoundingClientRect().top + rows.offsetTop;
      const from = order.current.findIndex((w) => w.id === id);
      const below = [...rows.children].findIndex(
        (row) => y < (row as HTMLElement).offsetTop + (row as HTMLElement).offsetHeight / 2,
      );
      const at = below < 0 ? order.current.length : below;
      move(id, at > from ? at - 1 : at);
    };
    const end = () => {
      window.removeEventListener('pointermove', drag);
      window.removeEventListener('pointerup', end);
      window.removeEventListener('pointercancel', end);
      drop.current = null;
      setHeld(null);
      void saveOrder();
    };
    drop.current?.();
    drop.current = end;
    window.addEventListener('pointermove', drag);
    window.addEventListener('pointerup', end);
    window.addEventListener('pointercancel', end);
    setEditing(null);
    setHeld(id);
  }
  return (
    <section className="letter own" aria-label="My wishlist">
      <header>
        <h2>Dear Santa,</h2>
        <p>
          {items.length
            ? 'Most wanted first. Drag the dots to reorder.'
            : 'Start with the thing you want most.'}
        </p>
      </header>
      <ol className="letter-wishes all" ref={list}>
        {items.map((item, i) => (
          <li
            key={item.id}
            data-slide={item.id}
            className={held === item.id ? 'held' : editing === item.id ? 'editing' : undefined}
          >
            {editing === item.id ? (
              <WishForm
                item={item}
                currency={currency}
                busy={action.busy}
                onCancel={() => setEditing(null)}
                onSave={async (wish) => {
                  const next = await action.run(
                    () =>
                      api<WishlistItem[]>('wishlist_save', {
                        group_id: groupId,
                        id: item.id,
                        ...wish,
                      }),
                    '',
                  );
                  if (accept(next)) setEditing(null);
                }}
                onRemove={async () => {
                  const next = await action.run(
                    () =>
                      api<WishlistItem[]>('wishlist_delete', { group_id: groupId, id: item.id }),
                    'Removed.',
                  );
                  if (accept(next)) setEditing(null);
                }}
              />
            ) : (
              <>
                <button
                  type="button"
                  className="grip"
                  aria-label={`Move ${item.title}. Use the up and down arrow keys`}
                  onPointerDown={(ev) => {
                    if (ev.button === 0) grab(item.id);
                  }}
                  onKeyDown={(ev) => {
                    const by = { ArrowUp: -1, ArrowDown: 1 }[ev.key];
                    if (!by) return;
                    ev.preventDefault();
                    move(item.id, i + by);
                    // moving the wish in the page can take the focus away from its dots
                    const grip = ev.currentTarget;
                    requestAnimationFrame(() => grip.focus());
                    void saveOrder();
                  }}
                >
                  <GripVertical size={20} aria-hidden="true" />
                </button>
                <div>
                  <b className="title">{item.title}</b>
                  {item.description && <p className="preserve">{item.description}</p>}
                  {item.price !== null && (
                    <p>About {formatWishPrice(item.price, item.price_currency)}</p>
                  )}
                  {item.url && (
                    <a href={item.url} target="_blank" rel="noopener noreferrer">
                      View item
                    </a>
                  )}
                </div>
                <button
                  type="button"
                  className="ink-link"
                  aria-label={`Edit ${item.title}`}
                  onClick={() => setEditing(item.id)}
                >
                  Edit
                </button>
              </>
            )}
          </li>
        ))}
      </ol>
      <p className="sr-only" aria-live="polite">
        {moved}
      </p>
      {items.length < LIMIT && (
        <form
          className="add-wish"
          onSubmit={async (ev) => {
            ev.preventDefault();
            const box = more.current!,
              title = box.value;
            // clear the box right away, so the next wish can be typed while this one saves
            box.value = '';
            const next = await action.run(
              () =>
                api<WishlistItem[]>('wishlist_save', {
                  group_id: groupId,
                  title,
                  description: '',
                  url: '',
                  price: null,
                }),
              '',
            );
            if (!accept(next) && !box.value) box.value = title;
          }}
        >
          <label htmlFor="more-wishes">
            {items.length ? 'What else?' : 'What would you love?'}
          </label>
          <div className="quick-add">
            <input ref={more} id="more-wishes" type="text" required maxLength={120} />
            <button className="ink-btn filled" disabled={action.busy}>
              Add
            </button>
          </div>
        </form>
      )}
      <Feedback {...action} />
      <BlankLines />
    </section>
  );
}
type Wish = {
  title: string;
  description: string;
  url: string;
  price: number | null;
  price_currency: string | null;
};
/** Edits one wish where it sits in the list. */
function WishForm({
  item,
  currency,
  busy,
  onSave,
  onRemove,
  onCancel,
}: {
  item: WishlistItem;
  currency?: string;
  busy: boolean;
  onSave: (wish: Wish) => void;
  onRemove: () => void;
  onCancel: () => void;
}) {
  return (
    <form
      className="wish-form"
      onSubmit={(ev) => {
        ev.preventDefault();
        const v = formValues(ev.currentTarget);
        onSave({
          title: String(v.title),
          description: String(v.description),
          url: String(v.url),
          price: v.price === '' ? null : Number(v.price),
          price_currency:
            v.price === '' || v.price_currency === '' ? null : String(v.price_currency),
        });
      }}
    >
      <label className="field">
        <span>What is it?</span>
        <input name="title" required maxLength={120} defaultValue={item.title} autoFocus />
      </label>
      <label className="field">
        <span>
          Details, like size or color <span className="hint">· optional</span>
        </span>
        <textarea name="description" maxLength={2000} rows={2} defaultValue={item.description} />
      </label>
      <label className="field">
        <span>
          Link <span className="hint">· optional</span>
        </span>
        <input name="url" type="url" maxLength={2048} defaultValue={item.url ?? ''} />
      </label>
      <label className="field">
        <span>
          Rough price <span className="hint">· optional</span>
        </span>
        <input
          name="price"
          type="number"
          min="0"
          max="99999999"
          step="0.01"
          defaultValue={item.price ?? ''}
        />
      </label>
      <label className="field">
        <span>Price currency</span>
        <select
          name="price_currency"
          defaultValue={item.price === null ? (currency ?? 'USD') : (item.price_currency ?? '')}
        >
          <option value="">Not recorded</option>
          {CURRENCIES.map((code) => (
            <option value={code} key={code}>
              {currencyLabel(code)} ({code})
            </option>
          ))}
        </select>
      </label>
      <div className="row">
        <button className="ink-btn filled" disabled={busy}>
          Save
        </button>
        <button type="button" className="ink-btn" onClick={onCancel}>
          Cancel
        </button>
        <ConfirmButton
          className="ink-link"
          label="Remove this wish"
          title={`Remove “${item.title}”?`}
          body={<p>It disappears from your wishlist right away.</p>}
          confirmLabel="Remove"
          confirmClassName="btn danger"
          disabled={busy}
          onConfirm={onRemove}
        />
      </div>
    </form>
  );
}
