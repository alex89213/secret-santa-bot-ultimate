/**
 * Description:  Browser helpers for calling /api/command and tracking an action's busy, error and
 *               success state.
 * Author:       Alex
 * Dependencies: react, server/validation.ts
 * @packageDocumentation
 */
'use client';
import { useState } from 'react';
import type { Operation } from '@/server/validation';
/** An error from the server, with the seconds to wait in `retryAfter` when a rate limit was hit. */
export class ApiError extends Error {
  constructor(
    message: string,
    public status: number,
    public retryAfter = 0,
  ) {
    super(message);
  }
}
/**
 * Sends one command to `/api/command` and returns its data.
 *
 * @param operation - The name of the command.
 * @param payload - The command's input, checked again on the server.
 * @param signal - Cancels the request.
 * @returns The command's result.
 * @throws {@link ApiError} Thrown when the server refuses the command.
 */
export async function api<T = unknown>(
  operation: Operation,
  payload: unknown = {},
  signal?: AbortSignal,
): Promise<T> {
  const response = await fetch('/api/command', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ operation, payload }),
    cache: 'no-store',
    signal,
  });
  const body = await response.json();
  if (!response.ok)
    throw new ApiError(
      body.error ?? 'Request failed.',
      response.status,
      Number(response.headers.get('Retry-After')) || 0,
    );
  return body.data as T;
}
/**
 * Tracks one action at a time for a form or button: whether it's running, and the message to show
 * after it. `run` returns the action's result, or undefined when it failed.
 */
export function useAction() {
  const [busy, setBusy] = useState(false),
    [error, setError] = useState(''),
    [success, setSuccess] = useState('');
  async function run<T>(fn: () => Promise<T>, message = 'Saved.'): Promise<T | undefined> {
    setBusy(true);
    setError('');
    setSuccess('');
    try {
      const result = await fn();
      setSuccess(message);
      return result;
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Something went wrong.');
    } finally {
      setBusy(false);
    }
  }
  /** `tell` shows a message that depends on the result. */
  return { busy, error, success, run, tell: setSuccess };
}
/** Gets a form's named fields as an object. */
export function formValues(form: HTMLFormElement) {
  return Object.fromEntries(new FormData(form));
}
