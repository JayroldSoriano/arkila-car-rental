import { NextResponse } from 'next/server';
import { body, type SlugCtx } from '@/lib/api';
import { sessionCookieOptions, sessionToken } from '@/lib/auth';
import { checkPin } from '@/lib/pin';
import { readTenant } from '@/lib/store';

export const dynamic = 'force-dynamic';

export async function POST(req: Request, ctx: SlugCtx) {
  const { slug } = await ctx.params;
  const db = await readTenant(slug);
  if (!db) return NextResponse.json({ error: 'Portal not found' }, { status: 404 });
  const b = await body(req);
  const pin = String(b.pin ?? '');
  if (!pin || !checkPin(pin, db.tenant.pinSalt, db.tenant.pinHash)) {
    await new Promise((r) => setTimeout(r, 400)); // slow down guessing
    return NextResponse.json({ error: 'Wrong PIN' }, { status: 401 });
  }
  const res = NextResponse.json({ ok: true });
  const { name, ...opts } = sessionCookieOptions(slug);
  res.cookies.set(name, sessionToken(db.tenant), opts);
  return res;
}
