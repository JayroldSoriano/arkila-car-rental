import type { BusyRange } from './types';
import { rangesOverlap } from './availability';
import { addDays, toIso } from './time';

const HOUR = 3600_000;
const MAX_MS = 60 * 24 * HOUR; // same limit createBooking enforces

export interface TripDates {
  from: string;
  ft: string;
  to: string;
  tt: string;
}

export type TripProblem = 'order' | 'past' | 'long' | 'taken' | null;

/** Busy ranges already carry the turnaround buffer at their end; the buffer after this rental is added here. */
const withBuffer = (end: string, bufferHours: number) => new Date(Date.parse(end) + bufferHours * HOUR).toISOString();

/**
 * The same checks createBooking runs, so what the renter sees is what the server will accept.
 * Pass only one car's busy ranges.
 */
export function tripProblem(busy: BusyRange[], start: string, end: string, bufferHours: number): TripProblem {
  const ms = Date.parse(end) - Date.parse(start);
  if (!(ms > 0)) return 'order';
  if (Date.parse(start) < Date.now() - 15 * 60_000) return 'past';
  if (ms > MAX_MS) return 'long';
  return rangesOverlap(busy, start, withBuffer(end, bufferHours)) ? 'taken' : null;
}

/**
 * When the chosen dates clash, the same trip length moved forward to the first dates that pass the
 * same overlap check. Only a suggestion: the server still checks the request.
 */
export function nextOpenDates(busy: BusyRange[], sel: TripDates, bufferHours: number) {
  for (let k = 1; k <= 90; k++) {
    const from = addDays(sel.from, k);
    const to = addDays(sel.to, k);
    if (!rangesOverlap(busy, toIso(from, sel.ft), withBuffer(toIso(to, sel.tt), bufferHours))) return { from, to };
  }
  return null;
}
