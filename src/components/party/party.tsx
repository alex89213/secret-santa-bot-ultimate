/**
 * Description:  Runs the party: spin the wreath to pick someone, let them open their gift, open the
 *               box to show who it's from, and repeat until everyone has had a turn.
 * Author:       Alex
 * Dependencies: react, next, lucide-react, domain/types.ts, domain/draw.ts, components/api.ts,
 *               components/avatar.tsx, components/feedback.tsx, components/confirm.tsx, components/garland.tsx,
 *               components/motion.ts, components/party
 * @packageDocumentation
 */
'use client';
import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { Volume2, VolumeX } from 'lucide-react';
import type { Exchange } from '@/domain/types';
import type { Pair } from '@/domain/draw';
import { api } from '../api';
import { Avatar } from '../avatar';
import { Feedback } from '../feedback';
import { ConfirmButton } from '../confirm';
import { Garland } from '../garland';
import { sleep } from '../motion';
import { Confetti } from './confetti';
import { GiftBox, type BoxState } from './gift-box';
import { cheer, land } from './sound';
import { Wreath, type Guest } from './wreath';
/** More people than this don't fit on the wreath, so a random few take the places. */
const PLACES = 24;
/** Returns a shuffled copy, with every order equally likely. */
function shuffled<T>(items: T[]): T[] {
  const result = [...items];
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}
type Step = 'intro' | 'wreath' | 'box' | 'end';
/**
 * Runs the party page: spin the wreath to pick a person, then open their box to see who their gift
 * is from. The server sends one giver at a time, only when a box is opened. This device remembers
 * who has had a turn, so a reload picks up where it left off.
 */
export function Party({
  exchange,
  people,
  ownId,
}: {
  exchange: Exchange;
  people: Guest[];
  ownId: string | null;
}) {
  const [step, setStep] = useState<Step>('intro'),
    [done, setDone] = useState<string[]>([]),
    [onWreath, setOnWreath] = useState<Guest[]>(people.slice(0, PLACES)),
    [target, setTarget] = useState<string | null>(null),
    [picked, setPicked] = useState<Guest | null>(null),
    [box, setBox] = useState<BoxState>('closed'),
    [santa, setSanta] = useState<Guest | null>(null),
    [circle, setCircle] = useState<Guest[] | null>(null),
    [burst, setBurst] = useState(0),
    [sound, setSound] = useState(true),
    [error, setError] = useState('');
  const main = useRef<HTMLButtonElement>(null);
  const place = `ssbu-party-${exchange.id}`;
  const find = (id: string) => people.find((p) => p.id === id)!;
  // the saved list includes everyone whose reveal has opened or been skipped
  const opened = done;
  // move the keyboard to the next button, so the whole party can be run with the space bar
  useEffect(() => {
    if (!target) main.current?.focus({ preventScroll: true });
  }, [step, target, box]);
  function save(ids: string[]) {
    setDone(ids);
    try {
      // only who has had a turn is kept, never who gave to whom
      localStorage.setItem(place, JSON.stringify(ids));
    } catch {
      // the party still works, it just can't pick up where it left off
    }
  }
  /** Goes to the wreath with whoever is left, or to the end when nobody is. */
  function next(ids: string[]) {
    const waiting = people.filter((p) => !ids.includes(p.id));
    setPicked(null);
    setSanta(null);
    setBox('closed');
    setError('');
    setOnWreath(shuffled(waiting).slice(0, PLACES));
    setStep(waiting.length ? 'wreath' : 'end');
    if (!waiting.length) {
      setBurst((n) => n + 1);
      if (sound) cheer();
    }
  }
  function start() {
    let ids: string[] = [];
    try {
      const saved: unknown = JSON.parse(localStorage.getItem(place) ?? '[]');
      if (Array.isArray(saved)) ids = people.map((p) => p.id).filter((id) => saved.includes(id));
    } catch {
      // start from the beginning when the saved place can't be read
    }
    save(ids);
    next(ids);
  }
  async function landed() {
    const winner = find(target!);
    if (sound) land();
    // hold on the name for a moment before the box drops in
    await sleep(1100);
    setPicked(winner);
    setTarget(null);
    setStep('box');
  }
  function spin() {
    // with one person left there's nothing to pick
    if (onWreath.length === 1) {
      setPicked(onWreath[0]);
      setStep('box');
      return;
    }
    setTarget(onWreath[Math.floor(Math.random() * onWreath.length)].id);
  }
  async function open() {
    setBox('shaking');
    setError('');
    try {
      const [result] = await Promise.all([
        api<{ giver: string }>('party_reveal', {
          exchange_id: exchange.id,
          member_id: picked!.id,
          acknowledge: true,
        }),
        sleep(900),
      ]);
      setSanta(find(result.giver));
      save([...new Set([...done, picked!.id])]);
      setBox('open');
      setBurst((n) => n + 1);
      if (sound) cheer();
    } catch (e) {
      setBox('closed');
      setError(e instanceof Error ? e.message : 'Couldn’t open the box. Try again.');
    }
  }
  function finishTurn() {
    const ids = [...new Set([...done, picked!.id])];
    save(ids);
    next(ids);
  }
  async function showCircle() {
    setError('');
    try {
      const { connections } = await api<{ connections: Pair[] }>('chain', {
        exchange_id: exchange.id,
        count: people.length,
        ...(ownId ? {} : { start: people[0].id, acknowledge: true }),
        acknowledgeFull: true,
      });
      setCircle(connections.map((c) => find(c.giver)));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Couldn’t load the circle. Try again.');
    }
  }
  return (
    <>
      <div className="party-bar">
        <Link className="btn quiet" href={`/exchanges/${exchange.id}/manage`}>
          Leave the party
        </Link>
        <span className="row">
          {step !== 'intro' && done.length > 0 && (
            <ConfirmButton
              className="btn quiet"
              label="Start over"
              title="Start the party over?"
              body={
                <p>This clears this device’s saved turns. Revealed matches cannot be unseen.</p>
              }
              confirmLabel="Start over"
              disabled={target !== null || box === 'shaking'}
              onConfirm={() => {
                save([]);
                setCircle(null);
                next([]);
              }}
            />
          )}
          <button
            className="icon-btn"
            aria-label="Sound"
            aria-pressed={sound}
            onClick={() => setSound(!sound)}
          >
            {sound ? <Volume2 size={18} /> : <VolumeX size={18} />}
          </button>
        </span>
      </div>
      <div className="party-stage" data-step={step}>
        {step === 'intro' && (
          <div className="party-intro">
            <h1>{exchange.name}</h1>
            <p>
              Spin the wreath to pick who opens a gift. Once they’ve guessed who it’s from, open the
              box to find out.
            </p>
            <button ref={main} className="btn primary big" onClick={start}>
              Start the party
            </button>
            <p className="meta">
              Everyone who can see this screen will find out who gave to whom, one person at a time.
            </p>
          </div>
        )}
        {step === 'wreath' && (
          <>
            <Wreath
              key={done.length}
              guests={onWreath}
              target={target}
              sound={sound}
              onLand={() => void landed()}
            >
              <button
                ref={main}
                className={`spin ${onWreath.length === 1 ? 'last' : ''}`}
                onClick={spin}
              >
                {onWreath.length === 1 ? 'Last one' : 'Spin'}
              </button>
            </Wreath>
          </>
        )}
        {step === 'box' && picked && (
          <div className="party-box">
            <h1 aria-live="polite" key={box === 'open' ? 'open' : 'closed'}>
              {box === 'open' && santa ? (
                <>
                  <small>{picked.display_name}’s Secret Santa was</small>
                  {santa.display_name}
                </>
              ) : (
                <>
                  <small>It’s your turn</small>
                  {picked.display_name}
                </>
              )}
            </h1>
            <GiftBox to={picked} from={santa} state={box} onOpen={() => void open()} />
            <div className="party-actions">
              {box === 'open' ? (
                <button ref={main} className="btn primary big" onClick={finishTurn}>
                  {opened.length < people.length ? 'Next person' : 'Finish'}
                </button>
              ) : (
                <>
                  <button
                    ref={main}
                    className="btn primary big"
                    disabled={box === 'shaking'}
                    onClick={() => void open()}
                  >
                    Open the box
                  </button>
                  <button className="btn quiet" disabled={box === 'shaking'} onClick={finishTurn}>
                    Skip the reveal
                  </button>
                </>
              )}
            </div>
            <Feedback error={error} />
          </div>
        )}
        {step === 'end' && (
          <div className="party-intro">
            <h1>That’s everyone!</h1>
            {circle ? (
              <Garland people={circle} closed stagger />
            ) : (
              <>
                <p>All {people.length} turns are finished. See how it all fits together.</p>
                <button ref={main} className="btn primary big" onClick={() => void showCircle()}>
                  Show the whole circle
                </button>
              </>
            )}
            <Feedback error={error} />
            {exchange.status !== 'completed' && (
              <p className="meta">
                Mark the exchange as done, and everyone gets to look back at this on their Home
                page.
              </p>
            )}
            <Link className="btn quiet" href={`/exchanges/${exchange.id}/manage`}>
              Back to the exchange
            </Link>
          </div>
        )}
      </div>
      {step !== 'intro' && (
        <div className="party-progress">
          <span className="meta">
            {opened.length} of {people.length} finished
          </span>
          <ul>
            {people.map((p) => (
              <li key={p.id} className={opened.includes(p.id) ? 'done' : undefined}>
                <Avatar person={p} />
                <span className="sr-only">
                  {p.display_name}, {opened.includes(p.id) ? 'finished' : 'waiting'}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
      <Confetti burst={burst} />
    </>
  );
}
