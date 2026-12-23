/**
 * Description:  Tests the command endpoint's request checks, the sign-in callback and the "Add to
 *               Discord" routes.
 * Author:       Alex
 * Dependencies: vitest, next, app/api/command/route.ts, app/auth/callback/route.ts,
 *               app/auth/bot/route.ts, app/auth/bot/callback/route.ts
 * Usage:        npm test
 * @packageDocumentation
 */
import { it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
const mocks = vi.hoisted(() => ({
  actor: vi.fn(),
  execute: vi.fn(),
  exchange: vi.fn(),
  getUser: vi.fn(),
  signOut: vi.fn(),
  operation: vi.fn(),
  addServer: vi.fn(),
}));
vi.mock('@/server/supabase', () => ({
  actor: mocks.actor,
  operation: mocks.operation,
  AppError: class extends Error {
    constructor(
      message: string,
      public status = 400,
    ) {
      super(message);
    }
  },
  sessionClient: async () => ({
    auth: {
      exchangeCodeForSession: mocks.exchange,
      getUser: mocks.getUser,
      signOut: mocks.signOut,
    },
  }),
}));
vi.mock('@/server/service', () => ({
  execute: mocks.execute,
  addServer: mocks.addServer,
  matchesSecret: (a: string, b: string) => a === b,
}));
vi.mock('@/server/discord', () => ({
  DiscordError: class extends Error {},
  DiscordRest: class {
    application = async () => ({ id: '42', name: 'Bot' });
  },
}));
import { POST } from '@/app/api/command/route';
import { GET as callback } from '@/app/auth/callback/route';
import { GET as addToDiscord } from '@/app/auth/bot/route';
import { GET as added } from '@/app/auth/bot/callback/route';
beforeEach(() => {
  vi.clearAllMocks();
  process.env.APP_URL = 'http://localhost:3000';
});
const req = (body: unknown, origin = 'http://localhost:3000') =>
  new NextRequest('http://localhost:3000/api/command', {
    method: 'POST',
    headers: { origin, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
it('rejects cross-site requests before authentication and denies unlisted operations', async () => {
  expect((await POST(req({}, 'https://evil.test'))).status).toBe(403);
  expect(mocks.actor).not.toHaveBeenCalled();
  mocks.actor.mockResolvedValue({ id: 'user' });
  expect((await POST(req({ operation: 'draw_context', payload: {} }))).status).toBe(400);
  expect(mocks.execute).not.toHaveBeenCalled();
});
it('never echoes the request body or internal exception details', async () => {
  mocks.actor.mockResolvedValue({ id: 'user' });
  mocks.execute.mockRejectedValue(new Error('private assignment a -> b / secret token'));
  const response = await POST(req({ operation: 'context' }));
  expect(response.status).toBe(500);
  expect(await response.text()).not.toMatch(/assignment|token/);
});
it('accepts only verified Discord callbacks and ignores client redirect targets', async () => {
  mocks.exchange.mockResolvedValue({ error: null });
  mocks.getUser.mockResolvedValue({ data: { user: { identities: [{ provider: 'discord' }] } } });
  const response = await callback(
    new NextRequest('http://localhost:3000/auth/callback?code=test&next=https://evil.test'),
  );
  expect(response.headers.get('location')).toBe('http://localhost:3000/dashboard');
  expect(mocks.exchange).toHaveBeenCalledWith('test');
});
it('opens the page someone asked for before signing in, and never another site', async () => {
  mocks.exchange.mockResolvedValue({ error: null });
  mocks.getUser.mockResolvedValue({ data: { user: { identities: [{ provider: 'discord' }] } } });
  const visit = async (cookie: string, query = 'code=test') => {
    const request = new NextRequest(`http://localhost:3000/auth/callback?${query}`);
    request.cookies.set('ssbu-return', cookie);
    return (await callback(request)).headers.get('location');
  };
  expect(await visit('/exchanges/8d8d4baa-7801')).toBe(
    'http://localhost:3000/exchanges/8d8d4baa-7801',
  );
  expect(await visit('/wishlist?server=8d8d4baa')).toBe(
    'http://localhost:3000/wishlist?server=8d8d4baa',
  );
  for (const bad of ['//evil.test', 'https://evil.test', '/\\evil.test', '/auth/logout', '/api/x'])
    expect(await visit(bad)).toBe('http://localhost:3000/dashboard');
  // a failed sign-in should keep the page for the next try
  expect(await visit('/wishlist/abc', '')).toContain('next=%2Fwishlist%2Fabc');
});
it('clears non-Discord callback sessions and rejects invalid authorization codes', async () => {
  mocks.exchange.mockResolvedValue({ error: null });
  mocks.getUser.mockResolvedValue({ data: { user: { identities: [{ provider: 'email' }] } } });
  expect(
    (await callback(new NextRequest('http://localhost:3000/auth/callback?code=test'))).headers.get(
      'location',
    ),
  ).toContain('error=callback');
  expect(mocks.signOut).toHaveBeenCalled();
  mocks.exchange.mockResolvedValue({ error: new Error('bad code') });
  expect(
    (await callback(new NextRequest('http://localhost:3000/auth/callback?code=bad'))).headers.get(
      'location',
    ),
  ).toContain('error=callback');
});
it('sends only the owner to Discord, with a one-time state kept in a cookie', async () => {
  mocks.actor.mockResolvedValue({ id: 'user' });
  mocks.operation.mockResolvedValue({ owner: true });
  const response = await addToDiscord();
  const query = new URL(response.headers.get('location')!).searchParams;
  expect(Object.fromEntries(query)).toMatchObject({
    client_id: '42',
    scope: 'bot identify',
    response_type: 'code',
    redirect_uri: 'http://localhost:3000/auth/bot/callback',
  });
  const cookie = response.cookies.get('ssbu-add-server');
  expect(cookie).toMatchObject({ value: query.get('state'), httpOnly: true, sameSite: 'lax' });
  mocks.operation.mockRejectedValue(new Error('owner access required'));
  expect((await addToDiscord()).headers.get('location')).toBe(
    'http://localhost:3000/servers?add=unavailable',
  );
});
it('adds a server only for the browser that asked, then opens its people', async () => {
  const visit = async (query: string, cookie?: string) =>
    (
      await added(
        new NextRequest(`http://localhost:3000/auth/bot/callback?${query}`, {
          headers: cookie ? { cookie: `ssbu-add-server=${cookie}` } : {},
        }),
      )
    ).headers.get('location');
  // a link from another site has no matching cookie, so nothing should be added
  expect(await visit('guild_id=1&state=forged')).toContain('add=expired');
  expect(await visit('guild_id=1&state=forged', 'real')).toContain('add=expired');
  expect(await visit('guild_id=1', 'real')).toContain('add=expired');
  expect(await visit('error=access_denied&state=real', 'real')).toContain('add=canceled');
  expect(mocks.addServer).not.toHaveBeenCalled();
  mocks.actor.mockResolvedValue({ id: 'user' });
  mocks.addServer.mockResolvedValueOnce({ id: 'g', existing: false });
  expect(await visit('guild_id=1&state=real', 'real')).toBe(
    'http://localhost:3000/servers/g?tab=people',
  );
  expect(mocks.addServer).toHaveBeenCalledWith({ id: 'user' }, '1');
  mocks.addServer.mockRejectedValueOnce(new Error('bot is not there'));
  expect(await visit('guild_id=1&state=real', 'real')).toContain('add=failed');
});
