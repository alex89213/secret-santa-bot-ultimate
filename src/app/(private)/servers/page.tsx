/**
 * Description:  Servers page listing the person's servers, where the owner adds one and turns on
 *               answering in Discord.
 * Author:       Alex
 * Dependencies: next, server/pages.ts, server/questions.ts, components/ui.tsx,
 *               components/answer-button.tsx
 * @packageDocumentation
 */
import Link from 'next/link';
import { pageContext } from '@/server/pages';
import { answerButton } from '@/server/questions';
import { AnswerButton } from '@/components/answer-button';
import { PageHeading, Empty, plural } from '@/components/ui';
/** What to say when "Add to Discord" or removing a server comes back without fully working. */
const NOTICES: Record<string, string> = {
  canceled: 'No server was added.',
  expired: 'That took too long or started in another browser. Choose Add to Discord again.',
  failed: 'Couldn’t add the server. Make sure the bot joined it, then choose Add to Discord again.',
  unavailable: 'Couldn’t reach Discord. Check DISCORD_BOT_TOKEN, then try again.',
  'still-there': 'The server is off this site, but the bot couldn’t leave it. Kick it in Discord.',
};
export default async function Servers({
  searchParams,
}: {
  searchParams: Promise<{ add?: string }>;
}) {
  const { add = '' } = await searchParams;
  const ctx = await pageContext();
  // the page still works when Discord can't be reached, just without this card
  const answers = ctx.owner ? await answerButton().catch(() => null) : null;
  return (
    <>
      <PageHeading title="Servers" />
      {Object.hasOwn(NOTICES, add) && (
        <p role="status" className="notice">
          {NOTICES[add]}
        </p>
      )}
      <div className="grid-lead">
        <section className="stack">
          {ctx.groups.length ? (
            <ul className="plain-list">
              {ctx.groups.map((g) => (
                <li key={g.id}>
                  <Link className="row-link" href={`/groups/${g.id}`}>
                    <span>
                      <span className="name">{g.name}</span>
                      <span className="meta">
                        {' '}
                        · {plural(g.member_count, 'member')} ·{' '}
                        {plural(g.exchanges.filter((e) => !e.historical).length, 'exchange')}
                      </span>
                    </span>
                    {g.admin && <span className="pill">Admin</span>}
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <Empty title="No servers yet">
              {ctx.owner
                ? 'Add your Discord server to start your first exchange.'
                : 'Ask your server’s admin to add your Discord account.'}
            </Empty>
          )}
        </section>
        {ctx.owner && (
          <div className="stack loose">
            <section className="card">
              <h2 className="section-title">Add a Discord server</h2>
              <p className="muted">
                Pick a server on Discord, and you’ll come straight back here to add people. You need
                permission to manage that server.
              </p>
              {/* a plain link, since this leaves the site and must not be loaded ahead of time */}
              <a className="btn primary" href="/auth/bot">
                Add to Discord
              </a>
              <p className="meta">
                The bot asks for no permissions. It only reads the member list and sends DMs.
              </p>
            </section>
            {answers && <AnswerButton status={answers} />}
          </div>
        )}
      </div>
    </>
  );
}
