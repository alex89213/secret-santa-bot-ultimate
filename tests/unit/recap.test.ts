/**
 * Description:  Tests putting a done exchange in giving order and finding an earlier one's year.
 * Author:       Alex
 * Dependencies: vitest, domain/recap.ts
 * @packageDocumentation
 */
import { describe, it, expect } from 'vitest';
import { giftCircle, yearOf } from '@/domain/recap';
const matches = [
  { giver: 'c', recipient: 'a' },
  { giver: 'a', recipient: 'b' },
  { giver: 'b', recipient: 'c' },
];
describe('looking back at an exchange', () => {
  it('starts the circle with the person looking at it', () => {
    expect(giftCircle(matches, 'b')).toEqual(['b', 'c', 'a']);
  });
  it('starts anywhere for someone who was not in it', () => {
    expect(giftCircle(matches, null)).toEqual(['c', 'a', 'b']);
    expect(giftCircle(matches, 'z')).toEqual(['c', 'a', 'b']);
  });
  it('returns nothing without matches', () => {
    expect(giftCircle([], 'a')).toEqual([]);
  });
  it('finds the year in the date first, then in the name', () => {
    expect(yearOf({ opens_on: '2026-01-06', name: 'Christmas 2025' })).toBe('2026');
    expect(yearOf({ opens_on: null, name: 'Christmas 2025' })).toBe('2025');
    expect(yearOf({ opens_on: null, name: 'Office party' })).toBeNull();
    expect(yearOf({ opens_on: null, name: 'Party', finalized_at: '2024-12-01T09:00:00Z' })).toBe(
      '2024',
    );
  });
});
