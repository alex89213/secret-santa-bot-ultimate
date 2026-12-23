/**
 * Description:  Cuts off something tall, with a button that opens the rest.
 * Author:       Alex
 * Dependencies: react
 * @packageDocumentation
 */
'use client';
import { useState, type ReactNode } from 'react';
/**
 * Shows its content up to a set height until it's opened. The styles for `className` decide that
 * height and when the button is needed, using the `open` class. Tabbing to something that's cut off
 * opens it too.
 */
export function ShowMore({
  className,
  more,
  children,
}: {
  className: string;
  /** Text on the button while the rest is hidden. */
  more: string;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <div
        className={`${className} ${open ? 'open' : ''}`}
        onFocus={(e) => {
          const cut = e.currentTarget.getBoundingClientRect().bottom;
          if (e.target.getBoundingClientRect().bottom > cut) setOpen(true);
        }}
      >
        {children}
      </div>
      <button
        type="button"
        className="btn secondary show-more"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        {open ? 'Show fewer' : more}
      </button>
    </>
  );
}
