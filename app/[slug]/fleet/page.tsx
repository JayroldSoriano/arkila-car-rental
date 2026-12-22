import { notFound } from 'next/navigation';
import type { Metadata } from 'next';
import { readTenant } from '@/lib/store';
import { busyRanges } from '@/lib/availability';
import { toPublic } from '@/lib/tenant';
import { portalBase } from '@/lib/portal';
import { resolveModel } from '@/lib/fleetModels';
import Portal from '@/components/Portal';
import FleetShowcase, { type FleetBusy, type FleetCar } from '@/components/FleetShowcase';

export const dynamic = 'force-dynamic';

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const db = await readTenant((await params).slug);
  if (!db) return {};
  const title = `${db.tenant.name} — our fleet`;
  const description = `See every car in 3D, check open dates and book online. ${db.tenant.tagline}`;
  return { title, description, openGraph: { title, description } };
}

/** Owner landing page: the whole fleet in 3D, one pinned scene per car. Read-only; booking stays on the car pages. */
export default async function Page({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const db = await readTenant(slug);
  if (!db) notFound();
  const t = toPublic(db.tenant);

  // Only the fields the showcase shows; nothing private leaves the server.
  const cars: FleetCar[] = db.cars
    .filter((c) => c.active)
    .map((c) => ({
      id: c.id,
      name: c.name,
      year: c.year ?? 0,
      type: c.type ?? '',
      transmission: c.transmission ?? '',
      fuel: c.fuel ?? '',
      seats: c.seats ?? 0,
      color: c.color ?? '#8a8f98',
      colorName: c.colorName ?? '',
      ratePerDay: c.ratePerDay,
      driverRatePerDay: c.driverRatePerDay ?? null,
      features: c.features ?? [],
      model: resolveModel(c.name, c.type ?? '', c.model3dUrl, c.model3dIsSample),
    }));

  const busy: FleetBusy[] = busyRanges(db.bookings, db.tenant.bufferHours).map((b) => ({
    carId: b.carId,
    start: b.start,
    end: b.end,
  }));

  return (
    <Portal color={t.brandColor ?? '#ff5a1f'}>
      <FleetShowcase
        tenant={{
          name: t.name,
          tagline: t.tagline ?? '',
          city: t.city ?? '',
          phone: t.phone ?? '',
          messenger: t.messengerUsername ?? '',
          depositPct: t.depositPct ?? null,
        }}
        cars={cars}
        busy={busy}
        base={await portalBase(slug)}
      />
    </Portal>
  );
}
