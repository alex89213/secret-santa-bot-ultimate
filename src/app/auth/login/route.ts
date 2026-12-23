/**
 * Description:  Starts Discord sign-in through Supabase.
 * Author:       Alex
 * Dependencies: next, server/supabase.ts, server/env.ts, domain/return-path.ts
 * @packageDocumentation
 */
import { NextRequest, NextResponse } from 'next/server';
import { sessionClient } from '@/server/supabase';
import { appUrl, configured, RETURN_COOKIE } from '@/server/env';
import { returnPath } from '@/domain/return-path';
/** Sends the person to Discord to sign in, and remembers which page to open afterwards. */
export async function GET(request: NextRequest) {
  if (!configured()) return NextResponse.redirect(`${appUrl()}/login?error=configuration`);
  const client = await sessionClient();
  const { data, error } = await client.auth.signInWithOAuth({
    provider: 'discord',
    options: {
      redirectTo: `${appUrl()}/auth/callback`,
      scopes: 'identify email',
      skipBrowserRedirect: true,
    },
  });
  if (error || !data.url) return NextResponse.redirect(`${appUrl()}/login?error=oauth`);
  const response = NextResponse.redirect(data.url);
  const next = returnPath(request.nextUrl.searchParams.get('next'));
  // a cookie, since the return address has to match the one saved in Supabase exactly
  if (next)
    response.cookies.set(RETURN_COOKIE, next, {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax',
      path: '/auth',
      maxAge: 600,
    });
  else response.cookies.delete({ name: RETURN_COOKIE, path: '/auth' });
  return response;
}
