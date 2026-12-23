/**
 * Description:  DMs a Santa when their match changes their wishlist. Changes made close together go
 *               in one DM, which is edited instead of sending another.
 * Author:       Alex
 * Dependencies: server-only, node:crypto, server/supabase.ts, server/discord.ts, server/env.ts,
 *               server/notifications.ts, domain/types.ts, domain/wishlist-changes.ts
 * @packageDocumentation
 */
import 'server-only';
import { createHash } from 'node:crypto';
import { rpc } from './supabase';
import { DiscordRest, DiscordError, waitOutLimits } from './discord';
import { appUrl } from './env';
import { wishlistText } from './notifications';
import { wishlistChanges } from '@/domain/wishlist-changes';
import type { WishlistItem } from '@/domain/types';
/** Holds who has whom, so it must stay on the server. */
type News = {
  giver: string;
  lease_id: string;
  version: number;
  message_id: string | null;
  channel_id: string | null;
  before: WishlistItem[];
  now: WishlistItem[];
  exchange: { id: string; name: string };
  giver_discord_id: string;
  recipient_discord_id: string;
};
/**
 * Sends the wishlist changes nobody has been told about yet. Each one is claimed first, so two
 * requests at once never send the same DM.
 *
 * @param actorId - Sends only changes to this person's wishlists, or everyone's when left out.
 * @param options - The most DMs to send.
 */
export async function sendWishlistNews(
  actorId?: string,
  { limit = 10, rest = new DiscordRest() } = {},
) {
  const deadline = Date.now() + 25000;
  for (let i = 0; i < limit && Date.now() < deadline; i++) {
    const news = await rpc<News | null>('ssbu_claim_wishlist_news', { actor: actorId ?? null });
    if (!news) return;
    let message = { channel_id: news.channel_id, message_id: news.message_id };
    try {
      message = await deliver(news, rest, deadline);
    } catch (error) {
      if (!(error instanceof DiscordError)) throw error;
      // closed DMs won't open by themselves. anything else stays unsent, and goes out with the next
      // change or the daily run
      if (error.status !== 403) return;
    }
    await rpc('ssbu_finish_wishlist_news', {
      eid: news.exchange.id,
      santa: news.giver,
      lease: news.lease_id,
      outcome: { version: news.version, ...message },
    });
  }
}
/** Edits the last DM when it's recent enough, or sends a new one. Skips changes that cancel out. */
async function deliver(news: News, rest: DiscordRest, deadline: number) {
  const { channel_id, message_id } = news;
  const changes = wishlistChanges(news.before, news.now);
  if (!changes.length && !message_id) return { channel_id, message_id };
  const text = wishlistText(news, changes, appUrl());
  if (channel_id && message_id) {
    try {
      await waitOutLimits(() => rest.edit(channel_id, message_id, text), deadline);
      return { channel_id, message_id };
    } catch (error) {
      // send it again if the old DM is gone
      if (!(error instanceof DiscordError) || error.status !== 404) throw error;
    }
  }
  const channel =
    channel_id ?? (await waitOutLimits(() => rest.channel(news.giver_discord_id), deadline)).id;
  const nonce = createHash('sha256')
    .update(`${news.exchange.id}${news.giver}${news.version}`)
    .digest('hex');
  const sent = await waitOutLimits(() => rest.message(channel, text, nonce.slice(0, 24)), deadline);
  return { channel_id: channel, message_id: sent.id };
}
