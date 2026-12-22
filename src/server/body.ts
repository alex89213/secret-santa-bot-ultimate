/**
 * Description:  Reads request bodies with a size limit.
 * Author:       Alex
 * Dependencies: server-only, server/supabase.ts
 * @packageDocumentation
 */
import 'server-only';
import { AppError } from './supabase';
const LIMIT = 64 * 1024;
/**
 * Reads a request's body as text.
 *
 * @param request - The request to read.
 * @returns The whole body.
 * @throws {@link AppError} Thrown with status 413 when the body is larger than 64 KB.
 */
export async function readBody(request: Request): Promise<string> {
  const tooLarge = () => new AppError('Request is too large.', 413);
  if (Number(request.headers.get('content-length')) > LIMIT) throw tooLarge();
  const reader = request.body?.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  if (reader)
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      // the length header can be missing or wrong, so count what arrives
      if (size > LIMIT) {
        await reader.cancel();
        throw tooLarge();
      }
      chunks.push(value);
    }
  return Buffer.concat(chunks).toString('utf8');
}
