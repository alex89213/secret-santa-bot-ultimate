/**
 * Description:  Keeps server names, icons, and people's names and pictures current with Discord.
 * Author:       Alex
 * Dependencies: server-only, server/supabase.ts, server/discord.ts
 * @packageDocumentation
 */
import 'server-only';
import { rpc } from './supabase';
import { DiscordRest, guildIcon } from './discord';
/** The most pages of 100 people to read from one server. */
const PAGES = 10;
/**
 * Reads the servers that haven't been checked for a while and saves what changed. The database
 * picks them and marks them as checked, so it's cheap to call on every visit. A server that can't
 * be read keeps its old names and pictures.
 */
export async function refreshServers(rest = new DiscordRest()) {
  const stale = await rpc<{ id: string; guild_id: string; people: string[] }[]>(
    'ssbu_claim_refresh',
    {},
  );
  for (const { id, guild_id, people } of stale) {
    try {
      const guild = await rest.guild(guild_id);
      const missing = new Set(people);
      const found: Awaited<ReturnType<DiscordRest['members']>>['members'] = [];
      let after: string | undefined;
      for (let page = 0; page < PAGES && missing.size; page++) {
        const { members, next } = await rest.members(guild_id, '', after);
        found.push(...members.filter((m) => missing.delete(m.discord_id)));
        if (!next) break;
        after = next;
      }
      await rpc('ssbu_save_refresh', {
        gid: id,
        server: { name: guild.name.slice(0, 80), icon: guildIcon(guild) },
        people: found,
      });
    } catch {
      // nothing here is urgent, so leave it for the next check
    }
  }
}
