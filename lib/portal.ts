import 'server-only';
import { headers } from 'next/headers';

/** Link prefix for a portal: "" on its own (sub)domain, "/<slug>" on the shared app domain. */
export async function portalBase(slug: string): Promise<string> {
  const h = await headers();
  const b = h.get('x-portal-base');
  return b === null ? `/${slug}` : b;
}
