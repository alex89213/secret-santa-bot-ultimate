/**
 * Description:  Fields for an exchange's name, budget and repeat rule, and the admin card that
 *               changes them or deletes the exchange.
 * Author:       Alex
 * Dependencies: react, next, domain/types.ts, domain/money.ts, components/api.ts,
 *               components/delete.tsx, components/feedback.tsx
 * @packageDocumentation
 */
'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import type { Exchange } from '@/domain/types';
import { CURRENCIES, currencyLabel } from '@/domain/money';
import { api, formValues, useAction } from './api';
import { DeleteExchange } from './delete';
import { Feedback } from './feedback';
/** Gets the settings from a submitted form that has both sets of fields. */
export function settingsValues(values: Record<string, FormDataEntryValue>) {
  return {
    name: values.name,
    budget: values.budget === '' ? null : Number(values.budget),
    currency: values.currency,
    mode: values.mode,
    recent_count: Number(values.recent_count) || 1,
  };
}
/** Shows the name and budget inputs. */
export function SettingsFields({ exchange: e }: { exchange?: Exchange }) {
  return (
    <>
      <label className="field">
        <span>Name</span>
        <input
          id="exchange-name"
          name="name"
          required
          maxLength={100}
          autoFocus
          defaultValue={e?.name}
        />
      </label>
      <div className="field">
        <span>
          Gift budget <span className="hint">· optional</span>
        </span>
        <div className="inline-fields">
          <input
            id="exchange-budget"
            name="budget"
            type="number"
            min="0"
            max="99999999"
            step="0.01"
            aria-label="Budget amount"
            defaultValue={e?.budget ?? ''}
          />
          <select
            id="exchange-currency"
            name="currency"
            defaultValue={e?.currency ?? 'USD'}
            aria-label="Currency"
          >
            {CURRENCIES.map((c) => (
              <option key={c} value={c}>
                {currencyLabel(c)}
              </option>
            ))}
          </select>
        </div>
      </div>
    </>
  );
}
/** Shows the choices for repeating past matches. */
export function RepeatFields({ exchange: e }: { exchange?: Exchange }) {
  const [mode, setMode] = useState<Exchange['mode']>(e?.mode ?? 'strict');
  const choice = (value: Exchange['mode']) => (
    <input
      type="radio"
      name="mode"
      value={value}
      checked={mode === value}
      onChange={() => setMode(value)}
    />
  );
  return (
    <fieldset className="field">
      <legend>Repeat rule</legend>
      <label className="choice">
        {choice('strict')}
        Never repeat a past match
      </label>
      <label className="choice">
        {choice('recent')}
        Avoid matches from the last
        <input
          id="exchange-recent-count"
          name="recent_count"
          type="number"
          min="1"
          max="100"
          defaultValue={e?.mode === 'recent' ? e.recent_count : 2}
          aria-label="Number of exchanges"
          onFocus={() => setMode('recent')}
        />
        exchanges
      </label>
      <label className="choice">
        {choice('minimize')}
        Allow repeats if there’s no other way
      </label>
    </fieldset>
  );
}
/** Shows the settings card, which stays closed until it's needed. */
export function ExchangeSettings({ exchange: e }: { exchange: Exchange }) {
  const router = useRouter(),
    action = useAction(),
    [open, setOpen] = useState(false);
  const draft = e.status === 'draft';
  return (
    <section className="card" aria-label="Exchange settings">
      <h2 className="section-title">Exchange settings</h2>
      {!open ? (
        <>
          <p className="muted">
            {draft
              ? 'Name, budget, repeat rule and deleting this exchange.'
              : 'Name, budget and deleting this exchange.'}
          </p>
          <div className="row">
            <button
              type="button"
              className="btn secondary"
              onClick={() => {
                action.tell('');
                setOpen(true);
              }}
            >
              Open settings
            </button>
          </div>
        </>
      ) : (
        <>
          <form
            className="form"
            onSubmit={async (ev) => {
              ev.preventDefault();
              const values = settingsValues(formValues(ev.currentTarget));
              const saved = await action.run(
                () =>
                  api('exchange_settings', {
                    exchange_id: e.id,
                    ...values,
                    // the rule is fixed once matches are locked in, so its fields aren't shown
                    ...(draft ? {} : { mode: e.mode, recent_count: e.recent_count }),
                  }),
                'Saved.',
              );
              if (!saved) return;
              setOpen(false);
              router.refresh();
            }}
          >
            <SettingsFields exchange={e} />
            {draft && <RepeatFields exchange={e} />}
            {draft && <p className="meta">Changing the repeat rule clears the current draw.</p>}
            <div className="row">
              <button className="btn primary" disabled={action.busy}>
                Save settings
              </button>
              <button type="button" className="btn secondary" onClick={() => setOpen(false)}>
                Close
              </button>
            </div>
          </form>
          <DeleteExchange exchange={e} />
        </>
      )}
      <Feedback {...action} />
    </section>
  );
}
