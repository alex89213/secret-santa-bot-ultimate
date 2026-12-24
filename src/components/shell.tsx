/**
 * Description:  Top bar with the navigation and account menu, plus one continuous snowfall across every
 *               signed-in page.
 * Author:       Alex
 * Dependencies: next, domain/types.ts, domain/current.ts, components/avatar.tsx,
 *               components/decor.tsx, components/light-string.tsx, components/snowfall.tsx
 * @packageDocumentation
 */
'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import type { Context } from '@/domain/types';
import { tabLinks } from '@/domain/current';
import { Avatar } from './avatar';
import { TreeArt } from './decor';
import { LightString } from './light-string';
import { Snowfall } from './snowfall';
/** Wraps signed-in pages in the top bar, lights and snow. */
export function Shell({
  context,
  today,
  lights,
  children,
}: {
  context: Context;
  /** The date on the server, so it draws the same links as the browser. */
  today: string;
  /** Seed for the lights, picked on the server so they stay put while moving between pages. */
  lights: number;
  children: React.ReactNode;
}) {
  const path = usePathname(),
    manages = context.owner || context.groups.some((g) => g.admin),
    links = tabLinks(path, context.groups, today);
  // the pages each tab covers. only admins and the owner get the last one
  const tabs = [
    {
      href: links.home,
      label: 'Home',
      current: /^\/(dashboard|exchanges(?!\/[^/]+\/manage))/.test(path),
    },
    { href: links.wishlist, label: 'Wishlist', current: path.startsWith('/wishlist') },
    ...(manages
      ? [
          {
            href: '/servers',
            label: 'Servers',
            current: /^\/(servers|exchanges\/[^/]+\/manage)/.test(path),
          },
        ]
      : []),
  ];
  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="topbar-inner">
          <Link className="brand" href="/dashboard">
            <TreeArt />
            Secret Santa
          </Link>
          <nav className="tabs" aria-label="Main">
            {tabs.map(({ href, label, current }) => (
              <Link key={label} href={href} aria-current={current ? 'page' : undefined}>
                {label}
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
        <Snowfall density={11000} viewport />
        <div className="page">{children}</div>
      </main>
    </div>
  );
}
