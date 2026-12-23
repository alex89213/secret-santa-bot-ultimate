/**
 * Description:  Finishes "Add to Discord" by adding the server the owner picked, then opens it.
 * Author:       Alex
 * Dependencies: next, server/supabase.ts, server/service.ts, server/env.ts
 * @packageDocumentation
 */
import { NextRequest, NextResponse } from 'next/server';
import { actor, AppError } from '@/server/supabase';
import { addServer, matchesSecret } from '@/server/service';
import { appUrl, ADD_SERVER_COOKIE } from '@/server/env';
/** Adds the server the owner picked on Discord, then opens its people. */
export async function GET(request: NextRequest) {
  const finish = (path: string) => {
    const response = NextResponse.redirect(`${appUrl()}${path}`);
    response.cookies.delete({ name: ADD_SERVER_COOKIE, path: '/auth/bot' });
    return response;
  };
  const query = request.nextUrl.searchParams,
    expected = request.cookies.get(ADD_SERVER_COOKIE)?.value;
  // make sure this browser started the visit, so another site can't add a server for the owner
  if (!expected || !matchesSecret(query.get('state') ?? '', expected))
    return finish('/servers?add=expired');
  if (query.get('error') === 'access_denied') return finish('/servers?add=canceled');
  try {
    // discord's guild_id is only a hint, so addServer checks that the bot is really in that server.
    // the code is left unused, since nothing here acts as the person on Discord
    const group = await addServer(await actor(), query.get('guild_id') ?? '');
    return finish(`/servers/${group.id}${group.existing ? '' : '?tab=people'}`);
  } catch (error) {
    if (error instanceof AppError && error.status === 401) return finish('/login');
    return finish('/servers?add=failed');
  }
}
