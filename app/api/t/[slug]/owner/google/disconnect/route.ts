import { handle, type SlugCtx } from '@/lib/api';
import { requireOwner } from '@/lib/auth';
import { accessToken, gcal, revoke } from '@/lib/google';
import { mutateTenant, requireTenant } from '@/lib/store';

export const dynamic = 'force-dynamic';

/**
 * Stop syncing and forget the Google tokens. The "Garahe" calendar and its events stay in the
 * owner's Google account (it's their data); they can delete it in Google Calendar if they want.
 */
export async function POST(_req: Request, ctx: SlugCtx) {
  return handle(async () => {
    const { slug } = await ctx.params;
    const db = await requireTenant(slug);
    await requireOwner(db.tenant);
    const g = db.tenant.google;
    if (!g) return { ok: true };
    try {
      if (g.channel) await gcal.stop(await accessToken(g.refreshTokenEnc), g.channel);
    } catch {
      /* token may already be revoked */
    }
    await revoke(g.refreshTokenEnc);
    await mutateTenant(slug, (d) => {
      d.tenant.google = null;
      for (const b of d.bookings) {
        b.gcal = null;
        b.gcalDirty = false;
      }
      d.syncIssues = [];
    });
    return { ok: true };
  });
}
