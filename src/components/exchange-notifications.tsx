/**
 * Description:  Sending matches. Queues one DM per person and keeps sending batches while the page
 *               is open.
 * Author:       Alex
 * Dependencies: react, next, domain/types.ts, components/api.ts, components/feedback.tsx,
 *               components/confirm.tsx
 * @packageDocumentation
 */
'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import type { ExchangeDetail, DeliveryProgress, Delivery } from '@/domain/types';
import { api, useAction } from './api';
import { Feedback } from './feedback';
import { ConfirmButton } from './confirm';
/** Counts the page's saved deliveries by status, before the first live update. */
function progress(data: ExchangeDetail): DeliveryProgress {
  const count = (s: Delivery['status']) => data.deliveries.filter((d) => d.status === s).length;
  return {
    deliveries: data.deliveries,
    total: data.deliveries.length,
    pending: count('pending'),
    sending: count('sending'),
    sent: count('sent'),
    failed: count('failed'),
    next_attempt_at: null,
  };
}
/** Tracks an exchange's DMs, and keeps sending batches while the page is open. */
export function useSending(data: ExchangeDetail) {
  const [status, setStatus] = useState(() => progress(data)),
    [running, setRunning] = useState(false),
    [error, setError] = useState('');
  const action = useAction();
  const eid = data.exchange.id;
  function apply(result: DeliveryProgress) {
    setStatus(result);
    setRunning(result.pending + result.sending > 0);
  }
  useEffect(() => {
    if (!running) return;
    const controller = new AbortController();
    const retry = status.next_attempt_at ? Date.parse(status.next_attempt_at) - Date.now() : 0;
    const delay = Math.max(1000, Math.min(60000, retry > 0 ? retry : status.sending ? 3000 : 1000));
    const timer = setTimeout(async () => {
      try {
        const result = await api<DeliveryProgress>(
          'notifications_process',
          { exchange_id: eid },
          controller.signal,
        );
        if (!controller.signal.aborted) apply(result);
      } catch (e) {
        if (!controller.signal.aborted) {
          setError(e instanceof Error ? e.message : 'Sending paused. Resume to continue.');
          setRunning(false);
        }
      }
    }, delay);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [running, status, eid]);
  useEffect(() => {
    if (running || (!status.pending && !status.sending)) return;
    const controller = new AbortController();
    const timer = setInterval(() => {
      void api<DeliveryProgress>('notifications_status', { exchange_id: eid }, controller.signal)
        .then(setStatus)
        .catch(() => {});
    }, 5000);
    return () => {
      clearInterval(timer);
      controller.abort();
    };
  }, [running, status.pending, status.sending, eid]);
  async function send(retry = false) {
    setError('');
    const result = await action.run(async () => {
      if (retry) await api('notifications_retry', { exchange_id: eid, acknowledge: true });
      return api<DeliveryProgress>(retry ? 'notifications_process' : 'notifications_send', {
        exchange_id: eid,
      });
    }, '');
    if (result) apply(result);
  }
  return {
    status,
    send,
    busy: action.busy || running,
    waiting: running && Boolean(status.next_attempt_at),
    complete: status.total > 0 && status.sent === status.total,
    error: error || action.error,
  };
}
/** Shows how sending is going, with the buttons to send, resume and try again. */
export function SendMatches({
  data,
  sending,
  children,
}: {
  data: ExchangeDetail;
  sending: ReturnType<typeof useSending>;
  /** Sits next to the buttons. */
  children?: React.ReactNode;
}) {
  const { status, send, busy, waiting, complete, error } = sending;
  const total = status.total || data.participants.length;
  const retryable = status.deliveries.some((d) => d.status === 'failed');
  const uncertain = status.deliveries.some((d) => d.error_code === 'uncertain_delivery');
  return (
    <>
      <div className="stack">
        <h2 className="section-title">
          {complete
            ? 'Everyone has their match'
            : status.total
              ? `${status.sent} of ${total} people have their match`
              : 'Matches are locked in'}
        </h2>
        <p role="status" className="muted">
          {complete
            ? `All ${total} sent. Next up is opening gifts.`
            : busy
              ? `Sending… ${status.sent} of ${total} sent.`
              : status.total
                ? 'Progress is saved, so you can leave and come back. Sending never changes the matches.'
                : 'Next, send each person a Discord DM with their match and a link to the site.'}
        </p>
        {waiting && (
          <p className="meta">Discord asked us to wait. Sending continues automatically.</p>
        )}
      </div>
      {status.failed > 0 && (
        <p className="notice">
          Some DMs didn’t go through. Check Discord message permissions or restore access for people
          who should receive their match, then try again.
        </p>
      )}
      <div className="row">
        {complete && data.exchange.status === 'finalized' && (
          <Link className="btn primary" href={`/party/${data.exchange.id}`}>
            Go to the party
          </Link>
        )}
        {!complete && (
          <ConfirmButton
            className="btn primary"
            label={
              busy
                ? 'Sending…'
                : status.pending || status.sending
                  ? 'Resume sending'
                  : 'Send everyone their match'
            }
            title="Send everyone their match?"
            body={
              <p>
                Each person in {data.exchange.name} gets a Discord DM with their match. Anyone
                already sent is skipped.
              </p>
            }
            confirmLabel="Send"
            disabled={busy}
            onConfirm={() => send()}
          />
        )}
        {status.failed > 0 && (
          <ConfirmButton
            label="Try failed ones again"
            title="Try the failed DMs again?"
            body={
              uncertain ? (
                <p>
                  Some of these might have arrived even though Discord didn’t confirm it. Trying
                  again could send those people a second copy.
                </p>
              ) : (
                <p>
                  Only failed DMs for people with access are retried, with a fresh attempt limit.
                </p>
              )
            }
            confirmLabel="Try again"
            disabled={busy || !retryable}
            onConfirm={() => send(true)}
          />
        )}
        {children}
      </div>
      <Feedback error={error} />
    </>
  );
}
