/**
 * Description:  Starts "Add to Discord" by sending the owner to Discord's server picker.
 * Author:       Alex
 * Dependencies: next, node:crypto, server/supabase.ts, server/discord.ts, server/env.ts
 * @packageDocumentation
 */
import { NextResponse } from 'next/server';
import { randomBytes } from 'node:crypto';
import { actor, operation, AppError } from '@/server/supabase';
import { DiscordRest } from '@/server/discord';
import { appUrl, ADD_SERVER_COOKIE } from '@/server/env';
/**
 * Sends the owner to Discord to pick a server for the bot. A random `state` is kept in a cookie and
 * checked when Discord sends them back.
 */
export async function GET() {
  try {
    const user = await actor();
    await operation('owner_check', user.id);
    const app = await new DiscordRest().application();
    const state = randomBytes(24).toString('hex');
    const url = new URL('https://discord.com/oauth2/authorize');
    // `identify` is here because discord sends the chosen server's id back for the full sign-in flow
    url.search = new URLSearchParams({
      client_id: app.id,
      scope: 'bot identify',
      permissions: '0',
      response_type: 'code',
      redirect_uri: `${appUrl()}/auth/bot/callback`,
      state,
    }).toString();
    const response = NextResponse.redirect(url);
    response.cookies.set(ADD_SERVER_COOKIE, state, {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax',
      path: '/auth/bot',
      maxAge: 600,
    });
    return response;
  } catch (error) {
    const signedOut = error instanceof AppError && error.status === 401;
    return NextResponse.redirect(`${appUrl()}${signedOut ? '/login' : '/servers?add=unavailable'}`);
  }
}
