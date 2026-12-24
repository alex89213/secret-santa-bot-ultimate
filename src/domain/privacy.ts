/**
 * Description:  Reveals only the requested part of a match circle for the "Check matches" tool.
 * Author:       Alex
 * Dependencies: domain/draw.ts
 * @packageDocumentation
 */
import type { Pair } from './draw';
/** Thrown when someone asks to see matches they can't see yet. */
export class AccessError extends Error {}
/**
 * Checks if seeing `count` matches in a row gives away a whole circle of `size` people. All but two
 * is enough, since the one person left can only go in one place.
 */
export const revealsCircle = (count: number, size: number) => count >= size - 2;
/**
 * Gets part of a draw for an admin, one match after another, and nothing more than was asked for.
 *
 * An admin taking part has to start from their own match, so they can't look up someone else's. An
 * admin who isn't taking part picks a start and accepts a spoiler warning. Seeing enough matches to
 * work out the whole circle needs a second confirmation.
 *
 * @param input - The full match list, who is asking, and how many matches to show.
 * @returns The requested matches in giving order.
 * @throws {@link AccessError} Thrown if a rule above isn't met or the count is out of range.
 */
export function inspectChain(input: {
  pairs: Pair[];
  admin: boolean;
  ownMemberId?: string;
  start?: string;
  count: number;
  acknowledge?: boolean;
  acknowledgeFull?: boolean;
}): Pair[] {
  if (!input.admin) throw new AccessError('Group administrator access required.');
  if (!Number.isInteger(input.count) || input.count < 1 || input.count > input.pairs.length)
    throw new AccessError('Invalid reveal count.');
  const start = input.ownMemberId ?? input.start;
  if (!input.ownMemberId && (!input.acknowledge || !start))
    throw new AccessError('Select a participant and acknowledge the spoiler warning.');
  if (input.ownMemberId && input.start && input.start !== input.ownMemberId)
    throw new AccessError('Participating administrators must start at themselves.');
  if (revealsCircle(input.count, input.pairs.length) && !input.acknowledgeFull)
    throw new AccessError('Confirm before revealing the complete circle.');
  const result: Pair[] = [];
  let cursor = start;
  for (let i = 0; i < input.count; i++) {
    const pair = input.pairs.find((p) => p.giver === cursor);
    if (!pair) throw new AccessError('Participant is not in this exchange.');
    result.push(pair);
    cursor = pair.recipient;
  }
  return result;
}
