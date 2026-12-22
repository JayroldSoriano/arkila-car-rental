import 'server-only';
import { createHash } from 'crypto';
import { decrypt } from './crypto';

/**
 * Minimal Google OAuth + Calendar v3 client (plain fetch, no SDK).
 * Base URLs can be overridden by env so the whole flow can run against a local mock.
 */
const AUTH_URL = () => process.env.GOOGLE_AUTH_URL || 'https://accounts.google.com/o/oauth2/v2/auth';
const OAUTH = () => (process.env.GOOGLE_OAUTH_BASE || 'https://oauth2.googleapis.com').replace(/\/$/, '');
const CAL = () => (process.env.GOOGLE_API_BASE || 'https://www.googleapis.com').replace(/\/$/, '') + '/calendar/v3';

/** Narrowest scope that works: the app creates its own calendar and only touches events in it. */
export const SCOPES = ['openid', 'email', 'https://www.googleapis.com/auth/calendar.app.created'];
export const TIMEZONE = 'Asia/Manila';

export const googleConfigured = () => !!(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET);

export function appUrl(req?: Request): string {
  return (process.env.APP_URL || (req ? new URL(req.url).origin : '')).replace(/\/$/, '');
}
export const redirectUri = (req?: Request) => `${appUrl(req)}/api/google/callback`;

export class GoogleError extends Error {
  constructor(public status: number, message: string, public reason?: string) {
    super(message);
  }
}

async function gfetch<T>(url: string, init: RequestInit = {}): Promise<T> {
  const res = await fetch(url, { ...init, cache: 'no-store' });
  if (res.status === 204) return undefined as T;
  const text = await res.text();
  const data = text ? JSON.parse(text) : undefined;
  if (!res.ok) {
    const err = data?.error;
    const message = typeof err === 'string' ? `${err}${data?.error_description ? `: ${data.error_description}` : ''}` : err?.message || res.statusText;
    const reason = typeof err === 'string' ? err : err?.errors?.[0]?.reason;
    throw new GoogleError(res.status, message, reason);
  }
  return data as T;
}

/* ---------- OAuth ---------- */

export function authUrl(req: Request, state: string): string {
  const q = new URLSearchParams({
    client_id: process.env.GOOGLE_CLIENT_ID!,
    redirect_uri: redirectUri(req),
    response_type: 'code',
    scope: SCOPES.join(' '),
    access_type: 'offline', // we need a refresh token to sync while the owner is away
    prompt: 'consent', // always return a refresh token, even on reconnect
    include_granted_scopes: 'true',
    state,
  });
  return `${AUTH_URL()}?${q}`;
}

interface TokenResponse { access_token: string; expires_in: number; refresh_token?: string; id_token?: string; scope?: string }

export function exchangeCode(req: Request, code: string): Promise<TokenResponse> {
  return gfetch<TokenResponse>(`${OAUTH()}/token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      code,
      client_id: process.env.GOOGLE_CLIENT_ID!,
      client_secret: process.env.GOOGLE_CLIENT_SECRET!,
      redirect_uri: redirectUri(req),
      grant_type: 'authorization_code',
    }),
  });
}

/** The id_token came straight from Google's token endpoint over TLS, so its claims can be read directly. */
export function emailFromIdToken(idToken?: string): string {
  if (!idToken) return '';
  try {
    return String(JSON.parse(Buffer.from(idToken.split('.')[1], 'base64url').toString('utf8')).email ?? '');
  } catch {
    return '';
  }
}

const tokenCache = new Map<string, { token: string; exp: number }>();

export async function accessToken(refreshTokenEnc: string): Promise<string> {
  const key = createHash('sha256').update(refreshTokenEnc).digest('hex');
  const hit = tokenCache.get(key);
  if (hit && hit.exp > Date.now() + 60_000) return hit.token;
  try {
    const r = await gfetch<TokenResponse>(`${OAUTH()}/token`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        client_id: process.env.GOOGLE_CLIENT_ID!,
        client_secret: process.env.GOOGLE_CLIENT_SECRET!,
        refresh_token: decrypt(refreshTokenEnc),
        grant_type: 'refresh_token',
      }),
    });
    tokenCache.set(key, { token: r.access_token, exp: Date.now() + r.expires_in * 1000 });
    return r.access_token;
  } catch (e) {
    if (e instanceof GoogleError && e.reason === 'invalid_grant') {
      throw new GoogleError(401, 'Google access was removed. Reconnect Google Calendar.', 'invalid_grant');
    }
    throw e;
  }
}

export async function revoke(refreshTokenEnc: string): Promise<void> {
  try {
    await gfetch(`${OAUTH()}/revoke`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ token: decrypt(refreshTokenEnc) }),
    });
  } catch {
    /* already revoked */
  }
}

/* ---------- Calendar v3 ---------- */

export interface GTime { dateTime?: string; date?: string; timeZone?: string }
export interface GEvent {
  id: string;
  status?: 'confirmed' | 'tentative' | 'cancelled';
  summary?: string;
  description?: string;
  start?: GTime;
  end?: GTime;
  colorId?: string;
  recurrence?: string[];
  recurringEventId?: string;
  extendedProperties?: { private?: Record<string, string> };
  updated?: string;
}
interface GList { items?: GEvent[]; nextPageToken?: string; nextSyncToken?: string }
const auth = (tok: string) => ({ Authorization: `Bearer ${tok}`, 'Content-Type': 'application/json' });
const enc = encodeURIComponent;

export const gcal = {
  createCalendar: (tok: string, summary: string, description: string) =>
    gfetch<{ id: string; summary: string }>(`${CAL()}/calendars`, {
      method: 'POST',
      headers: auth(tok),
      body: JSON.stringify({ summary, description, timeZone: TIMEZONE }),
    }),

  insertEvent: (tok: string, cal: string, ev: Partial<GEvent>) =>
    gfetch<GEvent>(`${CAL()}/calendars/${enc(cal)}/events`, { method: 'POST', headers: auth(tok), body: JSON.stringify(ev) }),

  patchEvent: (tok: string, cal: string, id: string, ev: Partial<GEvent>) =>
    gfetch<GEvent>(`${CAL()}/calendars/${enc(cal)}/events/${enc(id)}`, { method: 'PATCH', headers: auth(tok), body: JSON.stringify(ev) }),

  async deleteEvent(tok: string, cal: string, id: string): Promise<void> {
    try {
      await gfetch(`${CAL()}/calendars/${enc(cal)}/events/${enc(id)}`, { method: 'DELETE', headers: auth(tok) });
    } catch (e) {
      if (e instanceof GoogleError && (e.status === 404 || e.status === 410)) return; // already gone
      throw e;
    }
  },

  /** Incremental listing. Pass syncToken for changes since last time; without it, a full listing. */
  async listChanges(tok: string, cal: string, syncToken: string | null): Promise<{ items: GEvent[]; nextSyncToken: string }> {
    const items: GEvent[] = [];
    let pageToken: string | undefined;
    for (;;) {
      const q = new URLSearchParams({ showDeleted: 'true', maxResults: '250' });
      if (syncToken) q.set('syncToken', syncToken);
      else q.set('timeMin', new Date(Date.now() - 30 * 86400_000).toISOString());
      if (pageToken) q.set('pageToken', pageToken);
      const page = await gfetch<GList>(`${CAL()}/calendars/${enc(cal)}/events?${q}`, { headers: auth(tok) });
      items.push(...(page.items ?? []));
      if (page.nextPageToken) pageToken = page.nextPageToken;
      else return { items, nextSyncToken: page.nextSyncToken ?? '' };
    }
  },

  watch: (tok: string, cal: string, body: { id: string; type: 'web_hook'; address: string; token: string; expiration: number }) =>
    gfetch<{ id: string; resourceId: string; expiration: string }>(`${CAL()}/calendars/${enc(cal)}/events/watch`, {
      method: 'POST',
      headers: auth(tok),
      body: JSON.stringify(body),
    }),

  async stop(tok: string, channel: { id: string; resourceId: string }): Promise<void> {
    try {
      await gfetch(`${CAL()}/channels/stop`, { method: 'POST', headers: auth(tok), body: JSON.stringify(channel) });
    } catch {
      /* channel already expired */
    }
  },
};

/** Deterministic Google event id for a booking (base32hex, as Google requires), so retries never duplicate. */
export function eventIdFor(tenantId: string, bookingId: string): string {
  const alphabet = '0123456789abcdefghijklmnopqrstuv';
  const bytes = Buffer.from(`${tenantId}:${bookingId}`, 'utf8');
  let bits = 0;
  let value = 0;
  let out = 'ark';
  for (const byte of bytes) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      out += alphabet[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) out += alphabet[(value << (5 - bits)) & 31];
  return out;
}
