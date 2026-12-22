/**
 * Description:  Endpoint Discord calls when someone presses Answer in a DM or submits the pop-up it
 *               opens. Only requests signed by Discord are read.
 * Author:       Alex
 * Dependencies: next, zod, server/body.ts, server/interactions.ts, server/questions.ts,
 *               server/supabase.ts, server/notifications.ts
 * Usage:        Set as the application's Interactions Endpoint URL, which the Servers page does
 * @packageDocumentation
 */
import { after, NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { readBody } from '@/server/body';
import { signedByDiscord } from '@/server/interactions';
import { ANSWER_ID, tellSanta, type SavedAnswer } from '@/server/questions';
import { answeredText, dmQuote } from '@/server/notifications';
import { AppError, rpc } from '@/server/supabase';
/** Kinds of request, as numbered by Discord. */
const PING = 1,
  BUTTON = 3,
  SUBMIT = 5;
/** Kinds of reply, as numbered by Discord. */
const PONG = 1,
  MESSAGE = 4,
  EDIT = 7,
  POPUP = 9;
const person = z.object({ id: z.string() });
const interaction = z.object({
  type: z.number(),
  // a press in a DM has `user`, and one in a server has `member`
  user: person.optional(),
  member: z.object({ user: person }).optional(),
  data: z
    .object({
      custom_id: z.string().optional(),
      components: z
        .array(z.object({ component: z.object({ value: z.string().optional() }).optional() }))
        .optional(),
    })
    .optional(),
});
const reply = (type: number, data?: unknown) => NextResponse.json({ type, data });
/** Replies with a message only the person who pressed the button can see. */
const note = (content: string) => reply(MESSAGE, { content, flags: 64 });
const CLOSED = 'That question isn’t open anymore.';
/**
 * Answers Discord's check of this address, opens the answer pop-up, and saves the answer. A
 * question that belongs to someone else gets the same reply as one that doesn't exist.
 */
export async function POST(request: NextRequest) {
  let body: string;
  try {
    body = await readBody(request);
    // discord sends bad signatures on purpose to make sure they're refused
    if (!(await signedByDiscord(request.headers, body)))
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  } catch (error) {
    const status = error instanceof AppError ? error.status : 503;
    return NextResponse.json({ error: 'The request could not be checked.' }, { status });
  }
  try {
    const { type, user, member, data } = interaction.parse(JSON.parse(body));
    if (type === PING) return reply(PONG);
    const did = (member?.user ?? user)?.id;
    const id = data?.custom_id?.startsWith(ANSWER_ID) && data.custom_id.slice(ANSWER_ID.length);
    if (!did || !id || !z.uuid().safeParse(id).success) return note(CLOSED);
    if (type === BUTTON) {
      const open = await rpc<{ question: string; answered: boolean } | null>(
        'ssbu_discord_question',
        { did, qid: id },
      );
      if (!open) return note(CLOSED);
      if (open.answered) return note('You already answered this question.');
      return reply(POPUP, {
        custom_id: ANSWER_ID + id,
        title: 'Answer your Secret Santa',
        components: [
          { type: 10, content: dmQuote(open.question) },
          {
            type: 18,
            label: 'Your answer',
            description: 'You won’t see who asked.',
            component: { type: 4, custom_id: 'answer', style: 2, max_length: 500, required: true },
          },
        ],
      });
    }
    if (type === SUBMIT) {
      const answer = data?.components
        ?.map((c) => c.component?.value)
        .find(Boolean)
        ?.trim();
      if (!answer) return note('The answer was empty, so nothing was sent.');
      const saved = await rpc<SavedAnswer>('ssbu_discord_answer', {
        did,
        qid: id,
        reply: answer.slice(0, 500),
      });
      // discord waits three seconds at most, so tell the giver once it has its reply
      after(() => tellSanta(saved));
      return reply(EDIT, {
        content: answeredText(saved),
        components: [],
        allowed_mentions: { parse: [] },
      });
    }
    return note(CLOSED);
  } catch (error) {
    // 409 messages are written for people, such as a question that was already answered
    if (error instanceof AppError && error.status === 409) return note(`${error.message}.`);
    return note('That didn’t work. Try again, or answer on the site.');
  }
}
