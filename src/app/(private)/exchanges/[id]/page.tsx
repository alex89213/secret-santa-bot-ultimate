/**
 * Description:  An exchange as the people in it see it. Match DMs link here, so it opens the match
 *               for members and admins alike.
 * Author:       Alex
 * Dependencies: next, zod, server/pages.ts, app/(private)/exchange-view.tsx
 * @packageDocumentation
 */
import { notFound } from 'next/navigation';
import { z } from 'zod';
import { pageContext } from '@/server/pages';
import { ExchangeView } from '../../exchange-view';
export default async function ExchangePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound();
  return <ExchangeView id={id} ctx={await pageContext()} />;
}
