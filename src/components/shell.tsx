/**
 * Description:  Top bar with the navigation and account menu, plus the falling snow behind every
 *               signed-in page.
 * Author:       Alex
 * Dependencies: next, domain/types.ts, components/avatar.tsx, components/decor.tsx,
 *               components/light-string.tsx, components/snowfall.tsx
 * @packageDocumentation
 */
'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import type { Context } from '@/domain/types';
import { Avatar } from './avatar';
import { TreeArt } from './decor';
import { LightString } from './light-string';
import { Snowfall } from './snowfall';
const NAV = [
  { href: '/dashboard', label: 'Home', match: ['/dashboard', '/exchanges'] },
  { href: '/wishlist', label: 'Wishlist', match: ['/wishlist'] },
  { href: '/servers', label: 'Servers', match: ['/servers', '/groups'] },
];
/** Wraps signed-in pages in the top bar, lights and snow. */
export function Shell({
  context,
  lights,
  children,
}: {
  context: Context;
  /** Seed for the lights, picked on the server so they stay put while moving between pages. */
  lights: number;
  children: React.ReactNode;
}) {
  const path = usePathname();
  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="topbar-inner">
          <Link className="brand" href="/dashboard">
            <TreeArt />
            Secret Santa
          </Link>
          <nav className="tabs" aria-label="Main">
            {NAV.map((item) => (
              <Link
                key={item.href}
                href={item.href}
                aria-current={item.match.some((m) => path.startsWith(m)) ? 'page' : undefined}
              >
                {item.label}
              </Link>
            ))}
          </nav>
          <details className="account">
            <summary aria-label={`Account menu for ${context.user.display_name}`}>
              <Avatar person={context.user} />
            </summary>
            <div className="account-menu">
              <div className="who">
                {context.user.display_name}
                <small>{context.owner ? 'Owner' : 'Signed in with Discord'}</small>
              </div>
              <form action="/auth/logout" method="post">
                <button>Sign out</button>
              </form>
            </div>
          </details>
        </div>
        <LightString seed={lights} />
      </header>
      <main id="main" className="app-main">
        <Snowfall density={11000} />
        <div className="page">{children}</div>
      </main>
    </div>
  );
}
