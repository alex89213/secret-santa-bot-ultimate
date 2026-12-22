/**
 * Description:  Starts Discord sign-in through Supabase.
 * Author:       Alex
 * Dependencies: next, server/supabase.ts, server/env.ts
 * @packageDocumentation
 */
import { NextResponse } from 'next/server';
import { sessionClient } from '@/server/supabase';
import { appUrl, configured } from '@/server/env';
/** Sends the person to Discord to sign in. */
export async function GET() {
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
  return NextResponse.redirect(data.url);
}
