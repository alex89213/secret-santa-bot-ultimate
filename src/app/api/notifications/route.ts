/**
 * Description:  Scheduled endpoint that sends waiting match and wishlist DMs, protected by
 *               CRON_SECRET.
 * Author:       Alex
 * Dependencies: next, server/service.ts, server/notifications.ts, server/wishlist-news.ts
 * Usage:        GET /api/notifications with the header Authorization: Bearer CRON_SECRET
 * @packageDocumentation
 */
import { NextRequest, NextResponse } from 'next/server';
import { matchesSecret } from '@/server/service';
import { processDeliveries } from '@/server/notifications';
import { sendWishlistNews } from '@/server/wishlist-news';
export const maxDuration = 60;
/** Sends every waiting DM. Vercel calls this on the schedule in vercel.json with CRON_SECRET. */
export async function GET(request: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (
    !secret ||
    secret.length < 32 ||
    !matchesSecret(request.headers.get('authorization') ?? '', `Bearer ${secret}`)
  )
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  try {
    // the schedule may run only once a day, so send as many as fit in the time limit
    const result = await processDeliveries(undefined, { limit: 200, wait: true });
    await sendWishlistNews(undefined, { limit: 100 });
    return NextResponse.json(result);
  } catch {
    return NextResponse.json({ error: 'Delivery processing failed.' }, { status: 503 });
  }
}
