# Secret Santa Bot Ultimate

A self-hosted Secret Santa site for Discord communities. Admins draw names on the website, everyone keeps a wishlist, and a Discord bot DMs each person their match.

Wishlists are ideas, not reservations. Everyone chooses their own gifts, and arranging the exchange stays with the people in the Discord server.

![The home page, with a match on a gift tag, their wishlist, and everyone as snowmen on a mountain](docs/images/home.png)

- **One gift circle.** Everyone gives once and receives once, in a single loop with no pairs or smaller groups.
- **Remembers past years.** Never repeat a match, avoid the last few exchanges, or allow repeats only when there's no other way. Years from before the site can be added too, including people who have left the server.
- **No spoilers for admins.** Admins can check a draw one match at a time. Anything that gives away the whole circle needs a second confirmation.
- **A party page.** Spin a wreath to pick who opens a gift next, then open the box to reveal who it's from.
- **Keeping people apart.** Couples, siblings or anyone else can be set to never draw each other.
- **A look back.** Once an exchange is marked as done, everyone sees who had them, how the whole circle fit together, and their own matches from past years.
- **Reusable wishlists.** A numbered list for each server, most wanted first. It carries over from year to year, and only its owner and whoever drew their name can see it.
- **Wishlist DMs.** The bot tells a Santa when their match adds, changes or removes a wish.
- **Anonymous questions.** Ask a match about sizes or colors. The bot passes it on without saying who asked, and they answer on their wishlist page.
- **DMs that pick up where they left off.** Sending respects Discord's rate limits, can be resumed, and asks before retrying anything that might send twice.
- **Animations are optional.** The site follows each device's reduced motion setting, and a menu at the bottom of every page can override it.
- **One site for many servers.** One website, one Supabase project and one Discord bot, all run by the same person. There's no central service, no slash commands and no bot process to keep running.

## How it works

1. The bot's owner signs in with Discord, becomes the site's owner, and adds a Discord server.
2. An admin adds people from the server, creates an exchange, picks who's in, and draws names.
3. The admin can check part of the draw, then locks in the matches.
4. **Send everyone their match** DMs each person their match, with a link to the site and that person's wishlist.

## Setup

Follow the [setup guide](docs/SETUP.md). It covers Discord, Supabase and Vercel in order and takes about 30 minutes. It also covers updates, custom domains, backups and fixing problems.

## Development

Needs Node.js 24 and Docker.

```sh
npm ci
npx supabase start -x realtime,storage-api,imgproxy,mailpit,postgres-meta,studio,edge-runtime,logflare,vector,supavisor
node scripts/local-env.mjs
npm run dev
```

The site runs at http://localhost:3000. Signing in locally needs a separate Discord application:

1. Give it the redirects `http://127.0.0.1:54321/auth/v1/callback` and `http://localhost:3000/auth/bot/callback`.
2. In `supabase/config.toml`, copy the `[auth.external.apple]` section, rename it to `[auth.external.discord]` and turn it on. Fill in the client ID, and put the client secret in the environment variable it names. Then restart Supabase.
3. Set `DISCORD_BOT_TOKEN` in `.env.local`.

To run the checks:

```sh
npm run check         # lint, types, unit tests, build and a scan for leaked secrets
npm run test:db       # database tests
npx playwright install chromium
npm run test:e2e      # browser test
```

The database and browser tests need an empty local database. `npx supabase db reset` clears it. Tests never contact Discord.

## Code

Next.js, React, TypeScript, Supabase, Zod, Vitest and Playwright. Each file starts with a short description of what it does.

```
src/domain           Drawing names and checking past years, with no outside dependencies
src/server           Server-only code for Supabase, Discord and permissions
src/app              Pages and api routes
src/components       Interface components and artwork
supabase/migrations  Database tables, permission rules and functions
tests                Unit, database and browser tests
```

## License

[MIT](LICENSE)
