/**
 * Description:  "Check matches" card. Shows only the requested part of the match circle, one step
 *               at a time, and hides it again on request.
 * Author:       Alex
 * Dependencies: react, domain/types.ts, domain/draw.ts, domain/privacy.ts, components/api.ts,
 *               components/feedback.tsx, components/garland.tsx
 * @packageDocumentation
 */
'use client';
import { useRef, useState, useEffect } from 'react';
import type { ExchangeDetail } from '@/domain/types';
import type { Pair } from '@/domain/draw';
import { revealsCircle } from '@/domain/privacy';
import { api } from './api';
import { Feedback } from './feedback';
import { Garland } from './garland';
/**
 * Shows the "Check matches" card. The server returns only the requested matches, and hiding them
 * clears them from the page.
 */
export function ChainInspector({
  data,
  embedded = false,
}: {
  data: ExchangeDetail;
  embedded?: boolean;
}) {
  const [open, setOpen] = useState(false),
    [pairs, setPairs] = useState<Pair[]>([]),
    [count, setCount] = useState(1),
    [start, setStart] = useState(data.own_member_id ?? ''),
    [ack, setAck] = useState(false),
    [fullAck, setFullAck] = useState(false),
    [error, setError] = useState(''),
    [busy, setBusy] = useState(false);
  const pending = useRef<AbortController | null>(null);
  useEffect(() => () => pending.current?.abort(), []);
  const draft = data.exchange.status === 'draft',
    size = data.participants.length,
    participating = Boolean(data.own_member_id);
  const person = (id: string) => {
    const found = data.participants.find((p) => p.id === id);
    const display_name = id === data.own_member_id ? 'You' : (found?.display_name ?? 'Someone');
    return { id, display_name, avatar: found?.avatar ?? null };
  };
  async function reveal(n: number) {
    if (revealsCircle(n, size) && !fullAck) return;
    pending.current?.abort();
    const controller = new AbortController();
    pending.current = controller;
    setBusy(true);
    setError('');
    try {
      const result = await api<{ connections: Pair[] }>(
        'chain',
        {
          exchange_id: data.exchange.id,
          count: n,
          ...(!participating ? { start, acknowledge: ack } : {}),
          acknowledgeFull: fullAck,
          ...(draft ? { candidate_created_at: data.validation?.created_at } : {}),
        },
        controller.signal,
      );
      if (!controller.signal.aborted) {
        setPairs(result.connections);
        setCount(n);
      }
    } catch (e) {
      if (!controller.signal.aborted)
        setError(e instanceof Error ? e.message : 'Couldn’t check the matches.');
    } finally {
      if (!controller.signal.aborted) setBusy(false);
    }
  }
  function hide() {
    pending.current?.abort();
    setOpen(false);
    setPairs([]);
    setCount(1);
    setAck(false);
    setFullAck(false);
    setBusy(false);
    setError('');
  }
  const blocked = !participating && (!start || !ack);
  return (
    <section className={embedded ? 'chain-review stack' : 'card'} aria-label="Check matches">
      <h2 className="section-title">Check matches</h2>
      <p className="muted">
        {draft
          ? 'Look at part of this draw before locking it in. Nobody is messaged.'
          : 'Look at part of the locked-in matches.'}{' '}
        {participating ? 'You start with your own match.' : ''}
      </p>
      {revealsCircle(1, size) && (
        <p className="meta">With this few people, one match gives away the whole circle.</p>
      )}
      {!open ? (
        <button
          className="btn secondary"
          style={{ justifySelf: 'start' }}
          onClick={() => {
            setOpen(true);
            if (participating && !revealsCircle(1, size)) void reveal(1);
          }}
        >
          {participating && !revealsCircle(1, size) ? 'Show my match' : 'Check matches'}
        </button>
      ) : (
        <>
          {!participating && (
            <>
              <label className="field">
                <span>Start from</span>
                <select
                  value={start}
                  onChange={(e) => {
                    pending.current?.abort();
                    setBusy(false);
                    setStart(e.target.value);
                    setPairs([]);
                    setFullAck(false);
                  }}
                >
                  <option value="">Pick a person</option>
                  {data.participants.map((p) => (
                    <option value={p.id} key={p.id}>
                      {p.display_name}
                    </option>
                  ))}
                </select>
              </label>
              <label className="choice">
                <input type="checkbox" checked={ack} onChange={(e) => setAck(e.target.checked)} />I
                understand this shows who other people are giving to.
              </label>
            </>
          )}
          <div className="chain" aria-live="polite">
            {pairs.length ? (
              <Garland
                people={[
                  person(pairs[0].giver),
                  // the last match of a full circle goes back to the first person
                  ...pairs.slice(0, size - 1).map((p) => person(p.recipient)),
                ]}
                closed={pairs.length === size}
                stagger={count > 2}
              />
            ) : (
              <span className="muted">Nothing shown yet.</span>
            )}
          </div>
          <label className="field">
            <span>
              How many matches to show <span className="hint">· 1 to {size}</span>
            </span>
            <input
              type="number"
              min={1}
              max={size}
              value={count}
              style={{ width: 100 }}
              onChange={(e) => {
                setCount(Number(e.target.value));
                setFullAck(false);
              }}
            />
          </label>
          {revealsCircle(count, size) && (
            <label className="choice">
              <input
                type="checkbox"
                checked={fullAck}
                onChange={(e) => setFullAck(e.target.checked)}
              />
              I understand these matches reveal enough to work out the entire circle.
            </label>
          )}
          <div className="row">
            <button
              className="btn primary"
              disabled={
                busy ||
                blocked ||
                (revealsCircle(count, size) && !fullAck) ||
                !Number.isInteger(count) ||
                count < 1 ||
                count > size
              }
              onClick={() => void reveal(count)}
            >
              Show {count}
            </button>
            {!revealsCircle(count + 1, size) && (
              <button
                className="btn secondary"
                disabled={busy || blocked}
                onClick={() => void reveal(count + 1)}
              >
                One more
              </button>
            )}
            <button className="btn quiet" onClick={hide}>
              Hide matches
            </button>
          </div>
          <Feedback error={error} />
        </>
      )}
    </section>
  );
}
