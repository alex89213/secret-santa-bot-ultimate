/**
 * Description:  Wreath with people as its ornaments. It spins past a bell and stops on one of them.
 * Author:       Alex
 * Dependencies: react, domain/types.ts, components/avatar.tsx, components/decor.tsx,
 *               components/motion.ts, components/random.ts, components/party/sound.ts
 * @packageDocumentation
 */
'use client';
import { useEffect, useRef, useState } from 'react';
import { reducedMotion } from '../motion';
import type { Face } from '@/domain/types';
import { Avatar } from '../avatar';
import { BellArt } from '../decor';
import { seededRandom } from '../random';
import { tick } from './sound';
export type Guest = Face & { id: string };
// the leaves are the same every time, so the server and the browser draw the same wreath
const LEAVES = (() => {
  const random = seededRandom(12);
  return Array.from({ length: 168 }, (_, i) => {
    const angle = (i * 360) / 168 + random() * 4,
      row = i % 3;
    return {
      shade: Math.floor(random() * 3),
      transform: `rotate(${angle.toFixed(1)}) translate(0 ${-[132, 156, 178][row]}) rotate(${(
        [200, 180, 150][row] +
        random() * 50 -
        25
      ).toFixed(1)}) scale(${(1.35 + random() * 0.5).toFixed(2)})`,
    };
  });
})();
const BERRIES = [24, 96, 150, 228, 300, 342];
/**
 * Shows the wreath. When `target` is set, it spins until that person is under the bell and then
 * calls `onLand`. `children` go in the middle whenever it isn't spinning.
 */
export function Wreath({
  guests,
  target,
  sound,
  onLand,
  children,
}: {
  guests: Guest[];
  target: string | null;
  sound: boolean;
  onLand: () => void;
  children?: React.ReactNode;
}) {
  const ring = useRef<HTMLDivElement>(null),
    bell = useRef<HTMLDivElement>(null),
    angle = useRef(0);
  const [passing, setPassing] = useState<string | null>(null);
  // the latest values, so changing the sound mid-spin doesn't start the spin over
  const latest = useRef({ guests, sound, onLand });
  useEffect(() => {
    latest.current = { guests, sound, onLand };
  });
  const slot = 360 / guests.length;
  useEffect(() => {
    if (!target) return;
    if (reducedMotion()) {
      const frame = requestAnimationFrame(() => latest.current.onLand());
      return () => cancelAnimationFrame(frame);
    }
    const list = latest.current.guests,
      step = 360 / list.length,
      from = angle.current,
      // stop a little off center, the way a real wheel would
      off = (Math.random() - 0.5) * Math.min(step * 0.5, 10),
      stop = -list.findIndex((g) => g.id === target) * step + off,
      turns = 3 + Math.floor(Math.random() * 2),
      to = from - ((((from - stop) % 360) + 360) % 360) - turns * 360,
      length = 3500 + Math.random() * 800;
    let frame = 0,
      start = 0,
      last = 0,
      under = -1,
      lastTick = 0,
      swing = 0,
      speed = 0;
    const turn = (time: number) => {
      if (reducedMotion()) {
        if (bell.current) bell.current.style.rotate = '';
        latest.current.onLand();
        return;
      }
      start ||= time;
      const dt = Math.min(0.04, (time - (last || time)) / 1000);
      last = time;
      const t = Math.min(1, (time - start) / length);
      angle.current = from + (to - from) * (1 - (1 - t) ** 3.4);
      if (ring.current) ring.current.style.setProperty('--ring-angle', `${angle.current}deg`);
      const now = ((Math.round(-angle.current / step) % list.length) + list.length) % list.length;
      if (now !== under) {
        under = now;
        setPassing(list[now].id);
        // ticks closer together than this blur into noise
        if (time - lastTick > 55) {
          lastTick = time;
          speed += 260;
          if (latest.current.sound) tick();
        }
      }
      // the bell hangs on a spring and gets knocked by everyone who passes
      speed += (-swing * 190 - speed * 9) * dt;
      swing = Math.max(-32, Math.min(32, swing + speed * dt));
      if (bell.current) bell.current.style.rotate = `${swing}deg`;
      if (t < 1) frame = requestAnimationFrame(turn);
      else {
        if (bell.current) bell.current.style.rotate = '';
        latest.current.onLand();
      }
    };
    frame = requestAnimationFrame(turn);
    return () => cancelAnimationFrame(frame);
  }, [target]);
  const shown = target ? guests.find((g) => g.id === passing) : undefined;
  return (
    <div className="wreath">
      <div className="wreath-ring" ref={ring}>
        <svg viewBox="-215 -215 430 430" aria-hidden="true" focusable="false">
          <circle className="wreath-stem" r="156" />
          {LEAVES.map((l, i) => (
            <path
              key={i}
              className={`leaf shade-${l.shade}`}
              d="M0 0Q11 -8 22 0Q11 8 0 0Z"
              transform={l.transform}
            />
          ))}
          {BERRIES.map((a, i) => (
            <g key={a} transform={`rotate(${a}) translate(0 ${i % 2 ? -121 : -193})`}>
              <circle className="fill-berry" cx="-6" r="7" />
              <circle className="fill-berry" cx="7" cy="-3" r="7" />
              <circle className="fill-berry" cx="1" cy="8" r="7" />
            </g>
          ))}
        </svg>
        <ul
          aria-label="Still to open a gift"
          style={
            // ornaments shrink so that a full ring still fits without touching
            {
              '--ornament': `${Math.min(17, (228 / guests.length) * 0.86)}cqw`,
            } as React.CSSProperties
          }
        >
          {guests.map((g, i) => (
            <li
              key={g.id}
              className={g.id === passing && target ? 'near' : undefined}
              style={{ '--slot-angle': `${i * slot}deg` } as React.CSSProperties}
            >
              <Avatar person={g} size="large" />
              <span className="sr-only">{g.display_name}</span>
            </li>
          ))}
        </ul>
      </div>
      <div className="wreath-bell" ref={bell}>
        <BellArt />
      </div>
      <div className="wreath-middle">
        {target ? <span className="passing">{shown?.display_name}</span> : children}
      </div>
    </div>
  );
}
