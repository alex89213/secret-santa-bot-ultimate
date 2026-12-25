/**
 * Description:  Browser test of the whole workflow at desktop and phone sizes, with Discord mocked.
 * Author:       Alex
 * Dependencies: @playwright/test, @supabase/supabase-js, pg, node:crypto, node:fs
 * Usage:        npm run test:e2e
 * @packageDocumentation
 */
import { test, expect } from '@playwright/test';
import { createClient } from '@supabase/supabase-js';
import { Pool } from 'pg';
import { randomUUID } from 'node:crypto';
import { mkdirSync } from 'node:fs';
const apiUrl = process.env.NEXT_PUBLIC_SUPABASE_URL ?? '';
if (apiUrl !== 'http://127.0.0.1:54321')
  throw new Error('E2E tests run exclusively against isolated local Supabase.');
const supabase = createClient(apiUrl, process.env.SUPABASE_SERVICE_ROLE_KEY!, {
  auth: { persistSession: false },
});
const pool = new Pool({
  connectionString: 'postgresql://postgres:postgres@127.0.0.1:54322/postgres',
});
let uid = '',
  groupId = '',
  exchangeId = '';
let accessToken = '',
  refreshToken = '';
const discordId = '710000000000000001',
  otherIds = ['710000000000000002', '710000000000000003', '710000000000000004'];
const otherGroupId = randomUUID();
/** Removes a server that has people but no exchanges. */
async function removeGroup(id: string) {
  await pool.query('delete from public.ssbu_group_members where group_id=$1', [id]);
  await pool.query('delete from public.ssbu_groups where id=$1', [id]);
}
test.beforeAll(async () => {
  if ((await pool.query('select count(*)::int n from public.ssbu_instance_roles')).rows[0].n)
    throw new Error(
      'E2E first-owner test requires an unclaimed isolated local instance. Existing data will not be removed.',
    );
  const email = `ssbu-e2e-${randomUUID()}@example.test`;
  const result = await supabase.auth.admin.createUser({
    email,
    email_confirm: true,
    user_metadata: { full_name: 'Alex Winter' },
  });
  if (result.error) throw result.error;
  uid = result.data.user.id;
  await pool.query(
    "insert into auth.identities(id,user_id,provider_id,provider,identity_data,created_at,updated_at,last_sign_in_at) values($1,$2,$3,'discord',$4,now(),now(),now())",
    [randomUUID(), uid, discordId, JSON.stringify({ sub: discordId })],
  );
  // make a test session directly, since the app itself only offers Discord sign-in
  const link = await supabase.auth.admin.generateLink({ type: 'magiclink', email });
  if (link.error) throw link.error;
  const anon = createClient(apiUrl, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!, {
    auth: { persistSession: false },
  });
  const session = await anon.auth.verifyOtp({
    token_hash: link.data.properties.hashed_token,
    type: 'magiclink',
  });
  if (session.error) throw session.error;
  accessToken = session.data.session!.access_token;
  refreshToken = session.data.session!.refresh_token;
});
test.afterAll(async () => {
  await removeGroup(otherGroupId);
  if (groupId) {
    for (const table of ['ssbu_notification_deliveries', 'ssbu_draw_reports'])
      await pool.query(
        `delete from public.${table} where exchange_id in (select id from public.ssbu_exchanges where group_id=$1)`,
        [groupId],
      );
    for (const table of ['candidates', 'history_audit'])
      await pool.query(
        `delete from ssbu_private.${table} where exchange_id in (select id from public.ssbu_exchanges where group_id=$1)`,
        [groupId],
      );
    for (const table of [
      'ssbu_assignments',
      'ssbu_historical_assignments',
      'ssbu_exchange_participants',
      'ssbu_exchanges',
      'ssbu_group_members',
    ])
      await pool.query(`delete from public.${table} where group_id=$1`, [groupId]);
    await pool.query('delete from public.ssbu_groups where id=$1', [groupId]);
  }
  if (uid) {
    await pool.query('delete from public.ssbu_instance_roles where user_id=$1', [uid]);
    await pool.query('delete from public.ssbu_profiles where id=$1', [uid]);
    await pool.query("delete from auth.identities where user_id=$1 and provider='discord'", [uid]);
    await supabase.auth.admin.deleteUser(uid);
  }
  await pool.end();
});
const noSideScroll = (page: import('@playwright/test').Page) =>
  page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);
test('desktop and mobile private exchange workflow', async ({ page, context }) => {
  mkdirSync('output/playwright', { recursive: true });
  await page.goto('/login');
  await expect(page.getByRole('heading', { name: 'Secret Santa' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Sign in with Discord' })).toBeVisible();
  await page.screenshot({ path: 'output/playwright/login-desktop.png', fullPage: true });
  // the site should follow the device by default, and its own setting should win either way
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const motion = page.getByLabel('Animations', { exact: true });
  const duration = () =>
    page
      .locator('.twinkle')
      .first()
      .evaluate((el) => Number.parseFloat(getComputedStyle(el).animationDuration));
  await expect(motion).toHaveValue('system');
  await expect.poll(duration).toBeLessThan(0.001);
  await motion.selectOption('on');
  await expect.poll(duration).toBe(4.15);
  await page.reload();
  await expect(motion).toHaveValue('on');
  await expect.poll(duration).toBe(4.15);
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await motion.selectOption('off');
  await expect.poll(duration).toBeLessThan(0.001);
  await motion.selectOption('system');
  await page.setViewportSize({ width: 390, height: 844 });
  expect(await noSideScroll(page)).toBe(true);
  await page.screenshot({ path: 'output/playwright/login-mobile.png', fullPage: true });
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto('/dashboard');
  await expect(page).toHaveURL(/\/login$/);
  // supabase ssr keeps the session as base64url json in an HttpOnly cookie
  const value =
    'base64-' +
    Buffer.from(
      JSON.stringify({
        access_token: accessToken,
        refresh_token: refreshToken,
        expires_at: Math.floor(Date.now() / 1000) + 3600,
        token_type: 'bearer',
        user: { id: uid },
      }),
    ).toString('base64url');
  await context.addCookies([
    {
      name: 'sb-127-auth-token',
      value,
      domain: 'localhost',
      path: '/',
      httpOnly: true,
      sameSite: 'Lax',
    },
  ]);
  // without a Discord connection nobody can be matched to the bot, so the site stays unclaimed
  await page.goto('/dashboard');
  await expect(page.getByText('This site has no owner yet.')).toBeVisible();
  await pool.query('select public.ssbu_claim_owner($1)', [uid]);
  await page.goto('/servers');
  await expect(page.getByRole('heading', { name: 'Add a Discord server' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Add to Discord' })).toHaveAttribute(
    'href',
    '/auth/bot',
  );
  groupId = randomUUID();
  await pool.query(
    'insert into public.ssbu_groups(id,name,guild_id,created_by) values($1,$2,$3,$4)',
    [groupId, 'The Fireside Club', '720000000000000001', uid],
  );
  for (const [i, did] of [discordId, ...otherIds].entries())
    await pool.query(
      'insert into public.ssbu_group_members(group_id,discord_id,display_name,role) values($1,$2,$3,$4)',
      [
        groupId,
        did,
        ['Alex Winter', 'Sam Evergreen', 'Jordan Frost', 'Taylor Snow'][i],
        i === 0 ? 'admin' : 'member',
      ],
    );
  // an address from before servers had their own should still work
  await page.goto(`/groups/${groupId}`);
  await expect(page).toHaveURL(new RegExp(`/servers/${groupId}$`));
  let joined = false,
    memberRequests = 0,
    deliveryBatches = 0,
    reminders = 0;
  const roster = [{ discord_id: '710000000000000005', display_name: 'Robin Pine', avatar: null }];
  await page.route('**/api/command', async (route) => {
    const body = route.request().postDataJSON();
    if (body.operation === 'discord_members') {
      memberRequests++;
      const people = joined
        ? [
            ...roster,
            { discord_id: '710000000000000006', display_name: 'Casey Newjoin', avatar: null },
          ]
        : roster;
      const matches = people.filter((p) =>
        p.display_name.toLowerCase().includes(String(body.payload.query ?? '').toLowerCase()),
      );
      await route.fulfill({ json: { data: { members: matches, next: null } } });
    } else if (
      body.operation === 'member_save' &&
      ['710000000000000005', '710000000000000006'].includes(body.payload.discord_id)
    ) {
      await pool.query(
        'insert into public.ssbu_group_members(group_id,discord_id,display_name) values($1,$2,$3) on conflict(group_id,discord_id) do update set active=true',
        [groupId, body.payload.discord_id, body.payload.display_name],
      );
      await route.fulfill({ json: { data: { saved: true } } });
    } else if (body.operation === 'wishlist_remind') {
      // pretend every reminder was delivered, without contacting Discord
      reminders++;
      await route.fulfill({
        json: {
          data: {
            sent: ['Alex Winter', 'Jordan Frost', 'Sam Evergreen', 'Taylor Snow'],
            failed: [],
            waiting: 0,
          },
        },
      });
    } else if (body.operation === 'question_ask') {
      // save the question, but pretend its DM went out
      await pool.query('select public.ssbu_question_ask($1,$2::jsonb)', [
        uid,
        JSON.stringify(body.payload),
      ]);
      await route.fulfill({ json: { data: { delivered: true } } });
    } else if (body.operation === 'question_answer') {
      await pool.query('select public.ssbu_question_answer($1,$2::jsonb)', [
        uid,
        JSON.stringify(body.payload),
      ]);
      await route.fulfill({ json: { data: { answered: true } } });
    } else if (['notifications_send', 'notifications_process'].includes(body.operation)) {
      // mark one delivery sent per batch so the progress loop runs without contacting Discord
      if (body.operation === 'notifications_send')
        await pool.query('select public.ssbu_notifications_queue($1,$2::jsonb)', [
          uid,
          JSON.stringify(body.payload),
        ]);
      deliveryBatches++;
      await pool.query(
        "update public.ssbu_notification_deliveries set status='sent',sent_at=now(),attempts=attempts+1 where id=(select id from public.ssbu_notification_deliveries where exchange_id=$1 and status='pending' order by id limit 1)",
        [exchangeId],
      );
      const result = await pool.query('select public.ssbu_delivery_progress($1,$2) data', [
        uid,
        exchangeId,
      ]);
      await route.fulfill({ json: { data: result.rows[0].data } });
    } else await route.continue();
  });
  await page.clock.install();
  // a server with nothing going on should suggest starting an exchange
  await expect(page.getByText('Ready for the first one')).toBeVisible();
  // the people page should load the live Discord list, poll, search and add people
  await page.getByRole('link', { name: 'Edit people' }).click();
  await expect(page).toHaveURL(/\?tab=people$/, { timeout: 30000 });
  await expect(page.getByRole('checkbox', { name: /Robin Pine/ })).toBeVisible();
  await page.getByRole('checkbox', { name: /Robin Pine/ }).check();
  joined = true;
  await page.clock.fastForward(30001);
  await expect(page.getByRole('checkbox', { name: /Casey Newjoin/ })).toBeVisible();
  await expect(page.getByRole('checkbox', { name: /Robin Pine/ })).toBeChecked();
  const calls = memberRequests;
  await page.getByRole('button', { name: 'Refresh', exact: true }).click();
  await expect.poll(() => memberRequests).toBeGreaterThan(calls);
  const beforeFocus = memberRequests;
  await expect(page.getByRole('button', { name: 'Refresh', exact: true })).toBeEnabled();
  await page.evaluate(() => window.dispatchEvent(new Event('focus')));
  await expect.poll(() => memberRequests).toBeGreaterThan(beforeFocus);
  await page.getByLabel('Search Discord members').fill('Casey');
  await page.clock.fastForward(350);
  await expect(page.getByRole('checkbox', { name: /Robin Pine/ })).not.toBeVisible();
  await page.getByRole('checkbox', { name: /Casey Newjoin/ }).check();
  await page.getByRole('button', { name: 'Add 2 people' }).click();
  await expect(page.getByText('Added.', { exact: true })).toBeVisible();
  await page.getByLabel('Search Discord members').fill('');
  await page.clock.fastForward(10);
  await expect(page.getByRole('checkbox', { name: /Robin Pine/ })).toBeDisabled();
  await page.setViewportSize({ width: 390, height: 844 });
  expect(await noSideScroll(page)).toBe(true);
  await page.screenshot({ path: 'output/playwright/people-mobile.png', fullPage: true });
  await page.setViewportSize({ width: 1440, height: 1000 });
  // the new exchange form should have no year field and no placeholder text
  await page
    .getByRole('navigation', { name: 'Breadcrumbs' })
    .getByRole('link', { name: 'The Fireside Club' })
    .click();
  await expect(page).toHaveURL(new RegExp(`/servers/${groupId}$`));
  await expect(page.getByText('Robin Pine')).toBeVisible();
  // keeping two people apart should stick, and show up when names are drawn
  await page.getByRole('button', { name: 'Keep people apart' }).click();
  await page.getByRole('button', { name: 'Alex Winter', exact: true }).click();
  await page.getByRole('button', { name: 'Jordan Frost', exact: true }).click();
  await page.getByRole('button', { name: 'Keep 2 apart' }).click();
  await expect(page.getByText('Alex Winter and Jordan Frost', { exact: true })).toBeVisible();
  await page.reload();
  await expect(page.getByText('Alex Winter and Jordan Frost', { exact: true })).toBeVisible();
  await page.getByRole('link', { name: 'Start an exchange' }).click();
  await expect(page.getByRole('heading', { name: 'New exchange' })).toBeVisible();
  expect(await page.locator('form [placeholder]').count()).toBe(0);
  await expect(page.getByLabel('Year')).toHaveCount(0);
  await page.getByLabel('Name', { exact: true }).fill('Winter Exchange 2026');
  await page.getByLabel('Budget amount').fill('35');
  await page.getByRole('button', { name: 'Create exchange' }).click();
  // the first run compiles this page, which can take a while
  await expect(page).toHaveURL(/\/manage$/, { timeout: 30000 });
  exchangeId = page.url().split('/').at(-2)!;
  for (const name of ['Alex Winter', 'Sam Evergreen', 'Jordan Frost', 'Taylor Snow'])
    await page.getByRole('checkbox', { name, exact: true }).check();
  await page.getByRole('button', { name: 'Save people' }).click();
  await expect(page.getByRole('button', { name: 'Save people' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Draw names' }).click();
  await expect(
    page.getByText('Everyone gives and gets one gift, with no repeats from past years.'),
  ).toBeVisible();
  await expect(page.getByText('Kept apart: Alex Winter and Jordan Frost.')).toBeVisible();
  // check matches should reveal only what was asked for
  const chainResponses: unknown[] = [];
  page.on('response', async (response) => {
    if (response.url().endsWith('/api/command')) {
      const req = response.request().postDataJSON();
      if (req?.operation === 'chain') chainResponses.push(await response.json());
    }
  });
  const shown = (i: number) =>
    (chainResponses[i] as { data: { connections: unknown[] } }).data.connections;
  await page.getByRole('button', { name: 'Show my match' }).click();
  await expect(page.getByRole('button', { name: 'Hide matches' })).toBeVisible();
  await expect.poll(() => chainResponses.length).toBe(1);
  expect(shown(0)).toHaveLength(1);
  // two of four matches give away the rest, so they should need a second confirmation
  await expect(page.getByRole('button', { name: 'One more' })).toHaveCount(0);
  await page.getByLabel('How many matches to show').fill('2');
  await expect(page.getByRole('button', { name: 'Show 2' })).toBeDisabled();
  await page.getByLabel(/work out the entire circle/).check();
  await page.getByRole('button', { name: 'Show 2' }).click();
  await expect.poll(() => chainResponses.length).toBe(2);
  expect(shown(1)).toHaveLength(2);
  await page.getByLabel('How many matches to show').fill('4');
  await expect(page.getByRole('button', { name: 'Show 4' })).toBeDisabled();
  await page.getByRole('button', { name: 'Hide matches' }).click();
  await expect(page.getByText('Nothing shown yet.')).not.toBeVisible();
  expect(
    (
      await pool.query(
        'select count(*)::int n from public.ssbu_notification_deliveries where exchange_id=$1',
        [exchangeId],
      )
    ).rows[0].n,
  ).toBe(0);
  await page.getByRole('button', { name: 'Redraw' }).click();
  await expect(page.getByRole('button', { name: 'Lock in matches' })).toBeEnabled();
  await expect(page.getByRole('button', { name: 'Show my match' })).toBeVisible();
  await page.getByRole('button', { name: 'Lock in matches' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Lock in', exact: true }).click();
  // the admin page should never carry the admin's own match, not even in its source
  await expect(page.getByRole('link', { name: 'Open your own match' })).toBeVisible();
  const own = (
    await pool.query(
      'select a.recipient, r.display_name from public.ssbu_assignments a join public.ssbu_group_members g on g.id=a.giver join public.ssbu_group_members r on r.id=a.recipient where a.exchange_id=$1 and g.discord_id=$2',
      [exchangeId, discordId],
    )
  ).rows[0];
  const source = await (await page.request.get(`/exchanges/${exchangeId}/manage`)).text();
  expect(source).toContain('Your own match');
  expect(source).not.toContain('wishlist\\":[');
  expect(source).toContain('recipient\\":null');
  // the address in match DMs should open the match, face down until the tag is turned over
  await page.goto(`/exchanges/${exchangeId}`);
  await expect(page.getByRole('heading', { name: 'Exchange settings' })).toHaveCount(0);
  await page.getByRole('button', { name: /^Your match is in/ }).click();
  await expect(
    page.getByRole('button', { name: `You’re giving to ${own.display_name}` }),
  ).toBeVisible();
  await page.getByRole('link', { name: 'Manage', exact: true }).click();
  await expect(page).toHaveURL(/\/manage$/);
  await page.getByRole('button', { name: 'Check matches' }).click();
  expect(deliveryBatches).toBe(0);
  await page.getByRole('button', { name: 'Show my match' }).click();
  await expect.poll(() => chainResponses.length).toBe(3);
  expect(shown(2)).toHaveLength(1);
  await page.getByRole('button', { name: 'Hide matches' }).click();
  // one confirmed send should work through every batch
  await page.getByRole('button', { name: 'Send everyone their match' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Send', exact: true }).click();
  await expect(page.getByText(/^Sending… \d+ of 4 sent\.$/)).toBeVisible();
  const sentRows = page.locator('.people-table tbody tr', { hasText: /Sent$/ });
  for (let batch = 2; batch <= 4; batch++) {
    await page.clock.runFor(1200);
    await expect.poll(() => deliveryBatches).toBe(batch);
    await expect(sentRows).toHaveCount(batch);
  }
  await expect(
    page.getByText('All 4 sent. Next up is opening gifts.', { exact: true }),
  ).toBeVisible();
  await expect(page.getByRole('button', { name: 'Send everyone their match' })).toHaveCount(0);
  // nobody has a wishlist yet, so the admin should be able to remind all four
  await page.getByRole('button', { name: 'Remind 4 about wishlists' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Send reminders' }).click();
  await expect(page.getByText('Sent 4 reminders.')).toBeVisible();
  expect(reminders).toBe(1);
  expect(
    (
      await pool.query(
        'select count(*)::int n from public.ssbu_notification_deliveries where exchange_id=$1',
        [exchangeId],
      )
    ).rows[0].n,
  ).toBe(4);
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.screenshot({ path: 'output/playwright/exchange-desktop.png', fullPage: true });
  await page.setViewportSize({ width: 390, height: 844 });
  expect(await noSideScroll(page)).toBe(true);
  await page.screenshot({ path: 'output/playwright/exchange-mobile.png', fullPage: true });
  await page.setViewportSize({ width: 1440, height: 1000 });
  // the party page should pick people one by one and reveal only the person whose box was opened
  const reveals: { member_id: string; giver: string }[] = [];
  page.on('response', async (response) => {
    if (!response.url().endsWith('/api/command')) return;
    const req = response.request().postDataJSON();
    if (req?.operation === 'party_reveal')
      reveals.push({ ...req.payload, ...(await response.json()).data });
  });
  await page.getByRole('link', { name: 'Open the party page' }).click();
  await page.getByRole('button', { name: 'Start the party' }).click();
  await page.getByRole('button', { name: 'Spin', exact: true }).click();
  await expect(page.getByText('It’s your turn')).toBeVisible({ timeout: 15000 });
  expect(reveals).toHaveLength(0);
  await page.getByRole('button', { name: 'Open the box', exact: true }).click();
  await expect(page.getByText(/’s Secret Santa was$/)).toBeVisible();
  await expect(page.getByText('1 of 4 finished')).toBeVisible();
  expect(reveals).toHaveLength(1);
  expect(
    (
      await pool.query(
        'select giver from public.ssbu_assignments where exchange_id=$1 and recipient=$2',
        [exchangeId, reveals[0].member_id],
      )
    ).rows[0].giver,
  ).toBe(reveals[0].giver);
  // the person whose box was opened should not come up again
  await page.getByRole('button', { name: 'Next person' }).click();
  const remaining = page.getByRole('list', { name: 'Still to open a gift' }).locator('li');
  for (const count of [3, 2, 1]) {
    await expect(remaining).toHaveCount(count);
    await page
      .getByRole('button', { name: count === 1 ? 'Last one' : 'Spin', exact: true })
      .click();
    await page.getByRole('button', { name: 'Skip the reveal' }).click({ timeout: 15000 });
  }
  await page.getByRole('button', { name: 'Show the whole circle' }).click();
  await expect(page.locator('.garland .tied')).toHaveCount(4);
  expect(reveals).toHaveLength(1);
  // a reload should start a new party with nothing saved
  await page.reload();
  await page.getByRole('button', { name: 'Start the party' }).click();
  await expect(page.getByText('0 of 4 finished')).toBeVisible();
  await expect(remaining).toHaveCount(4);
  expect(
    await page.evaluate(() =>
      Object.keys(localStorage).filter((key) => key.startsWith('ssbu-party-')),
    ),
  ).toEqual([]);
  // a past year should accept someone who is no longer in the server
  await page.goto(`/servers/${groupId}`);
  await expect(page.getByRole('link', { name: 'Go to the party' })).toBeVisible();
  await page.screenshot({ path: 'output/playwright/server-desktop.png', fullPage: true });
  await page.getByRole('link', { name: 'Add a past year' }).click();
  // refreshing should keep the form open
  await expect(page).toHaveURL(/\?tab=year$/);
  await page.reload();
  await page.getByLabel('Name', { exact: true }).fill('Christmas 2025');
  await page.getByRole('button', { name: 'Alex Winter' }).click();
  await page.getByRole('button', { name: 'Sam Evergreen' }).click();
  await page.getByRole('button', { name: /not in the server/ }).click();
  await page.locator('#past-person-name').fill('Grandpa Joe');
  await page.getByRole('button', { name: 'Add', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Grandpa Joe Past only' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  // answering for one person should move on to whoever they gave to
  const ask = (name: string) => page.getByRole('group', { name: `Who did ${name} give to?` });
  await ask('Alex Winter').getByRole('button', { name: 'Sam Evergreen' }).click();
  await expect(page.getByText(/^Partial: 1 of 3/)).toBeVisible();
  await ask('Sam Evergreen').getByRole('button', { name: 'Grandpa Joe' }).click();
  await ask('Grandpa Joe').getByRole('button', { name: 'Alex Winter' }).click();
  await expect(page.getByText('Complete: one circle of 3 people.')).toBeVisible();
  await page.setViewportSize({ width: 390, height: 844 });
  expect(await noSideScroll(page)).toBe(true);
  await page.screenshot({ path: 'output/playwright/past-year-mobile.png', fullPage: true });
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.screenshot({ path: 'output/playwright/past-year-desktop.png', fullPage: true });
  await page.getByRole('button', { name: 'Save past year' }).click();
  await expect(page.getByRole('link', { name: 'Edit Christmas 2025' })).toBeVisible();
  expect(
    (
      await pool.query(
        "select past_only, active, discord_id from public.ssbu_group_members where group_id=$1 and display_name='Grandpa Joe'",
        [groupId],
      )
    ).rows[0],
  ).toEqual({ past_only: true, active: false, discord_id: null });
  // editing a past year should start from its saved matches
  await page.getByRole('link', { name: 'Edit Christmas 2025' }).click();
  await page.getByRole('button', { name: 'Edit this year' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Show and edit' }).click();
  await expect(page.getByText('Complete: one circle of 3 people.')).toBeVisible();
  await page.getByRole('list').getByRole('button', { name: 'Sam Evergreen' }).click();
  await ask('Sam Evergreen').getByRole('button', { name: 'Clear this match' }).click();
  await page.getByRole('button', { name: 'Save changes' }).click();
  await expect(page.getByText('Partial', { exact: true })).toBeVisible();
  // the wishlist should be numbered and reorderable, with no priority labels
  await page.getByRole('link', { name: 'Wishlist', exact: true }).click();
  await expect(page).toHaveURL(new RegExp(`/wishlist/${groupId}$`));
  await page.getByLabel('What would you love?').fill('Scarf');
  await page.getByRole('button', { name: 'Add', exact: true }).click();
  await page.getByRole('button', { name: 'Edit Scarf' }).click();
  await page.getByLabel('What is it?').fill('Cozy wool scarf');
  await page.getByLabel(/Details/).fill('Forest green, if you find one.');
  await page.getByLabel(/Rough price/).fill('25');
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.getByText('Cozy wool scarf', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Edit Cozy wool scarf' }).click();
  await page.getByLabel('What is it?').fill('Cozy forest-green scarf');
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.getByText('Cozy forest-green scarf', { exact: true })).toBeVisible();
  const wishes = page.locator('.letter-wishes .title');
  const more = page.getByLabel('What else?');
  let finishSaving = () => {};
  const held = new Promise<void>((resolve) => (finishSaving = resolve));
  await page.route(
    '**/api/command',
    async (route) => {
      await held;
      await route.fallback();
    },
    { times: 1 },
  );
  await more.fill('Board game');
  await page.getByRole('button', { name: 'Add', exact: true }).click();
  // a wish typed while the last one saves should stay in the box
  await more.fill('Socks');
  finishSaving();
  await expect(wishes).toHaveText(['Cozy forest-green scarf', 'Board game']);
  await expect(more).toHaveValue('Socks');
  await page.getByRole('button', { name: 'Add', exact: true }).click();
  await expect(wishes).toHaveText(['Cozy forest-green scarf', 'Board game', 'Socks']);
  // the arrow keys should keep moving the same wish
  await page.getByRole('button', { name: /^Move Cozy forest-green scarf/ }).focus();
  await page.keyboard.press('ArrowDown');
  await expect(wishes).toHaveText(['Board game', 'Cozy forest-green scarf', 'Socks']);
  await expect(page.getByRole('button', { name: /^Move Cozy forest-green scarf/ })).toBeFocused();
  // dragging the dots should do the same, and the order should be saved
  const from = (await page.getByRole('button', { name: /^Move Socks/ }).boundingBox())!;
  // aim for the top of the list, since the wishes may still be sliding from the last move
  const to = (await page.locator('.letter-wishes').boundingBox())!;
  await page.mouse.move(from.x + 20, from.y + 20);
  await page.mouse.down();
  await page.mouse.move(to.x + 20, to.y, { steps: 12 });
  await page.mouse.up();
  await expect(wishes).toHaveText(['Socks', 'Board game', 'Cozy forest-green scarf']);
  await expect
    .poll(async () =>
      (
        await pool.query(
          'select w.title from public.ssbu_wishlist_items w join public.ssbu_group_members m on m.id=w.member_id where m.discord_id=$1 order by w.position',
          [discordId],
        )
      ).rows.map((r) => r.title),
    )
    .toEqual(['Socks', 'Board game', 'Cozy forest-green scarf']);
  // removing a wish should ask first
  await page.getByRole('button', { name: 'Edit Socks' }).click();
  await page.getByRole('button', { name: 'Remove this wish' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Remove', exact: true }).click();
  await expect(wishes).toHaveText(['Board game', 'Cozy forest-green scarf']);
  await expect(page.getByText(/Top wish|Nice to have|Would love/)).toHaveCount(0);
  // a second server should come with its own empty list
  await pool.query(
    'insert into public.ssbu_groups(id,name,guild_id,created_by) values($1,$2,$3,$4)',
    [otherGroupId, 'The Book Club', '720000000000000002', uid],
  );
  await pool.query(
    'insert into public.ssbu_group_members(group_id,discord_id,display_name) values($1,$2,$3)',
    [otherGroupId, discordId, 'Alex Winter'],
  );
  // the wishlist that opens first should be for the exchange on Home, not the first server by name
  await page.goto('/wishlist');
  await expect(page).toHaveURL(new RegExp(`/wishlist/${groupId}$`));
  await expect(page.getByRole('heading', { name: 'Wishlist for The Fireside Club' })).toBeVisible();
  const servers = page.getByRole('navigation', { name: 'Your servers' });
  await expect(servers.getByRole('link', { name: 'The Fireside Club' })).toHaveAttribute(
    'aria-current',
    'page',
  );
  await servers.getByRole('link', { name: 'The Book Club' }).click();
  await page.getByLabel('What would you love?').fill('Reading lamp');
  await page.getByRole('button', { name: 'Add', exact: true }).click();
  await expect(wishes).toHaveText(['Reading lamp']);
  await expect(servers.getByRole('link', { name: 'The Book Club' })).toContainText('1 wish');
  // an address from an older reminder DM should open the same list
  await page.goto(`/wishlist?server=${otherGroupId}`);
  await expect(page).toHaveURL(new RegExp(`/wishlist/${otherGroupId}$`));
  await expect(wishes).toHaveText(['Reading lamp']);
  await page.screenshot({ path: 'output/playwright/wishlist-servers.png', fullPage: true });
  await servers.getByRole('link', { name: 'The Fireside Club' }).click();
  await expect(wishes).toHaveText(['Board game', 'Cozy forest-green scarf']);
  // someone in two exchanges should be able to switch between them on Home
  const swapId = randomUUID();
  await pool.query(
    "insert into public.ssbu_exchanges(id,group_id,name,sequence,opens_on) values($1,$2,'Book swap',1,'2031-01-05')",
    [swapId, otherGroupId],
  );
  await pool.query(
    'insert into public.ssbu_exchange_participants(exchange_id,group_id,member_id) select $1,group_id,id from public.ssbu_group_members where group_id=$2',
    [swapId, otherGroupId],
  );
  await page.goto('/dashboard');
  await expect(page.getByRole('heading', { name: 'Winter Exchange 2026' })).toBeVisible();
  const switcher = page.getByRole('navigation', { name: 'Your exchanges' });
  await expect(switcher.getByRole('link')).toHaveCount(2);
  await switcher.getByRole('link', { name: /Book swap/ }).click();
  await expect(page).toHaveURL(new RegExp(`/exchanges/${swapId}$`));
  await expect(page.getByRole('heading', { name: 'Book swap' })).toBeVisible();
  await expect(page.locator('.mountain').getByRole('listitem')).toHaveCount(1);
  // both tabs should stay with the exchange that was open
  await page.getByRole('link', { name: 'Wishlist', exact: true }).click();
  await expect(page).toHaveURL(new RegExp(`/wishlist/${otherGroupId}$`));
  await page.getByRole('link', { name: 'Home', exact: true }).click();
  await expect(page).toHaveURL(new RegExp(`/exchanges/${swapId}$`));
  await page.setViewportSize({ width: 390, height: 844 });
  expect(await noSideScroll(page)).toBe(true);
  await page.screenshot({ path: 'output/playwright/two-exchanges-mobile.png', fullPage: true });
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.screenshot({ path: 'output/playwright/two-exchanges-desktop.png', fullPage: true });
  await pool.query('delete from public.ssbu_exchange_participants where exchange_id=$1', [swapId]);
  await pool.query('delete from public.ssbu_exchanges where id=$1', [swapId]);
  await removeGroup(otherGroupId);
  // home should show the whole exchange, with the date the admin sets
  await page.goto(`/exchanges/${exchangeId}/manage`);
  await page.getByRole('button', { name: 'Add a date' }).click();
  await page.getByLabel('Date', { exact: true }).fill('2030-12-25');
  await page.getByLabel('Time', { exact: true }).fill('18:00');
  await page.getByLabel(/Where/).fill('The cabin');
  await page.getByRole('button', { name: 'Save date and place' }).click();
  await expect(page.getByText('Wednesday, December 25 at 6 PM, The cabin').first()).toBeVisible();
  // changing the budget should be possible after matches are locked in, but not the repeat rule
  await page.getByRole('button', { name: 'Open settings' }).click();
  await expect(page.getByText('Repeat rule')).toHaveCount(0);
  await page.getByLabel('Budget amount').fill('45');
  await page.getByRole('button', { name: 'Save settings' }).click();
  await expect(page.getByText('4 people, $45 budget', { exact: false })).toBeVisible();
  await page.getByRole('link', { name: 'Home', exact: true }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
  await expect(page.getByRole('heading', { name: 'Winter Exchange 2026' })).toBeVisible();
  // everyone in the exchange should be standing on the mountain
  const mountain = page.locator('.mountain');
  await expect(mountain.getByRole('listitem')).toHaveCount(4);
  // the page should have one snowfall, and the mountain should reach the footer
  await expect(page.locator('canvas.snowfall')).toHaveCount(1);
  await expect(page.locator('canvas.snowfall')).toHaveCSS('position', 'fixed');
  expect(
    await page.locator('.page').evaluate((el) => {
      const footer = document.querySelector('.site-footer');
      return (
        footer &&
        Math.abs(el.getBoundingClientRect().bottom - footer.getBoundingClientRect().top) < 1
      );
    }),
  ).toBe(true);
  await mountain.scrollIntoViewIfNeeded();
  await expect(mountain).toHaveClass(/arrived/);
  await expect(page.getByRole('button', { name: /^Show all/ })).toBeHidden();
  // a snowman should assemble from all of its pieces when it comes into view
  const summit = mountain.locator('.snowman').first();
  await summit.scrollIntoViewIfNeeded();
  await expect(summit).toHaveClass(/assembling/);
  await expect(summit.locator('.snowman-piece')).toHaveCount(6);
  await expect(summit.locator('.snowman-hat')).toHaveCSS('animation-name', 'snowman-pop');
  const settled = (snowman: typeof summit) =>
    expect
      .poll(() =>
        snowman.evaluate((el) =>
          el.getAnimations({ subtree: true }).every((a) => a.playState === 'finished'),
        ),
      )
      .toBe(true);
  // a tap ends in a click, which should pop the snowman again
  await settled(summit);
  await expect(summit).not.toHaveClass(/popping/);
  await summit.dispatchEvent('click');
  await expect(summit).toHaveClass(/popping/);
  // a name should only show while its snowman is pointed at
  const person = mountain.getByRole('listitem').last();
  await expect(person.locator('.name')).toHaveCSS('opacity', '0');
  await person.scrollIntoViewIfNeeded();
  await expect(person.locator('.snowman')).toHaveClass(/assembling/);
  await settled(person.locator('.snowman'));
  await person.locator('.snowman').hover();
  await expect(person.locator('.name')).toHaveCSS('opacity', '1');
  // pointing at a snowman should pop it too
  await expect(person.locator('.snowman')).toHaveClass(/popping/);
  const centered = () =>
    person.evaluate((el) => {
      const snowman = el.querySelector('.snowman')!.getBoundingClientRect(),
        name = el.querySelector('.name')!.getBoundingClientRect();
      return (
        Math.abs(snowman.left + snowman.width / 2 - name.left - name.width / 2) < 1 &&
        name.left >= 0 &&
        name.right <= document.documentElement.clientWidth
      );
    });
  expect(await centered()).toBe(true);
  await page.setViewportSize({ width: 390, height: 844 });
  await person.locator('.snowman').hover();
  await expect(person.locator('.name')).toHaveCSS('opacity', '1');
  expect(await centered()).toBe(true);
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.getByRole('heading', { name: 'Winter Exchange 2026' }).hover();
  await expect(person.locator('.name')).toHaveCSS('opacity', '0');
  await expect(page.getByText(/days until gifts$/)).toBeVisible();
  // a wish should be quick to add from the envelope
  const envelope = page.getByRole('region', { name: 'Your wishlist' });
  await expect(envelope.getByText('Board game')).toBeVisible();
  await envelope.getByLabel('What else?').fill('Warm hat');
  await envelope.getByRole('button', { name: 'Add' }).click();
  await expect(envelope.getByText('Warm hat')).toBeVisible();
  // the tag turned over earlier should still be face up
  await expect(page.getByRole('button', { name: /^You’re giving to/ })).toBeVisible();
  const recipient = (
    await pool.query(
      'select r.id, r.display_name from public.ssbu_assignments a join public.ssbu_group_members g on g.id=a.giver join public.ssbu_group_members r on r.id=a.recipient where a.exchange_id=$1 and g.discord_id=$2',
      [exchangeId, discordId],
    )
  ).rows[0];
  for (let i = 1; i <= 10; i++)
    await pool.query(
      'insert into public.ssbu_wishlist_items(member_id,title,position) values($1,$2,$3)',
      [recipient.id, `Wish ${i}`, i],
    );
  await page.reload();
  const letter = page.getByRole('region', { name: `${recipient.display_name}’s wishlist` });
  expect(await letter.evaluate((el) => el.scrollHeight > el.clientHeight)).toBe(true);
  // turning the tag back over should hide everything that says who it is
  await page.getByRole('button', { name: /^You’re giving to/ }).click();
  await expect(letter).toHaveCount(0);
  await page.getByRole('button', { name: /^Your match is in/ }).click();
  // a question should show up as waiting, then with its answer
  await page.getByRole('button', { name: 'Ask a question' }).click();
  await page.getByRole('button', { name: `Ask ${recipient.display_name} secretly` }).click();
  await expect(page.getByText('Waiting for an answer')).toBeVisible();
  await pool.query('update public.ssbu_questions set answer=$1, answered_at=now()', ['Size nine']);
  await page.reload();
  await expect(letter.getByText('Size nine')).toBeVisible();
  // a question for this person should be answerable from the wishlist page
  const santa = (
    await pool.query(
      'select a.giver from public.ssbu_assignments a join public.ssbu_group_members r on r.id=a.recipient where a.exchange_id=$1 and r.discord_id=$2',
      [exchangeId, discordId],
    )
  ).rows[0].giver;
  await pool.query(
    'insert into public.ssbu_questions(exchange_id,giver,question) values($1,$2,$3)',
    [exchangeId, santa, 'Gloves or mittens?'],
  );
  await page.reload();
  await expect(letter.getByText('Size nine')).toBeVisible();
  await page.screenshot({ path: 'output/playwright/home-desktop.png', fullPage: true });
  await page.getByRole('link', { name: 'Answer', exact: true }).click();
  await page.getByLabel(/Gloves or mittens\?/).fill('Mittens');
  await page.getByRole('button', { name: 'Send answer' }).click();
  await expect(page.getByText('Your Santa has your answer.')).toBeVisible();
  await page.getByRole('link', { name: 'Home', exact: true }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(letter.getByText('Wish 4', { exact: true })).toBeHidden();
  await page.screenshot({ path: 'output/playwright/home-mobile.png', fullPage: true });
  await page.getByRole('button', { name: 'Show all 10 wishes' }).click();
  await expect(letter.getByText('Wish 10', { exact: true })).toBeVisible();
  expect(await noSideScroll(page)).toBe(true);
  await page.getByRole('link', { name: 'Wishlist', exact: true }).click();
  await page.getByRole('button', { name: 'Edit Board game' }).click();
  await expect(page.getByLabel('What is it?')).toBeVisible();
  expect(await noSideScroll(page)).toBe(true);
  await page.screenshot({ path: 'output/playwright/wishlist-mobile.png', fullPage: true });
  // someone who isn't an admin should see their match, but no Manage tab or admin page
  const setRole = (role: string) =>
    pool.query('update public.ssbu_group_members set role=$1 where group_id=$2 and discord_id=$3', [
      role,
      groupId,
      discordId,
    ]);
  await pool.query('delete from public.ssbu_instance_roles where user_id=$1', [uid]);
  await setRole('member');
  await page.goto(`/exchanges/${exchangeId}/manage`);
  await expect(page.getByRole('heading', { name: 'Page not found' })).toBeVisible();
  await page.goto(`/exchanges/${exchangeId}`);
  await expect(page.getByRole('button', { name: /^You’re giving to/ })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Wishlist', exact: true })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Manage', exact: true })).toHaveCount(0);
  await expect(page.getByRole('link', { name: 'Servers', exact: true })).toHaveCount(0);
  await pool.query('select public.ssbu_claim_owner($1)', [uid]);
  await setRole('admin');
  // a done exchange should show everyone's match, on its own page and on Home
  const setStatus = (status: string) =>
    pool.query('update public.ssbu_exchanges set status=$2 where id=$1', [exchangeId, status]);
  await setStatus('completed');
  await page.goto(`/exchanges/${exchangeId}`);
  await expect(page.getByRole('heading', { name: 'That’s a wrap' })).toBeVisible();
  await page.goto('/dashboard');
  await expect(page.getByRole('heading', { name: 'That’s a wrap' })).toBeVisible();
  await expect(page.getByText(`You gave to${recipient.display_name}`)).toBeVisible();
  await expect(page.getByText(/^Your Santa was/)).toBeVisible();
  await expect(page.locator('.garland .tied')).toHaveCount(4);
  await expect(page.getByRole('heading', { name: /^Who was in/ })).toBeVisible();
  // their wishlist is private again
  await expect(page.getByText('Wish 1', { exact: true })).toHaveCount(0);
  await page.screenshot({ path: 'output/playwright/recap-mobile.png', fullPage: true });
  expect(await noSideScroll(page)).toBe(true);
  await setStatus('finalized');
  // removing access should preserve locked matches
  await page.goto(`/servers/${groupId}?tab=people`);
  await page
    .getByRole('listitem')
    .filter({ hasText: recipient.display_name })
    .getByRole('button', { name: 'Remove access', exact: true })
    .click();
  await expect(page.getByRole('dialog')).toContainText('locked in for Winter Exchange 2026');
  await page
    .getByRole('dialog')
    .getByRole('button', { name: 'Remove access', exact: true })
    .click();
  await expect(page.getByText('Access removed. Locked matches are unchanged.')).toBeVisible();
  const [match] = (
    await pool.query(
      'select a.recipient from public.ssbu_assignments a join public.ssbu_group_members g on g.id=a.giver where a.exchange_id=$1 and g.discord_id=$2',
      [exchangeId, discordId],
    )
  ).rows;
  expect(match.recipient).toBe(recipient.id);
  // deleting should require the exact name
  await page.goto(`/exchanges/${exchangeId}/manage`);
  await page.getByRole('button', { name: 'Open settings' }).click();
  await page.getByRole('button', { name: 'Delete exchange', exact: true }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  const confirmDelete = dialog.getByRole('button', { name: 'Delete exchange', exact: true });
  await expect(confirmDelete).toBeDisabled();
  await dialog.getByRole('button', { name: 'Cancel', exact: true }).click();
  await expect(
    page.getByRole('heading', { name: 'Winter Exchange 2026', exact: true }),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Delete exchange', exact: true }).click();
  await dialog.getByLabel(/to confirm/).fill('wrong');
  await expect(confirmDelete).toBeDisabled();
  await dialog.getByLabel(/to confirm/).fill('Winter Exchange 2026');
  await page.screenshot({ path: 'output/playwright/delete-exchange-mobile.png', fullPage: false });
  await confirmDelete.click();
  await expect(page).toHaveURL(new RegExp(`/servers/${groupId}$`));
  await expect(page.getByText('Winter Exchange 2026', { exact: true })).not.toBeVisible();
  await page.goto(`/exchanges/${exchangeId}`);
  await expect(page.getByRole('heading', { name: 'Page not found' })).toBeVisible();
  // signing out from the account menu should end the session
  await page.goto('/dashboard');
  await page.getByLabel(/Account menu/).click();
  await page.getByRole('button', { name: 'Sign out' }).click();
  await expect(page).toHaveURL(/\/login$/);
  await page.goto(`/exchanges/${exchangeId}`);
  // signing in should lead back to the page that was asked for
  await expect(page).toHaveURL(new RegExp(`/login\\?next=%2Fexchanges%2F${exchangeId}$`));
  await expect(page.getByRole('link', { name: 'Sign in with Discord' })).toHaveAttribute(
    'href',
    `/auth/login?next=%2Fexchanges%2F${exchangeId}`,
  );
});
