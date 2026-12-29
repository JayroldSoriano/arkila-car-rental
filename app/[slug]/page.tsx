import { notFound } from 'next/navigation';
import type { Metadata } from 'next';
import { readTenant } from '@/lib/store';
import { busyRanges } from '@/lib/availability';
import { toPublic } from '@/lib/tenant';
import { portalBase } from '@/lib/portal';
import { stageFleet } from '@/lib/showroom';
import Storefront from '@/components/Storefront';

export const dynamic = 'force-dynamic';

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const db = await readTenant((await params).slug);
  if (!db) return {};
  return {
    title: `${db.tenant.name} — book a car`,
    description: `${db.tenant.tagline}. See open dates and book online.`,
    openGraph: { title: `${db.tenant.name} — book a car`, description: db.tenant.tagline },
  };
}

export default async function Page({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const db = await readTenant(slug);
  if (!db) notFound();
  return (
    <Storefront
      tenant={toPublic(db.tenant)}
      cars={stageFleet(db.cars)}
      busy={busyRanges(db.bookings, db.tenant.bufferHours)}
      base={await portalBase(slug)}
    />
  );
}
