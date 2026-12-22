/**
 * Description:  Tests the endpoint behind the Answer button with requests signed the way Discord
 *               signs them, and the DMs around it.
 * Author:       Alex
 * Dependencies: vitest, next, node:crypto, app/api/discord/route.ts, server/questions.ts,
 *               server/discord.ts
 * Usage:        npm test
 * @packageDocumentation
 */
import { beforeEach, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { generateKeyPairSync, sign } from 'node:crypto';
const mocks = vi.hoisted(() => ({ rpc: vi.fn(), later: [] as (() => unknown)[] }));
vi.mock('next/server', async (original) => ({
  ...(await original<typeof import('next/server')>()),
  after: (work: () => unknown) => mocks.later.push(work),
}));
vi.mock('@/server/supabase', () => ({
  rpc: mocks.rpc,
  AppError: class extends Error {
    constructor(
      message: string,
      public status = 400,
    ) {
      super(message);
    }
  },
}));
import { POST } from '@/app/api/discord/route';
import { DiscordError, DiscordRest } from '@/server/discord';
import { enableAnswerButton, sendQuestion } from '@/server/questions';
import { AppError } from '@/server/supabase';
const { privateKey, publicKey } = generateKeyPairSync('ed25519');
const verify_key = publicKey.export({ format: 'der', type: 'spki' }).subarray(-32).toString('hex');
const id = '11111111-1111-4111-8111-111111111111',
  custom_id = `answer:${id}`,
  user = { id: 'receiver' };
const saved = {
  question: 'What size?',
  answer: 'Medium',
  santa_discord_id: 'santa',
  recipient_discord_id: 'receiver',
  exchange: { id: 'x', name: 'Christmas' },
};
const application = (interactions_endpoint_url: string | null = null) => ({
  id: '42',
  name: 'Bot',
  verify_key,
  team: null,
  interactions_endpoint_url,
});
function call(body: unknown, { signed = JSON.stringify(body) } = {}) {
  const timestamp = '1766400000';
  return POST(
    new NextRequest('https://santa.example/api/discord', {
      method: 'POST',
      headers: {
        'x-signature-timestamp': timestamp,
        'x-signature-ed25519': sign(null, Buffer.from(timestamp + signed), privateKey).toString(
          'hex',
        ),
      },
      body: JSON.stringify(body),
    }),
  );
}
beforeEach(() => {
  vi.restoreAllMocks();
  mocks.rpc.mockReset();
  mocks.later.length = 0;
  process.env.APP_URL = 'https://santa.example';
  process.env.DISCORD_BOT_TOKEN = 'token';
  vi.spyOn(DiscordRest.prototype, 'application').mockResolvedValue(application());
});
it('answers a signed ping and refuses anything unsigned or changed', async () => {
  expect(await (await call({ type: 1 })).json()).toEqual({ type: 1 });
  expect((await call({ type: 1 }, { signed: '{"type":3}' })).status).toBe(401);
  const unsigned = new NextRequest('https://santa.example/api/discord', {
    method: 'POST',
    body: '{"type":1}',
  });
  expect((await POST(unsigned)).status).toBe(401);
});
it('opens a text box for an open question', async () => {
  mocks.rpc.mockResolvedValue({ question: 'What size?', answered: false });
  const body = await (await call({ type: 3, user, data: { custom_id } })).json();
  expect(body).toMatchObject({ type: 9, data: { custom_id } });
  expect(JSON.stringify(body)).toContain('What size?');
  expect(mocks.rpc).toHaveBeenCalledWith('ssbu_discord_question', { did: 'receiver', qid: id });
});
it('saves the answer, then tells the giver without naming them to the recipient', async () => {
  mocks.rpc.mockResolvedValue(saved);
  vi.spyOn(DiscordRest.prototype, 'channel').mockResolvedValue({ id: 'dm' });
  const message = vi.spyOn(DiscordRest.prototype, 'message').mockResolvedValue({ id: 'm' });
  const response = await call({
    type: 5,
    user,
    data: { custom_id, components: [{ type: 10 }, { type: 18, component: { value: ' Medium ' } }] },
  });
  const text = await response.text();
  expect(JSON.parse(text)).toMatchObject({ type: 7, data: { components: [] } });
  expect(text).not.toContain('santa');
  expect(mocks.rpc).toHaveBeenCalledWith('ssbu_discord_answer', {
    did: 'receiver',
    qid: id,
    reply: 'Medium',
  });
  expect(message).not.toHaveBeenCalled();
  await Promise.all(mocks.later.map((work) => work()));
  expect(DiscordRest.prototype.channel).toHaveBeenCalledWith('santa');
  expect(message.mock.calls[0][1]).toContain('Medium');
});
it('explains a question that was already answered or belongs to someone else', async () => {
  mocks.rpc.mockResolvedValueOnce(null);
  const press = { type: 3, user, data: { custom_id } };
  expect(await (await call(press)).text()).toContain('open anymore');
  mocks.rpc.mockRejectedValueOnce(new AppError('You already answered this question', 409));
  const submit = {
    type: 5,
    user,
    data: { custom_id, components: [{ component: { value: 'a' } }] },
  };
  const body = await (await call(submit)).json();
  expect(body).toMatchObject({ type: 4, data: { flags: 64 } });
  expect(body.data.content).toBe('You already answered this question.');
  // anything else that breaks should stay out of the reply
  mocks.rpc.mockRejectedValueOnce(new Error('secret detail'));
  expect(await (await call(press)).text()).not.toContain('secret');
});
it('adds the Answer button only when presses reach this site', async () => {
  const question = { ...saved, id, discord_id: 'receiver' };
  vi.spyOn(DiscordRest.prototype, 'channel').mockResolvedValue({ id: 'dm' });
  const message = vi.spyOn(DiscordRest.prototype, 'message').mockResolvedValue({ id: 'm' });
  expect(await sendQuestion(question)).toBe(true);
  expect(JSON.stringify(message.mock.calls[0][3])).not.toContain(custom_id);
  vi.mocked(DiscordRest.prototype.application).mockResolvedValue(
    application('https://santa.example/api/discord'),
  );
  await sendQuestion({ ...question, question: '[free](https://evil.test) **gift**\n# hi' });
  expect(JSON.stringify(message.mock.calls[1][3])).toContain(custom_id);
  expect(message.mock.calls[1][1]).toContain('“free(https://evil.test) gift # hi”');
  expect(message.mock.calls[1][1]).not.toContain('santa');
  message.mockRejectedValue(new DiscordError(403));
  expect(await sendQuestion(question)).toBe(false);
});
it('points Discord at this site, and says so when Discord refuses the address', async () => {
  const set = vi
    .spyOn(DiscordRest.prototype, 'setInteractionsUrl')
    .mockResolvedValue(application('https://santa.example/api/discord'));
  expect(await enableAnswerButton()).toEqual({ on: true });
  expect(set).toHaveBeenCalledWith('https://santa.example/api/discord');
  set.mockRejectedValue(new DiscordError(400));
  await expect(enableAnswerButton()).rejects.toThrow('couldn’t confirm');
  process.env.APP_URL = 'http://localhost:3000';
  await expect(enableAnswerButton()).rejects.toThrow('public https address');
});
