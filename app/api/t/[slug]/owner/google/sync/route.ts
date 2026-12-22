import { handle, type SlugCtx } from '@/lib/api';
import { requireOwner } from '@/lib/auth';
import { syncTenant } from '@/lib/gsync';
import { AppError, requireTenant } from '@/lib/store';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

/** "Sync now": push pending bookings to Google and pull the owner's changes back. */
export async function POST(_req: Request, ctx: SlugCtx) {
  return handle(async () => {
    const { slug } = await ctx.params;
    const db = await requireTenant(slug);
    await requireOwner(db.tenant);
    if (!db.tenant.google) throw new AppError(400, 'Google Calendar is not connected');
    try {
      return await syncTenant(slug);
    } catch (e) {
      throw new AppError(502, e instanceof Error ? e.message : 'Google sync failed');
    }
  });
}
