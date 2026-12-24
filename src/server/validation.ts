/**
 * Description:  Zod schemas for every command the browser can send.
 * Author:       Alex
 * Dependencies: zod
 * @packageDocumentation
 */
import { z } from 'zod';
import { CURRENCIES } from '@/domain/money';
/** Matches a Discord id, which is too long for a number. */
export const snowflake = z.string().regex(/^[1-9][0-9]{16,19}$/, 'Enter a valid Discord user ID.');
const uuid = z.uuid(),
  name = z.string().trim().min(1),
  exchange_id = uuid,
  group_id = uuid;
const nullableMoney = z.number().min(0).max(99999999).nullable();
const match = z.object({ giver: uuid, recipient: uuid });
// past years list people by member id, so past-only people don't need a Discord ID
const pastYear = {
  name: name.max(100),
  members: z.array(uuid).min(2).max(200),
  pairs: z.array(match).min(1, 'Add at least one known match.').max(200),
};
// when and where gifts are opened, all optional
const eventInput = {
  opens_on: z.iso.date().nullable().default(null),
  opens_at: z
    .string()
    .regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Enter a valid time.')
    .nullable()
    .default(null),
  place: z.string().trim().max(100).default(''),
};
const settingsInput = {
  name: name.max(100),
  budget: nullableMoney,
  currency: z.enum(CURRENCIES),
  mode: z.enum(['strict', 'recent', 'minimize']),
  recent_count: z.number().int().min(1).max(100),
};
const wishlistInput = z.object({
  group_id,
  id: uuid.optional(),
  title: name.max(120),
  description: z.string().max(2000),
  url: z.union([
    z.literal(''),
    z
      .url()
      .max(2048)
      .refine((s) => /^https?:\/\//.test(s), 'Use an http or https URL.'),
  ]),
  price: nullableMoney,
  price_currency: z.enum(CURRENCIES).nullable().optional(),
});
/**
 * The input for every command the browser may send. A command that isn't listed here is refused, so
 * database functions meant only for the server can't be reached.
 *
 * To add a command, add its schema here, its handler in server/service.ts, and its
 * `ssbu_<operation>(actor, payload)` function in a new migration.
 */
export const inputs = {
  context: z.object({}),
  group: z.object({ group_id }),
  exchange: z.object({ exchange_id }),
  group_delete: z.object({ group_id, confirm_name: z.string().min(1).max(80) }),
  member_save: z.object({
    group_id,
    discord_id: snowflake,
    display_name: name.max(100),
    role: z.enum(['member', 'admin']).optional(),
    active: z.boolean().optional(),
    preserve_matches: z.boolean().optional(),
  }),
  past_member_add: z.object({
    group_id,
    display_name: name.max(100),
    discord_id: z.union([z.literal(''), snowflake]).optional(),
  }),
  apart_save: z.object({
    group_id,
    id: uuid.optional(),
    members: z.array(uuid).min(2, 'Pick at least two people.').max(200),
  }),
  apart_delete: z.object({ group_id, id: uuid }),
  exchange_create: z.object({ group_id, ...settingsInput, ...eventInput }),
  exchange_settings: z.object({ exchange_id, ...settingsInput }),
  exchange_event: z.object({ exchange_id, ...eventInput }),
  participants_set: z.object({ exchange_id, members: z.array(uuid).max(200) }),
  history_import: z.object({ group_id, after: uuid.nullable(), ...pastYear }),
  history_correct: z.object({ exchange_id, acknowledge: z.literal(true), ...pastYear }),
  history_matches: z.object({ exchange_id }),
  generate: z.object({ exchange_id }),
  finalize: z.object({ exchange_id, candidate_created_at: z.iso.datetime({ offset: true }) }),
  chain: z.object({
    exchange_id,
    count: z.number().int().min(1).max(200),
    start: uuid.optional(),
    acknowledge: z.boolean().optional(),
    acknowledgeFull: z.boolean().optional(),
    candidate_created_at: z.iso.datetime({ offset: true }).optional(),
  }),
  party_reveal: z.object({ exchange_id, member_id: uuid, acknowledge: z.literal(true) }),
  exchange_status: z.object({ exchange_id, status: z.literal('completed') }),
  exchange_delete: z.object({ exchange_id, confirm_name: z.string().min(1).max(100) }),
  question_ask: z.object({ exchange_id, question: name.max(200) }),
  question_answer: z.object({ question_id: uuid, answer: name.max(500) }),
  wishlist: z.object({ group_id }),
  wishlist_save: wishlistInput,
  wishlist_delete: z.object({ group_id, id: uuid }),
  wishlist_reorder: z.object({ group_id, ids: z.array(uuid).max(100) }),
  notifications_queue: z.object({ exchange_id }),
  notifications_retry: z.object({ exchange_id, acknowledge: z.literal(true) }),
  notifications_process: z.object({ exchange_id }),
  notifications_send: z.object({ exchange_id }),
  notifications_status: z.object({ exchange_id }),
  wishlist_status: z.object({ exchange_id }),
  wishlist_remind: z.object({ exchange_id }),
  discord_members: z.object({
    group_id,
    query: z.string().max(100).optional(),
    after: snowflake.optional(),
  }),
};
export type Operation = keyof typeof inputs;
export type Input<K extends Operation> = z.infer<(typeof inputs)[K]>;
export type Command = { [K in Operation]: { operation: K; payload: Input<K> } }[Operation];
/**
 * Checks a request body against the listed commands.
 *
 * @param value - The parsed json from the browser.
 * @returns The command with its cleaned input.
 * @throws {@link z.ZodError} Thrown if the command is unknown or its input is invalid.
 */
export function parseCommand(value: unknown): Command {
  const envelope = z
    .object({
      operation: z.enum(Object.keys(inputs) as [Operation, ...Operation[]]),
      payload: z.unknown().default({}),
    })
    .parse(value);
  const operation = envelope.operation;
  return { operation, payload: inputs[operation].parse(envelope.payload) } as Command;
}
