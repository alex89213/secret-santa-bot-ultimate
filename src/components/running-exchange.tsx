/**
 * Description:  A running exchange as an admin sees it outside its own page: the date, what comes
 *               next and how far along it is.
 * Author:       Alex
 * Dependencies: domain/types.ts, domain/progress.ts, components/decor.tsx, components/gift-day.tsx,
 *               components/steps.tsx
 * @packageDocumentation
 */
import type { ReactNode } from 'react';
import type { ExchangeDetail } from '@/domain/types';
import { nextStep, stepsDone } from '@/domain/progress';
import { OpenHatArt } from './decor';
import { Calendar, Countdown } from './gift-day';
import { Steps } from './steps';
/** Shows an exchange's name with its date beside it. `actions` go across from the name. */
export function RunningExchange({
  data,
  serverToday,
  actions,
}: {
  data: ExchangeDetail;
  serverToday: string;
  actions?: ReactNode;
}) {
  const { exchange: e } = data;
  return (
    <div className="running">
      <div className="row between">
        <Dated date={e.opens_on} title={e.name}>
          {nextStep(data, serverToday).note}{' '}
          {e.opens_on && <Countdown date={e.opens_on} serverToday={serverToday} />}
        </Dated>
        {actions}
      </div>
      <Steps done={stepsDone(data)} />
    </div>
  );
}
/** Shows a calendar page beside a title and some details, or a Santa hat without a date. */
export function Dated({
  date,
  title,
  children,
}: {
  date?: string | null;
  title: string;
  children: ReactNode;
}) {
  return (
    <div className="dated">
      {date ? (
        <Calendar date={date} />
      ) : (
        <span className="no-date">
          <OpenHatArt />
        </span>
      )}
      <div>
        <h3>{title}</h3>
        <p className="muted">{children}</p>
      </div>
    </div>
  );
}
