import { notFound } from 'next/navigation';
import { seedDemoTenant } from '@/lib/seed';
import { toPublic } from '@/lib/tenant';
import { CheckAdmin } from '@/components/CheckStub';
export const dynamic = 'force-dynamic';
export default async function Page({ params }: { params: Promise<{ slug: string }> }) {
  const db = seedDemoTenant((await params).slug);
  if (!db) notFound();
  return <CheckAdmin db={{ tenant: toPublic(db.tenant), cars: db.cars, bookings: db.bookings }} />;
}
