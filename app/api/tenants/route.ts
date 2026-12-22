import { NextResponse } from 'next/server';
import { body, str } from '@/lib/api';
import { sessionCookieOptions, sessionToken } from '@/lib/auth';
import { hashPin } from '@/lib/pin';
import { sampleFleet } from '@/lib/seed';
import { AppError, createTenantDoc, readTenant } from '@/lib/store';
import { normalizeSlug, slugProblem } from '@/lib/tenant';
import type { TenantDb } from '@/lib/types';

export const dynamic = 'force-dynamic';

/** Is a portal address free? */
export async function GET(req: Request) {
  const slug = normalizeSlug(new URL(req.url).searchParams.get('slug') ?? '');
  const problem = slugProblem(slug);
  if (problem) return NextResponse.json({ slug, available: false, reason: problem });
  const taken = !!(await readTenant(slug));
  return NextResponse.json({ slug, available: !taken, reason: taken ? 'Already taken' : null });
}

/** Create a new rental business portal and log its owner in. */
export async function POST(req: Request) {
  try {
    const b = await body(req);
    const name = str(b.name, 60);
    const slug = normalizeSlug(str(b.slug, 60) || name);
    const pin = String(b.pin ?? '');
    if (!name) throw new AppError(400, 'Business name is required');
    const problem = slugProblem(slug);
    if (problem) throw new AppError(400, problem);
    if (!/^\d{4,8}$/.test(pin)) throw new AppError(400, 'PIN must be 4 to 8 digits');
    const brandColor = /^#[0-9a-f]{6}$/i.test(String(b.brandColor)) ? String(b.brandColor) : '#ff5a1f';

    const db: TenantDb = {
      version: 2,
      tenant: {
        id: 'tn_' + Math.random().toString(36).slice(2, 10),
        slug,
        name,
        tagline: str(b.tagline, 120) || 'Self-drive and with-driver car rentals',
        city: str(b.city, 60),
        messengerUsername: str(b.messengerUsername, 60).replace(/^.*m\.me\//, '').replace(/[^\w.-]/g, ''),
        phone: str(b.phone, 30),
        brandColor,
        bufferHours: 2,
        depositPct: 30,
        isDemo: false,
        ...hashPin(pin),
        createdAt: new Date().toISOString(),
      },
      cars: b.sampleFleet ? sampleFleet() : [],
      bookings: [],
    };
    await createTenantDoc(db);
    const res = NextResponse.json({ slug });
    const { name: cookie, ...opts } = sessionCookieOptions(slug);
    res.cookies.set(cookie, sessionToken(db.tenant), opts);
    return res;
  } catch (e) {
    if (e instanceof AppError) return NextResponse.json({ error: e.message }, { status: e.status });
    console.error(e);
    return NextResponse.json({ error: 'Something went wrong' }, { status: 500 });
  }
}
