import { notFound, redirect } from 'next/navigation';
import type { Metadata } from 'next';
import { isOwner } from '@/lib/auth';
import { portalBase } from '@/lib/portal';
import { readTenant } from '@/lib/store';
import Portal from '@/components/Portal';
import TurnCapture from '@/components/TurnCapture';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Photo turnaround', robots: { index: false } };

/**
 * Where an owner walks around a car and their phone takes the photos. Open to anyone in the demo, where the
 * photos never leave the phone.
 */
export default async function Page({ params }: { params: Promise<{ slug: string; carId: string }> }) {
  const { slug, carId } = await params;
  const db = await readTenant(slug);
  const car = db?.cars.find((c) => c.id === carId);
  if (!db || !car) notFound();
  const base = await portalBase(slug);
  if (!db.tenant.isDemo && !(await isOwner(db.tenant))) redirect(`${base}/admin`);
  return (
    <Portal color={db.tenant.brandColor ?? '#ff5a1f'}>
      <TurnCapture slug={slug} base={base} carId={car.id} carName={car.name} turn={car.turn ?? null} isDemo={db.tenant.isDemo} />
    </Portal>
  );
}
