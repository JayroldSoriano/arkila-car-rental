import { after } from 'next/server';
import { pushBookings } from '@/lib/gsync';
import { body, handle, type SlugIdCtx } from '@/lib/api';
import { requireOwner } from '@/lib/auth';
import { findConflict } from '@/lib/availability';
import { AppError, mutateTenant } from '@/lib/store';
import type { BookingStatus } from '@/lib/types';

export const dynamic = 'force-dynamic';

/** Confirm, decline/cancel, or re-open a booking. Re-opening re-runs the overlap check. */
export async function PATCH(req: Request, ctx: SlugIdCtx) {
  return handle(async () => {
    const { slug, id } = await ctx.params;
    const status = (await body(req)).status as BookingStatus;
    if (!['pending', 'confirmed', 'cancelled'].includes(status)) throw new AppError(400, 'Invalid status');

    const updated = await mutateTenant(slug, async (db) => {
      await requireOwner(db.tenant);
      const b = db.bookings.find((x) => x.id === id);
      if (!b) throw new AppError(404, 'Booking not found');
      if (b.status === 'cancelled' && status !== 'cancelled') {
        const clash = findConflict(db.bookings, b.carId, b.start, b.end, db.tenant.bufferHours, b.id);
        if (clash) throw new AppError(409, `Can't restore: those dates now belong to ${clash.customerName} (${clash.id}).`);
      }
      b.status = status;
      b.updatedAt = new Date().toISOString();
      b.gcalDirty = true;
      return b;
    });
    after(() => pushBookings(slug, { ids: [updated.id] }).catch((e) => console.error('[gcal push]', e)));
    return updated;
  });
}
