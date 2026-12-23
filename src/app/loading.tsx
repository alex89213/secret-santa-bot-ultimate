/**
 * Description:  Loading message shown while a page loads.
 * Author:       Alex
 * Dependencies: components/decor.tsx
 * @packageDocumentation
 */
import { TreeArt } from '@/components/decor';
export default function Loading() {
  return (
    <div className="loading" role="status">
      <TreeArt />
      Loading…
    </div>
  );
}
