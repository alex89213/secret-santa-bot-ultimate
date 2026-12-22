/**
 * Description:  Tests the past-year check and the weighted snowflake picker.
 * Author:       Alex
 * Dependencies: vitest, domain/history.ts, components/snowflakes.ts
 * Usage:        npm test
 * @packageDocumentation
 */
import { describe, expect, it } from 'vitest';
import { checkPastYear, strands } from '@/domain/history';
import { pickDesign, SNOWFLAKES } from '@/components/snowflakes';
const people = ['a', 'b', 'c'].map((id) => ({ id, name: id.toUpperCase() }));
describe('past year check', () => {
  it('reports a complete single circle', () => {
    expect(checkPastYear(people, { a: 'b', b: 'c', c: 'a' }).state).toBe('complete');
  });
  it('reports partial records with the known count', () => {
    expect(checkPastYear(people, { a: 'b' })).toMatchObject({ state: 'partial', known: 1 });
  });
  it('names a recipient chosen twice', () => {
    const result = checkPastYear(people, { a: 'c', b: 'c' });
    expect(result).toMatchObject({ state: 'error', repeatedRecipients: ['c'] });
    expect(result.message).toContain('C is chosen');
  });
  it('accepts separate circles as partial and rejects self matches', () => {
    const four = [...people, { id: 'd', name: 'D' }];
    expect(checkPastYear(four, { a: 'b', b: 'a', c: 'd', d: 'c' })).toMatchObject({
      state: 'partial',
      known: 4,
      message: expect.stringContaining('in 2 separate circles'),
    });
    expect(checkPastYear(people, { a: 'a' }).message).toContain('themselves');
  });
});
describe('strands', () => {
  const ids = ['a', 'b', 'c', 'd', 'e'];
  it('follows matches from giver to recipient and keeps unmatched people on their own', () => {
    expect(strands(ids, { c: 'a', a: 'b' })).toEqual([
      { ids: ['c', 'a', 'b'], closed: false },
      { ids: ['d'], closed: false },
      { ids: ['e'], closed: false },
    ]);
  });
  it('marks circles as closed and ignores matches with people not listed', () => {
    expect(strands(ids, { a: 'b', b: 'a', c: 'd', d: 'gone' })).toEqual([
      { ids: ['c', 'd'], closed: false },
      { ids: ['e'], closed: false },
      { ids: ['a', 'b'], closed: true },
    ]);
  });
});
describe('snowflake library', () => {
  it('picks designs in proportion to their chance', () => {
    expect(pickDesign(0).id).toBe('dot');
    expect(pickDesign(0.69).id).toBe('dot');
    expect(pickDesign(0.71).id).toBe('simple');
    expect(pickDesign(0.99).id).toBe('crystal');
  });
  it('treats chances as relative weights', () => {
    const designs = [
      { ...SNOWFLAKES[0], chance: 3 },
      { ...SNOWFLAKES[1], chance: 1 },
    ];
    expect(pickDesign(0.74, designs).id).toBe('dot');
    expect(pickDesign(0.76, designs).id).toBe('simple');
  });
});
