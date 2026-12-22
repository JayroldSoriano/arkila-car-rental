import { after } from 'next/server';
import { pushBookings } from '@/lib/gsync';
import { body, handle, isIso, str, type SlugCtx } from '@/lib/api';
import { requireOwner } from '@/lib/auth';
import { createBooking } from '@/lib/bookings';
import { AppError, mutateTenant } from '@/lib/store';
import type { BookingSource, BookingStatus } from '@/lib/types';

export const dynamic = 'force-dynamic';

const SOURCES: BookingSource[] = ['messenger', 'walk-in', 'phone', 'web', 'maintenance'];

/** Owner logs a booking made outside the portal (Messenger, walk-in, phone) or blocks a car. */
export async function POST(req: Request, ctx: SlugCtx) {
  return handle(async () => {
    const { slug } = await ctx.params;
    const b = await body(req);
    const source = SOURCES.includes(b.source as BookingSource) ? (b.source as BookingSource) : 'messenger';
    const status: BookingStatus = b.status === 'pending' ? 'pending' : 'confirmed';
    if (!isIso(b.start) || !isIso(b.end)) throw new AppError(400, 'Pick valid dates');
    const name = str(b.customerName, 80) || (source === 'maintenance' ? 'Maintenance' : '');
    if (!name) throw new AppError(400, 'Customer name is required');

    const booking = await mutateTenant(slug, async (db) => {
      await requireOwner(db.tenant);
      return createBooking(
        db,
        {
          carId: str(b.carId, 40),
          start: b.start as string,
          end: b.end as string,
          customerName: name,
          customerPhone: str(b.customerPhone, 30),
          source,
          status,
          withDriver: !!b.withDriver,
          notes: str(b.notes, 500),
        },
        { asOwner: true },
      );
    });
    after(() => pushBookings(slug, { ids: [booking.id] }).catch((e) => console.error('[gcal push]', e)));
    return booking;
  });
}
