/**
 * Description:  Shared page pieces: headings, status pills, exchange lists, wishlists and text
 *               helpers.
 * Author:       Alex
 * Dependencies: next, domain/types.ts, domain/money.ts, components/avatar.tsx
 * @packageDocumentation
 */
import Link from 'next/link';
import type { Exchange, ExchangeDetail, ServerFace, WishlistItem } from '@/domain/types';
import { formatMoney } from '@/domain/money';
import { ServerIcon } from './avatar';
/** Shows a page's title, with an optional path above it and details below. */
export function PageHeading({
  title,
  crumbs,
  meta,
  aside,
  children,
}: {
  title: string;
  /** The pages above this one, outermost first. */
  crumbs?: { href: string; label: string }[];
  meta?: React.ReactNode;
  /** Sits across from the title, or under it on phones. */
  aside?: React.ReactNode;
  children?: React.ReactNode;
}) {
  const head = (
    <header className="page-head">
      {crumbs && (
        <nav className="crumbs" aria-label="Breadcrumbs">
          {crumbs.map(({ href, label }) => (
            <Link key={href} href={href}>
              {label}
            </Link>
          ))}
        </nav>
      )}
      <div className="row">
        <h1>{title}</h1>
        {children}
      </div>
      {meta && <p className="meta">{meta}</p>}
    </header>
  );
  if (!aside) return head;
  return (
    <div className="page-top">
      {head}
      {aside}
    </div>
  );
}
/** Writes a count with its noun, such as "1 member" or "2 members". */
export const plural = (n: number, noun: string, many = `${noun}s`) =>
  `${n} ${n === 1 ? noun : many}`;
/** Writes how many wishes are on a list, such as "2 wishes" or "Empty". */
export const wishCount = (n: number) => (n ? plural(n, 'wish', 'wishes') : 'Empty');
/** Shows a server's icon and name in a list, with details under it. */
export function ServerName({ server, meta }: { server: ServerFace; meta: string }) {
  return (
    <span className="with-icon">
      <ServerIcon server={server} />
      <span>
        <span className="name">{server.name}</span> <span className="meta">{meta}</span>
      </span>
    </span>
  );
}
/** Gets the status label and color for an exchange or past year. */
function statusLabel(e: Exchange): { label: string; tone: string } {
  if (e.historical)
    return e.history_complete
      ? { label: 'Complete', tone: 'complete' }
      : { label: 'Partial', tone: 'partial' };
  if (e.status === 'draft') return { label: 'Drawing names', tone: 'drawing' };
  if (e.status === 'finalized') return { label: 'Matched', tone: 'matched' };
  return { label: 'Done', tone: 'done' };
}
/** Shows an exchange's status as a small label. */
export function Status({ exchange }: { exchange: Exchange }) {
  const { label, tone } = statusLabel(exchange);
  return <span className={`pill ${tone}`}>{label}</span>;
}
/** Writes the budget, such as "$40 budget", or returns null when there isn't one. */
export function budgetText(e: Pick<Exchange, 'budget' | 'currency'>) {
  return e.budget !== null ? `${formatMoney(e.budget, e.currency)} budget` : null;
}
/** Writes an exchange's repeat rule as a short sentence. */
export const repeatRule = (e: Exchange) =>
  e.mode === 'strict'
    ? 'Never repeat past matches'
    : e.mode === 'recent'
      ? `Avoid matches from the last ${e.recent_count === 1 ? 'exchange' : `${e.recent_count} exchanges`}`
      : 'Allow repeats if needed';
/** Writes an exchange's budget, repeat rule and number of people on one line. */
export const exchangeMeta = ({
  exchange: e,
  participants,
}: Pick<ExchangeDetail, 'exchange' | 'participants'>) =>
  [
    ...(e.historical ? ['Past year'] : [budgetText(e), repeatRule(e)]),
    plural(participants.length, 'person', 'people'),
  ]
    .filter(Boolean)
    .join(' · ');
/** Shows a message where a list would be. */
export function Empty({ title, children }: { title: string; children?: React.ReactNode }) {
  return (
    <div className="empty">
      <h3>{title}</h3>
      {children && <p>{children}</p>}
    </div>
  );
}
/** Lists exchanges or past years, each linking to its page. */
export function ExchangeList({
  exchanges,
  manage = false,
}: {
  exchanges: Exchange[];
  /** Links to the admin tools instead of the person's own match. */
  manage?: boolean;
}) {
  return (
    <ul className="plain-list">
      {exchanges.map((e) => (
        <li key={e.id}>
          <Link className="row-link" href={`/exchanges/${e.id}${manage ? '/manage' : ''}`}>
            <span>
              <span className="name">{e.name}</span>
              {budgetText(e) && <span className="meta"> · {budgetText(e)}</span>}
            </span>
            <Status exchange={e} />
          </Link>
        </li>
      ))}
    </ul>
  );
}
/** Shows a wishlist as a numbered list, most wanted first. */
export function WishlistList({
  items,
  compact = false,
  currency,
}: {
  items: WishlistItem[];
  compact?: boolean;
  /** Shows prices in this currency, such as the exchange's currency when a giver views them. */
  currency?: string;
}) {
  if (!items.length) return <p className="muted">No wishes yet.</p>;
  return (
    <ol className="wish">
      {items.map((item) => (
        <li key={item.id}>
          <span className="title">{item.title}</span>
          <span />
          {!compact && (item.description || item.url || item.price !== null) && (
            <div className="details">
              {item.description && <p className="preserve">{item.description}</p>}
              {item.price !== null && <span>About {formatMoney(item.price, currency)}</span>}
              {item.url && (
                <a href={item.url} target="_blank" rel="noopener noreferrer">
                  View item
                </a>
              )}
            </div>
          )}
        </li>
      ))}
    </ol>
  );
}
