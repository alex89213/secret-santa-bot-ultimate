/**
 * Description:  Row of gift tags for switching between exchanges or servers.
 * Author:       Alex
 * Dependencies: next, domain/types.ts, components/avatar.tsx
 * @packageDocumentation
 */
import Link from 'next/link';
import type { ServerFace } from '@/domain/types';
import { ServerIcon } from './avatar';
export type SwitcherTag = {
  id: string;
  href: string;
  server: ServerFace;
  name: string;
  detail: string;
  /** Something that still needs doing, shown in gold. */
  attention?: string | false;
  current: boolean;
};
/** Shows one gift tag per choice. Shows nothing when there's only one, since there's no choice. */
export function Switcher({ label, tags }: { label: string; tags: SwitcherTag[] }) {
  if (tags.length < 2) return null;
  return (
    <nav className="switcher" aria-label={label}>
      {tags.map((tag) => (
        <Link key={tag.id} href={tag.href} aria-current={tag.current ? 'page' : undefined}>
          <ServerIcon server={tag.server} />
          <span>
            <b>{tag.name}</b>
            {tag.detail && <small>{tag.detail}</small>}
            {tag.attention && <small className="attention">{tag.attention}</small>}
          </span>
        </Link>
      ))}
    </nav>
  );
}
