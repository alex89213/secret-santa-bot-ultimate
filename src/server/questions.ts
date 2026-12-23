/**
 * Description:  Sends anonymous questions and their answers as Discord DMs.
 * Author:       Alex
 * Dependencies: server-only, node:crypto, server/discord.ts, server/env.ts, server/notifications.ts
 * @packageDocumentation
 */
import 'server-only';
import { randomBytes } from 'node:crypto';
import { DiscordRest, DiscordError, waitOutLimits } from './discord';
import { appUrl } from './env';
import { answerText, questionText } from './notifications';
type ExchangeName = { id: string; name: string };
/** A question that was just saved, with the recipient to send it to. */
export type NewQuestion = {
  id: string;
  question: string;
  discord_id: string;
  exchange: ExchangeName & { group_id: string };
};
/** Holds who asked, so it must stay on the server. */
export type SavedAnswer = {
  question: string;
  answer: string;
  /** Null when the giver has left the server. */
  santa_discord_id: string | null;
  recipient_discord_id: string;
  exchange: ExchangeName;
};
/** Sends one DM and returns whether it arrived. */
async function dm(rest: DiscordRest, discordId: string, text: string, components?: unknown[]) {
  const deadline = Date.now() + 10000;
  try {
    const channel = await waitOutLimits(() => rest.channel(discordId), deadline);
    const nonce = randomBytes(12).toString('hex');
    await waitOutLimits(() => rest.message(channel.id, text, nonce, components), deadline);
    return true;
  } catch (error) {
    if (error instanceof DiscordError) return false;
    throw error;
  }
}
/** DMs a question to its recipient without saying who asked, and returns whether it arrived. */
export async function sendQuestion(question: NewQuestion, rest = new DiscordRest()) {
  const url = `${appUrl()}/wishlist/${question.exchange.group_id}`;
  // a row with one link button, as numbered by Discord
  return dm(rest, question.discord_id, questionText(question), [
    { type: 1, components: [{ type: 2, style: 5, label: 'Answer', url }] },
  ]);
}
/** DMs an answer to the giver who asked. The answer is on the site too, so a failure is fine. */
export async function tellSanta(saved: SavedAnswer, rest = new DiscordRest()) {
  if (saved.santa_discord_id) await dm(rest, saved.santa_discord_id, answerText(saved, appUrl()));
}
