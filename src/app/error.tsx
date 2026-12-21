/**
 * Description:  Error page shown when a page fails to load.
 * Author:       Alex
 * Dependencies: components/snow-edge.tsx
 * Usage:
 */
'use client';
import { SnowEdge } from '@/components/snow-edge';
export default function ErrorPage({ reset }: { reset: () => void }) {
  return (
    <main id="main" className="standalone">
      {/* a fixed drift, since this page can be drawn on both the server and in the browser */}
      <SnowEdge seed={7} />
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
