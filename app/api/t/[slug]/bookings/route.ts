import { after } from 'next/server';
import { pushBookings } from '@/lib/gsync';
import { body, handle, isIso, str, type SlugCtx } from '@/lib/api';
import { createBooking } from '@/lib/bookings';
import { AppError, mutateTenant } from '@/lib/store';

export const dynamic = 'force-dynamic';

/** Public booking request from a tenant's portal. Holds the dates as "pending". */
export async function POST(req: Request, ctx: SlugCtx) {
  return handle(async () => {
    const { slug } = await ctx.params;
    const b = await body(req);
    const name = str(b.customerName, 80);
    const phone = str(b.customerPhone, 30);
    if (!name || !phone) throw new AppError(400, 'Name and mobile number are required');
    if (!/^[+\d][\d\s-]{6,}$/.test(phone)) throw new AppError(400, 'Enter a valid mobile number');
    if (!isIso(b.start) || !isIso(b.end)) throw new AppError(400, 'Pick valid dates');

    const booking = await mutateTenant(slug, (db) =>
      createBooking(
        db,
        {
          carId: str(b.carId, 40),
          start: b.start as string,
          end: b.end as string,
          customerName: name,
          customerPhone: phone,
          source: 'web',
          status: 'pending',
          withDriver: !!b.withDriver,
          notes: str(b.notes, 500),
        },
        { asOwner: false },
      ),
    );
    after(() => pushBookings(slug, { ids: [booking.id] }).catch((e) => console.error('[gcal push]', e)));
    return { ref: booking.id, total: booking.total, start: booking.start, end: booking.end, status: booking.status };
  });
}
