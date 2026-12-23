/**
 * Description:  Works out how far along an exchange is, and what an admin should do next.
 * Author:       Alex
 * Dependencies: domain/types.ts, domain/event.ts
 * @packageDocumentation
 */
import { daysBetween } from './event';
import type { ExchangeDetail } from './types';
export const STEPS = ['People', 'Draw', 'Lock in', 'Send', 'Party'];
type Details = Pick<
  ExchangeDetail,
  'exchange' | 'participants' | 'candidate_available' | 'deliveries'
>;
/** Gets how many of the steps are finished. Needs an exchange as an admin sees it. */
export function stepsDone({ exchange: e, participants, candidate_available, deliveries }: Details) {
  if (e.status === 'completed') return 5;
  if (e.status === 'finalized')
    return deliveries.length && deliveries.every((d) => d.status === 'sent') ? 4 : 3;
  return candidate_available ? 2 : participants.length >= 2 ? 1 : 0;
}
/** What to do next, with the page to do it on. */
export type NextStep = { note: string; label: string; href: string };
/**
 * Gets the next step for a running exchange. Finishing up is only suggested once the date is two
 * days old, since it can already be tomorrow in UTC while the party is still going.
 *
 * @param today - The date in UTC as YYYY-MM-DD.
 */
export function nextStep(data: Details, today: string): NextStep {
  const { id, opens_on } = data.exchange;
  const done = stepsDone(data),
    manage = `/exchanges/${id}/manage`;
  if (done === 0) return { note: 'Pick who’s taking part.', label: 'Pick people', href: manage };
  if (done === 1)
    return {
      note: `${data.participants.length} people are in. Names come next.`,
      label: 'Draw names',
      href: manage,
    };
  if (done === 2)
    return {
      note: 'Names are drawn. Check them, then lock them in.',
      label: 'Check the draw',
      href: manage,
    };
  if (done === 3)
    return {
      note: 'Matches are locked in, but not everyone has their DM.',
      label: 'Send matches',
      href: manage,
    };
  if (opens_on && daysBetween(opens_on, today) > 1)
    return {
      note: 'Mark it as done to show everyone who had whom.',
      label: 'Finish up',
      href: manage,
    };
  return { note: 'Everyone has their match.', label: 'Go to the party', href: `/party/${id}` };
}
