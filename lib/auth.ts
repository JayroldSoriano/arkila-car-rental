import 'server-only';
import { createHmac, timingSafeEqual } from 'crypto';
import { cookies } from 'next/headers';
import type { Tenant } from './types';
import { AppError } from './store';

/**
 * Owner sessions are per tenant: the cookie name carries the tenant slug and the value is
 * signed with the tenant's PIN hash, so a session for one business never opens another
 * business's admin, and changing the PIN logs out every device.
 */
const secret = () => process.env.SESSION_SECRET || 'arkila-demo-secret';
export const cookieName = (slug: string) => `ak_${slug.replace(/[^a-z0-9-]/g, '')}`;

export function sessionToken(t: Tenant): string {
  return createHmac('sha256', secret()).update(`${t.id}:${t.slug}:${t.pinHash}`).digest('hex');
}

export async function isOwner(t: Tenant): Promise<boolean> {
  const jar = await cookies();
  const v = jar.get(cookieName(t.slug))?.value;
  if (!v) return false;
  const a = Buffer.from(v);
  const b = Buffer.from(sessionToken(t));
  return a.length === b.length && timingSafeEqual(a, b);
}

export async function requireOwner(t: Tenant): Promise<void> {
  if (!(await isOwner(t))) throw new AppError(401, 'Owner login required');
}

export const sessionCookieOptions = (slug: string) => ({
  httpOnly: true,
  sameSite: 'lax' as const,
  secure: process.env.NODE_ENV === 'production',
  path: '/',
  maxAge: 60 * 60 * 24 * 30,
  name: cookieName(slug),
});
