/**
 * Description:  Page shown for missing pages and for pages the person can't access.
 * Author:       Alex
 * Dependencies: next, components/decor.tsx, components/random.ts,
 *               components/light-string.tsx, components/snowfall.tsx
 * @packageDocumentation
 */
import Link from 'next/link';
import { CornerArt } from '@/components/decor';
import { LightString } from '@/components/light-string';
import { newSeed } from '@/components/random';
import { Snowfall } from '@/components/snowfall';
export default function NotFound() {
  return (
    <main id="main" className="standalone">
      <LightString seed={newSeed()} />
      <Snowfall />
      <CornerArt />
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
