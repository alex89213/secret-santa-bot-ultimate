/**
 * Description:  Puts a done exchange's matches in giving order, and finds the year to show for an
 *               earlier one.
 * Author:       Alex
 * Dependencies: domain/draw.ts, domain/types.ts
 * @packageDocumentation
 */
import type { Pair } from './draw';
import type { Exchange, OwnYear } from './types';
/**
 * Gets everyone's ID in giving order, starting with `start`. Starts with the first match instead
 * when that person isn't in the exchange. Returns an empty list when there are no matches.
 */
export function giftCircle(matches: Pair[], start: string | null): string[] {
  const next = new Map(matches.map((m) => [m.giver, m.recipient]));
  const first = start && next.has(start) ? start : matches[0]?.giver;
  const circle: string[] = [];
  for (let id = first; id && !circle.includes(id); id = next.get(id)!) circle.push(id);
  return circle;
}
/**
 * Gets the year of an earlier exchange from its date, or else from its name, or else from when its
 * matches were locked in. Returns null when none of them say.
 */
export const yearOf = ({
  opens_on,
  name,
  finalized_at,
}: Pick<OwnYear, 'opens_on' | 'name'> & Partial<Pick<Exchange, 'finalized_at'>>): string | null =>
  opens_on?.slice(0, 4) ?? name.match(/\b(19|20)\d\d\b/)?.[0] ?? finalized_at?.slice(0, 4) ?? null;
