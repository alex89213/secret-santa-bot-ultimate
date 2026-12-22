/**
 * Description:  Sends anonymous questions and their answers as Discord DMs, and turns on the Answer
 *               button by telling Discord where to send its presses.
 * Author:       Alex
 * Dependencies: server-only, node:crypto, server/discord.ts, server/env.ts,
 *               server/notifications.ts, server/supabase.ts
 * @packageDocumentation
 */
import 'server-only';
import { randomBytes } from 'node:crypto';
import { DiscordRest, DiscordError, waitOutLimits } from './discord';
import { appUrl } from './env';
import { answerText, questionText } from './notifications';
import { AppError } from './supabase';
type ExchangeName = { id: string; name: string };
/** A question that was just saved, with the recipient to send it to. */
export type NewQuestion = {
  id: string;
  question: string;
  discord_id: string;
  exchange: ExchangeName;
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
/** Starts the id of the Answer button and its pop-up, followed by the question's id. */
export const ANSWER_ID = 'answer:';
const interactionsUrl = () => `${appUrl()}/api/discord`;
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
/** Gets whether button presses in Discord reach this site, and where they go otherwise. */
export async function answerButton(rest = new DiscordRest()) {
  const { interactions_endpoint_url: current } = await rest.application();
  return { on: current === interactionsUrl(), current, url: interactionsUrl() };
}
/**
 * Points button presses in Discord at this site. Discord calls the address right away and refuses
 * it when the check fails, so the site has to be live first.
 *
 * @param rest - The Discord client.
 * @returns The button's new state.
 * @throws {@link AppError} Thrown if the site has no public https address or Discord can't confirm
 * it.
 */
export async function enableAnswerButton(rest = new DiscordRest()) {
  const url = interactionsUrl();
  if (!url.startsWith('https:'))
    throw new AppError(
      'Discord can only reach a public https address, so this works once the site is live.',
    );
  try {
    await rest.setInteractionsUrl(url);
  } catch (error) {
    if (error instanceof DiscordError && error.status === 400)
      throw new AppError(
        `Discord couldn’t confirm ${url}. Make sure this version of the site is live, then try again.`,
        502,
      );
    throw error;
  }
  return { on: true };
}
/** DMs a question to its recipient without saying who asked, and returns whether it arrived. */
export async function sendQuestion(question: NewQuestion, rest = new DiscordRest()) {
  // a button that goes nowhere shows an error in Discord, so leave it out until it's turned on
  const button = await answerButton(rest).catch(() => null);
  return dm(rest, question.discord_id, questionText(question), [
    {
      type: 1,
      components: [
        ...(button?.on
          ? [{ type: 2, style: 1, label: 'Answer', custom_id: ANSWER_ID + question.id }]
          : []),
        { type: 2, style: 5, label: 'Answer on the site', url: `${appUrl()}/wishlist` },
      ],
    },
  ]);
}
/** DMs an answer to the giver who asked. The answer is on the site too, so a failure is fine. */
export async function tellSanta(saved: SavedAnswer, rest = new DiscordRest()) {
  if (saved.santa_discord_id) await dm(rest, saved.santa_discord_id, answerText(saved, appUrl()));
}
