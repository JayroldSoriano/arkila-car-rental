import 'server-only';
import type { Booking, BookingSource, BookingStatus, TenantDb } from './types';
import { findConflict } from './availability';
import { AppError } from './store';
import { makeRef } from './seed';
import { fmtRange, rentalDays } from './time';

export interface NewBooking {
  carId: string;
  start: string;
  end: string;
  customerName: string;
  customerPhone: string;
  source: BookingSource;
  status: BookingStatus;
  withDriver: boolean;
  notes: string;
}

const SOURCE_LABEL: Record<BookingSource, string> = {
  web: 'booking page',
  messenger: 'Messenger',
  'walk-in': 'walk-in',
  phone: 'phone',
  maintenance: 'maintenance block',
  google: 'Google Calendar',
};

/**
 * Every channel (portal, owner dashboard, future Messenger bot) creates bookings here.
 * `db` is a single tenant's document, so a car from another business can't even be found.
 */
export function createBooking(db: TenantDb, input: NewBooking, opts: { asOwner: boolean }): Booking {
  const car = db.cars.find((c) => c.id === input.carId);
  if (!car || (!opts.asOwner && !car.active)) throw new AppError(404, 'Car not found');
  const { tenant } = db;

  const s = Date.parse(input.start);
  const e = Date.parse(input.end);
  if (!(e > s)) throw new AppError(400, 'Return must be after pickup');
  if (!opts.asOwner && s < Date.now() - 15 * 60_000) throw new AppError(400, 'Pickup time is in the past');
  if (e - s > 60 * 24 * 3600_000) throw new AppError(400, 'Bookings are limited to 60 days');

  const clash = findConflict(db.bookings, car.id, input.start, input.end, tenant.bufferHours);
  if (clash) {
    throw new AppError(
      409,
      opts.asOwner
        ? `${car.name} is already taken: ${clash.customerName} via ${SOURCE_LABEL[clash.source]} (${fmtRange(clash.start, clash.end)}, ${clash.status}). Includes a ${tenant.bufferHours}h turnaround buffer.`
        : `Sorry, ${car.name} was just booked for part of those dates. Please pick other dates or another car.`,
      { conflictId: opts.asOwner ? clash.id : undefined },
    );
  }

  const days = rentalDays(input.start, input.end);
  const perDay = car.ratePerDay + (input.withDriver && car.driverRatePerDay ? car.driverRatePerDay : 0);
  const now = new Date().toISOString();
  let id = makeRef();
  while (db.bookings.some((b) => b.id === id)) id = makeRef();

  const booking: Booking = {
    id,
    carId: car.id,
    start: input.start,
    end: input.end,
    customerName: input.customerName,
    customerPhone: input.customerPhone,
    source: input.source,
    status: input.status,
    withDriver: !!(input.withDriver && car.driverRatePerDay),
    notes: input.notes,
    total: input.source === 'maintenance' ? 0 : days * perDay,
    createdAt: now,
    updatedAt: now,
    gcalDirty: true,
  };
  db.bookings.push(booking);
  return booking;
}
