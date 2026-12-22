import { busyRanges } from '@/lib/availability';
import { readTenant } from '@/lib/store';

export const dynamic = 'force-dynamic';

const stamp = (iso: string) => new Date(iso).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');

/** Subscribe-able calendar of one car's busy times (no customer details). */
export async function GET(_req: Request, ctx: { params: Promise<{ slug: string; carId: string }> }) {
  const { slug, carId } = await ctx.params;
  const db = await readTenant(slug);
  const car = db?.cars.find((c) => c.id === carId);
  if (!db || !car) return new Response('Not found', { status: 404 });
  const now = stamp(new Date().toISOString());
  const events = busyRanges(db.bookings, db.tenant.bufferHours)
    .filter((r) => r.carId === carId)
    .map(
      (r, i) =>
        `BEGIN:VEVENT\r\nUID:${slug}-${carId}-${i}-${stamp(r.start)}@arkila\r\nDTSTAMP:${now}\r\nDTSTART:${stamp(r.start)}\r\nDTEND:${stamp(r.end)}\r\nSUMMARY:${car.name} — ${r.status === 'pending' ? 'On hold' : 'Booked'}\r\nEND:VEVENT`,
    );
  const out = `BEGIN:VCALENDAR\r\nVERSION:2.0\r\nPRODID:-//Garahe//Fleet//EN\r\nX-WR-CALNAME:${car.name} (${db.tenant.name})\r\n${events.join('\r\n')}${events.length ? '\r\n' : ''}END:VCALENDAR\r\n`;
  return new Response(out, { headers: { 'Content-Type': 'text/calendar; charset=utf-8', 'Cache-Control': 'no-store' } });
}
