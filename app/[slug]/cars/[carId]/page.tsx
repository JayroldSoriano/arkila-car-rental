import { notFound } from 'next/navigation';
import type { Metadata } from 'next';
import { readTenant } from '@/lib/store';
import { busyRanges } from '@/lib/availability';
import { toPublic } from '@/lib/tenant';
import { portalBase } from '@/lib/portal';
import CarPage from '@/components/CarPage';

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
  return { title: `${d.car.name} — ${d.db.tenant.name}`, description: `₱${d.car.ratePerDay}/day · ${d.car.seats} seats · book online` };
}

export default async function Page({ params }: { params: Promise<{ slug: string; carId: string }> }) {
  const p = await params;
  const d = await load(p.slug, p.carId);
  if (!d) notFound();
  return (
    <CarPage
      tenant={toPublic(d.db.tenant)}
      car={d.car}
      busy={busyRanges(d.db.bookings, d.db.tenant.bufferHours).filter((b) => b.carId === d.car.id)}
      base={await portalBase(p.slug)}
    />
  );
}
