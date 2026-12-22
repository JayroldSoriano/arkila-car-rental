import type { Booking, BusyRange } from './types';
import { DAY, dayStartMs } from './time';

const HOUR = 3600_000;

export function isActive(b: Pick<Booking, 'status'>): boolean {
  return b.status === 'pending' || b.status === 'confirmed';
}

/**
 * The single overlap rule every channel goes through.
 * Two bookings for the same car conflict when their intervals, each padded
 * with the tenant's turnaround buffer at the end, intersect.
 */
export function findConflict(
  bookings: Booking[],
  carId: string,
  start: string,
  end: string,
  bufferHours: number,
  ignoreId?: string,
): Booking | undefined {
  const s = Date.parse(start);
  const e = Date.parse(end);
  const buf = bufferHours * HOUR;
  return bookings.find(
    (b) =>
      b.carId === carId &&
      b.id !== ignoreId &&
      isActive(b) &&
      s < Date.parse(b.end) + buf &&
      Date.parse(b.start) < e + buf,
  );
}

export function busyRanges(bookings: Booking[], bufferHours: number): BusyRange[] {
  const buf = bufferHours * HOUR;
  return bookings
    .filter((b) => isActive(b) && Date.parse(b.end) + buf > Date.now() - DAY)
    .map((b) => ({
      carId: b.carId,
      start: b.start,
      end: new Date(Date.parse(b.end) + buf).toISOString(),
      status: b.status as 'pending' | 'confirmed',
    }));
}

/** 'free' | 'partial' | 'busy' for one Manila calendar day. */
export function dayStatus(ranges: { start: string; end: string }[], date: string): 'free' | 'partial' | 'busy' {
  const ds = dayStartMs(date);
  const de = ds + DAY;
  let covered = 0;
  for (const r of ranges) {
    const s = Math.max(ds, Date.parse(r.start));
    const e = Math.min(de, Date.parse(r.end));
    if (e > s) covered += e - s;
  }
  if (covered <= 0) return 'free';
  return covered >= DAY - HOUR ? 'busy' : 'partial';
}

export function rangesOverlap(ranges: { start: string; end: string }[], start: string, end: string): boolean {
  const s = Date.parse(start);
  const e = Date.parse(end);
  return ranges.some((r) => s < Date.parse(r.end) && Date.parse(r.start) < e);
}
