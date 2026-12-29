import { notFound } from 'next/navigation';
import type { Metadata } from 'next';
import { readTenant } from '@/lib/store';
import { busyRanges } from '@/lib/availability';
import { toPublic } from '@/lib/tenant';
import { portalBase } from '@/lib/portal';
import { stageFleet } from '@/lib/showroom';
import Portal from '@/components/Portal';
import FleetCarPage from '@/components/FleetCarPage';

export const dynamic = 'force-dynamic';

async function load(slug: string, carId: string) {
  const db = await readTenant(slug);
  const car = db?.cars.find((c) => c.id === carId && c.active);
  if (!db || !car) return null;
  return { db, car };
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string; carId: string }> }): Promise<Metadata> {
  const p = await params;
  const d = await load(p.slug, p.carId);
  if (!d) return {};
  const title = `${d.car.name} — ${d.db.tenant.name}`;
  const description = `₱${d.car.ratePerDay.toLocaleString('en-PH')}/day · ${d.car.seats} seats · see open dates and book online`;
  return { title, description, openGraph: { title, description } };
}

/** Fleet car page: the car in 3D with live price and availability. Booking goes through the same API as the car page. */
export default async function Page({ params }: { params: Promise<{ slug: string; carId: string }> }) {
  const p = await params;
  const d = await load(p.slug, p.carId);
  if (!d) notFound();
  const t = toPublic(d.db.tenant);
  const fleet = stageFleet(d.db.cars);
  return (
    <Portal color={t.brandColor ?? '#ff5a1f'}>
      <FleetCarPage
        tenant={t}
        car={fleet.find((c) => c.id === d.car.id)!}
        fleet={fleet}
        busy={busyRanges(d.db.bookings, d.db.tenant.bufferHours).filter((b) => b.carId === d.car.id)}
        base={await portalBase(p.slug)}
      />
    </Portal>
  );
}
