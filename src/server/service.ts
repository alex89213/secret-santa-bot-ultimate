/**
 * Description:  Runs each validated browser command, calling the database and Discord as needed.
 * Author:       Alex
 * Dependencies: server-only, node:crypto, next, @supabase/supabase-js, server/supabase.ts,
 *               server/env.ts, domain/draw.ts, domain/privacy.ts, domain/types.ts,
 *               server/discord.ts, server/notifications.ts, server/questions.ts,
 *               server/wishlist-news.ts, server/validation.ts
 * @packageDocumentation
 */
import 'server-only';
import { createHash, randomBytes, randomInt, timingSafeEqual } from 'node:crypto';
import { after } from 'next/server';
import type { User } from '@supabase/supabase-js';
import { operation, rpc, displayName, discordId, ownAvatar, AppError } from './supabase';
import { appUrl } from './env';
import { generateDraw, type HistoryPair, type Pair } from '@/domain/draw';
import { inspectChain } from '@/domain/privacy';
import type { ApartSet, Exchange, GroupDetail, DeliveryProgress } from '@/domain/types';
import {
  DiscordRest,
  DiscordError,
  guildIcon,
  memberName,
  memberAvatar,
  waitOutLimits,
} from './discord';
import { processDeliveries, reminderText } from './notifications';
import { sendQuestion, tellSanta, type NewQuestion, type SavedAnswer } from './questions';
import { sendWishlistNews } from './wishlist-news';
import { snowflake, type Command, type Input, type Operation } from './validation';
/** Compares two secrets in constant time, so the time taken says nothing about how much matched. */
export function matchesSecret(input: string, expected: string) {
  const hash = (s: string) => createHash('sha256').update(s).digest();
  return timingSafeEqual(hash(input), hash(expected));
}
/** One handler for every command in server/validation.ts. */
type Handlers = { [K in Operation]: (user: User, payload: Input<K>) => Promise<unknown> };
/** Sends a validated payload unchanged to its database function. */
const forward =
  <K extends Operation>(name: K) =>
  (user: User, payload: Input<K>) =>
    operation(name, user.id, payload);
/**
 * Changes a wishlist, then tells the person's Santa once the answer is on its way. Nothing sent
 * back says whether a Santa was told.
 */
const wishlistChange =
  <K extends 'wishlist_save' | 'wishlist_delete' | 'wishlist_reorder'>(name: K) =>
  async (user: User, payload: Input<K>) => {
    const items = await operation(name, user.id, payload);
    // a failed DM is tried again later, and the change itself is already saved
    after(() => sendWishlistNews(user.id).catch(() => {}));
    return items;
  };
const deliveryProgress = (user: User, exchangeId: string) =>
  rpc<DeliveryProgress>('ssbu_delivery_progress', { actor: user.id, eid: exchangeId });
/** Gets the group and makes sure the person is one of its admins, before any Discord request. */
async function adminGroup(user: User, groupId: string) {
  const group = await operation<GroupDetail>('group', user.id, { group_id: groupId });
  if (!group.admin) throw new AppError('Group administrator access required.', 403);
  return group;
}
/** Saves the person's current name and avatar and returns their groups. */
export const syncContext = <T>(user: User) =>
  operation<T>('context', user.id, { display_name: displayName(user), avatar: ownAvatar(user) });
/**
 * Makes the person the site's owner if they own the bot's Discord application, or own the team it
 * belongs to. The database only accepts the first owner, so an existing one is never replaced.
 *
 * @returns Whether the person became the owner, or false when Discord can't be reached.
 */
export async function claimAsBotOwner(user: User): Promise<boolean> {
  try {
    const { owner, team } = await new DiscordRest().application();
    // for a team's application, discord's owner field isn't a person who can sign in
    const botOwner = team ? team.owner_user_id : owner?.id;
    if (!botOwner || botOwner !== discordId(user)) return false;
    await operation('claim_owner', user.id);
    return true;
  } catch {
    // home explains what to check while the site has no owner
    return false;
  }
}
/**
 * Adds a Discord server the bot has just joined, named as it is on Discord. Only the owner can, and
 * adding a server that's already here returns the existing one.
 */
export async function addServer(user: User, guildId: string) {
  // make sure the actor is the owner before asking Discord about the server
  await operation('owner_check', user.id);
  const rest = new DiscordRest();
  const guild = await rest.guild(snowflake.parse(guildId));
  const own = discordId(user);
  // the owner's name and picture in this server are only cosmetic, so add it even without them
  const member = own ? await rest.member(guild.id, own).catch(() => null) : null;
  return operation<{ id: string; existing: boolean }>('activate_group', user.id, {
    guild_id: guild.id,
    name: guild.name.slice(0, 80),
    icon: guildIcon(guild),
    ...(member
      ? { member_name: memberName(member), member_avatar: memberAvatar(member, guild.id) }
      : {}),
  });
}
const handlers: Handlers = {
  context: (user) => syncContext(user),
  group: forward('group'),
  exchange: forward('exchange'),
  past_member_add: forward('past_member_add'),
  apart_save: forward('apart_save'),
  apart_delete: forward('apart_delete'),
  exchange_create: forward('exchange_create'),
  exchange_settings: forward('exchange_settings'),
  exchange_event: forward('exchange_event'),
  participants_set: forward('participants_set'),
  history_import: forward('history_import'),
  history_correct: forward('history_correct'),
  history_matches: forward('history_matches'),
  party_reveal: forward('party_reveal'),
  exchange_status: forward('exchange_status'),
  wishlist: forward('wishlist'),
  wishlist_save: wishlistChange('wishlist_save'),
  wishlist_delete: wishlistChange('wishlist_delete'),
  wishlist_reorder: wishlistChange('wishlist_reorder'),
  notifications_queue: forward('notifications_queue'),
  notifications_retry: forward('notifications_retry'),
  async group_delete(user, payload) {
    const { guild_id } = await operation<{ guild_id: string }>('group_delete', user.id, payload);
    // the server is already gone from the site, so only report whether the bot left too
    const left = await new DiscordRest().leaveGuild(guild_id).then(
      () => true,
      (error: unknown) => error instanceof DiscordError && error.status === 404,
    );
    return { deleted: true, left };
  },
  async discord_members(user, payload) {
    const group = await adminGroup(user, payload.group_id);
    const page = await new DiscordRest().members(
      group.group.guild_id,
      payload.query ?? '',
      payload.after,
    );
    // keep saved names and avatars current with Discord, sending only the people who changed
    const saved = new Map(group.members.map((m) => [m.discord_id, m]));
    const changed = page.members.filter((m) => {
      const old = saved.get(m.discord_id);
      return old && (old.display_name !== m.display_name || old.avatar !== m.avatar);
    });
    if (changed.length)
      await operation('members_sync', user.id, { group_id: group.group.id, members: changed });
    return page;
  },
  async member_save(user, payload) {
    const group = await adminGroup(user, payload.group_id);
    if (payload.active === false) {
      const { notify } = await operation<{ notify: string[] }>('member_save', user.id, payload);
      // whoever had this person has a new match now, so tell them
      let told = true;
      for (const exchangeId of notify) {
        // the person is already removed, so a failed DM can't look like a failed removal
        const { processed, sent } = await processDeliveries(exchangeId).catch(() => ({
          processed: 0,
          sent: 0,
        }));
        if (!processed || sent < processed) told = false;
      }
      return { saved: true, rematched: notify.length > 0, told };
    }
    // check with Discord that the person is in the server before adding or restoring them
    const member = await new DiscordRest().member(group.group.guild_id, payload.discord_id);
    if (member.user.bot) throw new AppError('Bots cannot participate.');
    return operation('member_save', user.id, {
      ...payload,
      display_name: memberName(member),
      avatar: memberAvatar(member, group.group.guild_id),
    });
  },
  async generate(user, payload) {
    const ctx = await operation<{
      exchange: Exchange;
      group_revision: number;
      participants: string[];
      history: HistoryPair[];
      apart: ApartSet[];
    }>('draw_context', user.id, payload);
    const draw = generateDraw(ctx.participants, ctx.history, {
      mode: ctx.exchange.mode,
      recentCount: ctx.exchange.recent_count,
      apart: ctx.apart.map((set) => set.members),
      random: () => randomInt(0, 2 ** 32) / 2 ** 32,
    });
    return operation('candidate_save', user.id, {
      ...payload,
      pairs: draw.pairs,
      optimal: draw.optimal,
      revision: ctx.exchange.revision,
      group_revision: ctx.group_revision,
    });
  },
  finalize: (user, payload) =>
    rpc('ssbu_finalize_reviewed_draw', {
      actor: user.id,
      eid: payload.exchange_id,
      expected_candidate_at: payload.candidate_created_at,
    }),
  async chain(user, payload) {
    const ctx = await rpc<{ own_member_id: string | null; pairs: Pair[] }>('ssbu_review_chain', {
      actor: user.id,
      eid: payload.exchange_id,
      expected_candidate_at: payload.candidate_created_at ?? null,
    });
    return {
      connections: inspectChain({
        pairs: ctx.pairs,
        admin: true,
        ownMemberId: ctx.own_member_id ?? undefined,
        start: payload.start,
        count: payload.count,
        acknowledge: payload.acknowledge,
        acknowledgeFull: payload.acknowledgeFull,
      }),
    };
  },
  exchange_delete: (user, payload) =>
    rpc('ssbu_delete_exchange', {
      actor: user.id,
      eid: payload.exchange_id,
      confirmation: payload.confirm_name,
    }),
  async question_ask(user, payload) {
    const question = await operation<NewQuestion>('question_ask', user.id, payload);
    return { delivered: await sendQuestion(question) };
  },
  async question_answer(user, payload) {
    const saved = await operation<SavedAnswer>('question_answer', user.id, payload);
    await tellSanta(saved);
    // `saved` names the giver, so none of it goes back to the browser
    return { answered: true };
  },
  notifications_status: (user, payload) => deliveryProgress(user, payload.exchange_id),
  wishlist_status: forward('wishlist_status'),
  async wishlist_remind(user, payload) {
    // the database checks the admin and the hourly limit, then returns who to remind
    const round = await operation<{
      exchange: { id: string; name: string; group_id: string };
      people: { id: string; discord_id: string; display_name: string }[];
    }>('wishlist_reminder', user.id, payload);
    const rest = new DiscordRest(),
      text = reminderText(round.exchange, appUrl()),
      deadline = Date.now() + 25000;
    const sent: string[] = [],
      failed: string[] = [];
    let next = 0;
    for (; next < round.people.length && Date.now() < deadline; next++) {
      const person = round.people[next];
      try {
        const channel = await waitOutLimits(() => rest.channel(person.discord_id), deadline);
        const nonce = randomBytes(12).toString('hex');
        await waitOutLimits(() => rest.message(channel.id, text, nonce), deadline);
        sent.push(person.display_name);
      } catch (error) {
        // everyone else would hit the same limit, so leave them for another try
        if (error instanceof DiscordError && error.status === 429) break;
        failed.push(person.display_name);
      }
    }
    const waiting = round.people.slice(next);
    if (waiting.length)
      await operation('wishlist_reminder_release', user.id, {
        exchange_id: payload.exchange_id,
        members: waiting.map((p) => p.id),
      });
    return { sent, failed, waiting: waiting.length };
  },
  async notifications_send(user, payload) {
    await operation('notifications_queue', user.id, payload);
    await processDeliveries(payload.exchange_id);
    return deliveryProgress(user, payload.exchange_id);
  },
  async notifications_process(user, payload) {
    await operation('notifications_authorize', user.id, payload);
    await processDeliveries(payload.exchange_id);
    return deliveryProgress(user, payload.exchange_id);
  },
};
/**
 * Runs a command that has passed validation.
 *
 * @param user - The signed-in person.
 * @param command - The command from {@link parseCommand}.
 * @returns The data to send back to the browser.
 */
export function execute(user: User, command: Command): Promise<unknown> {
  const handler = handlers[command.operation] as (
    user: User,
    payload: Command['payload'],
  ) => Promise<unknown>;
  return handler(user, command.payload);
}
