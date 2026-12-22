// All business dates are in Asia/Manila (UTC+8, no DST), so a fixed offset is exact.
export const TZ_OFFSET = '+08:00';
const HOUR = 3600_000;
export const DAY = 24 * HOUR;

export function manilaToday(now = Date.now()): string {
  return new Date(now + 8 * HOUR).toISOString().slice(0, 10);
}

export function toIso(date: string, time = '09:00'): string {
  return `${date}T${time}:00${TZ_OFFSET}`;
}

export function addDays(date: string, n: number): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

export function dayStartMs(date: string): number {
  return Date.parse(`${date}T00:00:00${TZ_OFFSET}`);
}

/** Manila calendar date of an instant. */
export function dateOf(iso: string): string {
  return manilaToday(Date.parse(iso));
}

export function timeOf(iso: string): string {
  return new Date(Date.parse(iso) + 8 * HOUR).toISOString().slice(11, 16);
}

export function rentalDays(start: string, end: string): number {
  const ms = Date.parse(end) - Date.parse(start);
  return Math.max(1, Math.ceil((ms - 60_000) / DAY)); // 1-minute grace
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const WD = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export function fmtDate(date: string, withWeekday = false): string {
  const d = new Date(`${date}T00:00:00Z`);
  const s = `${MONTHS[d.getUTCMonth()]} ${d.getUTCDate()}`;
  return withWeekday ? `${WD[d.getUTCDay()]}, ${s}` : s;
}

export function weekdayShort(date: string): string {
  return WD[new Date(`${date}T00:00:00Z`).getUTCDay()];
}

export function fmtTime(t: string): string {
  const [h, m] = t.split(':').map(Number);
  const ap = h >= 12 ? 'PM' : 'AM';
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}:${String(m).padStart(2, '0')} ${ap}`;
}

export function fmtRange(start: string, end: string): string {
  return `${fmtDate(dateOf(start))} ${fmtTime(timeOf(start))} → ${fmtDate(dateOf(end))} ${fmtTime(timeOf(end))}`;
}

export function peso(n: number): string {
  return '₱' + n.toLocaleString('en-PH', { maximumFractionDigits: 0 });
}
