/**
 * Description:  Delete controls for an exchange, past year or whole server that ask for its exact
 *               name first.
 * Author:       Alex
 * Dependencies: react, next, domain/types.ts, components/api.ts, components/feedback.tsx
 * @packageDocumentation
 */
'use client';
import { useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import type { Exchange, GroupDetail } from '@/domain/types';
import { api, useAction } from './api';
import { Feedback } from './feedback';
/** Deletes an exchange or past year, then opens its server. */
export function DeleteExchange({ exchange }: { exchange: Exchange }) {
  const what = exchange.historical ? 'past year' : 'exchange';
  return (
    <DeleteByName
      heading={`Delete this ${what}`}
      hint="Removes it and its matches for good."
      button={`Delete ${what}`}
      name={exchange.name}
      warning={`This deletes the ${what}, its people list, its matches and its DM records. Its matches will no longer count when avoiding repeats. DMs already sent stay in Discord.${exchange.status === 'finalized' && !exchange.historical ? ' If you start a new exchange, tell everyone to ignore their old match. Check whether anyone has already bought a gift.' : ''}`}
      onDelete={async (confirm_name) => {
        await api('exchange_delete', { exchange_id: exchange.id, confirm_name });
        return `/servers/${exchange.group_id}`;
      }}
    />
  );
}
/** Removes a server from the site and takes the bot out of it, then opens the Servers page. */
export function DeleteServer({ group }: { group: GroupDetail['group'] }) {
  return (
    <DeleteByName
      heading="Remove this server"
      hint="Deletes its people, exchanges, history and wishlists, and the bot leaves."
      button="Remove server"
      name={group.name}
      warning="This deletes the server’s people, exchanges, past years, matches and wishlists from this site for good, and the bot leaves the Discord server. Nothing in Discord is deleted."
      onDelete={async (confirm_name) => {
        const { left } = await api<{ left: boolean }>('group_delete', {
          group_id: group.id,
          confirm_name,
        });
        return left ? '/servers' : '/servers?add=still-there';
      }}
    />
  );
}
/**
 * Shows a delete button whose dialog only goes ahead once the exact name is typed. The database
 * checks the name again.
 */
function DeleteByName({
  heading,
  hint,
  button,
  name,
  warning,
  onDelete,
}: {
  heading: string;
  hint: string;
  button: string;
  name: string;
  warning: string;
  /** Deletes the item and returns the page to open next. */
  onDelete: (confirmation: string) => Promise<string>;
}) {
  const dialog = useRef<HTMLDialogElement>(null),
    [confirmation, setConfirmation] = useState('');
  const action = useAction(),
    router = useRouter();
  return (
    <div className="danger-zone">
      <div>
        <h2 className="section-title">{heading}</h2>
        <p className="meta">{hint}</p>
      </div>
      <button
        className="btn danger"
        onClick={() => {
          setConfirmation('');
          dialog.current?.showModal();
        }}
      >
        {button}
      </button>
      <dialog
        ref={dialog}
        className="dialog"
        aria-labelledby="delete-title"
        onCancel={(e) => {
          if (action.busy) e.preventDefault();
        }}
      >
        <h2 id="delete-title">
          {button.split(' ')[0]} {name}?
        </h2>
        <p className="muted">{warning}</p>
        <form
          className="form"
          style={{ marginTop: 16 }}
          onSubmit={async (e) => {
            e.preventDefault();
            const next = await action.run(() => onDelete(confirmation), 'Deleted.');
            if (next) {
              dialog.current?.close();
              router.replace(next);
              router.refresh();
            }
          }}
        >
          <label className="field">
            <span>Type “{name}” to confirm</span>
            <input
              id="delete-confirm-name"
              autoComplete="off"
              value={confirmation}
              onChange={(e) => setConfirmation(e.target.value)}
              required
              maxLength={100}
            />
          </label>
          <div className="actions">
            <button
              type="button"
              className="btn secondary"
              disabled={action.busy}
              onClick={() => dialog.current?.close()}
            >
              Cancel
            </button>
            <button className="btn danger" disabled={action.busy || confirmation !== name}>
              {action.busy ? 'Deleting…' : button}
            </button>
          </div>
          <Feedback {...action} />
        </form>
      </dialog>
    </div>
  );
}
