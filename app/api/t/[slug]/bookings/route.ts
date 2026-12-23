import { createHash } from 'crypto';
import { after } from 'next/server';
import { pushBookings } from '@/lib/gsync';
import { body, handle, isIso, str, type SlugCtx } from '@/lib/api';
import { createBooking } from '@/lib/bookings';
import { deleteFile, newKey, putFile } from '@/lib/files';
import { currentRenter } from '@/lib/renter';
import { contractOn, contractVars, missingFor, needsAccount, renderContract } from '@/lib/requirements';
import { AppError, mutateTenant, requireTenant } from '@/lib/store';
import { addDays, manilaToday, rentalDays } from '@/lib/time';
import type { SignedContractRef } from '@/lib/types';

export const dynamic = 'force-dynamic';

const PNG_DATA = 'data:image/png;base64,';

/**
 * Public booking request from a tenant's portal. Holds the dates as "pending".
 * When the business asks for documents or a signed agreement, the renter must be signed in,
 * have every required document on file, and sign the agreement exactly as it was shown to them.
 */
export async function POST(req: Request, ctx: SlugCtx) {
  return handle(async () => {
    const { slug } = await ctx.params;
    const b = await body(req);
    if (!isIso(b.start) || !isIso(b.end)) throw new AppError(400, 'Pick valid dates');
    const start = b.start as string;
    const end = b.end as string;

    const db = await requireTenant(slug);
    const t = db.tenant;
    const renter = await currentRenter(db);
    if (needsAccount(t) && !renter) throw new AppError(401, 'Log in or sign up to send your requirements and book');

    const name = renter ? renter.name : str(b.customerName, 80);
    const phone = renter ? renter.phone : str(b.customerPhone, 30);
    if (!name || !phone) throw new AppError(400, 'Name and mobile number are required');
    if (!/^[+\d][\d\s-]{6,}$/.test(phone)) throw new AppError(400, 'Enter a valid mobile number');

    const car = db.cars.find((c) => c.id === str(b.carId, 40) && c.active);
    if (!car) throw new AppError(404, 'Car not found');
    const withDriver = !!b.withDriver && !!car.driverRatePerDay;

    if (renter) {
      const missing = missingFor(t, renter.docs, withDriver);
      if (missing.length) throw new AppError(400, `Still needed: ${missing.map((m) => m.title).join(', ')}`, { missing: missing.map((m) => m.id) });
    }

    // The signed copy is written before the booking (createBooking runs inside a retrying mutation,
    // which must not do I/O) and linked to it; if the booking fails, the copy is deleted.
    let contract: SignedContractRef | null = null;
    if (contractOn(t) && renter && t.contract) {
      const sig = (b.signature ?? {}) as Record<string, unknown>;
      const signerName = str(sig.name, 80);
      const image = typeof sig.image === 'string' ? sig.image : '';
      if (sig.agree !== true || !signerName) throw new AppError(400, 'Type your name and tick “I agree” to sign the agreement');
      if (!image.startsWith(PNG_DATA) || image.length > 400_000) throw new AppError(400, 'Draw your signature in the box');
      if (Number(b.contractVersion) !== t.contract.version) throw new AppError(409, 'The agreement was just updated. Please read it again and sign.');

      const total = rentalDays(start, end) * (car.ratePerDay + (withDriver ? car.driverRatePerDay ?? 0 : 0));
      const vars = (signedAt: number) =>
        contractVars({ business: t.name, renterName: renter.name, phone: renter.phone, carName: car.name, start, end, withDriver, total, depositPct: t.depositPct, signedAt });
      // The text shown in the browser must match the server's; the signing date may differ by a day across midnight or clock skew.
      const shown = typeof b.contractText === 'string' ? b.contractText : '';
      const today = manilaToday();
      const text = [0, -1, 1]
        .map((d) => renderContract(t.contract!.body, vars(Date.parse(`${addDays(today, d)}T12:00:00+08:00`))))
        .find((x) => x === shown);
      if (!text) throw new AppError(409, 'The booking details changed. Please review the agreement and sign again.');

      const signedAt = new Date().toISOString();
      const sha256 = createHash('sha256').update(text).digest('hex');
      const key = newKey(slug, renter.id, 'json');
      await putFile(
        key,
        JSON.stringify({
          title: t.contract.title,
          version: t.contract.version,
          text,
          sha256,
          signerName,
          signatureImage: image,
          signedAt,
          renterId: renter.id,
          renterPhone: renter.phone,
          carId: car.id,
          start,
          end,
          withDriver,
          total,
          ip: (req.headers.get('x-forwarded-for') ?? '').split(',')[0].trim(),
          userAgent: (req.headers.get('user-agent') ?? '').slice(0, 300),
        }),
        'application/json',
      );
      contract = { key, title: t.contract.title, version: t.contract.version, signerName, signedAt, sha256 };
    }

    try {
      const booking = await mutateTenant(slug, (fresh) => {
        const created = createBooking(
          fresh,
          {
            carId: car.id,
            start,
            end,
            customerName: name,
            customerPhone: phone,
            source: 'web',
            status: 'pending',
            withDriver,
            notes: str(b.notes, 500),
          },
          { asOwner: false },
        );
        created.renterId = renter?.id ?? null;
        created.contract = contract;
        return created;
      });
      after(() => pushBookings(slug, { ids: [booking.id] }).catch((e) => console.error('[gcal push]', e)));
      return { ref: booking.id, total: booking.total, start: booking.start, end: booking.end, status: booking.status };
    } catch (e) {
      await deleteFile(contract?.key);
      throw e;
    }
  });
}
