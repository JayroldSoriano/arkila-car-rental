import { handle, type SlugCtx } from '@/lib/api';
import { busyRanges } from '@/lib/availability';
import { requireTenant } from '@/lib/store';
import { toPublic } from '@/lib/tenant';

export const dynamic = 'force-dynamic';

/** One tenant's public portal data: its own listed cars and busy times, nothing else. */
export async function GET(_req: Request, ctx: SlugCtx) {
  return handle(async () => {
    const { slug } = await ctx.params;
    const db = await requireTenant(slug);
    return {
      tenant: toPublic(db.tenant),
      cars: db.cars.filter((c) => c.active),
      busy: busyRanges(db.bookings, db.tenant.bufferHours),
    };
  });
}
