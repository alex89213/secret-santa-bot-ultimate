/**
 * Description:  Tests how dates, times and countdowns are written.
 * Author:       Alex
 * Dependencies: vitest, domain/event.ts
 * Usage:        npm test
 * @packageDocumentation
 */
import { expect, it } from 'vitest';
import { clockTime, countdown, deadline, today, whenAndWhere } from '@/domain/event';
const party = { opens_on: '2026-12-25', opens_at: '18:00:00', place: 'Taylor’s place' };
it('writes times the way people say them', () => {
  expect(['00:00', '09:05', '12:00', '18:30:00'].map(clockTime)).toEqual([
    '12 AM',
    '9:05 AM',
    '12 PM',
    '6:30 PM',
  ]);
});
it('names only the weekday when the day is less than a week away', () => {
  expect(whenAndWhere(party, '2026-12-22')).toBe('Friday at 6 PM, Taylor’s place');
  expect(whenAndWhere(party, '2026-12-18')).toBe('Friday, December 25 at 6 PM, Taylor’s place');
  expect(whenAndWhere(party, '2026-12-26')).toBe('Friday, December 25 at 6 PM, Taylor’s place');
  expect(whenAndWhere({ ...party, opens_at: null, place: null })).toBe('Friday, December 25');
  expect(whenAndWhere({ opens_on: null, opens_at: null, place: null })).toBe('');
});
it('counts down by calendar day', () => {
  expect(
    ['2026-12-01', '2026-12-24', '2026-12-25', '2026-12-27'].map((now) =>
      countdown('2026-12-25', now),
    ),
  ).toEqual([
    '24 days until gifts',
    'Gifts open tomorrow',
    'Gifts open today',
    'Gifts opened December 25',
  ]);
});
it('names the to-do list after the deadline', () => {
  expect(deadline('2026-12-25', '2026-12-22')).toBe('Before Friday');
  expect(deadline('2026-12-25', '2026-12-01')).toBe('Before December 25');
  expect(deadline('2026-12-25', '2026-12-26')).toBe('Before gifts open');
  expect(deadline(null, '2026-12-22')).toBe('Before gifts open');
});
it('uses the date on the device, not in UTC', () => {
  const late = new Date('2026-12-25T02:00:00Z');
  late.getTimezoneOffset = () => 480;
  expect(today(late)).toBe('2026-12-24');
  expect(today(late, true)).toBe('2026-12-25');
});
