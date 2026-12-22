import { NextResponse } from 'next/server';
import { googleConfigured } from '@/lib/google';
import { syncTenant } from '@/lib/gsync';
import { listTenantSlugs, readTenant } from '@/lib/store';

export const dynamic = 'force-dynamic';
export const maxDuration = 300;

/**
 * Daily safety net (Vercel Cron): retry pending pushes, catch any changes a missed notification
 * would have carried, and renew Google push channels before they expire.
 */
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get('authorization') !== `Bearer ${secret}`) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  if (!googleConfigured()) return NextResponse.json({ skipped: 'Google not configured' });
  const report: Record<string, unknown> = {};
  for (const slug of await listTenantSlugs()) {
    const db = await readTenant(slug);
    if (!db?.tenant.google) continue;
    try {
      report[slug] = await syncTenant(slug);
    } catch (e) {
      report[slug] = { error: e instanceof Error ? e.message : String(e) };
    }
  }
  return NextResponse.json({ ok: true, report });
}
