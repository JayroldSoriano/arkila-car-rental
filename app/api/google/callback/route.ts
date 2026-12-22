import { after, NextResponse } from 'next/server';
import { isOwner } from '@/lib/auth';
import { encrypt, verify } from '@/lib/crypto';
import { emailFromIdToken, exchangeCode, gcal, googleConfigured, revoke, SCOPES } from '@/lib/google';
import { ensureWatch, pullChanges, pushBookings } from '@/lib/gsync';
import { mutateTenant, readTenant } from '@/lib/store';

export const dynamic = 'force-dynamic';

/** Google sends the owner back here after consent. One redirect URI serves every tenant. */
export async function GET(req: Request) {
  const url = new URL(req.url);
  const state = verify<{ slug: string; t: string }>(url.searchParams.get('state'));
  if (!state) return NextResponse.json({ error: 'This link expired. Start the connection again from your admin.' }, { status: 400 });
  const back = (q: string) => NextResponse.redirect(new URL(`/${state.slug}/admin?google=${q}`, req.url));

  const db = await readTenant(state.slug);
  if (!db || db.tenant.id !== state.t || !googleConfigured()) return back('error');
  if (!(await isOwner(db.tenant))) return back('login');
  if (url.searchParams.get('error')) return back('cancelled'); // owner pressed Cancel on Google's screen

  try {
    const tokens = await exchangeCode(req, url.searchParams.get('code') ?? '');
    const granted = (tokens.scope ?? '').split(' ');
    if (!tokens.refresh_token || !granted.includes(SCOPES[2])) return back('missing-permission');
    const refreshTokenEnc = encrypt(tokens.refresh_token);

    // Reconnecting keeps the existing Garahe calendar; first time, create one.
    let calendarId = db.tenant.google?.calendarId;
    let calendarName = db.tenant.google?.calendarName;
    if (!calendarId) {
      const cal = await gcal.createCalendar(
        tokens.access_token,
        `Garahe · ${db.tenant.name}`,
        'Car rental bookings synced by Garahe. Add an event titled with a car name (e.g. "Toyota Vios – Juan") to block that car.',
      );
      calendarId = cal.id;
      calendarName = cal.summary;
    }

    const previous = db.tenant.google?.refreshTokenEnc;
    await mutateTenant(state.slug, (d) => {
      d.tenant.google = {
        email: emailFromIdToken(tokens.id_token),
        refreshTokenEnc,
        calendarId: calendarId!,
        calendarName: calendarName!,
        connectedAt: new Date().toISOString(),
        syncToken: d.tenant.google?.calendarId === calendarId ? d.tenant.google?.syncToken ?? null : null,
        channel: d.tenant.google?.channel ?? null,
        lastPushAt: null,
        lastPullAt: null,
        lastError: null,
      };
      // Backfill: every upcoming active booking goes into the new calendar.
      for (const b of d.bookings) if ((b.status === 'pending' || b.status === 'confirmed') && Date.parse(b.end) > Date.now()) b.gcalDirty = true;
    });
    if (previous && previous !== refreshTokenEnc) after(() => revoke(previous));

    after(async () => {
      try {
        await pushBookings(state.slug);
        await pullChanges(state.slug);
        await ensureWatch(state.slug, true);
      } catch (e) {
        console.error('[gcal connect]', e);
      }
    });
    return back('connected');
  } catch (e) {
    console.error('[gcal callback]', e);
    return back('error');
  }
}
