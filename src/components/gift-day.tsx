/**
 * Description:  Calendar page with the days left until gifts are opened, and where. The page and the
 *               countdown can also be used on their own.
 * Author:       Alex
 * Dependencies: react, domain/event.ts, components/use-today.ts
 * @packageDocumentation
 */
'use client';
import { calendarPage, countdown, whenAndWhere, type ExchangeEvent } from '@/domain/event';
import { useToday } from './use-today';
/** Shows a date as a page of a calendar. Put the date in the text beside it too. */
export function Calendar({ date }: { date: string }) {
  const { month, day } = calendarPage(date);
  return (
    <span className="calendar" aria-hidden="true">
      <small>{month}</small>
      <b>{day}</b>
    </span>
  );
}
/** Writes how long is left until a date, such as "3 days until gifts." */
export function Countdown({ date, serverToday }: { date: string; serverToday: string }) {
  return <>{countdown(date, useToday(serverToday))}.</>;
}
/** Shows nothing until an exchange has a date or a place. */
export function GiftDay({ event, serverToday }: { event: ExchangeEvent; serverToday: string }) {
  const now = useToday(serverToday),
    { opens_on: date, place } = event;
  if (!date) return place ? <p className="muted">{place}</p> : null;
  return (
    <div className="gift-day">
      <Calendar date={date} />
      <span>
        <b>{countdown(date, now)}</b>
        <span className="muted">{whenAndWhere(event, now)}</span>
      </span>
    </div>
  );
}
