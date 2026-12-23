/**
 * Description:  Reads the server settings from environment variables.
 * Author:       Alex
 * Dependencies: server-only
 * @packageDocumentation
 */
import 'server-only';
/**
 * Gets a required setting.
 *
 * @param name - The environment variable's name.
 * @returns Its value.
 * @throws {@link Error} Thrown if it's missing or blank.
 */
export function env(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`Missing server configuration: ${name}`);
  return value;
}
/** Checks if the settings needed for signing in are there. */
export function configured() {
  return !!(
    process.env.NEXT_PUBLIC_SUPABASE_URL &&
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY &&
    process.env.SUPABASE_SERVICE_ROLE_KEY
  );
}
/** Cookie with the random value that ties a returning "Add to Discord" visit to this browser. */
export const ADD_SERVER_COOKIE = 'ssbu-add-server';
/** Cookie with the page to open once signing in is done. */
export const RETURN_COOKIE = 'ssbu-return';
/** Header the proxy sets to the page's own address. */
export const PATH_HEADER = 'x-ssbu-path';
/**
 * Gets the site's public origin. On Vercel, APP_URL is optional and falls back to the project's
 * production address, and a localhost APP_URL copied from .env.local is ignored.
 *
 * @returns The origin, with no trailing slash.
 * @throws {@link Error} Thrown in production if the address isn't https.
 */
export function appUrl() {
  const onVercel = process.env.VERCEL === '1';
  const production = process.env.VERCEL_PROJECT_PRODUCTION_URL;
  let value = process.env.APP_URL;
  // a localhost address is never right on Vercel, so use the production address instead
  if (onVercel && production && (!value || new URL(value).hostname === 'localhost'))
    value = `https://${production}`;
  const url = new URL(value || 'http://localhost:3000');
  if (
    process.env.NODE_ENV === 'production' &&
    url.protocol !== 'https:' &&
    url.hostname !== 'localhost'
  )
    throw new Error('APP_URL must use HTTPS in production.');
  return url.origin;
}
