/**
 * Description:  Picks which exchange and wishlist to open first for someone in several servers.
 * Author:       Alex
 * Dependencies: domain/types.ts, domain/event.ts
 * @packageDocumentation
 */
import { daysBetween } from './event';
import type { Exchange, Group } from './types';
/** An exchange with the server it's in. */
export type Current = { group: Group; exchange: Group['exchanges'][number] };
/** Checks if an exchange is still going, so not a past year and not marked done. */
export const isRunning = (e: Exchange) => !e.historical && e.status !== 'completed';
/**
 * Compares running exchanges. Ones with matches come first, then the soonest date. An exchange goes
 * last once its date is two days old, even if no admin has marked it done. The extra day covers a
 * party in the evening, when it's already tomorrow in UTC.
 */
function byUrgency(today: string) {
  const rank = (e: Exchange) =>
    e.opens_on && daysBetween(e.opens_on, today) > 1 ? 2 : e.status === 'finalized' ? 0 : 1;
  const date = (e: Exchange) => e.opens_on ?? '9999';
  return (a: Exchange, b: Exchange) => rank(a) - rank(b) || date(a).localeCompare(date(b));
}
/** Gets the running exchanges the person is in, the most urgent first. */
export function currentExchanges(groups: Group[], today: string): Current[] {
  const order = byUrgency(today);
  return groups
    .flatMap((group) => group.exchanges.map((exchange) => ({ group, exchange })))
    .filter(({ exchange }) => exchange.joined && isRunning(exchange))
    .sort((a, b) => order(a.exchange, b.exchange));
}
/** Gets a server's running exchanges in the same order, whether or not the person is in them. */
export const runningIn = <E extends Exchange>(exchanges: E[], today: string) =>
  exchanges.filter(isRunning).sort(byUrgency(today));
/** Gets the exchanges the person was in that are marked done, newest first. */
export function finishedExchanges(groups: Group[]) {
  const date = (e: Exchange) => e.opens_on ?? e.finalized_at ?? '';
  return groups
    .flatMap((g) => g.exchanges)
    .filter((e) => e.joined && !e.historical && e.status === 'completed')
    .sort((a, b) => date(b).localeCompare(date(a)));
}
/**
 * Picks the server whose wishlist to open: the one Home shows, or else the first one the person is
 * in. Returns undefined for someone who isn't in any server's people list.
 */
export function wishlistGroup(groups: Group[], today: string): Group | undefined {
  return currentExchanges(groups, today)[0]?.group ?? groups.find((g) => g.own_member_id);
}
/**
 * Gets where the Home and Wishlist tabs lead from a page, so both stay on the server the person was
 * just looking at.
 *
 * @param path - The page's address.
 */
export function tabLinks(path: string, groups: Group[], today: string) {
  const [, page, id] = path.split('/');
  const current = currentExchanges(groups, today);
  const group =
    page === 'exchanges'
      ? groups.find((g) => g.exchanges.some((e) => e.id === id))
      : page === 'servers' || page === 'wishlist'
        ? groups.find((g) => g.id === id)
        : undefined;
  const here = page === 'wishlist' && current.find((c) => c.group === group);
  return {
    home: here && here !== current[0] ? `/exchanges/${here.exchange.id}` : '/dashboard',
    wishlist: group?.own_member_id ? `/wishlist/${group.id}` : '/wishlist',
  };
}
