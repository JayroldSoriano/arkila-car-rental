import { handle, type SlugCtx } from '@/lib/api';
import { requireOwner } from '@/lib/auth';
import { requireTenant } from '@/lib/store';
import { toPublic } from '@/lib/tenant';
import { googleStatus } from '@/lib/gsync';
import { toPublicRenter } from '@/lib/renter';

export const dynamic = 'force-dynamic';

export async function GET(_req: Request, ctx: SlugCtx) {
  return handle(async () => {
    const { slug } = await ctx.params;
    const db = await requireTenant(slug);
    await requireOwner(db.tenant);
    return {
      tenant: toPublic(db.tenant),
      cars: db.cars,
      bookings: [...db.bookings].sort((a, b) => Date.parse(a.start) - Date.parse(b.start)),
      google: googleStatus(db),
      syncIssues: db.syncIssues ?? [],
      renters: (db.renters ?? []).map(toPublicRenter),
      serverTime: new Date().toISOString(),
    };
  });
}
