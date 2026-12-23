/**
 * Description:  Helpers server pages use to get the signed-in user and read private data.
 * Author:       Alex
 * Dependencies: server-only, react, next, server/supabase.ts, server/service.ts, server/env.ts,
 *               domain/types.ts, domain/return-path.ts
 * @packageDocumentation
 */
import 'server-only';
import { cache } from 'react';
import { cookies, headers } from 'next/headers';
import { redirect, notFound } from 'next/navigation';
import { actor, operation, AppError } from './supabase';
import { claimAsBotOwner, syncContext } from './service';
import { configured, PATH_HEADER } from './env';
import { TAGS_COOKIE, type Context } from '@/domain/types';
import { returnPath } from '@/domain/return-path';
/** Gets the signed-in user, or null when nobody is signed in. Checked once per request. */
export const optionalUser = cache(async () => {
  if (!configured()) redirect('/login?error=configuration');
  try {
    return await actor();
  } catch (error) {
    if (error instanceof AppError && error.status === 401) return null;
    throw error;
  }
});
/** Gets the signed-in user. Anyone signed out goes to the login page, which leads back here. */
async function pageUser() {
  const user = await optionalUser();
  if (!user) {
    const next = returnPath((await headers()).get(PATH_HEADER));
    redirect(next ? `/login?next=${encodeURIComponent(next)}` : '/login');
  }
  return user;
}
/**
 * Saves the person's name and avatar and gets the person's groups, once per request. While the site
 * has no owner, it also makes the person the owner if the Discord bot is theirs.
 */
export const pageContext = cache(async () => {
  const user = await pageUser();
  const context = await syncContext<Context>(user);
  if (!context.setup_available) return context;
  await claimAsBotOwner(user);
  return syncContext<Context>(user);
});
/** Gets the exchanges whose gift tag this browser left face up. */
export async function openTags(): Promise<Set<string>> {
  return new Set((await cookies()).get(TAGS_COOKIE)?.value.split('.'));
}
/**
 * Reads private data for a page and shows a 404 for anything the person can't see, so a page never
 * says whether it exists.
 *
 * @param name - The read operation, without the `ssbu_` prefix.
 * @param payload - The operation's input.
 * @returns The operation's result.
 */
export async function resource<T>(name: string, payload: unknown = {}): Promise<T> {
  const user = await pageUser();
  try {
    return await operation<T>(name, user.id, payload);
  } catch (error) {
    if (error instanceof AppError && [400, 403].includes(error.status)) notFound();
    throw error;
  }
}
