import { notFound } from 'next/navigation';
import type { Metadata } from 'next';
import { readTenant } from '@/lib/store';
import { toPublic } from '@/lib/tenant';
import { portalBase } from '@/lib/portal';
import { stageFleet } from '@/lib/showroom';
import Portal from '@/components/Portal';
import AccountPage from '@/components/AccountPage';

export const dynamic = 'force-dynamic';

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const db = await readTenant((await params).slug);
  return db ? { title: `My account — ${db.tenant.name}`, robots: { index: false } } : {};
}

/** A renter's account with this business: saved requirements and their bookings. */
export default async function Page({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const db = await readTenant(slug);
  if (!db) notFound();
  const t = toPublic(db.tenant);
  return (
    <Portal color={t.brandColor ?? '#ff5a1f'}>
      <AccountPage tenant={t} fleet={stageFleet(db.cars)} base={await portalBase(slug)} />
    </Portal>
  );
}
