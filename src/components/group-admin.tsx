/**
 * Description:  Admin forms for a server: a new exchange, its people, and a past year.
 * Author:       Alex
 * Dependencies: next, domain/types.ts, components/api.ts, components/feedback.tsx,
 *               components/confirm.tsx, components/avatar.tsx,
 *               components/discord-member-picker.tsx, components/event-editor.tsx,
 *               components/exchange-settings.tsx, components/past-year-editor.tsx
 * @packageDocumentation
 */
'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import type { GroupDetail, Member } from '@/domain/types';
import { api, useAction, formValues } from './api';
import { Feedback } from './feedback';
import { ConfirmButton } from './confirm';
import { Person } from './avatar';
import { DiscordMemberPicker } from './discord-member-picker';
import { EventFields, eventValues } from './event-editor';
import { RepeatFields, SettingsFields, settingsValues } from './exchange-settings';
import { PastYearEditor } from './past-year-editor';
/** Shows the form for a new exchange, which opens the exchange once it's created. */
export function NewExchange({ groupId }: { groupId: string }) {
  const router = useRouter(),
    save = useAction();
  return (
    <section className="card">
      <form
        className="form"
        onSubmit={async (e) => {
          e.preventDefault();
          const v = formValues(e.currentTarget);
          const result = await save.run(
            () =>
              api<{ id: string }>('exchange_create', {
                group_id: groupId,
                ...settingsValues(v),
                ...eventValues(v),
              }),
            'Exchange created.',
          );
          if (result) {
            // going back shouldn't show the form again
            router.replace(`/exchanges/${result.id}/manage`);
            router.refresh();
          }
        }}
      >
        <SettingsFields />
        <EventFields />
        <RepeatFields />
        <div className="row">
          <button disabled={save.busy} className="btn primary">
            Create exchange
          </button>
          <Link className="btn secondary" href={`/servers/${groupId}`}>
            Cancel
          </Link>
        </div>
        <Feedback {...save} />
      </form>
    </section>
  );
}
/**
 * Lists the server's people and adds more from Discord. Only the owner can change who is an admin.
 */
export function People({ data, owner }: { data: GroupDetail; owner: boolean }) {
  const router = useRouter(),
    save = useAction();
  const current = data.members.filter((m) => m.active);
  const removed = data.members.filter((m) => !m.active && !m.past_only);
  const pastOnly = data.members.filter((m) => m.past_only);
  const update = (payload: Record<string, unknown>) =>
    save.run(async () => {
      await api('member_save', { group_id: data.group.id, ...payload });
      router.refresh();
    }, 'Saved.');
  async function remove({ discord_id, display_name, locked_in }: Member) {
    const result = await save.run(
      () =>
        api('member_save', {
          group_id: data.group.id,
          discord_id,
          display_name,
          active: false,
        }),
      locked_in.length ? 'Access removed. Locked matches are unchanged.' : 'Access removed.',
    );
    if (result) router.refresh();
  }
  return (
    <div className="grid-2">
      <section className="stack">
        <h2 className="section-title">
          Who can take part <span className="meta">· {current.length}</span>
        </h2>
        <ul className="plain-list">
          {current.map((m) => (
            <li key={m.id} className="person-row">
              <span className="row">
                <Person person={m} />
                {m.role === 'admin' && <span className="pill">Admin</span>}
              </span>
              <span className="row">
                {owner && (
                  <button
                    className="btn quiet small"
                    disabled={save.busy}
                    onClick={() =>
                      void update({
                        discord_id: m.discord_id,
                        display_name: m.display_name,
                        active: true,
                        role: m.role === 'admin' ? 'member' : 'admin',
                      })
                    }
                  >
                    {m.role === 'admin' ? 'Remove admin' : 'Make admin'}
                  </button>
                )}
                <ConfirmButton
                  className="btn quiet small"
                  label="Remove access"
                  title={`Remove access for ${m.display_name}?`}
                  body={
                    <>
                      <p>They can no longer use this server on the site or join new draws.</p>
                      {m.locked_in.length > 0 && (
                        <p>
                          Matches are locked in for {m.locked_in.join(' and ')} and won’t change. To
                          draw again without this person, delete the exchange and start a new one.
                        </p>
                      )}
                      {owner && <p>The instance owner retains owner access.</p>}
                    </>
                  }
                  confirmLabel="Remove access"
                  confirmClassName="btn danger"
                  disabled={save.busy}
                  onConfirm={() => remove(m)}
                />
              </span>
            </li>
          ))}
        </ul>
        {removed.length > 0 && (
          <>
            <h3 className="section-title">Without access</h3>
            <ul className="plain-list">
              {removed.map((m) => (
                <li key={m.id}>
                  <Person person={m} />
                  {m.locked_in.length > 0 && (
                    <span className="meta">Still matched in {m.locked_in.join(' and ')}</span>
                  )}
                  <button
                    className="btn quiet small"
                    disabled={save.busy}
                    onClick={() =>
                      void update({
                        discord_id: m.discord_id,
                        display_name: m.display_name,
                        active: true,
                      })
                    }
                  >
                    Restore
                  </button>
                </li>
              ))}
            </ul>
          </>
        )}
        {pastOnly.length > 0 && (
          <>
            <h3 className="section-title">Past only</h3>
            <p className="meta">
              People from past years who aren’t in the server. They’re kept for history only.
            </p>
            <div className="people">
              {pastOnly.map((m) => (
                <Person key={m.id} person={m} />
              ))}
            </div>
          </>
        )}
        <p className="meta">
          Removing someone takes them out of draws that aren’t locked in. Locked-in matches stay the
          same.
        </p>
        <Feedback {...save} />
      </section>
      <DiscordMemberPicker groupId={data.group.id} members={data.members} />
    </div>
  );
}
/** Shows the form for a past year, then goes back to the server. */
export function NewPastYear({ data }: { data: GroupDetail }) {
  const router = useRouter();
  return (
    <PastYearEditor
      groupId={data.group.id}
      members={data.members}
      exchanges={data.exchanges}
      onDone={() => router.replace(`/servers/${data.group.id}`)}
    />
  );
}
