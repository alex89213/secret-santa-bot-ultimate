/**
 * Description:  Error page shown when a page fails to load.
 * Author:       Alex
 * Dependencies: components/decor.tsx, components/light-string.tsx, components/snowfall.tsx
 * @packageDocumentation
 */
'use client';
import { CornerArt } from '@/components/decor';
import { LightString } from '@/components/light-string';
import { Snowfall } from '@/components/snowfall';
export default function ErrorPage({ reset }: { reset: () => void }) {
  return (
    <main id="main" className="standalone">
      {/* always the same lights, since this page can be drawn on both the server and in the browser */}
      <LightString seed={7} />
      <Snowfall />
      <CornerArt />
      <div className="content">
        <h1 className="small">This page didn’t load</h1>
        <p>Check your connection and try again. If it keeps happening, ask the site’s owner.</p>
        <button className="btn primary" onClick={reset}>
          Try again
        </button>
      </div>
    </main>
  );
}
