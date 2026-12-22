/**
 * Description:  Fields for when and where gifts are opened, and the admin section that edits them
 *               on an existing exchange.
 * Author:       Alex
 * Dependencies: react, next, domain/types.ts, domain/event.ts, components/api.ts,
 *               components/feedback.tsx
 * @packageDocumentation
 */
'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import type { Exchange } from '@/domain/types';
import { whenAndWhere, type ExchangeEvent } from '@/domain/event';
import { api, formValues, useAction } from './api';
import { Feedback } from './feedback';
/** Gets the event fields from a submitted form. A time only counts together with a date. */
export function eventValues(values: Record<string, FormDataEntryValue>) {
  const date = String(values.opens_on ?? '');
  return {
    opens_on: date || null,
    opens_at: (date && String(values.opens_at ?? '')) || null,
    place: String(values.place ?? ''),
  };
}
/** Shows the optional date, time and place inputs. The time stays off until there's a date. */
export function EventFields({ event }: { event?: ExchangeEvent }) {
  const [date, setDate] = useState(event?.opens_on ?? '');
  return (
    <>
      <div className="field">
        <span>
          When gifts are opened <span className="hint">· optional</span>
        </span>
        <div className="inline-fields">
          <input
            name="opens_on"
            type="date"
            aria-label="Date"
            max="9999-12-31"
            value={date}
            onChange={(ev) => setDate(ev.target.value)}
          />
          <input
            name="opens_at"
            type="time"
            aria-label="Time"
            disabled={!date}
            defaultValue={event?.opens_at?.slice(0, 5) ?? ''}
          />
        </div>
      </div>
      <label className="field">
        <span>
          Where <span className="hint">· optional</span>
        </span>
        <input name="place" maxLength={100} defaultValue={event?.place ?? ''} />
      </label>
    </>
  );
}
/**
 * Shows when and where gifts are opened, and lets an admin change it. This never affects the draw.
 */
export function EventEditor({ exchange: e }: { exchange: Exchange }) {
  const router = useRouter(),
    action = useAction(),
    [editing, setEditing] = useState(false);
  const text = whenAndWhere(e);
  return (
    <section className="card" id="gift-day">
      <div className="row between">
        <div>
          <h2 className="section-title">Date and place</h2>
          {!editing && (
            <p className="muted">{text || 'Set these so everyone sees how many days are left.'}</p>
          )}
        </div>
        {!editing && (
          <button type="button" className="btn secondary" onClick={() => setEditing(true)}>
            {text ? 'Edit' : 'Add a date'}
          </button>
        )}
      </div>
      {editing && (
        <form
          className="form"
          onSubmit={async (ev) => {
            ev.preventDefault();
            const event = eventValues(formValues(ev.currentTarget));
            const saved = await action.run(
              () => api('exchange_event', { exchange_id: e.id, ...event }),
              '',
            );
            if (!saved) return;
            setEditing(false);
            router.refresh();
          }}
        >
          <EventFields event={e} />
          <div className="row">
            <button className="btn primary" disabled={action.busy}>
              Save date and place
            </button>
            <button type="button" className="btn secondary" onClick={() => setEditing(false)}>
              Cancel
            </button>
          </div>
        </form>
      )}
      <Feedback {...action} />
    </section>
  );
}
