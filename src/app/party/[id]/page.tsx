/**
 * Description:  Full-screen party page where an admin spins a wreath to pick who opens a gift next.
 *               Only opens for admins once matches are locked in.
 * Author:       Alex
 * Dependencies: next, zod, server/pages.ts, domain/types.ts, components/drift.ts,
 *               components/snow-edge.tsx, components/snowfall.tsx, components/party/party.tsx
 */
import { notFound } from 'next/navigation';
import { z } from 'zod';
import { resource } from '@/server/pages';
import type { ExchangeDetail } from '@/domain/types';
import { newSeed, snowAmount } from '@/components/drift';
import { SnowEdge } from '@/components/snow-edge';
import { Snowfall } from '@/components/snowfall';
import { Party } from '@/components/party/party';
export const dynamic = 'force-dynamic';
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
      <SnowEdge seed={newSeed()} amount={snowAmount(new Date())} />
      <Snowfall />
      <Party
        exchange={exchange}
        ownId={own_member_id}
        people={participants.map(({ id, display_name, avatar }) => ({ id, display_name, avatar }))}
      />
    </main>
  );
}
