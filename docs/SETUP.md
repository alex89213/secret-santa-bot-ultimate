# Setup guide

How to put a Secret Santa site online with Vercel for the website, Supabase for the database and sign-in, and a Discord bot for the DMs. It takes about 30 minutes, and the free plans are enough.

One site and one bot cover as many Discord servers as needed. This setup is done once. After that, each new server is one button on the **Servers** page.

- [Before starting](#before-starting)
- [1. Create the Supabase project](#1-create-the-supabase-project)
- [2. Create the database tables](#2-create-the-database-tables)
- [3. Create the Discord bot](#3-create-the-discord-bot)
- [4. Turn on Discord sign-in](#4-turn-on-discord-sign-in)
- [5. Deploy to Vercel](#5-deploy-to-vercel)
- [6. Add the site's address to Supabase and Discord](#6-add-the-sites-address-to-supabase-and-discord)
- [7. Sign in and add a server](#7-sign-in-and-add-a-server)
- [8. Run an exchange](#8-run-an-exchange)
- [Updating the site](#updating-the-site)
- [Changing a setting](#changing-a-setting)
- [Using a custom domain](#using-a-custom-domain)
- [Backing up](#backing-up)
- [Fixing problems](#fixing-problems)

## Before starting

Needed:

- Accounts on [Discord](https://discord.com), [Supabase](https://supabase.com) and [Vercel](https://vercel.com).
- [Node.js 24](https://nodejs.org) and [Git](https://git-scm.com).
- A Discord server with permission to manage it.

Sign in to Discord with the account that should run the site. The site's owner is whoever owns the Discord bot, so the bot has to be created from that account.

Get the code and install it:

```sh
git clone https://github.com/alex89213/secret-santa-bot-ultimate
cd secret-santa-bot-ultimate
npm ci
```

Run every command in this guide from that folder.

Then create the settings file:

```sh
npm run vercel:env
```

The first run creates `.env.production.local` with a blank line for each setting. Keep it open and fill it in along the way. Git and Vercel uploads both skip this file.

| Setting                                | Where it comes from                                |
| -------------------------------------- | -------------------------------------------------- |
| `NEXT_PUBLIC_SUPABASE_URL`             | Step 1                                             |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Step 1                                             |
| `SUPABASE_SERVICE_ROLE_KEY`            | Step 1                                             |
| `DISCORD_BOT_TOKEN`                    | Step 3                                             |
| `CRON_SECRET`                          | Already filled in with a random value              |
| `APP_URL`                              | Leave blank. It's only needed with a custom domain |

Two placeholders come up a lot below:

- `YOUR-REF` is the Supabase project's ID, a string of 20 letters.
- `YOUR-SITE` is the name Vercel gives the site.

## 1. Create the Supabase project

1. In the [Supabase dashboard](https://supabase.com/dashboard), choose **New project**. Save the database password somewhere safe, since step 2 needs it.
2. When the project is ready, choose **Connect** at the top of the page. Copy the project URL, `https://YOUR-REF.supabase.co`, into `NEXT_PUBLIC_SUPABASE_URL`.
3. Go to **Settings → API Keys**:
   - Copy the publishable key, which starts with `sb_publishable_`, into `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`.
   - Copy the secret key, which starts with `sb_secret_`, into `SUPABASE_SERVICE_ROLE_KEY`. Create one if the list is empty.

Keep the secret key private. It skips every permission rule in the database.

Older projects may only have legacy keys. The `anon` key works as the publishable key, and the `service_role` key works as the secret key.

## 2. Create the database tables

```sh
npx supabase login
npx supabase link --project-ref YOUR-REF
npx supabase db push --remote
```

- `login` opens the browser to connect the command line to the Supabase account.
- `link` ties this folder to the project. Enter the database password from step 1 if it asks.
- `db push` shows the files that set up the database and asks before running them.

## 3. Create the Discord bot

In the [Discord Developer Portal](https://discord.com/developers/applications), choose **New Application** and name it. People see this name when the bot sends them a DM.

On the **Bot** page:

1. Choose **Reset Token** and copy the token into `DISCORD_BOT_TOKEN`. Discord only shows it once.
2. Turn on **Server Members Intent** and save. The site needs it to list the people in a server.
3. Leave **Requires OAuth2 Code Grant** off. The bot can't join servers from the site with it on.

On the **OAuth2** page:

1. Copy the **Client ID**.
2. Choose **Reset Secret** and copy the **Client Secret**. Step 4 needs both.
3. Under **Redirects**, add this address and save:

```
https://YOUR-REF.supabase.co/auth/v1/callback
```

If the application belongs to a Discord team, the team's owner becomes the site's owner.

## 4. Turn on Discord sign-in

In the Supabase dashboard, go to **Authentication → Sign In / Providers**.

1. Open **Discord** and turn it on. Paste the client ID and client secret from step 3, then save. The **Callback URL** shown there should match the redirect added in step 3.
2. Open **Email** and turn it off. The site only accepts Discord accounts.
3. Leave **Allow new users to sign up** on. Turning it off also blocks people signing in with Discord for the first time.

## 5. Deploy to Vercel

Connect the folder to a new Vercel project:

```sh
npx vercel login
npx vercel link
```

Choose to create a new project when `link` asks. The default build settings are right.

Every setting except `APP_URL` should be filled in by now. Send them to Vercel:

```sh
npm run vercel:env
```

This checks the values first and sends nothing if one is missing or in the wrong place, like the two Supabase keys being swapped. The values are never printed.

Then deploy:

```sh
npx vercel deploy --prod
```

The site's address is printed at the end, like `https://YOUR-SITE.vercel.app`. Use that short address in step 6, not the longer one with random letters in it.

Always deploy with `--prod`. Without it, Vercel makes a preview at a different address, and signing in doesn't work there.

## 6. Add the site's address to Supabase and Discord

In Supabase, go to **Authentication → URL Configuration**:

1. Set **Site URL** to `https://YOUR-SITE.vercel.app`. It starts out as `http://localhost:3000`.
2. Under **Redirect URLs**, add `https://YOUR-SITE.vercel.app/auth/callback`.

In the Discord Developer Portal, open the application's **OAuth2** page. Under **Redirects**, add a second address and save:

```
https://YOUR-SITE.vercel.app/auth/bot/callback
```

There should now be two redirects. The Supabase one is for signing in, and this one is for adding the bot to a server.

## 7. Sign in and add a server

Open the site and choose **Sign in with Discord**, using the account that owns the bot. That account becomes the site's owner right away, and nobody else can take over later.

![The sign-in page](images/sign-in.png)

Open **Servers** and choose **Add to Discord**, then pick a server. The bot asks for no permissions. It only reads the member list and sends DMs.

![The Servers page, with the button for adding a server](images/servers.png)

Discord comes back to the new server's **People** page. Check everyone who might take part and add them. They don't need to have signed in.

![The People page, with members of the Discord server ready to be added](images/people.png)

**Make admin** lets someone else run exchanges for that server. Admins can't add or remove servers, and they only see servers they've been added to.

A server's own page shows what's going on, its past years and its people. Come back to it any time from **Servers**.

![A server's page, with the current exchange, past years, people and who's kept apart](images/server.png)

To add another server, go back to **Servers** and choose **Add to Discord** again. Each server has its own people, exchanges, history and wishlists. Someone in two servers keeps a separate list in each, so their two Santas don't buy the same gift.

## 8. Run an exchange

1. If the group has done this before, open the server and choose **Add a past year** first. Draws can then avoid repeating old matches.
   If some people shouldn't draw each other, like a couple or siblings, choose **Keep people apart** on the same page. Don't add them as a past year, since people see their own past matches once an exchange is done.
2. Choose **Start an exchange**, then pick who's in. **Servers** always shows the next step from here.
3. Choose **Draw names**. **Check matches** shows part of the draw, and asks first when that's enough to work out the rest.
4. Choose **Lock in matches**. This is permanent.
5. Choose **Send everyone their match**. Each person gets a DM with their match and a link to the site.

![An exchange with names drawn and ready to lock in](images/draw.png)

Keep the page open while the DMs go out. If it closes partway through, choose **Resume sending** later. A daily job on Vercel also sends anything left over.

After that, everyone sees their match and that person's wishlist on **Home**. An exchange's **Manage** page never shows the admin's own match, so it's safe to open around others.

![The home page, with a match on a gift tag, their wishlist, and everyone as snowmen on a mountain](images/home.png)

At the party, choose **Open the party page** on a shared screen. Spin the wreath to pick the next person, then open their box to see who their gift is from. Turns aren't saved, so leaving or refreshing the page starts over.

Once every gift is open, choose **Mark as done** on the **Manage** page. **Home** then shows everyone in the server who gave to whom. This can't be undone.

![Home after the party, with who gave to whom in a circle](images/after.png)

The **Wishlist** page is where everyone writes their own list and answers questions from their Secret Santa. The bot sends a DM with a link when there's a new question.

Once matches are sent, changing a wishlist also DMs that person's Secret Santa. Changes made within ten minutes go in the same DM.

**Remove access** on the **People** page takes someone out of draws that aren't locked in, and out of future ones. It never changes a locked-in match, so their Santa keeps them. To draw again without that person, delete the exchange and start a new one. Tell everyone to ignore their old match, and check if anyone has already bought a gift.

![The wishlist page, with a list written as a letter to Santa and a question to answer](images/wishlist.png)

Before the first real exchange, try a small one with a few friends. It's the only way to catch a wrong bot token or someone's DMs being closed.

## Updating the site

[Back up](#backing-up) first if the update adds files to `supabase/migrations`.

```sh
git pull
npm ci
npx supabase db push --remote
npx vercel deploy --prod
```

Keep that order. New code can depend on new tables, so the database goes first. `db push` lists anything new and asks before running it. Add `--dry-run` to only see the list.

If `db push` says the remote migration history doesn't match, run `npx supabase migration list --linked` and compare it with `supabase/migrations` before repairing anything.

### Updating to the December 24, 2026 version

This update has three migrations. The first, `20261224000000_keep_apart.sql`, is also part of the main schema file. It's there for sites set up before that, and is safe to run on a site that already has those tables.

Don't send matches or remove anyone between `db push` and the deploy. Afterwards:

- Marking an exchange as done cancels any match DMs that weren't sent. This also applies to exchanges that are already done.
- Removing someone no longer changes locked-in matches.
- Wishlist prices now keep their own currency. Older prices say "currency not recorded" until their owner picks one.

## Changing a setting

Edit `.env.production.local`, then send it and deploy again. Changes only take effect after a new deploy.

```sh
npm run vercel:env
npx vercel deploy --prod
```

## Using a custom domain

With `santa.example.org` as the example:

1. In Vercel, add the domain under **Settings → Domains** and follow the DNS steps it shows.
2. In Supabase, change the **Site URL** to `https://santa.example.org`, and add `https://santa.example.org/auth/callback` to the **Redirect URLs**.
3. In the Discord Developer Portal, add `https://santa.example.org/auth/bot/callback` to the **Redirects**.
4. Set `APP_URL=https://santa.example.org` in `.env.production.local`, with no slash at the end. Send it and deploy as in [Changing a setting](#changing-a-setting).

## Backing up

Save a copy before updating the database, and after each exchange is locked in. Docker has to be running.

```sh
npx supabase db dump --remote --data-only --use-copy -f ../santa-backup.sql
```

The file holds everyone's matches, wishlists and accounts. Keep it private and out of the repository.

Restore into a new Supabase project first, never straight over the live one. Restoring old sending records can send DMs twice, so check them before resuming.

## Fixing problems

### Signing in and adding servers

| Problem                                                        | What to check                                                                                                |
| -------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| Signing in ends up at `localhost`                              | The Site URL and Redirect URLs in Supabase (step 6)                                                          |
| Discord says the redirect is invalid                           | Both redirects in the Discord Developer Portal match steps 3 and 6 exactly                                   |
| "Discord sign-in couldn't be verified"                         | The client ID and client secret in Supabase (step 4)                                                         |
| The sign-in page says the site isn't connected to its database | The three Supabase settings, then send them and deploy again                                                 |
| Home says the site has no owner yet                            | The signed-in account owns the bot, and `DISCORD_BOT_TOKEN` is that bot's token. Reload Home after fixing it |
| Adding a server fails                                          | The bot joined the server, and **Requires OAuth2 Code Grant** is off (step 3)                                |
| The People page can't list anyone                              | **Server Members Intent** is on (step 3)                                                                     |

A free Supabase project is paused when nothing uses it for a while. If the whole site stops working after a quiet stretch, open the project in the Supabase dashboard and restore it.

### Sending DMs

| Status                        | What it means                                 | What to do                                                           |
| ----------------------------- | --------------------------------------------- | -------------------------------------------------------------------- |
| DMs closed                    | The person blocks DMs from server members     | Ask them to allow DMs in that server, then **Try failed ones again** |
| Discord asked us to wait      | Discord is limiting how fast the bot can send | Nothing. Sending continues on its own                                |
| might have been sent          | Discord didn't confirm the message            | Ask the person before retrying, so they don't get it twice           |
| access removed                | The person was removed from the server's list | Restore their access, then **Try failed ones again**                 |
| exchange ended before sending | The exchange was marked as done first         | Nothing. It can't be sent anymore                                    |
| Discord unavailable           | Discord is down, or the bot token is wrong    | Check `DISCORD_BOT_TOKEN`, then retry                                |
