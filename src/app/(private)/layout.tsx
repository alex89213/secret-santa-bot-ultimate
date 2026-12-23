/**
 * Description:  Layout for signed-in pages that wraps them in the top bar and falling snow.
 * Author:       Alex
 * Dependencies: next, domain/event.ts, components/random.ts, components/shell.tsx,
 *               server/pages.ts, server/refresh.ts
 * @packageDocumentation
 */
import { after } from 'next/server';
import { today } from '@/domain/event';
import { newSeed } from '@/components/random';
import { Shell } from '@/components/shell';
import { pageContext } from '@/server/pages';
import { refreshServers } from '@/server/refresh';
export const dynamic = 'force-dynamic';
export default async function PrivateLayout({ children }: { children: React.ReactNode }) {
  const context = await pageContext();
  // runs once the page is sent, so nobody waits for Discord
  after(() => refreshServers().catch(() => {}));
  return (
    <Shell context={context} today={today(new Date(), true)} lights={newSeed()}>
      {children}
    </Shell>
  );
}
