/**
 * Description:  Compares two versions of a wishlist and lists what changed.
 * Author:       Alex
 * Dependencies: domain/types.ts
 * @packageDocumentation
 */
import type { WishlistItem } from './types';
export type WishlistChange =
  | { kind: 'added' | 'removed' | 'edited'; title: string }
  | { kind: 'renamed'; title: string; was: string }
  /** `title` is the wish now at the top. */
  | { kind: 'reordered'; title: string };
type Wish = Pick<WishlistItem, 'id' | 'title' | 'description' | 'url' | 'price' | 'price_currency'>;
/** Lists what's different between two versions of a wishlist, or nothing when they match. */
export function wishlistChanges(before: Wish[], now: Wish[]): WishlistChange[] {
  const old = new Map(before.map((w) => [w.id, w]));
  const kept = new Set(now.map((w) => w.id));
  const changes: WishlistChange[] = [];
  for (const wish of now) {
    const was = old.get(wish.id);
    if (!was) changes.push({ kind: 'added', title: wish.title });
    else if (was.title !== wish.title)
      changes.push({ kind: 'renamed', title: wish.title, was: was.title });
    else if (
      was.description !== wish.description ||
      was.url !== wish.url ||
      was.price !== wish.price ||
      (was.price_currency ?? null) !== (wish.price_currency ?? null)
    )
      changes.push({ kind: 'edited', title: wish.title });
  }
  for (const wish of before)
    if (!kept.has(wish.id)) changes.push({ kind: 'removed', title: wish.title });
  // compare only wishes in both lists, since adding or removing one isn't a new order
  const order = (list: Wish[]) =>
    list
      .filter((w) => old.has(w.id) && kept.has(w.id))
      .map((w) => w.id)
      .join();
  if (order(before) !== order(now)) changes.push({ kind: 'reordered', title: now[0].title });
  return changes;
}
