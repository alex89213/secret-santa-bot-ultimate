/**
 * Description:  Paper pieces shared by the letters: the blank end of a page, and the envelope a
 *               letter to Santa is tucked into.
 * Author:       Alex
 * Dependencies: react, components/decor.tsx
 * @packageDocumentation
 */
import type { ReactNode } from 'react';
import { HollyArt, TreeArt } from './decor';
/** Fills whatever is left of a letter with empty lines, and holly when there's room for it. */
export function BlankLines() {
  return (
    <div className="blank-lines" aria-hidden="true">
      <HollyArt />
    </div>
  );
}
/** Shows a letter sticking out of a stamped envelope addressed to Santa. */
export function Envelope({ label, children }: { label: string; children: ReactNode }) {
  return (
    <section className="envelope" aria-label={label}>
      <div className="letter tucked">{children}</div>
      <div className="envelope-front" aria-hidden="true">
        <p>
          Santa Claus
          <span>The North Pole</span>
        </p>
        <span className="stamp">
          <TreeArt />
        </span>
      </div>
    </section>
  );
}
