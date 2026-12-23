/**
 * Description: Rules for the paths of Discord avatars and server icons, such as
 *              `avatars/USER/HASH`, and the image address for one.
 * Author:      Alex
 * @packageDocumentation
 */
/** Matches a person's own avatar or their avatar in one server. The database checks the same rule. */
export const AVATAR_PATH =
  /^(avatars\/\d{17,20}|guilds\/\d{17,20}\/users\/\d{17,20}\/avatars)\/(a_)?[0-9a-f]+$/;
/** Matches a server's icon. The database checks the same rule. */
export const ICON_PATH = /^icons\/\d{17,20}\/(a_)?[0-9a-f]+$/;
/**
 * Gets the image address for an avatar or icon path. Discord only accepts sizes that are powers of
 * two.
 */
export function avatarUrl(path: string, size: 64 | 128): string {
  return `https://cdn.discordapp.com/${path}.webp?size=${size}`;
}
