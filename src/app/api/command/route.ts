/**
 * Description:  Single POST endpoint for every browser action. Checks the origin, size and session,
 *               validates the command, then runs it.
 * Author:       Alex
 * Dependencies: next, zod, server/body.ts, server/supabase.ts, server/env.ts, server/validation.ts,
 *               server/service.ts, domain/draw.ts, domain/privacy.ts, server/discord.ts
 * Usage:        POST /api/command with { operation, payload }
 * @packageDocumentation
 */
import { NextRequest, NextResponse } from 'next/server';
import { ZodError } from 'zod';
import { readBody } from '@/server/body';
import { actor, AppError } from '@/server/supabase';
import { appUrl } from '@/server/env';
import { parseCommand } from '@/server/validation';
import { execute } from '@/server/service';
import { DrawError } from '@/domain/draw';
import { AccessError } from '@/domain/privacy';
import { DiscordError } from '@/server/discord';
export const maxDuration = 60;
/**
 * Runs one browser command. Errors send back only messages written for people, never the request or
 * anything from the database.
 */
export async function POST(request: NextRequest) {
  try {
    if (request.headers.get('origin') !== appUrl())
      throw new AppError('Invalid request origin.', 403);
    if (!request.headers.get('content-type')?.startsWith('application/json'))
      throw new AppError('JSON content required.', 415);
    const user = await actor();
    const parsed = parseCommand(JSON.parse(await readBody(request)));
    return NextResponse.json(
      { data: await execute(user, parsed) },
      { headers: { 'Cache-Control': 'private, no-store' } },
    );
  } catch (error) {
    let message = 'The request could not be completed.',
      status = 500;
    if (error instanceof AppError) {
      message = error.message;
      status = error.status;
    } else if (error instanceof DrawError || error instanceof AccessError) {
      message = error.message;
      status = 409;
    } else if (error instanceof DiscordError) {
      message = error.message;
      status = error.status === 429 ? 429 : 502;
    } else if (error instanceof ZodError) {
      message = error.issues[0]?.message ?? 'Invalid input.';
      status = 400;
    } else if (error instanceof SyntaxError) {
      message = 'Invalid JSON request.';
      status = 400;
    }
    return NextResponse.json(
      { error: message },
      {
        status,
        headers: {
          'Cache-Control': 'private, no-store',
          ...(error instanceof DiscordError && error.status === 429
            ? { 'Retry-After': String(error.retryAfter) }
            : {}),
        },
      },
    );
  }
}
