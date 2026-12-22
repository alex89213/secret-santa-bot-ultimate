/**
 * Description:  React hook that gives the date on the person's own device.
 * Author:       Alex
 * Dependencies: react, domain/event.ts
 * @packageDocumentation
 */
'use client';
import { useSyncExternalStore } from 'react';
import { today } from '@/domain/event';
const never = () => () => {};
/**
 * Gets today's date as YYYY-MM-DD. The server doesn't know the person's time zone, so its own date,
 * `serverToday`, is used until the page is interactive.
 */
export const useToday = (serverToday: string) =>
  useSyncExternalStore(
    never,
    () => today(),
    () => serverToday,
  );
