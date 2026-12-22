import { notFound } from 'next/navigation';
import type { Metadata } from 'next';
import { readTenant } from '@/lib/store';
import { portalBase } from '@/lib/portal';
import Dashboard from '@/components/Dashboard';

export const dynamic = 'force-dynamic';

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const db = await readTenant((await params).slug);
  return { title: db ? `Admin — ${db.tenant.name}` : 'Admin', robots: { index: false } };
}

export default async function Page({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const db = await readTenant(slug);
  if (!db) notFound();
  return (
    <Dashboard
      slug={slug}
      base={await portalBase(slug)}
      tenantName={db.tenant.name}
      brandColor={db.tenant.brandColor}
      isDemo={db.tenant.isDemo}
    />
  );
}
