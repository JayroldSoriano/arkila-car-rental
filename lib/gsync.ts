import 'server-only';
import { randomUUID } from 'crypto';
import type { Booking, Car, GoogleStatus, SyncIssue, Tenant, TenantDb } from './types';
import { findConflict, isActive } from './availability';
import { createBooking } from './bookings';
import { sign } from './crypto';
import { AppError, mutateTenant, readTenant } from './store';
import { accessToken, appUrl, eventIdFor, gcal, GoogleError, googleConfigured, TIMEZONE, type GEvent } from './google';
import { fmtRange, toIso } from './time';

/**
 * Two-way sync between a tenant's bookings and ONE dedicated calendar in the owner's Google account.
 *
 * Garahe → Google (push): every booking change marks the booking `gcalDirty`; pushBookings() writes it to
 *   Google (create / update / delete) with a deterministic event id, so retries never duplicate.
 * Google → Garahe (pull): pullChanges() reads only what changed since the last sync (syncToken).
 *   - Events the OWNER adds in that calendar become bookings (source "google") after the normal
 *     overlap check. A clash is NOT blocked silently: it's listed as an issue and the event is marked.
 *   - Events Garahe created stay controlled by Garahe: if the owner moves or deletes one in Google,
 *     Garahe restores it and lists an issue ("change bookings in Garahe").
 * Triggers: right after each change (push), Google push notifications (pull), "Sync now", and a daily cron.
 */

const SOURCE_LABEL: Record<Booking['source'], string> = {
  web: 'Booking page', messenger: 'Messenger', 'walk-in': 'Walk-in', phone: 'Phone / SMS', maintenance: 'Maintenance', google: 'Google Calendar',
};
const COLOR = { confirmed: '10', pending: '5', maintenance: '8' }; // basil, banana, graphite

export function googleStatus(db: TenantDb): GoogleStatus {
  const g = db.tenant.google;
  if (!g) return { configured: googleConfigured(), connected: false };
  return {
    configured: googleConfigured(),
    connected: true,
    email: g.email,
    calendarName: g.calendarName,
    connectedAt: g.connectedAt,
    lastPushAt: g.lastPushAt,
    lastPullAt: g.lastPullAt,
    lastError: g.lastError,
    liveUpdates: !!g.channel && g.channel.expiration > Date.now(),
    pendingPush: db.bookings.filter((b) => b.gcalDirty).length,
  };
}

/* ---------- Garahe → Google ---------- */

function eventFor(t: Tenant, car: Car | undefined, b: Booking): Partial<GEvent> {
  const lines = [`Ref: ${b.id}`, `Status: ${b.status === 'pending' ? 'On hold, waiting for deposit/confirmation' : 'Confirmed'}`, `From: ${SOURCE_LABEL[b.source]}`];
  if (b.customerPhone) lines.push(`Mobile: ${b.customerPhone}`);
  if (b.total > 0) lines.push(`Total: ₱${b.total.toLocaleString('en-PH')}`);
  if (b.withDriver) lines.push('With driver');
  if (b.notes) lines.push(`Notes: ${b.notes}`);
  lines.push('', `Manage in Garahe: ${appUrl()}/${t.slug}/admin`, 'Change or cancel this booking in Garahe. Edits made here are undone on the next sync.');
  return {
    summary: `${b.status === 'pending' ? 'On hold · ' : ''}${car?.name ?? 'Car'} — ${b.customerName}`,
    description: lines.join('\n'),
    start: { dateTime: b.start, timeZone: TIMEZONE },
    end: { dateTime: b.end, timeZone: TIMEZONE },
    colorId: b.source === 'maintenance' ? COLOR.maintenance : b.status === 'pending' ? COLOR.pending : COLOR.confirmed,
    extendedProperties: { private: { arkila: '1', bookingId: b.id, carId: b.carId } },
  };
}

type PushResult = { bookingId: string; eventId: string | null; error?: string };

/** Push dirty bookings (and any ids given) to Google. Safe to call often; no-op if not connected. */
export async function pushBookings(slug: string, opts: { ids?: string[]; deleteEventIds?: string[] } = {}): Promise<{ pushed: number; failed: number }> {
  const db = await readTenant(slug);
  const g = db?.tenant.google;
  if (!db || !g || !googleConfigured()) return { pushed: 0, failed: 0 };

  let tok: string;
  try {
    tok = await accessToken(g.refreshTokenEnc);
  } catch (e) {
    await recordError(slug, e);
    return { pushed: 0, failed: 1 };
  }

  const ids = new Set(opts.ids ?? []);
  const targets = db.bookings.filter((b) => b.gcalDirty || ids.has(b.id));
  const results: PushResult[] = [];

  for (const b of targets) {
    try {
      if (b.gcal?.owned) {
        // The owner made this event in Google. We only mirror a cancellation back to it.
        if (!isActive(b)) await gcal.deleteEvent(tok, g.calendarId, b.gcal.eventId);
        results.push({ bookingId: b.id, eventId: b.gcal.eventId });
        continue;
      }
      const eventId = b.gcal?.eventId ?? eventIdFor(db.tenant.id, b.id);
      if (!isActive(b)) {
        await gcal.deleteEvent(tok, g.calendarId, eventId);
        results.push({ bookingId: b.id, eventId: null });
        continue;
      }
      const body = eventFor(db.tenant, db.cars.find((c) => c.id === b.carId), b);
      try {
        // Patch first; status:'confirmed' also restores an event the owner deleted in Google.
        await gcal.patchEvent(tok, g.calendarId, eventId, { ...body, status: 'confirmed' });
      } catch (e) {
        if (!(e instanceof GoogleError && (e.status === 404 || e.status === 410))) throw e;
        await gcal.insertEvent(tok, g.calendarId, { ...body, id: eventId });
      }
      results.push({ bookingId: b.id, eventId });
    } catch (e) {
      results.push({ bookingId: b.id, eventId: b.gcal?.eventId ?? null, error: e instanceof Error ? e.message : String(e) });
      if (e instanceof GoogleError && e.status === 401) break;
    }
  }
  for (const id of opts.deleteEventIds ?? []) {
    await gcal.deleteEvent(tok, g.calendarId, id).catch(() => undefined);
  }

  const failed = results.filter((r) => r.error);
  await mutateTenant(slug, (d) => {
    if (!d.tenant.google) return;
    const now = new Date().toISOString();
    for (const r of results) {
      const b = d.bookings.find((x) => x.id === r.bookingId);
      if (!b || r.error) continue;
      b.gcalDirty = false;
      b.gcal = r.eventId ? { eventId: r.eventId, owned: b.gcal?.owned ?? false, syncedAt: now } : null;
    }
    d.tenant.google.lastPushAt = now;
    d.tenant.google.lastError = failed.length ? `Couldn't update ${failed.length} booking(s) in Google: ${failed[0].error}` : null;
  });
  return { pushed: results.length - failed.length, failed: failed.length };
}

/* ---------- Google → Garahe ---------- */

const FLAG = /^⚠ Not blocked · /;
const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

/** Which car does an owner's event title refer to? Longest unambiguous match on full name, then make+model. */
export function matchCar(cars: Car[], summary: string): { car: Car; rest: string } | { error: string } {
  const title = ` ${norm(summary.replace(FLAG, ''))} `;
  const hits: { car: Car; len: number; key: string }[] = [];
  for (const car of cars) {
    const words = norm(car.name).split(' ');
    // Full name, make + model ("toyota vios"), and model alone ("vios") — owners rarely type the brand.
    const keys = [words.join(' '), words.slice(0, 2).join(' '), words[1] && words[1].length >= 3 ? words[1] : ''].filter((k, i, a) => k && a.indexOf(k) === i);
    for (const k of keys) if (title.includes(` ${k} `)) hits.push({ car, len: k.length, key: k });
  }
  if (!hits.length) return { error: 'no-car' };
  const best = Math.max(...hits.map((h) => h.len));
  const top = hits.filter((h) => h.len === best);
  const uniq = new Set(top.map((h) => h.car.id));
  if (uniq.size > 1) return { error: 'ambiguous' };
  // Customer name = the title with the car name removed.
  const words = top[0].key.split(' ');
  const rx = new RegExp(words.map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('[^a-z0-9]+'), 'i');
  const rest = summary.replace(FLAG, '').replace(rx, '').replace(/^[\s\-–—:|·,]+|[\s\-–—:|·,]+$/g, '').trim();
  return { car: top[0].car, rest };
}

function eventTimes(ev: GEvent): { start: string; end: string } | null {
  if (ev.start?.dateTime && ev.end?.dateTime) return { start: ev.start.dateTime, end: ev.end.dateTime };
  if (ev.start?.date && ev.end?.date) return { start: toIso(ev.start.date, '00:00'), end: toIso(ev.end.date, '00:00') }; // all-day
  return null;
}

interface PullPlan { repush: string[]; flag: { eventId: string; summary: string; note: string }[]; unflag: { eventId: string; summary: string }[] }

/** Apply a batch of Google changes to one tenant's data. Pure and idempotent (safe to re-run on CAS retry). */
export function applyGoogleChanges(db: TenantDb, items: GEvent[], nextSyncToken: string): PullPlan {
  const plan: PullPlan = { repush: [], flag: [], unflag: [] };
  const now = new Date().toISOString();
  const nowMs = Date.parse(now);
  // Info notes expire after 3 days; action items stay until fixed.
  const issues = new Map<string, SyncIssue>(
    (db.syncIssues ?? []).filter((i) => i.kind !== 'info' || nowMs - Date.parse(i.at) < 3 * 86400_000).map((i) => [i.eventId, i]),
  );
  const issue = (ev: GEvent, message: string, kind: SyncIssue['kind'] = 'action', retry = false) => {
    const t = eventTimes(ev);
    issues.set(ev.id, {
      eventId: ev.id,
      summary: (ev.summary ?? '(no title)').replace(FLAG, ''),
      start: t?.start ?? null,
      message,
      at: issues.get(ev.id)?.message === message ? issues.get(ev.id)!.at : now,
      kind,
      retry: retry && t ? { summary: ev.summary ?? '', start: t.start, end: t.end, description: ev.description ?? '' } : null,
    });
  };
  const example = db.cars[0]?.name ?? 'Toyota Vios';

  // Owner events that couldn't be booked before are retried first (e.g. the clashing booking was cancelled since).
  const changedIds = new Set(items.map((e) => e.id));
  const retries: GEvent[] = [...issues.values()]
    .filter((i) => i.retry && !changedIds.has(i.eventId))
    .map((i) => ({ id: i.eventId, status: 'confirmed', summary: i.retry!.summary, description: i.retry!.description, start: { dateTime: i.retry!.start }, end: { dateTime: i.retry!.end } }));

  for (const ev of [...retries, ...items]) {
    const priv = ev.extendedProperties?.private;

    // 1) Events Garahe created: Garahe stays the source of truth.
    if (priv?.arkila === '1') {
      const b = db.bookings.find((x) => x.id === priv.bookingId);
      if (!b || !isActive(b)) continue;
      const t = eventTimes(ev);
      const moved = t && (Date.parse(t.start) !== Date.parse(b.start) || Date.parse(t.end) !== Date.parse(b.end));
      if (ev.status === 'cancelled' || moved) {
        b.gcalDirty = true;
        plan.repush.push(b.id);
        issue(ev, ev.status === 'cancelled'
          ? `Deleted in Google, so it was put back. ${b.id} is still booked: cancel it in Garahe if it's off.`
          : `Moved in Google, so it was moved back. Change ${b.id}'s dates in Garahe.`, 'info');
      }
      continue;
    }

    // 2) Events the owner created in the Garahe calendar.
    const linked = db.bookings.find((x) => x.gcal?.eventId === ev.id);
    if (ev.status === 'cancelled') {
      if (linked && isActive(linked)) {
        linked.status = 'cancelled';
        linked.updatedAt = now;
      }
      issues.delete(ev.id);
      continue;
    }
    if (ev.recurrence?.length || ev.recurringEventId) {
      issue(ev, 'Repeating events are not supported. Add each rental as a single event.');
      continue;
    }
    const times = eventTimes(ev);
    if (!times || !(Date.parse(times.end) > Date.parse(times.start))) {
      issue(ev, 'This event has no usable start and end time.');
      continue;
    }
    const m = matchCar(db.cars, ev.summary ?? '');
    if ('error' in m) {
      issue(ev, m.error === 'ambiguous'
        ? 'More than one car matches this title. Use the full car name.'
        : `Not blocked: couldn't tell which car. Start the title with the car name, e.g. "${example} – Juan".`, 'action', true);
      continue;
    }
    const customerName = (m.rest || 'Google Calendar booking').slice(0, 80);

    if (linked) {
      const same = linked.carId === m.car.id && Date.parse(linked.start) === Date.parse(times.start) && Date.parse(linked.end) === Date.parse(times.end);
      if (!same) {
        const clash = findConflict(db.bookings, m.car.id, times.start, times.end, db.tenant.bufferHours, linked.id);
        if (clash) {
          issue(ev, `Change not applied: ${m.car.name} is taken by ${clash.customerName} (${fmtRange(clash.start, clash.end)}).`, 'action', true);
          plan.flag.push({ eventId: ev.id, summary: ev.summary ?? '', note: `Clashes with ${clash.id}` });
          continue;
        }
        Object.assign(linked, { carId: m.car.id, start: times.start, end: times.end, status: 'confirmed', updatedAt: now });
      }
      linked.customerName = customerName;
      issues.delete(ev.id);
      if (FLAG.test(ev.summary ?? '')) plan.unflag.push({ eventId: ev.id, summary: (ev.summary ?? '').replace(FLAG, '') });
      continue;
    }

    try {
      const b = createBooking(
        db,
        { carId: m.car.id, start: times.start, end: times.end, customerName, customerPhone: '', source: 'google', status: 'confirmed', withDriver: false, notes: (ev.description ?? '').slice(0, 500) },
        { asOwner: true },
      );
      b.gcal = { eventId: ev.id, owned: true, syncedAt: now };
      b.gcalDirty = false;
      issues.delete(ev.id);
      if (FLAG.test(ev.summary ?? '')) plan.unflag.push({ eventId: ev.id, summary: (ev.summary ?? '').replace(FLAG, '') });
    } catch (e) {
      if (!(e instanceof AppError)) throw e;
      const clash = e.status === 409 ? findConflict(db.bookings, m.car.id, times.start, times.end, db.tenant.bufferHours) : undefined;
      issue(ev, clash
        ? `Not blocked: ${m.car.name} is already booked by ${clash.customerName} (${fmtRange(clash.start, clash.end)}). It will be blocked automatically once those dates free up.`
        : `Not blocked: ${e.message}`, 'action', !!clash);
      if (clash) plan.flag.push({ eventId: ev.id, summary: ev.summary ?? '', note: `Clashes with ${clash.id}` });
    }
  }

  if (db.tenant.google) {
    db.tenant.google.syncToken = nextSyncToken || db.tenant.google.syncToken;
    db.tenant.google.lastPullAt = now;
  }
  db.syncIssues = [...issues.values()].sort((a, b) => a.at.localeCompare(b.at)).slice(-25);
  return plan;
}

/** Read what changed in the owner's Garahe calendar and apply it. */
export async function pullChanges(slug: string): Promise<{ changes: number; issues: number }> {
  const db = await readTenant(slug);
  const g = db?.tenant.google;
  if (!db || !g || !googleConfigured()) return { changes: 0, issues: 0 };
  try {
    const tok = await accessToken(g.refreshTokenEnc);
    let res;
    try {
      res = await gcal.listChanges(tok, g.calendarId, g.syncToken);
    } catch (e) {
      if (!(e instanceof GoogleError && e.status === 410)) throw e;
      res = await gcal.listChanges(tok, g.calendarId, null); // sync token expired: full resync
    }
    let plan: PullPlan = { repush: [], flag: [], unflag: [] };
    const after = await mutateTenant(slug, (d) => {
      plan = applyGoogleChanges(d, res.items, res.nextSyncToken);
      return d.syncIssues?.length ?? 0;
    });
    // Side effects in Google happen after our data is saved.
    for (const f of plan.flag) {
      if (f.summary.startsWith('⚠')) continue;
      await gcal.patchEvent(tok, g.calendarId, f.eventId, { summary: `⚠ Not blocked · ${f.summary}` }).catch(() => undefined);
    }
    for (const u of plan.unflag) await gcal.patchEvent(tok, g.calendarId, u.eventId, { summary: u.summary }).catch(() => undefined);
    if (plan.repush.length) await pushBookings(slug, { ids: plan.repush });
    return { changes: res.items.length, issues: after };
  } catch (e) {
    await recordError(slug, e);
    throw e;
  }
}

/* ---------- Live updates (Google push notifications) ---------- */

/** Ask Google to notify us when the calendar changes. Channels expire, so the daily cron renews them. */
export async function ensureWatch(slug: string, force = false): Promise<boolean> {
  const db = await readTenant(slug);
  const g = db?.tenant.google;
  const base = appUrl();
  if (!db || !g || !base.startsWith('https://')) return false; // Google only delivers to HTTPS
  if (!force && g.channel && g.channel.expiration - Date.now() > 2 * 86400_000) return true;
  const tok = await accessToken(g.refreshTokenEnc);
  const id = randomUUID();
  const ch = await gcal.watch(tok, g.calendarId, {
    id,
    type: 'web_hook',
    address: `${base}/api/google/webhook`,
    token: sign({ slug, ch: id }, 30 * 86400),
    expiration: Date.now() + 7 * 86400_000,
  });
  const old = g.channel;
  await mutateTenant(slug, (d) => {
    if (d.tenant.google) d.tenant.google.channel = { id: ch.id, resourceId: ch.resourceId, expiration: Number(ch.expiration) };
  });
  if (old) await gcal.stop(tok, old);
  return true;
}

async function recordError(slug: string, e: unknown) {
  const msg = e instanceof Error ? e.message : String(e);
  await mutateTenant(slug, (d) => {
    if (d.tenant.google) d.tenant.google.lastError = msg;
  }).catch(() => undefined);
}

/** Full sync used by "Sync now" and the cron: push anything pending, pull owner changes, keep live updates on. */
export async function syncTenant(slug: string) {
  const pushed = await pushBookings(slug);
  const pulled = await pullChanges(slug);
  const live = await ensureWatch(slug).catch(() => false);
  return { ...pushed, ...pulled, live };
}
