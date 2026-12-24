/**
 * Description:  Tests the "Check matches" reveal rules.
 * Author:       Alex
 * Dependencies: vitest, domain/privacy.ts
 * Usage:        npm test
 * @packageDocumentation
 */
import { expect, it } from 'vitest';
import { inspectChain } from '@/domain/privacy';
const pairs = [
  { giver: 'a', recipient: 'b' },
  { giver: 'b', recipient: 'c' },
  { giver: 'c', recipient: 'a' },
];
it('returns only requested edges, starting at the participating admin', () => {
  expect(inspectChain({ pairs, admin: true, ownMemberId: 'a', count: 1 })).toEqual([pairs[0]]);
  expect(
    inspectChain({ pairs, admin: true, ownMemberId: 'a', count: 2, acknowledgeFull: true }),
  ).toHaveLength(2);
});
it('denies ordinary members, arbitrary starts, nonparticipant unacknowledged and full reveals', () => {
  for (const input of [
    { admin: false, ownMemberId: 'a', count: 1 },
    { admin: true, ownMemberId: 'a', start: 'b', count: 1 },
    { admin: true, start: 'b', count: 1 },
    { admin: true, ownMemberId: 'a', count: 3 },
    { admin: true, ownMemberId: 'a', count: 2 },
    { admin: true, ownMemberId: 'a', count: 99 },
  ])
    expect(() => inspectChain({ pairs, ...input })).toThrow();
  expect(inspectChain({ pairs, admin: true, start: 'b', count: 1, acknowledge: true })).toEqual([
    pairs[1],
  ]);
  expect(
    inspectChain({ pairs, admin: true, ownMemberId: 'a', count: 3, acknowledgeFull: true }),
  ).toHaveLength(3);
});

it('requires a spoiler acknowledgement even for one match in a two-person circle', () => {
  const two = [
    { giver: 'a', recipient: 'b' },
    { giver: 'b', recipient: 'a' },
  ];
  const input = { pairs: two, admin: true, ownMemberId: 'a', count: 1 };
  expect(() => inspectChain(input)).toThrow('complete circle');
  expect(inspectChain({ ...input, acknowledgeFull: true })).toEqual([two[0]]);
});
