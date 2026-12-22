/**
 * Description:  Checks that a request really came from Discord, using the application's public key.
 * Author:       Alex
 * Dependencies: server-only, node:crypto, server/discord.ts
 * @packageDocumentation
 */
import 'server-only';
import { createPublicKey, verify, type KeyObject } from 'node:crypto';
import { DiscordRest } from './discord';
/** Turns Discord's raw Ed25519 key into the format node expects, which is this prefix plus the key. */
const PREFIX = Buffer.from('302a300506032b6570032100', 'hex');
let saved: Promise<KeyObject> | null = null;
/** Gets the public key from Discord once, and again only after a failure. */
function publicKey() {
  saved ??= new DiscordRest()
    .application()
    .then((app) =>
      createPublicKey({
        key: Buffer.concat([PREFIX, Buffer.from(app.verify_key, 'hex')]),
        format: 'der',
        type: 'spki',
      }),
    )
    .catch((error) => {
      saved = null;
      throw error;
    });
  return saved;
}
/**
 * Checks the signature Discord puts on every request it sends.
 *
 * @param headers - The request's headers.
 * @param body - The exact body text the signature was made for.
 * @returns False when the signature is missing or wrong.
 * @throws {@link DiscordError} Thrown when the public key can't be read from Discord.
 */
export async function signedByDiscord(headers: Headers, body: string): Promise<boolean> {
  const signature = headers.get('x-signature-ed25519') ?? '',
    timestamp = headers.get('x-signature-timestamp') ?? '';
  // skip the key lookup for anything that can't be a signature
  if (!/^[0-9a-f]{128}$/i.test(signature) || !timestamp) return false;
  return verify(
    null,
    Buffer.from(timestamp + body),
    await publicKey(),
    Buffer.from(signature, 'hex'),
  );
}
