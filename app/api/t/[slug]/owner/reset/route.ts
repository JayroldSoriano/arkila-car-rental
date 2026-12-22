import { after } from 'next/server';
import { pushBookings } from '@/lib/gsync';
import { handle, type SlugCtx } from '@/lib/api';
import { requireOwner } from '@/lib/auth';
import { requireTenant, resetDemoTenant } from '@/lib/store';

export const dynamic = 'force-dynamic';

export async function POST(_req: Request, ctx: SlugCtx) {
  return handle(async () => {
    const { slug } = await ctx.params;
    const db = await requireTenant(slug);
    await requireOwner(db.tenant);
    const oldEvents = db.bookings.filter((b) => b.gcal && !b.gcal.owned).map((b) => b.gcal!.eventId);
    await resetDemoTenant(slug);
    if (db.tenant.google) after(() => pushBookings(slug, { deleteEventIds: oldEvents }).catch((e) => console.error('[gcal push]', e)));
  });
}
