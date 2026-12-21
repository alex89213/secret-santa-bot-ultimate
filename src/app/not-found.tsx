/**
 * Description:  Page shown for missing pages and for pages the person can't access.
 * Author:       Alex
 * Dependencies: next, components/drift.ts, components/snow-edge.tsx
 * Usage:
 */
import Link from 'next/link';
import { newSeed, snowAmount } from '@/components/drift';
import { SnowEdge } from '@/components/snow-edge';
export default function NotFound() {
  return (
    <main id="main" className="standalone">
      <SnowEdge seed={newSeed()} amount={snowAmount(new Date())} />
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
