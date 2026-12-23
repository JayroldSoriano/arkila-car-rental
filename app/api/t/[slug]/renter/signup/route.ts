import { body, str, type SlugCtx } from '@/lib/api';
import { hashPin } from '@/lib/pin';
import { normalizePhone, PASSWORD_MIN } from '@/lib/requirements';
import { newRenterId, renterCookieOptions, renterToken, toPublicRenter } from '@/lib/renter';
import { withCookie } from '@/lib/respond';
import { AppError, mutateTenant, requireTenant } from '@/lib/store';
import type { Renter } from '@/lib/types';

export const dynamic = 'force-dynamic';

/** A renter creates an account with this business (mobile number + password). */
export async function POST(req: Request, ctx: SlugCtx) {
  return withCookie(async () => {
    const { slug } = await ctx.params;
    const b = await body(req);
    const name = str(b.name, 80);
    const phone = normalizePhone(str(b.phone, 30));
    const password = typeof b.password === 'string' ? b.password : '';
    if (!name) throw new AppError(400, 'Enter your full name');
    if (!phone) throw new AppError(400, 'Enter a valid PH mobile number, e.g. 0917 123 4567');
    if (password.length < PASSWORD_MIN) throw new AppError(400, `Use at least ${PASSWORD_MIN} characters for your password`);
    if (password.length > 200) throw new AppError(400, 'That password is too long');
    if (b.consent !== true) throw new AppError(400, 'Please agree to how your documents are used');
    await requireTenant(slug);

    const now = new Date().toISOString();
    const { pinSalt, pinHash } = hashPin(password); // scrypt, outside the mutation
    const renter: Renter = { id: newRenterId(), name, phone, pwSalt: pinSalt, pwHash: pinHash, createdAt: now, consentAt: now, docs: {} };
    await mutateTenant(slug, (db) => {
      db.renters ??= [];
      if (db.renters.some((r) => r.phone === phone)) throw new AppError(409, 'That mobile number already has an account. Log in instead.');
      if (!db.renters.some((r) => r.id === renter.id)) db.renters.push(renter);
    });
    const { name: cookieName, ...options } = renterCookieOptions(slug);
    return { data: { renter: toPublicRenter(renter) }, cookie: { name: cookieName, value: renterToken(slug, renter), options } };
  });
}
