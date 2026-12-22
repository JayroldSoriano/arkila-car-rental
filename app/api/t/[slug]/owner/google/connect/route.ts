import { NextResponse } from 'next/server';
import type { SlugCtx } from '@/lib/api';
import { isOwner } from '@/lib/auth';
import { sign } from '@/lib/crypto';
import { authUrl, googleConfigured } from '@/lib/google';
import { readTenant } from '@/lib/store';

export const dynamic = 'force-dynamic';

/** Owner taps "Connect Google Calendar": send them to Google's consent screen. */
export async function GET(req: Request, ctx: SlugCtx) {
  const { slug } = await ctx.params;
  const db = await readTenant(slug);
  const back = (q: string) => NextResponse.redirect(new URL(`/${slug}/admin?google=${q}`, req.url));
  if (!db) return NextResponse.json({ error: 'Portal not found' }, { status: 404 });
  if (!(await isOwner(db.tenant))) return back('login');
  if (!googleConfigured()) return back('not-configured');
  // Signed, 10-minute state ties the Google answer back to this tenant and blocks forged callbacks.
  const state = sign({ slug, t: db.tenant.id }, 600);
  return NextResponse.redirect(authUrl(req, state));
}
