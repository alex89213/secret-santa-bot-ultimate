/**
 * Description:  Finishes Discord sign-in and keeps the session only when it has a Discord identity.
 * Author:       Alex
 * Dependencies: next, server/supabase.ts, server/env.ts
 * @packageDocumentation
 */
import { NextRequest, NextResponse } from 'next/server';
import { sessionClient } from '@/server/supabase';
import { appUrl } from '@/server/env';
/**
 * Turns the code from Supabase into a session. Always continues to Home, so a link can't send
 * someone to another site after signing in.
 */
export async function GET(request: NextRequest) {
  const code = request.nextUrl.searchParams.get('code');
  if (code && code.length < 4096) {
    const client = await sessionClient();
    const { error } = await client.auth.exchangeCodeForSession(code);
    if (!error) {
      const { data } = await client.auth.getUser();
      if (data.user?.identities?.some((i) => i.provider === 'discord'))
        return NextResponse.redirect(`${appUrl()}/dashboard`);
      await client.auth.signOut();
    }
  }
  return NextResponse.redirect(`${appUrl()}/login?error=callback`);
}
