import type { Metadata } from 'next';
import { readTenant } from '@/lib/store';
import Landing from '../page';

export const dynamic = 'force-dynamic';

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const db = await readTenant((await params).slug);
  if (!db) return {};
  const title = `${db.tenant.name} — our fleet`;
  const description = `Swipe through every car, check open dates and book online. ${db.tenant.tagline}`;
  return { title, description, openGraph: { title, description } };
}

/** The showroom is the business's landing page now; this address stays so links already shared keep working. */
export default Landing;
