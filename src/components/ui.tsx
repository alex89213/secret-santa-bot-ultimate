/**
 * Description:  Shared page pieces: headings, status pills, exchange lists and text helpers.
 * Author:       Alex
 * Dependencies: next, domain/types.ts, domain/money.ts, components/avatar.tsx, components/decor.tsx
 * @packageDocumentation
 */
import Link from 'next/link';
import type { Exchange, ExchangeDetail, ServerFace } from '@/domain/types';
import { formatMoney } from '@/domain/money';
import { ServerIcon } from './avatar';
import { TreeArt } from './decor';
/** Shows a page's title, with an optional path above it and details below. */
export function PageHeading({
  title,
  icon,
  crumbs,
  meta,
  aside,
  children,
}: {
  title: string;
  /** Sits before the title and the details under it. */
  icon?: React.ReactNode;
  /** The pages above this one, outermost first. */
  crumbs?: { href: string; label: string }[];
  meta?: React.ReactNode;
  /** Sits across from the title, or under it on phones. */
  aside?: React.ReactNode;
  children?: React.ReactNode;
}) {
  const text = (
    <>
      <div className="row">
        <h1>{title}</h1>
        {children}
      </div>
      {meta && <p className="meta">{meta}</p>}
    </>
  );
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
      {icon ? (
        <div className="titled">
          {icon}
          <div>{text}</div>
        </div>
      ) : (
        text
      )}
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
      <span className="two-lines">
        <span className="name">{server.name}</span> <span className="meta">{meta}</span>
      </span>
    </span>
  );
}
/** Writes names as a list, such as "Alex and Taylor" or "Alex, Taylor and 2 others". */
export function nameList(names: string[]) {
  const listed = names.length > 3 ? [...names.slice(0, 2), `${names.length - 2} others`] : names;
  return new Intl.ListFormat('en-GB', { type: 'conjunction' }).format(listed);
}
/** Shows an exchange's year in a circle, or a tree when it isn't known. */
export function YearBadge({ year }: { year: string | null }) {
  return <span className="year">{year ?? <TreeArt />}</span>;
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
/** Writes an exchange's repeat rule in a few words. */
export const repeatRule = (e: Exchange) =>
  e.mode === 'strict'
    ? 'never repeat past matches'
    : e.mode === 'recent'
      ? `avoid matches from the last ${e.recent_count === 1 ? 'exchange' : `${e.recent_count} exchanges`}`
      : 'repeats allowed if needed';
/** Writes how many people are in an exchange, its budget and its repeat rule on one line. */
export const exchangeMeta = ({
  exchange: e,
  participants,
}: Pick<ExchangeDetail, 'exchange' | 'participants'>) =>
  [
    plural(participants.length, 'person', 'people'),
    ...(e.historical ? [] : [budgetText(e), repeatRule(e)]),
  ]
    .filter(Boolean)
    .join(', ');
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
export function ExchangeList({ exchanges }: { exchanges: Exchange[] }) {
  return (
    <ul className="plain-list">
      {exchanges.map((e) => (
        <li key={e.id}>
          <Link className="row-link" href={`/exchanges/${e.id}`}>
            <span className="two-lines">
              <span className="name">{e.name}</span>
              {budgetText(e) && <span className="meta">{budgetText(e)}</span>}
            </span>
            <Status exchange={e} />
          </Link>
        </li>
      ))}
    </ul>
  );
}
