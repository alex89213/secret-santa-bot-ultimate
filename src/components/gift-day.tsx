/**
 * Description:  Calendar page with the days left until gifts are opened, and where.
 * Author:       Alex
 * Dependencies: react, domain/event.ts, components/use-today.ts
 * @packageDocumentation
 */
'use client';
import { calendarPage, countdown, whenAndWhere, type ExchangeEvent } from '@/domain/event';
import { useToday } from './use-today';
/** Shows nothing until an exchange has a date or a place. */
export function GiftDay({ event, serverToday }: { event: ExchangeEvent; serverToday: string }) {
  const now = useToday(serverToday),
    { opens_on: date, place } = event;
  if (!date) return place ? <p className="muted">{place}</p> : null;
  const { month, day } = calendarPage(date);
  return (
    <div className="gift-day">
      <span className="calendar" aria-hidden="true">
        <small>{month}</small>
        <b>{day}</b>
      </span>
      <span>
        <b>{countdown(date, now)}</b>
        <span className="muted">{whenAndWhere(event, now)}</span>
      </span>
    </div>
  );
}
