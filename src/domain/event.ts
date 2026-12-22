/**
 * Description:  Writes out an exchange's date, time and place, and counts the days left. Dates are
 *               YYYY-MM-DD text with no time zone, since everyone meets at the same place.
 * Author:       Alex
 * Dependencies: domain/types.ts
 * @packageDocumentation
 */
import type { Exchange } from './types';
export type ExchangeEvent = Pick<Exchange, 'opens_on' | 'opens_at' | 'place'>;
const DAY = 86_400_000;
const part = (date: string, options: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat('en', { ...options, timeZone: 'UTC' }).format(new Date(date));
/** Gets the date on this device, or in UTC when `utc` is set, as YYYY-MM-DD. */
export function today(now = new Date(), utc = false): string {
  const local = utc ? now : new Date(now.getTime() - now.getTimezoneOffset() * 60_000);
  return local.toISOString().slice(0, 10);
}
/** Counts the days from one date to another, negative when the second is earlier. */
export const daysBetween = (from: string, to: string) =>
  Math.round((Date.parse(to) - Date.parse(from)) / DAY);
/** Writes a date such as "December 25". */
export const longDate = (date: string) => part(date, { month: 'long', day: 'numeric' });
/** Gets the two parts shown on the calendar page, such as "Dec" and "25". */
export const calendarPage = (date: string) => ({
  month: part(date, { month: 'short' }),
  day: part(date, { day: 'numeric' }),
});
/** Writes a time such as "6 PM" or "6:30 PM" from HH:MM text. */
export function clockTime(time: string): string {
  const [hour, minute] = time.split(':').map(Number);
  return `${hour % 12 || 12}${minute ? `:${String(minute).padStart(2, '0')}` : ''} ${hour < 12 ? 'AM' : 'PM'}`;
}
/**
 * Writes when and where gifts are opened, such as "Friday at 6 PM, Taylor's place". The date is
 * added when it's more than six days from `now`, or always when `now` is left out. Returns an empty
 * string when nothing is set.
 */
export function whenAndWhere(event: ExchangeEvent, now?: string): string {
  const { opens_on: date, opens_at: time, place } = event;
  if (!date) return place ?? '';
  const days = now ? daysBetween(now, date) : -1;
  const weekday = part(date, { weekday: 'long' });
  const day = days >= 0 && days < 7 ? weekday : `${weekday}, ${longDate(date)}`;
  return [time ? `${day} at ${clockTime(time)}` : day, place].filter(Boolean).join(', ');
}
/** Writes how long is left, such as "3 days until gifts". */
export function countdown(date: string, now: string): string {
  const days = daysBetween(now, date);
  if (days > 1) return `${days} days until gifts`;
  if (days === 1) return 'Gifts open tomorrow';
  if (days === 0) return 'Gifts open today';
  return `Gifts opened ${longDate(date)}`;
}
/** Names the to-do list after the deadline, such as "Before Friday". */
export function deadline(date: string | null, now: string): string {
  const days = date ? daysBetween(now, date) : -1;
  if (!date || days < 0) return 'Before gifts open';
  if (days === 0) return 'Before gifts open today';
  return `Before ${days < 7 ? part(date, { weekday: 'long' }) : longDate(date)}`;
}
