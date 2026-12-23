/**
 * Description:  Writes every DM the bot sends, and sends waiting assignment DMs in small batches,
 *               saving each result under the delivery's lease.
 * Author:       Alex
 * Dependencies: server-only, server/supabase.ts, server/discord.ts, server/env.ts, domain/money.ts,
 *               domain/wishlist-changes.ts
 * @packageDocumentation
 */
import 'server-only';
import { privilegedClient, AppError } from './supabase';
import { DiscordRest, DiscordError } from './discord';
import { appUrl } from './env';
import { formatMoney } from '@/domain/money';
import type { WishlistChange } from '@/domain/wishlist-changes';
/** One DM to send, claimed from the queue. Holds a match, so it must stay on the server. */
type Job = {
  delivery: {
    id: string;
    lease_id: string;
    channel_id: string | null;
    attempts: number;
    /** True when this match replaces one the giver was already told about. */
    changed: boolean;
  };
  exchange: { id: string; name: string; budget: number | null; currency: string };
  giver_discord_id: string;
  recipient_discord_id: string;
};
/** Removes characters Discord treats as formatting or mentions from an exchange name. */
function dmTitle(name: string) {
  return name.replace(/[@*_`~<>|\\\r\n]/g, '').slice(0, 100);
}
/**
 * Writes the DM that tells a giver their match. The mention shows the recipient's current name.
 *
 * @param changed - Set when it replaces a match the giver was already told about.
 */
export function notificationText(
  job: Pick<Job, 'exchange' | 'recipient_discord_id'>,
  origin: string,
  changed = false,
) {
  const { budget, currency } = job.exchange;
  return [
    `🎁 **${dmTitle(job.exchange.name)}**`,
    changed
      ? `Your match has changed, because someone left the exchange. You're now giving to <@${job.recipient_discord_id}>.`
      : `You're giving to <@${job.recipient_discord_id}>.`,
    ...(budget !== null ? [`Budget: ${formatMoney(budget, currency)}`] : []),
    `See their wishlist: ${origin}/exchanges/${job.exchange.id}`,
  ].join('\n');
}
/** Writes the reminder DM for someone in an exchange whose wishlist is empty. */
export function reminderText(exchange: { name: string; group_id: string }, origin: string) {
  return [
    `🎁 **${dmTitle(exchange.name)}**`,
    "Your wishlist is empty. Add a few ideas so your Secret Santa knows what you'd like:",
    `${origin}/wishlist/${exchange.group_id}`,
  ].join('\n');
}
/** Removes characters that would format, mention or hide a link in what someone typed. */
function dmQuote(text: string) {
  return `“${text
    .replace(/[*`|<>[\]\\]/g, '')
    .replace(/\s+/g, ' ')
    .trim()}”`;
}
type Titled = { exchange: { id: string; name: string } };
/** Writes the DM for a question. Never says who asked. */
export function questionText({ exchange, question }: Titled & { question: string }) {
  return [
    `🎁 **${dmTitle(exchange.name)}**`,
    'Your Secret Santa has a question:',
    dmQuote(question),
    "Answer on the site, since the bot can't read replies. You won't see who asked.",
  ].join('\n');
}
/** Writes the DM that tells a giver their question was answered. */
export function answerText(
  saved: Titled & { question: string; answer: string; recipient_discord_id: string },
  origin: string,
) {
  return [
    `🎁 **${dmTitle(saved.exchange.name)}**`,
    `You asked ${dmQuote(saved.question)}`,
    `<@${saved.recipient_discord_id}> answered ${dmQuote(saved.answer)}`,
    `See their wishlist: ${origin}/exchanges/${saved.exchange.id}`,
  ].join('\n');
}
/** How many wishlist changes one DM lists. */
const SHOWN = 10;
/** Writes one wishlist change as a line of a DM. */
function changeLine(change: WishlistChange) {
  // discord cuts off messages over 2000 characters, so long titles can't all fit
  const quote = (title: string) => dmQuote(title.length > 60 ? `${title.slice(0, 59)}…` : title);
  switch (change.kind) {
    case 'added':
      return `- Added ${quote(change.title)}`;
    case 'removed':
      return `- Removed ${quote(change.title)}`;
    case 'edited':
      return `- Updated ${quote(change.title)}`;
    case 'renamed':
      return `- Changed ${quote(change.was)} to ${quote(change.title)}`;
    case 'reordered':
      return `- Changed the order. ${quote(change.title)} is now at the top`;
  }
}
/** Writes the DM that tells a giver what changed on their match's wishlist. */
export function wishlistText(
  news: Titled & { recipient_discord_id: string },
  changes: WishlistChange[],
  origin: string,
) {
  const who = `<@${news.recipient_discord_id}>`,
    more = changes.length - SHOWN;
  return [
    `🎁 **${dmTitle(news.exchange.name)}**`,
    changes.length
      ? `${who} changed their wishlist:`
      : `${who} changed their wishlist, then put it back how it was.`,
    ...changes.slice(0, SHOWN).map(changeLine),
    ...(more > 0 ? [`- And ${more} more`] : []),
    `See their wishlist: ${origin}/exchanges/${news.exchange.id}`,
  ].join('\n');
}
/**
 * Sends waiting DMs until none are left, the limit is reached or time runs short. Each DM is
 * claimed first, so two runs at once never send the same one.
 *
 * @param exchangeId - Sends only this exchange's DMs, or every exchange's when left out.
 * @param options - The most DMs to send, and whether to wait out short rate limits instead of
 * stopping.
 * @returns How many DMs were tried, and how many arrived.
 * @throws {@link AppError} Thrown if a DM can't be claimed or its result can't be saved. A DM
 * without a saved result has to be reviewed before it's retried.
 */
export async function processDeliveries(
  exchangeId?: string,
  { limit = 5, wait = false, rest = new DiscordRest() } = {},
) {
  const db = privilegedClient();
  let processed = 0,
    sent = 0;
  const started = Date.now();
  for (let i = 0; i < limit; i++) {
    // stop early to leave time for two Discord requests and saving the result
    if (i > 0 && Date.now() - started > 25000) break;
    const { data, error } = await db.rpc('ssbu_claim_delivery', { eid: exchangeId ?? null });
    if (error) throw new AppError('Unable to claim the next notification.', 503);
    if (!data) break;
    const job = data as Job;
    let outcome: Record<string, unknown>;
    let channelId = job.delivery.channel_id;
    try {
      if (!channelId) channelId = (await rest.channel(job.giver_discord_id)).id;
      // a short nonce from the delivery id lets Discord drop a repeat of a recent message
      const message = await rest.message(
        channelId,
        notificationText(job, appUrl(), job.delivery.changed),
        job.delivery.id.replaceAll('-', '').slice(0, 24),
      );
      outcome = { status: 'sent', message_id: message.id, channel_id: channelId };
    } catch (error) {
      const discord = error instanceof DiscordError ? error : null;
      outcome = {
        status: discord?.status === 429 && job.delivery.attempts < 10 ? 'pending' : 'failed',
        channel_id: channelId,
        error_code: discord?.uncertain
          ? 'uncertain_delivery'
          : discord?.status === 429
            ? 'rate_limited'
            : discord?.status === 403
              ? 'dm_forbidden'
              : 'discord_unavailable',
        retry_after: discord?.retryAfter || 1,
      };
    }
    const result = await db.rpc('ssbu_finish_delivery', {
      did: job.delivery.id,
      lease: job.delivery.lease_id,
      outcome,
    });
    if (result.error || !result.data)
      throw new AppError(
        'Delivery result could not be saved. It will require review before retrying.',
        503,
      );
    processed++;
    if (outcome.status === 'sent') sent++;
    if (outcome.status === 'pending') {
      // the extra moment makes sure the database also sees the cooldown as over
      const pause = Number(outcome.retry_after) * 1000 + 250;
      if (!wait || Date.now() - started + pause > 25000) break;
      await new Promise((resolve) => setTimeout(resolve, pause));
    }
  }
  return { processed, sent };
}
