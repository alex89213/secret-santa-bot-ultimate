/**
 * Description:  Cuts off something tall, with a button that opens the rest.
 * Author:       Alex
 * Dependencies: react, components/motion.ts
 * @packageDocumentation
 */
'use client';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { reducedMotion } from './motion';
/**
 * Shows its content up to a set height until it's opened. The styles for `className` decide that
 * height and when the button is needed, using the `open` class. Tabbing to something that's cut off
 * opens it too.
 */
export function ShowMore({
  className,
  more,
  riseOnView = false,
  footerClassName,
  children,
}: {
  className: string;
  /** Text on the button while the rest is hidden. */
  more: string;
  /** Plays the entrance once, just before the scene scrolls into view. */
  riseOnView?: boolean;
  /** Wraps the button when the scene needs a background beneath it. */
  footerClassName?: string;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false),
    [arrived, setArrived] = useState(false);
  const scene = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!riseOnView || !scene.current || typeof IntersectionObserver === 'undefined') return;
    // the scene is always visible without JavaScript; the animation is just an enhancement
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (!entry.isIntersecting) return;
        if (!reducedMotion()) setArrived(true);
        observer.disconnect();
      },
      { rootMargin: '0px 0px 24px 0px' },
    );
    observer.observe(scene.current);
    return () => observer.disconnect();
  }, [riseOnView]);
  const toggle = (
    <button
      type="button"
      className="btn secondary show-more"
      aria-expanded={open}
      onClick={() => setOpen(!open)}
    >
      {open ? 'Show fewer' : more}
    </button>
  );
  return (
    <>
      <div
        ref={scene}
        className={`${className} ${open ? 'open' : ''} ${arrived ? 'arrived' : ''}`}
        onFocus={(e) => {
          const cut = e.currentTarget.getBoundingClientRect().bottom;
          if (e.target.getBoundingClientRect().bottom > cut) setOpen(true);
        }}
      >
        {children}
      </div>
      {footerClassName ? <div className={footerClassName}>{toggle}</div> : toggle}
    </>
  );
}
