import { handle, type SlugCtx } from '@/lib/api';
import { deleteFile } from '@/lib/files';
import { currentRenter, toPublicRenter } from '@/lib/renter';
import { AppError, mutateTenant, requireTenant } from '@/lib/store';

export const dynamic = 'force-dynamic';

/** The signed-in renter (or null) with their own bookings at this business. */
export async function GET(_req: Request, ctx: SlugCtx) {
  return handle(async () => {
    const { slug } = await ctx.params;
    const db = await requireTenant(slug);
    const r = await currentRenter(db);
    if (!r) return { renter: null, bookings: [] };
    const carName = (id: string) => db.cars.find((c) => c.id === id)?.name ?? 'Car';
    const bookings = db.bookings
      .filter((b) => b.renterId === r.id)
      .sort((a, b) => Date.parse(b.start) - Date.parse(a.start))
      .map((b) => ({
        id: b.id,
        carId: b.carId,
        carName: carName(b.carId),
        start: b.start,
        end: b.end,
        status: b.status,
        total: b.total,
        withDriver: b.withDriver,
        contract: !!b.contract,
      }));
    return { renter: toPublicRenter(r), bookings };
  });
}

/** Data privacy: the renter deletes every document they saved with this business. */
export async function DELETE(_req: Request, ctx: SlugCtx) {
  return handle(async () => {
    const { slug } = await ctx.params;
    const r = await currentRenter(await requireTenant(slug));
    if (!r) throw new AppError(401, 'Log in first');
    const keys = await mutateTenant(slug, (db) => {
      const x = db.renters?.find((y) => y.id === r.id);
      if (!x) return [];
      const k = Object.values(x.docs).map((d) => d.file?.key).filter(Boolean) as string[];
      x.docs = {};
      return k;
    });
    await Promise.all(keys.map(deleteFile));
    return { ok: true };
  });
}
