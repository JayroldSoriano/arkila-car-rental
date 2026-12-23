import { randomInt } from 'crypto';
import { body, handle, type SlugIdCtx } from '@/lib/api';
import { requireOwner } from '@/lib/auth';
import { hashPin } from '@/lib/pin';
import { AppError, mutateTenant } from '@/lib/store';

export const dynamic = 'force-dynamic';

/** Owner resets a renter's password (no SMS or email yet): returns a temporary one to send them. */
export async function POST(req: Request, ctx: SlugIdCtx) {
  return handle(async () => {
    const { slug, id } = await ctx.params;
    const b = await body(req);
    if (b.action !== 'reset-password') throw new AppError(400, 'Unknown action');
    const words = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    const temp = Array.from({ length: 10 }, () => words[randomInt(words.length)]).join('');
    const { pinSalt, pinHash } = hashPin(temp);
    await mutateTenant(slug, async (db) => {
      await requireOwner(db.tenant);
      const r = db.renters?.find((x) => x.id === id);
      if (!r) throw new AppError(404, 'Renter not found');
      r.pwSalt = pinSalt;
      r.pwHash = pinHash; // also signs the renter out everywhere
      r.failedLogins = 0;
      r.lockedUntil = null;
    });
    return { tempPassword: temp };
  });
}
