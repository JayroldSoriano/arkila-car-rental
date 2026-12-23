import 'server-only';
import { randomBytes } from 'crypto';
import { cookies } from 'next/headers';
import { sign, verify } from './crypto';
import type { PublicRenter, Renter, TenantDb } from './types';

/**
 * Renter sessions are per tenant, like owner sessions: cookie rn_<slug> holds a signed token naming
 * the renter and a fragment of their password hash, so a password change logs out every device.
 */
export const renterCookie = (slug: string) => `rn_${slug.replace(/[^a-z0-9-]/g, '')}`;
const TTL = 60 * 60 * 24 * 90; // 90 days: renters come back months later

export const newRenterId = () => `rn_${randomBytes(6).toString('hex')}`;

export function renterToken(slug: string, r: Renter): string {
  return sign({ k: 'renter', s: slug, r: r.id, h: r.pwHash.slice(0, 12) }, TTL);
}

export function renterCookieOptions(slug: string) {
  return {
    httpOnly: true,
    sameSite: 'lax' as const,
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: TTL,
    name: renterCookie(slug),
  };
}

/** The signed-in renter for this tenant, or null. */
export async function currentRenter(db: TenantDb): Promise<Renter | null> {
  const slug = db.tenant.slug;
  const t = verify<{ k: string; s: string; r: string; h: string }>((await cookies()).get(renterCookie(slug))?.value);
  if (!t || t.k !== 'renter' || t.s !== slug) return null;
  const r = db.renters?.find((x) => x.id === t.r);
  return r && r.pwHash.slice(0, 12) === t.h ? r : null;
}

export function toPublicRenter(r: Renter): PublicRenter {
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const { pwSalt, pwHash, failedLogins, lockedUntil, ...rest } = r;
  return rest;
}
