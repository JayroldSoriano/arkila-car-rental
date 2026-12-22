import { redirect } from 'next/navigation';
import { portalBase } from '@/lib/portal';

export const dynamic = 'force-dynamic';

/**
 * The old car page address. Every car now has one page, the 3D showroom page at /fleet/<carId>;
 * links already shared on Facebook and Messenger land there with their dates kept.
 * (components/CarPage.tsx and Viewer360.tsx are no longer rendered.)
 */
export default async function Page({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string; carId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { slug, carId } = await params;
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(await searchParams)) {
    if (typeof v === 'string') q.set(k, v);
  }
  const qs = q.toString();
  redirect(`${await portalBase(slug)}/fleet/${encodeURIComponent(carId)}${qs ? `?${qs}` : ''}`);
}
