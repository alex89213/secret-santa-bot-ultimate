/**
 * Description:  Tests how far along an exchange is and which step comes next.
 * Author:       Alex
 * Dependencies: vitest, domain/progress.ts, domain/current.ts
 * @packageDocumentation
 */
import { describe, it, expect } from 'vitest';
import { runningIn } from '@/domain/current';
import { nextStep, stepsDone } from '@/domain/progress';
import type { Exchange, ExchangeDetail } from '@/domain/types';
type Details = Parameters<typeof stepsDone>[0];
const people = (n: number) => Array(n).fill({}) as ExchangeDetail['participants'];
const dms = (...statuses: string[]) =>
  statuses.map((status) => ({ status })) as ExchangeDetail['deliveries'];
const at = (exchange: Partial<Exchange>, more: Partial<Details> = {}) =>
  ({
    exchange: { id: 'x', status: 'draft', opens_on: null, ...exchange },
    participants: people(4),
    candidate_available: false,
    deliveries: [],
    ...more,
  }) as Details;
const locked = { status: 'finalized', opens_on: '2026-12-25' } as const;
describe('an exchange as an admin sees it', () => {
  it('counts the finished steps', () => {
    expect(stepsDone(at({}, { participants: people(1) }))).toBe(0);
    expect(stepsDone(at({}))).toBe(1);
    expect(stepsDone(at({}, { candidate_available: true }))).toBe(2);
    // nothing was sent yet, then some of it, then everything
    expect(stepsDone(at(locked))).toBe(3);
    expect(stepsDone(at(locked, { deliveries: dms('sent', 'failed') }))).toBe(3);
    expect(stepsDone(at(locked, { deliveries: dms('sent', 'sent') }))).toBe(4);
    expect(stepsDone(at({ status: 'completed' }))).toBe(5);
  });
  it('suggests the party, and finishing up only once it is over', () => {
    const sent = at(locked, { deliveries: dms('sent') });
    expect(nextStep(sent, '2026-12-25').href).toBe('/party/x');
    // the 25th in the evening is already the 26th in UTC
    expect(nextStep(sent, '2026-12-26').href).toBe('/party/x');
    expect(nextStep(sent, '2026-12-27')).toMatchObject({
      label: 'Finish up',
      href: '/exchanges/x/manage',
    });
  });
  it('puts the most urgent exchange of a server first', () => {
    const exchange = (id: string, more: Partial<Exchange>) =>
      ({ id, historical: false, opens_on: null, ...more }) as Exchange;
    const all = [
      exchange('draft', { status: 'draft' }),
      exchange('done', { status: 'completed' }),
      exchange('later', { status: 'finalized', opens_on: '2026-12-31' }),
      exchange('sooner', { status: 'finalized', opens_on: '2026-12-25' }),
      exchange('past year', { status: 'completed', historical: true }),
    ];
    expect(runningIn(all, '2026-12-23').map((e) => e.id)).toEqual(['sooner', 'later', 'draft']);
  });
});
