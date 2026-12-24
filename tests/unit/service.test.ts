/**
 * Description:  Tests that commands pass the right actor and checks to the database and Discord.
 * Author:       Alex
 * Dependencies: vitest, @supabase/supabase-js, server/service.ts
 * Usage:        npm test
 * @packageDocumentation
 */
import { it, expect, vi, beforeEach } from 'vitest';
import type { User } from '@supabase/supabase-js';
const mocks = vi.hoisted(() => ({
  operation: vi.fn(),
  process: vi.fn(),
  guild: vi.fn(),
  leaveGuild: vi.fn(),
  member: vi.fn(),
  members: vi.fn(),
  channel: vi.fn(),
  message: vi.fn(),
  rpc: vi.fn(),
  sendQuestion: vi.fn(),
  tellSanta: vi.fn(),
  application: vi.fn(),
  wishlistNews: vi.fn(),
  after: vi.fn(),
}));
vi.mock('next/server', () => ({ after: mocks.after }));
vi.mock('@/server/wishlist-news', () => ({ sendWishlistNews: mocks.wishlistNews }));
vi.mock('@/server/supabase', () => ({
  operation: mocks.operation,
  rpc: mocks.rpc,
  displayName: (u: { user_metadata?: { full_name?: string } }) =>
    u.user_metadata?.full_name ?? 'Discord member',
  discordId: () => '12345678901234567',
  ownAvatar: () => 'avatars/12345678901234567/ab',
  AppError: class extends Error {
    constructor(
      message: string,
      public status = 400,
    ) {
      super(message);
    }
  },
}));
vi.mock('@/server/notifications', () => ({
  processDeliveries: mocks.process,
  reminderText: () => 'reminder',
}));
vi.mock('@/server/questions', () => ({
  sendQuestion: mocks.sendQuestion,
  tellSanta: mocks.tellSanta,
}));
vi.mock('@/server/discord', async (original) => ({
  ...(await original<typeof import('@/server/discord')>()),
  DiscordRest: class {
    guild = mocks.guild;
    leaveGuild = mocks.leaveGuild;
    member = mocks.member;
    members = mocks.members;
    channel = mocks.channel;
    message = mocks.message;
    application = mocks.application;
  },
}));
import { DiscordError } from '@/server/discord';
import { addServer, claimAsBotOwner, execute, matchesSecret } from '@/server/service';
const user = {
  id: 'user',
  user_metadata: { provider_id: 'forged', full_name: 'Cosmetic name' },
  app_metadata: {},
  aud: 'authenticated',
  created_at: '2026-01-01',
} as User;
beforeEach(() => vi.resetAllMocks());
it('binds exchange deletion to the authenticated actor', async () => {
  mocks.rpc.mockResolvedValue({ deleted: true });
  await execute(user, {
    operation: 'exchange_delete',
    payload: { exchange_id: 'exchange', confirm_name: 'Winter' },
  });
  expect(mocks.rpc).toHaveBeenCalledWith('ssbu_delete_exchange', {
    actor: 'user',
    eid: 'exchange',
    confirmation: 'Winter',
  });
});
it('returns only the requested chain edge from the server mapping', async () => {
  mocks.rpc.mockResolvedValue({
    own_member_id: 'a',
    pairs: [
      { giver: 'a', recipient: 'b' },
      { giver: 'b', recipient: 'c' },
      { giver: 'c', recipient: 'a' },
    ],
  });
  expect(
    await execute(user, {
      operation: 'chain',
      payload: { exchange_id: 'exchange', count: 1 },
    } as never),
  ).toEqual({
    connections: [{ giver: 'a', recipient: 'b' }],
  });
  expect(mocks.rpc).toHaveBeenCalledWith('ssbu_review_chain', {
    actor: 'user',
    eid: 'exchange',
    expected_candidate_at: null,
  });
});
it('binds draft review and finalization to the displayed candidate version', async () => {
  const stamp = '2026-11-13T10:00:00.123456+00:00';
  mocks.rpc
    .mockResolvedValueOnce({
      own_member_id: 'a',
      pairs: [
        { giver: 'a', recipient: 'b' },
        { giver: 'b', recipient: 'a' },
      ],
    })
    .mockResolvedValueOnce({ finalized: true });
  await execute(user, {
    operation: 'chain',
    payload: { exchange_id: 'x', count: 1, acknowledgeFull: true, candidate_created_at: stamp },
  } as never);
  await execute(user, {
    operation: 'finalize',
    payload: { exchange_id: 'x', candidate_created_at: stamp },
  } as never);
  expect(mocks.rpc).toHaveBeenNthCalledWith(1, 'ssbu_review_chain', {
    actor: 'user',
    eid: 'x',
    expected_candidate_at: stamp,
  });
  expect(mocks.rpc).toHaveBeenNthCalledWith(2, 'ssbu_finalize_reviewed_draw', {
    actor: 'user',
    eid: 'x',
    expected_candidate_at: stamp,
  });
  expect(mocks.process).not.toHaveBeenCalled();
});
it('authorizes and queues everyone before processing sends, then returns only delivery progress', async () => {
  const summary = {
    total: 8,
    pending: 3,
    sent: 5,
    sending: 0,
    failed: 0,
    deliveries: [],
    next_attempt_at: null,
  };
  mocks.operation.mockResolvedValue({ queued: true });
  mocks.process.mockResolvedValue({ processed: 5 });
  mocks.rpc.mockResolvedValue(summary);
  expect(
    await execute(user, {
      operation: 'notifications_send',
      payload: { exchange_id: 'x' },
    } as never),
  ).toEqual(summary);
  expect(mocks.operation).toHaveBeenCalledWith('notifications_queue', 'user', { exchange_id: 'x' });
  expect(mocks.operation.mock.invocationCallOrder[0]).toBeLessThan(
    mocks.process.mock.invocationCallOrder[0],
  );
  expect(mocks.process).toHaveBeenCalledWith('x');
  expect(mocks.rpc).toHaveBeenCalledWith('ssbu_delivery_progress', { actor: 'user', eid: 'x' });
});
it('does not process notifications when queue authorization fails', async () => {
  mocks.operation.mockRejectedValue(new Error('Forbidden'));
  await expect(
    execute(user, { operation: 'notifications_send', payload: { exchange_id: 'x' } } as never),
  ).rejects.toThrow('Forbidden');
  expect(mocks.process).not.toHaveBeenCalled();
  expect(mocks.rpc).not.toHaveBeenCalled();
});
it('does not call Discord or disclose data if database authorization fails', async () => {
  mocks.operation.mockRejectedValue(new Error('Forbidden'));
  await expect(addServer(user, '800000000000000001')).rejects.toThrow('Forbidden');
  expect(mocks.guild).not.toHaveBeenCalled();
  await expect(
    execute(user, { operation: 'notifications_process', payload: { exchange_id: 'x' } } as never),
  ).rejects.toThrow();
  expect(mocks.process).not.toHaveBeenCalled();
});
it('compares secrets without plaintext comparisons', () => {
  expect(matchesSecret('a', 'a')).toBe(true);
  expect(matchesSecret('a', 'longer')).toBe(false);
});
it('makes only the owner of the Discord application the owner of the site', async () => {
  mocks.operation.mockResolvedValue({ claimed: true });
  mocks.application.mockResolvedValue({ owner: { id: '12345678901234567' }, team: null });
  expect(await claimAsBotOwner(user)).toBe(true);
  expect(mocks.operation).toHaveBeenCalledWith('claim_owner', 'user');
  mocks.operation.mockClear();
  mocks.application.mockResolvedValue({ owner: { id: '99999999999999999' }, team: null });
  expect(await claimAsBotOwner(user)).toBe(false);
  expect(mocks.operation).not.toHaveBeenCalled();
});
it('uses the team owner when a team owns the application', async () => {
  mocks.operation.mockResolvedValue({ claimed: true });
  // the person matching the owner field shouldn't count, since a team's owner field isn't a person
  mocks.application.mockResolvedValue({
    owner: { id: '12345678901234567' },
    team: { owner_user_id: '99999999999999999' },
  });
  expect(await claimAsBotOwner(user)).toBe(false);
  mocks.application.mockResolvedValue({
    owner: { id: '99999999999999999' },
    team: { owner_user_id: '12345678901234567' },
  });
  expect(await claimAsBotOwner(user)).toBe(true);
});
it('leaves the site unclaimed when Discord fails or someone already owns it', async () => {
  mocks.application.mockRejectedValueOnce(new DiscordError(401));
  expect(await claimAsBotOwner(user)).toBe(false);
  expect(mocks.operation).not.toHaveBeenCalled();
  mocks.application.mockResolvedValue({ owner: { id: '12345678901234567' }, team: null });
  mocks.operation.mockRejectedValue(new Error('Instance ownership has already been established'));
  expect(await claimAsBotOwner(user)).toBe(false);
});
it('passes only cosmetic metadata during profile sync', async () => {
  mocks.operation.mockResolvedValue({});
  await execute(user, { operation: 'context', payload: {} } as never);
  expect(mocks.operation).toHaveBeenCalledWith('context', 'user', {
    display_name: 'Cosmetic name',
    avatar: 'avatars/12345678901234567/ab',
  });
});
it('verifies a new member with Discord before saving and uses the Discord display name', async () => {
  mocks.operation.mockImplementation(async (name: string) =>
    name === 'group' ? { admin: true, group: { guild_id: 'guild' } } : { saved: true },
  );
  mocks.member.mockResolvedValue({ user: { id: '1', username: 'real', bot: false }, nick: 'Nick' });
  await execute(user, {
    operation: 'member_save',
    payload: { group_id: 'g', discord_id: '12345678901234567', display_name: 'Forged' },
  });
  expect(mocks.member).toHaveBeenCalledWith('guild', '12345678901234567');
  expect(mocks.operation).toHaveBeenLastCalledWith('member_save', 'user', {
    group_id: 'g',
    discord_id: '12345678901234567',
    display_name: 'Nick',
    avatar: null,
  });
});
it('never calls Discord for a non-administrator member lookup', async () => {
  mocks.operation.mockResolvedValue({ admin: false, group: { guild_id: 'guild' } });
  await expect(
    execute(user, { operation: 'discord_members', payload: { group_id: 'g' } }),
  ).rejects.toThrow('administrator');
  expect(mocks.member).not.toHaveBeenCalled();
});
it('updates saved names and avatars that changed in Discord when the people list refreshes', async () => {
  mocks.operation.mockImplementation(async (name: string) =>
    name === 'group'
      ? {
          admin: true,
          group: { id: 'g', guild_id: 'guild' },
          members: [
            { discord_id: '1', display_name: 'Same', avatar: null },
            { discord_id: '2', display_name: 'Old name', avatar: null },
            { discord_id: '3', display_name: 'New face', avatar: 'old' },
            { discord_id: null, display_name: 'Past only', avatar: null },
          ],
        }
      : { saved: true },
  );
  mocks.members.mockResolvedValue({
    members: [
      { discord_id: '1', display_name: 'Same', avatar: null },
      { discord_id: '2', display_name: 'New name', avatar: null },
      { discord_id: '3', display_name: 'New face', avatar: 'new' },
      { discord_id: '4', display_name: 'Not added', avatar: null },
    ],
    next: null,
  });
  await execute(user, { operation: 'discord_members', payload: { group_id: 'g' } });
  const syncs = mocks.operation.mock.calls.filter(([name]) => name === 'members_sync');
  // only people already saved whose name or picture changed should be sent
  expect(syncs).toEqual([
    [
      'members_sync',
      'user',
      {
        group_id: 'g',
        members: [
          { discord_id: '2', display_name: 'New name', avatar: null },
          { discord_id: '3', display_name: 'New face', avatar: 'new' },
        ],
      },
    ],
  ]);
});
it("adds a server under its Discord name with the owner's name in it", async () => {
  mocks.operation.mockResolvedValue({ id: 'g', existing: false });
  mocks.guild.mockResolvedValue({ id: '800000000000000001', name: 'Fireside', icon: 'ab12' });
  mocks.member.mockResolvedValue({ user: { id: '1', username: 'user', global_name: 'Alex' } });
  expect(await addServer(user, '800000000000000001')).toEqual({ id: 'g', existing: false });
  expect(mocks.operation).toHaveBeenLastCalledWith('activate_group', 'user', {
    guild_id: '800000000000000001',
    name: 'Fireside',
    icon: 'icons/800000000000000001/ab12',
    member_name: 'Alex',
    member_avatar: null,
  });
});
it('still adds the server when the owner cannot be looked up, and never a made-up one', async () => {
  mocks.operation.mockResolvedValue({ id: 'g', existing: false });
  mocks.guild.mockResolvedValue({ id: '800000000000000001', name: 'Fireside' });
  mocks.member.mockRejectedValue(new DiscordError(500));
  expect(await addServer(user, '800000000000000001')).toEqual({ id: 'g', existing: false });
  mocks.operation.mockClear();
  await expect(addServer(user, 'not-an-id')).rejects.toThrow();
  mocks.guild.mockRejectedValue(new DiscordError(404));
  await expect(addServer(user, '800000000000000002')).rejects.toThrow();
  expect(mocks.operation.mock.calls.map(([name]) => name)).not.toContain('activate_group');
});
it('makes the bot leave a removed server and says when it could not', async () => {
  const command = {
    operation: 'group_delete',
    payload: { group_id: 'g', confirm_name: 'Fireside' },
  } as const;
  mocks.operation.mockResolvedValue({ deleted: true, guild_id: 'guild' });
  mocks.leaveGuild.mockResolvedValueOnce(undefined);
  expect(await execute(user, command)).toEqual({ deleted: true, left: true });
  expect(mocks.leaveGuild).toHaveBeenCalledWith('guild');
  mocks.leaveGuild.mockRejectedValueOnce(new DiscordError(500));
  expect(await execute(user, command)).toEqual({ deleted: true, left: false });
  // the bot should stay when the database refuses to delete the server
  mocks.leaveGuild.mockClear();
  mocks.operation.mockRejectedValue(new Error('Forbidden'));
  await expect(execute(user, command)).rejects.toThrow('Forbidden');
  expect(mocks.leaveGuild).not.toHaveBeenCalled();
});
it('DMs everyone the database returns for a reminder and reports who it missed', async () => {
  process.env.APP_URL = 'https://santa.example';
  mocks.operation.mockResolvedValue({
    exchange: { id: 'x', name: 'Christmas', group_id: 'g' },
    people: [
      { id: 'a', discord_id: '1', display_name: 'Ann' },
      { id: 'b', discord_id: '2', display_name: 'Ben' },
    ],
  });
  mocks.channel.mockResolvedValue({ id: 'dm' });
  mocks.message.mockResolvedValueOnce({ id: 'm1' }).mockRejectedValueOnce(new Error('closed'));
  expect(
    await execute(user, { operation: 'wishlist_remind', payload: { exchange_id: 'x' } }),
  ).toEqual({ sent: ['Ann'], failed: ['Ben'], waiting: 0 });
  expect(mocks.operation).toHaveBeenCalledWith('wishlist_reminder', 'user', { exchange_id: 'x' });
  expect(mocks.message).toHaveBeenCalledTimes(2);
});
it('sends no reminders when the database refuses the round', async () => {
  mocks.operation.mockRejectedValue(new Error('A reminder was sent less than an hour ago'));
  await expect(
    execute(user, { operation: 'wishlist_remind', payload: { exchange_id: 'x' } }),
  ).rejects.toThrow('less than an hour');
  expect(mocks.channel).not.toHaveBeenCalled();
});
it('waits out a short rate limit, then leaves everyone else for another try on a long one', async () => {
  process.env.APP_URL = 'https://santa.example';
  vi.useFakeTimers();
  try {
    mocks.operation.mockResolvedValue({
      exchange: { id: 'x', name: 'Christmas', group_id: 'g' },
      people: ['a', 'b', 'c'].map((id) => ({ id, discord_id: id, display_name: id })),
    });
    mocks.channel
      .mockRejectedValueOnce(new DiscordError(429, 3))
      .mockResolvedValueOnce({ id: 'dm' })
      .mockRejectedValue(new DiscordError(429, 600));
    mocks.message.mockResolvedValue({ id: 'm' });
    const round = execute(user, { operation: 'wishlist_remind', payload: { exchange_id: 'x' } });
    await vi.runAllTimersAsync();
    expect(await round).toEqual({ sent: ['a'], failed: [], waiting: 2 });
    expect(mocks.channel).toHaveBeenCalledTimes(3);
    expect(mocks.operation).toHaveBeenLastCalledWith('wishlist_reminder_release', 'user', {
      exchange_id: 'x',
      members: ['b', 'c'],
    });
  } finally {
    vi.useRealTimers();
  }
});
it('never sends the browser who asked a question or who it went to', async () => {
  mocks.operation.mockResolvedValue({ id: 'q', discord_id: 'receiver', santa_discord_id: 'santa' });
  mocks.sendQuestion.mockResolvedValue(false);
  expect(
    await execute(user, {
      operation: 'question_ask',
      payload: { exchange_id: 'x', question: 'What size?' },
    }),
  ).toEqual({ delivered: false });
  expect(
    await execute(user, {
      operation: 'question_answer',
      payload: { question_id: 'q', answer: 'Medium' },
    }),
  ).toEqual({ answered: true });
  expect(mocks.tellSanta).toHaveBeenCalledOnce();
});
it('tells the Santa about a wishlist change only after answering, and says nothing about it', async () => {
  mocks.operation.mockResolvedValue([{ id: 'wish' }]);
  mocks.wishlistNews.mockRejectedValue(new Error('Discord is down'));
  const changed = await execute(user, {
    operation: 'wishlist_delete',
    payload: { group_id: 'g', id: 'wish' },
  });
  expect(changed).toEqual([{ id: 'wish' }]);
  expect(mocks.wishlistNews).not.toHaveBeenCalled();
  await expect(mocks.after.mock.calls[0][0]()).resolves.toBeUndefined();
  expect(mocks.wishlistNews).toHaveBeenCalledWith('user');
});
it('sends the new match when someone is removed, and says if it did not arrive', async () => {
  const remove = {
    operation: 'member_save',
    payload: { group_id: 'g', discord_id: '1', display_name: 'Casey', active: false },
  } as never;
  mocks.operation.mockImplementation(async (name: string) =>
    name === 'group' ? { admin: true, group: {} } : { saved: true, notify: ['x'] },
  );
  mocks.process.mockResolvedValueOnce({ processed: 1, sent: 1 });
  expect(await execute(user, remove)).toEqual({ saved: true, rematched: true, told: true });
  expect(mocks.process).toHaveBeenCalledWith('x');
  mocks.process.mockResolvedValueOnce({ processed: 1, sent: 0 });
  expect(await execute(user, remove)).toEqual({ saved: true, rematched: true, told: false });
  mocks.process.mockRejectedValueOnce(new Error('Discord is not set up'));
  expect(await execute(user, remove)).toEqual({ saved: true, rematched: true, told: false });
  mocks.operation.mockImplementation(async (name: string) =>
    name === 'group' ? { admin: true, group: {} } : { saved: true, notify: [] },
  );
  expect(await execute(user, remove)).toEqual({ saved: true, rematched: false, told: true });
});
