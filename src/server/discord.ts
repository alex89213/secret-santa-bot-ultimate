/**
 * Description:  Small Discord REST client for reading servers and their members and sending DMs.
 * Author:       Alex
 * Dependencies: server-only, server/env.ts, domain/avatar.ts
 * @packageDocumentation
 */
import 'server-only';
import { env } from './env';
import { AVATAR_PATH, ICON_PATH } from '@/domain/avatar';
/**
 * A failed Discord request. `uncertain` means a message may have been sent even though no answer
 * came back, so sending it again could duplicate it.
 */
export class DiscordError extends Error {
  constructor(
    public status: number,
    public retryAfter = 0,
    public uncertain = false,
  ) {
    super(
      status === 403
        ? 'Discord denied access. Check bot installation, member intent, or the recipient’s DM settings.'
        : status === 429
          ? 'Discord rate limit reached. Try again after the cooldown.'
          : 'Discord could not complete the request.',
    );
  }
}
export type DiscordMember = {
  user: {
    id: string;
    username: string;
    global_name?: string | null;
    avatar?: string | null;
    bot?: boolean;
  };
  nick?: string | null;
  avatar?: string | null;
};
export type Guild = { id: string; name: string; icon?: string | null };
export type Application = {
  id: string;
  name: string;
  owner?: { id: string };
  /** Set when a Discord team owns the application instead of one person. */
  team: { owner_user_id: string } | null;
};
/** Gets the name Discord shows in a server: the nickname, then the display name, then the username. */
export function memberName(member: DiscordMember): string {
  return (member.nick || member.user.global_name || member.user.username).slice(0, 100);
}
/**
 * Gets the path of the picture Discord shows in a server: the server avatar, then the person's own.
 * Returns null for someone without a picture.
 */
export function memberAvatar(member: DiscordMember, guildId: string): string | null {
  const { user, avatar } = member;
  const path = avatar
    ? `guilds/${guildId}/users/${user.id}/avatars/${avatar}`
    : `avatars/${user.id}/${user.avatar}`;
  return AVATAR_PATH.test(path) ? path : null;
}
/** Gets the path of a server's icon, or null for a server without one. */
export function guildIcon({ id, icon }: Guild): string | null {
  const path = `icons/${id}/${icon}`;
  return ICON_PATH.test(path) ? path : null;
}
/**
 * Runs a Discord request and waits out rate limits that end before `deadline`, a time in
 * milliseconds. Throws the rate limit error when the wait would run past it.
 */
export async function waitOutLimits<T>(request: () => Promise<T>, deadline: number): Promise<T> {
  while (true) {
    try {
      return await request();
    } catch (error) {
      const wait = error instanceof DiscordError && error.status === 429 ? error.retryAfter : 0;
      if (!wait || Date.now() + wait * 1000 > deadline) throw error;
      await new Promise((resolve) => setTimeout(resolve, wait * 1000));
    }
  }
}
/**
 * Talks to Discord as the bot. The bot only uses these requests, so nothing has to stay running.
 */
export class DiscordRest {
  constructor(
    private token = env('DISCORD_BOT_TOKEN'),
    private transport: typeof fetch = fetch,
  ) {}
  /**
   * Sends a request to the Discord API.
   *
   * @param path - The path after `/api/v10`.
   * @param init - The request's settings.
   * @param idempotent - Set for a POST that is safe to repeat, such as opening a DM channel, so a
   * lost response isn't reported as a possibly sent message.
   * @returns The answer, or undefined when Discord sends none.
   * @throws {@link DiscordError} Thrown for any answer that isn't a success, or no answer in 12
   * seconds.
   */
  async request<T>(path: string, init: RequestInit = {}, idempotent = false): Promise<T> {
    const unsafe = init.method === 'POST' && !idempotent;
    let response: Response;
    try {
      response = await this.transport(`https://discord.com/api/v10${path}`, {
        ...init,
        cache: 'no-store',
        signal: AbortSignal.timeout(12000),
        headers: {
          Authorization: `Bot ${this.token}`,
          'Content-Type': 'application/json',
          'User-Agent': 'SecretSantaBotUltimate (https://github.com, 1.0)',
          ...init.headers,
        },
      });
    } catch {
      throw new DiscordError(0, 0, unsafe);
    }
    if (!response.ok) {
      let retry = 0;
      if (response.status === 429) {
        const data = await response.json().catch(() => ({ retry_after: 1 }));
        retry = Math.max(
          1,
          Math.ceil(Number(data.retry_after) || Number(response.headers.get('retry-after')) || 1),
        );
      }
      throw new DiscordError(response.status, retry, unsafe && response.status >= 500);
    }
    // discord answers some requests, such as leaving a server, with no body
    return (response.status === 204 ? undefined : await response.json()) as T;
  }
  /** Gets the bot's own application, whose id is the client id in the link that adds the bot. */
  application() {
    return this.request<Application>('/applications/@me');
  }
  guild(id: string) {
    return this.request<Guild>(`/guilds/${id}`);
  }
  /** Takes the bot out of a server. */
  leaveGuild(id: string) {
    return this.request<void>(`/users/@me/guilds/${id}`, { method: 'DELETE' });
  }
  member(guild: string, id: string) {
    return this.request<DiscordMember>(`/guilds/${guild}/members/${id}`);
  }
  /**
   * Gets up to 100 people in a server, without bots. Needs the Server Members Intent.
   *
   * @param guild - The server's id.
   * @param query - Text to search names for. Discord gives only one page of search results.
   * @param after - The id to continue from.
   * @returns The people, and the id to continue from when there are more.
   */
  async members(guild: string, query = '', after?: string) {
    const params = new URLSearchParams({ limit: '100' });
    if (query) params.set('query', query);
    else if (after) params.set('after', after);
    const raw = await this.request<DiscordMember[]>(
      `/guilds/${guild}/members${query ? '/search' : ''}?${params}`,
    );
    return {
      members: raw
        .filter((m) => !m.user.bot)
        .map((m) => ({
          discord_id: m.user.id,
          display_name: memberName(m),
          avatar: memberAvatar(m, guild),
        })),
      next: !query && raw.length === 100 ? raw.at(-1)!.user.id : null,
    };
  }
  /** Opens the DM channel with a person, or gets the one that's already open. */
  channel(recipientId: string) {
    return this.request<{ id: string }>(
      '/users/@me/channels',
      { method: 'POST', body: JSON.stringify({ recipient_id: recipientId }) },
      true,
    );
  }
  /**
   * Sends a message that can't ping anyone. Discord drops a second message with the same `nonce`
   * for a few minutes, so a repeated request doesn't send twice.
   */
  message(channelId: string, content: string, nonce: string, components?: unknown[]) {
    return this.request<{ id: string }>(`/channels/${channelId}/messages`, {
      method: 'POST',
      body: JSON.stringify({
        content,
        allowed_mentions: { parse: [] },
        nonce,
        enforce_nonce: true,
        ...(components ? { components } : {}),
      }),
    });
  }
  /** Replaces the text of a message the bot sent. The person doesn't get another notification. */
  edit(channelId: string, messageId: string, content: string) {
    return this.request<{ id: string }>(`/channels/${channelId}/messages/${messageId}`, {
      method: 'PATCH',
      body: JSON.stringify({ content, allowed_mentions: { parse: [] } }),
    });
  }
}
