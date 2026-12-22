/**
 * Description:  Owner's switch for the Answer button in Discord DMs, which makes Discord send its
 *               presses to this site.
 * Author:       Alex
 * Dependencies: react, next, components/api.ts, components/confirm.tsx, components/feedback.tsx
 * @packageDocumentation
 */
'use client';
import { useRouter } from 'next/navigation';
import { api, useAction } from './api';
import { ConfirmButton } from './confirm';
import { Feedback } from './feedback';
/**
 * Shows whether answering in Discord is on, with a button that turns it on. Turning it on replaces
 * any address the bot's button presses went to before, so that address is shown first.
 */
export function AnswerButton({
  status,
}: {
  status: { on: boolean; current: string | null; url: string };
}) {
  const router = useRouter(),
    action = useAction();
  return (
    <section className="card">
      <div className="row between">
        <h2 className="section-title">Answering in Discord</h2>
        {status.on && <span className="pill matched">On</span>}
      </div>
      <p className="muted">
        {status.on
          ? 'Questions arrive with an Answer button, so nobody has to leave Discord.'
          : 'Questions from a Secret Santa arrive with a link to this site. Turn this on to add an Answer button that opens a text box right in Discord.'}
      </p>
      {!status.on && (
        <ConfirmButton
          className="btn primary"
          label="Turn on the Answer button"
          title="Let Discord send answers here?"
          body={
            <>
              <p>
                This sets your bot’s Interactions Endpoint URL to {status.url}. Discord checks the
                address right away.
              </p>
              {status.current && (
                <p>
                  It replaces {status.current}, and anything using that address stops getting button
                  presses and commands.
                </p>
              )}
            </>
          }
          confirmLabel="Turn on"
          disabled={action.busy}
          onConfirm={async () => {
            const saved = await action.run(() => api('discord_answers_enable'), '');
            if (saved) router.refresh();
          }}
        />
      )}
      <Feedback {...action} />
    </section>
  );
}
