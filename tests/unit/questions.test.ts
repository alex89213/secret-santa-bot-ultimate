/**
 * Description:  Tests the DMs for questions and answers.
 * Author:       Alex
 * Dependencies: vitest, server/questions.ts, server/discord.ts
 * Usage:        npm test
 * @packageDocumentation
 */
import { beforeEach, expect, it, vi } from 'vitest';
import { DiscordError, DiscordRest } from '@/server/discord';
import { sendQuestion, tellSanta } from '@/server/questions';
const saved = {
  question: 'What size?',
  answer: 'Medium',
  santa_discord_id: 'santa',
  recipient_discord_id: 'receiver',
  exchange: { id: 'x', name: 'Christmas', group_id: 'g' },
};
const question = { ...saved, id: 'q', discord_id: 'receiver' };
let message: ReturnType<typeof mockMessage>;
const mockMessage = () => vi.spyOn(DiscordRest.prototype, 'message').mockResolvedValue({ id: 'm' });
beforeEach(() => {
  vi.restoreAllMocks();
  process.env.APP_URL = 'https://santa.example';
  process.env.DISCORD_BOT_TOKEN = 'token';
  vi.spyOn(DiscordRest.prototype, 'channel').mockResolvedValue({ id: 'dm' });
  message = mockMessage();
});
it('sends a question with a link to answer it, and nothing about who asked', async () => {
  expect(await sendQuestion(question)).toBe(true);
  expect(DiscordRest.prototype.channel).toHaveBeenCalledWith('receiver');
  const [, text, , components] = message.mock.calls[0];
  expect(text).toContain('What size?');
  expect(text).not.toContain('santa');
  expect(components).toEqual([
    {
      type: 1,
      components: [{ type: 2, style: 5, label: 'Answer', url: 'https://santa.example/wishlist/g' }],
    },
  ]);
});
it('removes formatting and hidden links from a question', async () => {
  await sendQuestion({ ...question, question: '[free](https://evil.test) **gift**\n# hi' });
  expect(message.mock.calls[0][1]).toContain('“free(https://evil.test) gift # hi”');
});
it('reports a question that could not be delivered', async () => {
  message.mockRejectedValue(new DiscordError(403));
  expect(await sendQuestion(question)).toBe(false);
});
it('sends the answer to the giver, unless they left the server', async () => {
  await tellSanta(saved);
  expect(DiscordRest.prototype.channel).toHaveBeenCalledWith('santa');
  expect(message.mock.calls[0][1]).toContain('Medium');
  await tellSanta({ ...saved, santa_discord_id: null });
  expect(message).toHaveBeenCalledOnce();
});
