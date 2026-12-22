/**
 * Description:  Full-screen party page where an admin spins a wreath to pick who opens a gift next.
 *               Only opens for admins once matches are locked in.
 * Author:       Alex
 * Dependencies: next, zod, server/pages.ts, domain/types.ts, components/random.ts,
 *               components/light-string.tsx, components/snowfall.tsx, components/party/party.tsx
 * @packageDocumentation
 */
import { notFound } from 'next/navigation';
import { z } from 'zod';
import { resource } from '@/server/pages';
import type { ExchangeDetail } from '@/domain/types';
import { LightString } from '@/components/light-string';
import { newSeed } from '@/components/random';
import { Snowfall } from '@/components/snowfall';
import { Party } from '@/components/party/party';
export const dynamic = 'force-dynamic';
/** Opens only for admins, and only once matches are locked in. */
export default async function PartyPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound();
  const { admin, exchange, participants, own_member_id } = await resource<ExchangeDetail>(
    'exchange',
    { exchange_id: id },
  );
  if (!admin || exchange.historical || exchange.status === 'draft') notFound();
  return (
    <main id="main" className="party">
      <LightString seed={newSeed()} />
      <Snowfall />
      <Party
        exchange={exchange}
        ownId={own_member_id}
        people={participants.map(({ id, display_name, avatar }) => ({ id, display_name, avatar }))}
      />
    </main>
  );
}
