/**
 * Description:  Admin tabs on a server page for exchanges, people and past years.
 * Author:       Alex
 * Dependencies: react, next, domain/types.ts, components/ui.tsx, components/api.ts,
 *               components/feedback.tsx, components/confirm.tsx, components/avatar.tsx,
 *               components/delete.tsx, components/discord-member-picker.tsx,
 *               components/event-editor.tsx, components/exchange-settings.tsx,
 *               components/past-year-editor.tsx
 * @packageDocumentation
 */
'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import type { GroupDetail, Member } from '@/domain/types';
import { ExchangeList, Empty } from './ui';
import { api, useAction, formValues } from './api';
import { Feedback } from './feedback';
import { ConfirmButton } from './confirm';
import { Person } from './avatar';
import { DeleteServer } from './delete';
import { DiscordMemberPicker } from './discord-member-picker';
import { EventFields, eventValues } from './event-editor';
import { RepeatFields, SettingsFields, settingsValues } from './exchange-settings';
import { PastYearEditor } from './past-year-editor';
const TABS = [
  { id: 'exchanges', label: 'Exchanges' },
  { id: 'people', label: 'People' },
  { id: 'history', label: 'History' },
] as const;
type Tab = (typeof TABS)[number]['id'];
/** Shows a server's tabs for its admins, plus removing the server for the owner. */
export function GroupAdmin({
  data,
  owner,
  initialTab,
}: {
  data: GroupDetail;
  owner: boolean;
  initialTab?: string;
}) {
  const [tab, setTab] = useState<Tab>(TABS.find((t) => t.id === initialTab)?.id ?? 'exchanges');
  return (
    <>
      <div className="subtabs" role="tablist" aria-label="Server sections">
        {TABS.map((t) => (
          <button
            key={t.id}
            role="tab"
            id={`tab-${t.id}`}
            aria-selected={tab === t.id}
            aria-controls={`panel-${t.id}`}
            onClick={() => {
              setTab(t.id);
              // keep the tab in the address, so refreshing or sharing it opens the same one
              const query = t.id === 'exchanges' ? '' : `?tab=${t.id}`;
              window.history.replaceState(null, '', window.location.pathname + query);
            }}
          >
            {t.label}
          </button>
        ))}
      </div>
      <div
        role="tabpanel"
        id={`panel-${tab}`}
        aria-labelledby={`tab-${tab}`}
        className="stack loose"
      >
        {tab === 'exchanges' && (
          <>
            <Exchanges data={data} />
            {owner && <DeleteServer group={data.group} />}
          </>
        )}
        {tab === 'people' && <People data={data} owner={owner} />}
        {tab === 'history' && <History data={data} />}
      </div>
    </>
  );
}
/** Lists the server's exchanges, or shows the form for a new one. */
function Exchanges({ data }: { data: GroupDetail }) {
  const router = useRouter(),
    save = useAction(),
    [creating, setCreating] = useState(false);
  const live = data.exchanges.filter((e) => !e.historical);
  if (creating)
    return (
      <section className="card">
        <h2 className="section-title">New exchange</h2>
        <form
          className="form"
          onSubmit={async (e) => {
            e.preventDefault();
            const v = formValues(e.currentTarget);
            const result = await save.run(
              () =>
                api<{ id: string }>('exchange_create', {
                  group_id: data.group.id,
                  ...settingsValues(v),
                  ...eventValues(v),
                }),
              'Exchange created.',
            );
            if (result) {
              router.push(`/exchanges/${result.id}/manage`);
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
            <button type="button" className="btn secondary" onClick={() => setCreating(false)}>
              Cancel
            </button>
          </div>
          <Feedback {...save} />
        </form>
      </section>
    );
  return (
    <>
      <div className="row between">
        <h2 className="section-title">Exchanges</h2>
        <button className="btn primary" onClick={() => setCreating(true)}>
          New exchange
        </button>
      </div>
      {live.length ? (
        <ExchangeList exchanges={live} manage />
      ) : (
        <Empty title="No exchanges yet">Create one, pick who’s taking part, then draw names.</Empty>
      )}
    </>
  );
}
/**
 * Lists the server's people and adds more from Discord. Only the owner can change who is an admin.
 */
function People({ data, owner }: { data: GroupDetail; owner: boolean }) {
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
        api<{ rematched: boolean; told: boolean }>('member_save', {
          group_id: data.group.id,
          discord_id,
          display_name,
          active: false,
        }),
      'Removed.',
    );
    if (!result) return;
    if (locked_in.length)
      save.tell(
        !result.rematched
          ? 'Removed. Their Santa has a new match.'
          : result.told
            ? 'Removed. Their Santa has a new match and a DM about it.'
            : 'Removed, and their Santa has a new match, but the DM didn’t go through. Open the exchange to try again.',
      );
    router.refresh();
  }
  return (
    <div className="grid-2">
      <section className="stack">
        <h2 className="section-title">
          People <span className="meta">· {current.length}</span>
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
                {m.locked_in.length ? (
                  <ConfirmButton
                    className="btn quiet small"
                    label="Remove"
                    title={`Remove ${m.display_name}?`}
                    body={
                      <>
                        <p>
                          Matches are locked in for {m.locked_in.join(' and ')}. Whoever has{' '}
                          {m.display_name} will give to the person {m.display_name} had instead. If
                          matches were already sent, they get a DM about it.
                        </p>
                        <p>
                          The new match might repeat one from a past year, and restoring{' '}
                          {m.display_name} later won’t undo it.
                        </p>
                      </>
                    }
                    confirmLabel="Remove"
                    confirmClassName="btn danger"
                    disabled={save.busy}
                    onConfirm={() => remove(m)}
                  />
                ) : (
                  <button
                    className="btn quiet small"
                    disabled={save.busy}
                    onClick={() => void remove(m)}
                  >
                    Remove
                  </button>
                )}
              </span>
            </li>
          ))}
        </ul>
        {removed.length > 0 && (
          <>
            <h3 className="section-title">Removed</h3>
            <ul className="plain-list">
              {removed.map((m) => (
                <li key={m.id}>
                  <Person person={m} />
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
          Removing someone takes them out of any exchange still going, and keeps the finished ones.
        </p>
        <Feedback {...save} />
      </section>
      <DiscordMemberPicker groupId={data.group.id} members={data.members} />
    </div>
  );
}
/** Lists past years, or shows the form for adding one. */
function History({ data }: { data: GroupDetail }) {
  const [adding, setAdding] = useState(false);
  const past = data.exchanges.filter((e) => e.historical);
  if (adding)
    return (
      <>
        <h2 className="section-title">Add a past year</h2>
        <PastYearEditor
          groupId={data.group.id}
          members={data.members}
          exchanges={data.exchanges}
          onDone={() => setAdding(false)}
        />
      </>
    );
  return (
    <>
      <div className="row between">
        <h2 className="section-title">Past years</h2>
        <button className="btn primary" onClick={() => setAdding(true)}>
          Add a past year
        </button>
      </div>
      <p className="muted">
        Past years help the draw avoid repeating matches. Partial years still count.
      </p>
      {past.length ? (
        <ExchangeList exchanges={[...past].sort((a, b) => b.sequence - a.sequence)} manage />
      ) : (
        <Empty title="No past years yet">
          Add the years your group did before using this site.
        </Empty>
      )}
    </>
  );
}
