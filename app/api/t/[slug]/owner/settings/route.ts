import { NextResponse } from 'next/server';
import { body, str, type SlugCtx } from '@/lib/api';
import { requireOwner, sessionCookieOptions, sessionToken } from '@/lib/auth';
import { hashPin } from '@/lib/pin';
import { AppError, mutateTenant } from '@/lib/store';
import { toPublic } from '@/lib/tenant';
import { cleanContract, cleanRequirements } from '@/lib/ownerRules';

export const dynamic = 'force-dynamic';

/** Owner edits their portal's branding and rules. The address (slug) is fixed. */
export async function PATCH(req: Request, ctx: SlugCtx) {
  try {
    const { slug } = await ctx.params;
    const b = await body(req);
    const tenant = await mutateTenant(slug, async (db) => {
      const t = db.tenant;
      await requireOwner(t);
      if (b.name !== undefined) t.name = str(b.name, 60) || t.name;
      if (b.tagline !== undefined) t.tagline = str(b.tagline, 120);
      if (b.city !== undefined) t.city = str(b.city, 60);
      if (b.phone !== undefined) t.phone = str(b.phone, 30);
      if (b.messengerUsername !== undefined) t.messengerUsername = str(b.messengerUsername, 60).replace(/^.*m\.me\//, '').replace(/[^\w.-]/g, '');
      if (b.brandColor !== undefined && /^#[0-9a-f]{6}$/i.test(String(b.brandColor))) t.brandColor = String(b.brandColor);
      if (b.bufferHours !== undefined) t.bufferHours = Math.max(0, Math.min(24, Number(b.bufferHours) || 0));
      if (b.depositPct !== undefined) t.depositPct = Math.max(0, Math.min(100, Number(b.depositPct) || 0));
      if (b.requirements !== undefined) t.requirements = cleanRequirements(b.requirements);
      if (b.contract !== undefined) t.contract = cleanContract(b.contract, t.contract);
      if (b.newPin !== undefined && String(b.newPin) !== '') {
        if (t.isDemo) throw new AppError(400, "Demo portals keep PIN 1234 so others can try them");
        if (!/^\d{4,8}$/.test(String(b.newPin))) throw new AppError(400, 'PIN must be 4 to 8 digits');
        Object.assign(t, hashPin(String(b.newPin)));
      }
      return t;
    });
    const res = NextResponse.json({ tenant: toPublic(tenant) });
    const { name, ...opts } = sessionCookieOptions(slug);
    res.cookies.set(name, sessionToken(tenant), opts); // stay logged in on this device after a PIN change
    return res;
  } catch (e) {
    if (e instanceof AppError) return NextResponse.json({ error: e.message }, { status: e.status });
    console.error(e);
    return NextResponse.json({ error: 'Something went wrong' }, { status: 500 });
  }
}
