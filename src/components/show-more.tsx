/**
 * Description:  Cuts off something tall, with a button that opens the rest.
 * Author:       Alex
 * Dependencies: react, components/motion.ts
 * @packageDocumentation
 */
'use client';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { MOTION_CHANGE, reducedMotion } from './motion';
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
  /** Raises the scene once as it scrolls into view, and assembles each `.snowman` in it. */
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
    const mountain = scene.current;
    // the scene itself is always visible, so a missed entrance never hides it
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (!entry.isIntersecting) return;
        if (!reducedMotion()) setArrived(true);
        observer.disconnect();
      },
      { rootMargin: '0px 0px 24px 0px' },
    );
    observer.observe(mountain);
    // each snowman is hidden until enough of it is in view, then assembles once. this also covers
    // the ones that only show up after opening a long scene
    const snowmen = [...mountain.querySelectorAll<HTMLElement>('.snowman')];
    const assembly = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          const snowman = entry.target;
          snowman.classList.remove('waiting');
          if (!reducedMotion() && !snowman.closest('li')?.contains(document.activeElement))
            snowman.classList.add('assembling');
          assembly.unobserve(snowman);
        }
      },
      { rootMargin: '0px 0px -48px 0px', threshold: 0.25 },
    );
    if (!reducedMotion()) {
      for (const snowman of snowmen) {
        snowman.classList.add('waiting');
        assembly.observe(snowman);
      }
    }
    const motionChanged = () => {
      if (!reducedMotion()) return;
      assembly.disconnect();
      for (const snowman of snowmen) snowman.classList.remove('waiting', 'assembling');
    };
    const preference = window.matchMedia('(prefers-reduced-motion: reduce)');
    preference.addEventListener('change', motionChanged);
    window.addEventListener(MOTION_CHANGE, motionChanged);
    return () => {
      observer.disconnect();
      assembly.disconnect();
      preference.removeEventListener('change', motionChanged);
      window.removeEventListener(MOTION_CHANGE, motionChanged);
      for (const snowman of snowmen) snowman.classList.remove('waiting', 'assembling');
    };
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
