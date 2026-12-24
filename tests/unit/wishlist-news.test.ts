/**
 * Description:  Tests what counts as a wishlist change, and the DMs that tell a Santa about it.
 * Author:       Alex
 * Dependencies: vitest, domain/wishlist-changes.ts, server/wishlist-news.ts, server/discord.ts
 * Usage:        npm test
 * @packageDocumentation
 */
import { beforeEach, expect, it, vi } from 'vitest';
const rpc = vi.hoisted(() => vi.fn());
vi.mock('@/server/supabase', () => ({ rpc, privilegedClient: vi.fn(), AppError: Error }));
import { wishlistChanges } from '@/domain/wishlist-changes';
import { sendWishlistNews } from '@/server/wishlist-news';
import { DiscordError, DiscordRest } from '@/server/discord';
const wish = (id: string, more = {}) => ({
  id,
  title: id,
  description: '',
  url: null,
  price: null,
  ...more,
});
const news = (more = {}) => ({
  giver: 'santa',
  lease_id: 'lease',
  version: 3,
  message_id: null,
  channel_id: 'dm',
  before: [wish('Socks')],
  now: [wish('Socks'), wish('Scarf')],
  exchange: { id: 'x', name: 'Winter' },
  giver_discord_id: '1',
  recipient_discord_id: '2',
  ...more,
});
const saved = () => rpc.mock.calls.filter(([name]) => name === 'ssbu_finish_wishlist_news');
let rest: DiscordRest;
beforeEach(() => {
  vi.clearAllMocks();
  process.env.APP_URL = 'https://santa.example';
  rest = new DiscordRest('mock');
  rest.message = vi.fn().mockResolvedValue({ id: 'new' });
  rest.edit = vi.fn().mockResolvedValue({ id: 'old' });
});
/** Answers one claim with the given news, then says nothing is left. */
function waiting(item: unknown) {
  let claimed = false;
  rpc.mockImplementation(async (name: string) => {
    if (name !== 'ssbu_claim_wishlist_news') return true;
    if (claimed) return null;
    claimed = true;
    return item;
  });
}
it('lists every kind of change, and nothing for a list that stayed the same', () => {
  const before = [wish('a'), wish('b'), wish('c'), wish('d')];
  expect(wishlistChanges(before, before)).toEqual([]);
  expect(
    wishlistChanges(before, [
      wish('c', { price: 5 }),
      wish('a', { title: 'A' }),
      wish('b'),
      wish('e'),
    ]),
  ).toEqual([
    { kind: 'edited', title: 'c' },
    { kind: 'renamed', title: 'A', was: 'a' },
    { kind: 'added', title: 'e' },
    { kind: 'removed', title: 'd' },
    { kind: 'reordered', title: 'c' },
  ]);
  // adding or removing a wish shouldn't also count as a new order
  expect(wishlistChanges([wish('a'), wish('b')], [wish('b')])).toHaveLength(1);
});
it('DMs the Santa once, with a link to the list', async () => {
  waiting(news());
  await sendWishlistNews('user', { rest });
  expect(rpc).toHaveBeenCalledWith('ssbu_claim_wishlist_news', { actor: 'user' });
  expect(rest.message).toHaveBeenCalledOnce();
  expect(vi.mocked(rest.message).mock.calls[0].slice(0, 2)).toEqual([
    'dm',
    [
      '🎁 **Winter**',
      '<@2> changed their wishlist:',
      '- Added “Scarf”',
      'See their wishlist: https://santa.example/exchanges/x',
    ].join('\n'),
  ]);
  expect(saved()[0][1].outcome).toEqual({ version: 3, channel_id: 'dm', message_id: 'new' });
});
it('edits a recent DM, and sends a new one if that DM is gone', async () => {
  waiting(news({ message_id: 'old' }));
  await sendWishlistNews('user', { rest });
  expect(rest.edit).toHaveBeenCalledWith('dm', 'old', expect.stringContaining('Scarf'));
  expect(rest.message).not.toHaveBeenCalled();
  rest.edit = vi.fn().mockRejectedValue(new DiscordError(404));
  waiting(news({ message_id: 'old' }));
  await sendWishlistNews('user', { rest });
  expect(rest.message).toHaveBeenCalledOnce();
});
it('sends nothing when the changes cancel out, unless a DM already mentioned them', async () => {
  waiting(news({ now: [wish('Socks')] }));
  await sendWishlistNews('user', { rest });
  expect(rest.message).not.toHaveBeenCalled();
  expect(saved()).toHaveLength(1);
  waiting(news({ now: [wish('Socks')], message_id: 'old' }));
  await sendWishlistNews('user', { rest });
  expect(rest.edit).toHaveBeenCalledWith('dm', 'old', expect.stringContaining('put it back'));
});
it('tries again later when Discord is down, but not when DMs are closed', async () => {
  rest.message = vi.fn().mockRejectedValue(new DiscordError(500));
  waiting(news());
  await sendWishlistNews('user', { rest });
  expect(saved()).toHaveLength(0);
  rest.message = vi.fn().mockRejectedValue(new DiscordError(403));
  waiting(news());
  await sendWishlistNews('user', { rest });
  expect(saved()).toHaveLength(1);
});
it('fits in one Discord message however much changed', async () => {
  const long = Array.from({ length: 100 }, (_, i) => wish(`${i}${'x'.repeat(115)}`));
  waiting(news({ before: [], now: long }));
  await sendWishlistNews('user', { rest });
  const text = vi.mocked(rest.message).mock.calls[0][1];
  expect(text.length).toBeLessThan(2000);
  expect(text).toContain('And 90 more');
});

it('counts a wishlist currency change as an edit, but treats an absent old currency as unknown', () => {
  expect(
    wishlistChanges(
      [wish('a', { price: 10, price_currency: 'USD' })],
      [wish('a', { price: 10, price_currency: 'CAD' })],
    ),
  ).toEqual([{ kind: 'edited', title: 'a' }]);
  expect(
    wishlistChanges([wish('a', { price: 10 })], [wish('a', { price: 10, price_currency: null })]),
  ).toEqual([]);
});
