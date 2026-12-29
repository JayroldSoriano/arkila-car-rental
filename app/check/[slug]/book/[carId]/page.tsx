import { notFound } from 'next/navigation';
import { seedDemoTenant } from '@/lib/seed';
import { toPublic } from '@/lib/tenant';
import { CheckBook } from '@/components/CheckStub';
export const dynamic = 'force-dynamic';
export default async function Page({ params }: { params: Promise<{ slug: string; carId: string }> }) {
  const p = await params;
  const db = seedDemoTenant(p.slug);
  if (!db) notFound();
  return <CheckBook db={{ tenant: toPublic(db.tenant), cars: db.cars, bookings: db.bookings }} carId={p.carId} />;
}
