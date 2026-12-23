/**
 * Description:  Finishes Discord sign-in and keeps the session only when it has a Discord identity.
 * Author:       Alex
 * Dependencies: next, server/supabase.ts, server/env.ts, domain/return-path.ts
 * @packageDocumentation
 */
import { NextRequest, NextResponse } from 'next/server';
import { sessionClient } from '@/server/supabase';
import { appUrl, RETURN_COOKIE } from '@/server/env';
import { returnPath } from '@/domain/return-path';
/**
 * Turns the code from Supabase into a session, then opens the page the person first asked for. That
 * page comes from this browser's cookie and is checked again, so a link can't send someone to
 * another site after signing in.
 */
export async function GET(request: NextRequest) {
  const code = request.nextUrl.searchParams.get('code'),
    next = returnPath(request.cookies.get(RETURN_COOKIE)?.value);
  const finish = (path: string) => {
    const response = NextResponse.redirect(`${appUrl()}${path}`);
    response.cookies.delete({ name: RETURN_COOKIE, path: '/auth' });
    return response;
  };
  if (code && code.length < 4096) {
    const client = await sessionClient();
    const { error } = await client.auth.exchangeCodeForSession(code);
    if (!error) {
      const { data } = await client.auth.getUser();
      if (data.user?.identities?.some((i) => i.provider === 'discord'))
        return finish(next ?? '/dashboard');
      await client.auth.signOut();
    }
  }
  return finish(`/login?error=callback${next ? `&next=${encodeURIComponent(next)}` : ''}`);
}
