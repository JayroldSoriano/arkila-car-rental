import { body, str, type SlugCtx } from '@/lib/api';
import { checkPin } from '@/lib/pin';
import { normalizePhone } from '@/lib/requirements';
import { renterCookieOptions, renterToken, toPublicRenter } from '@/lib/renter';
import { withCookie } from '@/lib/respond';
import { AppError, mutateTenant, requireTenant } from '@/lib/store';

export const dynamic = 'force-dynamic';

const MAX_TRIES = 5;
const LOCK_MINUTES = 15;

export async function POST(req: Request, ctx: SlugCtx) {
  return withCookie(async () => {
    const { slug } = await ctx.params;
    const b = await body(req);
    const phone = normalizePhone(str(b.phone, 30));
    const password = typeof b.password === 'string' ? b.password.slice(0, 200) : '';
    const wrong = new AppError(401, 'Wrong mobile number or password');
    const db = await requireTenant(slug);
    const r = phone ? db.renters?.find((x) => x.phone === phone) : undefined;
    if (!r) throw wrong;
    if (r.lockedUntil && Date.parse(r.lockedUntil) > Date.now()) {
      throw new AppError(429, `Too many tries. Try again in ${LOCK_MINUTES} minutes, or ask ${db.tenant.name} to reset your password.`);
    }
    const ok = checkPin(password, r.pwSalt, r.pwHash);
    if (!ok || r.failedLogins) {
      await mutateTenant(slug, (fresh) => {
        const x = fresh.renters?.find((y) => y.id === r.id);
        if (!x) return;
        if (ok) {
          x.failedLogins = 0;
          x.lockedUntil = null;
        } else {
          x.failedLogins = (x.failedLogins ?? 0) + 1;
          if (x.failedLogins >= MAX_TRIES) {
            x.failedLogins = 0;
            x.lockedUntil = new Date(Date.now() + LOCK_MINUTES * 60_000).toISOString();
          }
        }
      });
    }
    if (!ok) throw wrong;
    const { name, ...options } = renterCookieOptions(slug);
    return { data: { renter: toPublicRenter(r) }, cookie: { name, value: renterToken(slug, r), options } };
  });
}
