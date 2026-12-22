/**
 * Description:  Page shown for missing pages and for pages the person can't access.
 * Author:       Alex
 * Dependencies: next, components/random.ts, components/light-string.tsx
 * @packageDocumentation
 */
import Link from 'next/link';
import { LightString } from '@/components/light-string';
import { newSeed } from '@/components/random';
export default function NotFound() {
  return (
    <main id="main" className="standalone">
      <LightString seed={newSeed()} />
      <div className="content">
        <h1 className="small">Page not found</h1>
        <p>It may not exist, or your Discord account may not have access to it.</p>
        <Link className="btn primary" href="/dashboard">
          Go to Home
        </Link>
      </div>
    </main>
  );
}
