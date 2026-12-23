/**
 * Description:  Tests the Discord REST client and the DM text.
 * Author:       Alex
 * Dependencies: vitest, server/discord.ts, server/notifications.ts
 * Usage:        npm test
 * @packageDocumentation
 */
import { expect, it, vi } from 'vitest';
import { DiscordRest, DiscordError, memberAvatar, guildIcon, memberName } from '@/server/discord';
import { ownAvatar } from '@/server/supabase';
import { notificationText, reminderText } from '@/server/notifications';
it('retrieves newly joined members on each call without caching the original list', async () => {
  const f = vi
    .fn()
    .mockResolvedValueOnce(new Response(JSON.stringify([{ user: { id: 'old', username: 'old' } }])))
    .mockResolvedValueOnce(
      new Response(
        JSON.stringify([
          { user: { id: 'old', username: 'old' } },
          { user: { id: 'new', username: 'new' } },
        ]),
      ),
    );
  const rest = new DiscordRest('test', f);
  expect((await rest.members('guild')).members).toHaveLength(1);
  expect((await rest.members('guild')).members).toHaveLength(2);
  expect(f.mock.calls.every((call) => call[1].cache === 'no-store')).toBe(true);
});
it('paginates members and excludes bots while preserving the raw cursor', async () => {
  const members = Array.from({ length: 100 }, (_, i) => ({
    user: { id: String(i), username: `user${i}`, bot: i === 99 },
  }));
  const transport = vi.fn().mockResolvedValue(new Response(JSON.stringify(members)));
  const r = await new DiscordRest('test', transport).members('guild', '', '123');
  expect(r.members).toHaveLength(99);
  expect(r.next).toBe('99');
  expect(transport.mock.calls[0][0]).toContain('after=123');
});
it('surfaces rate limit delay, forbidden and uncertain transport errors without sending retries', async () => {
  const fetcher = vi
    .fn()
    .mockResolvedValue(new Response(JSON.stringify({ retry_after: 2.4 }), { status: 429 }));
  await expect(new DiscordRest('test', fetcher).guild('x')).rejects.toMatchObject({
    retryAfter: 3,
    status: 429,
  });
  expect(fetcher).toHaveBeenCalledTimes(1);
  await expect(
    new DiscordRest('test', vi.fn().mockRejectedValue(new Error('network'))).message(
      'x',
      'secret',
      'nonce',
    ),
  ).rejects.toMatchObject({ uncertain: true });
  await expect(
    new DiscordRest('test', vi.fn().mockResolvedValue(new Response('{}', { status: 403 }))).guild(
      'x',
    ),
  ).rejects.toBeInstanceOf(DiscordError);
});
it('uses a deterministic nonce and disables unexpected mentions', async () => {
  const f = vi.fn().mockResolvedValue(new Response('{"id":"1"}'));
  await new DiscordRest('test', f).message('channel', 'text', 'stable');
  const body = JSON.parse(f.mock.calls[0][1].body);
  expect(body).toMatchObject({
    nonce: 'stable',
    enforce_nonce: true,
    allowed_mentions: { parse: [] },
  });
});
it('notification dashboard link contains no credentials', () => {
  const text = notificationText(
    {
      exchange: { id: 'exchange', name: 'Winter @everyone', budget: 30, currency: 'USD' },
      recipient_discord_id: '123',
    },
    'https://example.test',
  );
  expect(text).toContain('https://example.test/exchanges/exchange');
  expect(text).not.toContain('@everyone');
  expect(text).not.toMatch(/token|secret=/i);
});
it('treats a lost DM-channel response as safe to retry but a lost message as uncertain', async () => {
  const offline = vi.fn().mockRejectedValue(new TypeError('network down'));
  const rest = new DiscordRest('test', offline);
  const channel = await rest.channel('123').catch((e: DiscordError) => e);
  const message = await rest.message('channel', 'hi', 'nonce').catch((e: DiscordError) => e);
  expect(channel).toBeInstanceOf(DiscordError);
  expect((channel as DiscordError).uncertain).toBe(false);
  expect((message as DiscordError).uncertain).toBe(true);
});
it('names members by server nickname, then display name, then username', () => {
  const user = { id: '1', username: 'alex89213', global_name: 'Alex' };
  expect(memberName({ user, nick: 'Santa Alex' })).toBe('Santa Alex');
  expect(memberName({ user })).toBe('Alex');
  expect(memberName({ user: { ...user, global_name: null } })).toBe('alex89213');
});
it('prefers the server avatar, then the own one, and refuses anything that is not a hash', () => {
  const user = { id: '71000000000000001', username: 'alex', avatar: 'a_0f' };
  const server = '80000000000000001';
  expect(memberAvatar({ user, avatar: 'ab12' }, server)).toBe(
    'guilds/80000000000000001/users/71000000000000001/avatars/ab12',
  );
  expect(memberAvatar({ user }, server)).toBe('avatars/71000000000000001/a_0f');
  expect(memberAvatar({ user: { ...user, avatar: null } }, server)).toBeNull();
  expect(memberAvatar({ user, avatar: '../../x' }, server)).toBeNull();
});
it('reads the signed-in avatar only when it belongs to the same Discord account', () => {
  const avatar = (avatar_url?: string) =>
    ownAvatar({
      identities: [{ provider: 'discord', id: '71000000000000001' }],
      user_metadata: { avatar_url },
    } as never);
  const cdn = 'https://cdn.discordapp.com';
  expect(avatar(`${cdn}/avatars/71000000000000001/ab12.png`)).toBe(
    'avatars/71000000000000001/ab12',
  );
  expect(avatar(`${cdn}/avatars/71000000000000002/ab12.png`)).toBeNull();
  expect(avatar(`${cdn}/embed/avatars/3.png`)).toBeNull();
  expect(avatar('https://evil.test/avatars/71000000000000001/ab12.png')).toBeNull();
  expect(avatar()).toBeNull();
});
it('accepts the empty answer Discord gives when the bot leaves a server', async () => {
  const transport = vi.fn().mockResolvedValue(new Response(null, { status: 204 }));
  await expect(new DiscordRest('test', transport).leaveGuild('1')).resolves.toBeUndefined();
  expect(transport.mock.calls[0]).toMatchObject([
    'https://discord.com/api/v10/users/@me/guilds/1',
    { method: 'DELETE' },
  ]);
});
it('gets the application id for the bot invite link from the bot token', async () => {
  const transport = vi
    .fn()
    .mockResolvedValue(new Response(JSON.stringify({ id: '42', name: 'Bot' })));
  expect(await new DiscordRest('test', transport).application()).toEqual({ id: '42', name: 'Bot' });
  expect(transport.mock.calls[0][0]).toBe('https://discord.com/api/v10/applications/@me');
});
it('writes the DM with the budget as a currency symbol and no ping-able text', () => {
  const text = notificationText(
    {
      exchange: { id: 'x', name: 'Christmas **2026**', budget: 1250, currency: 'USD' },
      recipient_discord_id: '123',
    },
    'https://santa.example',
  );
  expect(text).toBe(
    [
      '🎁 **Christmas 2026**',
      "You're giving to <@123>.",
      'Budget: $1,250',
      'See their wishlist: https://santa.example/exchanges/x',
    ].join('\n'),
  );
});
it('writes the wishlist reminder with a link to the wishlist in that server', () => {
  expect(
    reminderText({ name: 'Christmas @everyone', group_id: 'g' }, 'https://santa.example'),
  ).toBe(
    [
      '🎁 **Christmas everyone**',
      "Your wishlist is empty. Add a few ideas so your Secret Santa knows what you'd like:",
      'https://santa.example/wishlist/g',
    ].join('\n'),
  );
});
it('says that a new match replaces the old one', () => {
  const job = {
    exchange: { id: 'x', name: 'Winter', budget: null, currency: 'USD' },
    recipient_discord_id: '123',
  };
  expect(notificationText(job, 'https://santa.example', true)).toContain(
    "Your match has changed, because someone left the exchange. You're now giving to <@123>.",
  );
});
it('accepts only real icon paths', () => {
  const icon = (hash: string | null) =>
    guildIcon({ id: '80000000000000000', name: 'S', icon: hash });
  expect(icon('a_0f')).toBe('icons/80000000000000000/a_0f');
  expect(icon(null)).toBeNull();
  expect(icon('../x')).toBeNull();
});
it('edits a message without letting it ping anyone', async () => {
  const f = vi.fn().mockResolvedValue(new Response('{"id":"1"}'));
  await new DiscordRest('test', f).edit('channel', 'message', 'text');
  expect(f.mock.calls[0][0]).toBe('https://discord.com/api/v10/channels/channel/messages/message');
  expect(f.mock.calls[0][1].method).toBe('PATCH');
  expect(JSON.parse(f.mock.calls[0][1].body).allowed_mentions).toEqual({ parse: [] });
});
