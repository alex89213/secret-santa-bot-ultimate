/**
 * Description:  Tests which exchange and wishlist open first, and where the tabs lead.
 * Author:       Alex
 * Dependencies: vitest, domain/current.ts, domain/return-path.ts
 * Usage:        npm test
 * @packageDocumentation
 */
import { expect, it } from 'vitest';
import { currentExchanges, finishedExchanges, tabLinks, wishlistGroup } from '@/domain/current';
import { returnPath } from '@/domain/return-path';
import type { Group } from '@/domain/types';
type E = Group['exchanges'][number];
const exchange = (id: string, more: Partial<E> = {}) =>
  ({ id, status: 'finalized', joined: true, historical: false, opens_on: null, ...more }) as E;
const group = (id: string, ...exchanges: E[]) =>
  ({ id, name: id, own_member_id: `me-${id}`, exchanges }) as Group;
const ids = (groups: Group[], today = '2026-12-23') =>
  currentExchanges(groups, today).map((c) => c.exchange.id);
it('puts matches first, then the soonest date, and leaves out what the person is not in', () => {
  const book = group(
    'book',
    exchange('swap', { opens_on: '2026-12-30' }),
    exchange('drawing', { status: 'draft', opens_on: '2026-12-24' }),
    exchange('done', { status: 'completed' }),
    exchange('old', { historical: true }),
  );
  const fire = group(
    'fire',
    exchange('winter', { opens_on: '2026-12-25' }),
    exchange('someday'),
    exchange('not mine', { joined: false, opens_on: '2026-12-24' }),
  );
  expect(ids([book, fire])).toEqual(['winter', 'swap', 'someday', 'drawing']);
  // the wishlist that opens first should belong to the exchange on Home, not the first server
  expect(wishlistGroup([book, fire], '2026-12-23')).toBe(fire);
});
it('moves an exchange last once its party is over, but not on the evening itself', () => {
  const groups = [
    group('fire', exchange('winter', { opens_on: '2026-12-25' })),
    group('book', exchange('swap', { opens_on: '2026-12-30' })),
  ];
  // the 25th in the evening is already the 26th in UTC
  expect(ids(groups, '2026-12-26')).toEqual(['winter', 'swap']);
  expect(ids(groups, '2026-12-27')).toEqual(['swap', 'winter']);
});
it('lists done exchanges newest first, even across servers', () => {
  const done = (id: string, more: Partial<E>) => exchange(id, { status: 'completed', ...more });
  const groups = [
    group('book', done('swap', { opens_on: '2025-12-30' }), exchange('running')),
    group(
      'fire',
      done('winter', { opens_on: '2026-12-25' }),
      done('undated', { finalized_at: '2026-03-01T10:00:00+00:00' }),
      done('not mine', { joined: false, opens_on: '2027-01-01' }),
      done('old', { historical: true }),
    ),
  ];
  expect(finishedExchanges(groups).map((e) => e.id)).toEqual(['winter', 'undated', 'swap']);
});
it('keeps the tabs on the server the person was looking at', () => {
  const groups = [
    group('book', exchange('swap', { opens_on: '2026-12-30' })),
    group('fire', exchange('winter', { opens_on: '2026-12-25' })),
    { ...group('owned'), own_member_id: null },
  ];
  const links = (path: string) => tabLinks(path, groups, '2026-12-23');
  expect(links('/exchanges/swap').wishlist).toBe('/wishlist/book');
  expect(links('/exchanges/winter/manage').wishlist).toBe('/wishlist/fire');
  expect(links('/wishlist/book').home).toBe('/exchanges/swap');
  expect(links('/wishlist/fire').home).toBe('/dashboard');
  expect(links('/dashboard')).toEqual({ home: '/dashboard', wishlist: '/wishlist' });
  expect(links('/servers/owned').wishlist).toBe('/wishlist');
});
it('goes back only to pages of this site', () => {
  for (const page of ['/exchanges/a-1', '/exchanges/a-1/manage', '/servers/a?tab=people'])
    expect(returnPath(page)).toBe(page);
  for (const bad of [
    null,
    '',
    '/',
    '/dashboard',
    '//x.test',
    '/exchanges//x.test',
    '/servers/a?x=1',
  ])
    expect(returnPath(bad)).toBeNull();
});
