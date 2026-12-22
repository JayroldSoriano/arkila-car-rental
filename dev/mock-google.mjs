// Local stand-in for Google OAuth + Calendar v3, just enough to exercise Garahe's sync end to end.
import http from 'node:http';

let seq = 1;
const calendars = new Map(); // calId -> { summary, events: Map<id, event> }
const log = [];
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');

function send(res, code, body) {
  res.writeHead(code, { 'Content-Type': 'application/json' });
  res.end(body === undefined ? '' : JSON.stringify(body));
}
const readBody = (req) => new Promise((r) => { let d = ''; req.on('data', (c) => (d += c)); req.on('end', () => r(d)); });
const gErr = (res, code, message, reason) => send(res, code, { error: { code, message, errors: [{ reason }] } });

function upsert(cal, ev) { ev.updated = new Date().toISOString(); ev._seq = seq++; cal.events.set(ev.id, ev); return ev; }
const clean = (ev) => { const { _seq, ...rest } = ev; return rest; };

http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x');
  const p = url.pathname;
  const raw = await readBody(req);
  log.push(`${req.method} ${p}`);

  if (p === '/auth') {
    const to = new URL(url.searchParams.get('redirect_uri'));
    to.searchParams.set('code', 'CODE123');
    to.searchParams.set('state', url.searchParams.get('state'));
    res.writeHead(302, { Location: to.toString() }); return res.end();
  }
  if (p === '/token') {
    const f = new URLSearchParams(raw);
    if (f.get('grant_type') === 'authorization_code') {
      if (f.get('code') !== 'CODE123') return send(res, 400, { error: 'invalid_grant' });
      return send(res, 200, { access_token: 'AT-1', expires_in: 3600, refresh_token: 'RT-SECRET', scope: 'openid email https://www.googleapis.com/auth/calendar.app.created', id_token: `${b64({ alg: 'none' })}.${b64({ email: 'owner@example.com' })}.sig` });
    }
    if (f.get('grant_type') === 'refresh_token') {
      if (f.get('refresh_token') !== 'RT-SECRET') return send(res, 400, { error: 'invalid_grant', error_description: 'Token has been expired or revoked.' });
      return send(res, 200, { access_token: `AT-${seq}`, expires_in: 3600 });
    }
  }
  if (p === '/revoke') return send(res, 200, {});

  // ---- test helpers: act as the owner editing Google Calendar ----
  if (p === '/_dump') return send(res, 200, { calendars: [...calendars].map(([id, c]) => ({ id, summary: c.summary, events: [...c.events.values()].map(clean) })), log });
  if (p.startsWith('/_owner/')) {
    const cal = [...calendars.values()][0];
    const id = p.split('/')[2];
    const body = raw ? JSON.parse(raw) : {};
    if (req.method === 'POST') return send(res, 200, clean(upsert(cal, { id: `own${seq}`, status: 'confirmed', ...body })));
    const ev = cal.events.get(id);
    if (req.method === 'PATCH') return send(res, 200, clean(upsert(cal, { ...ev, ...body })));
    if (req.method === 'DELETE') return send(res, 200, clean(upsert(cal, { ...ev, status: 'cancelled' })));
  }

  if (!req.headers.authorization?.startsWith('Bearer AT-')) return gErr(res, 401, 'Invalid Credentials', 'authError');
  const m = p.match(/^\/calendar\/v3\/calendars(?:\/([^/]+)(?:\/events(?:\/([^/]+))?)?)?$/);
  if (p === '/calendar/v3/channels/stop') return send(res, 204);
  if (m && !m[1] && req.method === 'POST') {
    const body = JSON.parse(raw);
    const id = `cal${seq++}@group.calendar.google.com`;
    calendars.set(id, { summary: body.summary, events: new Map() });
    return send(res, 200, { id, summary: body.summary, timeZone: body.timeZone });
  }
  const cal = m && calendars.get(decodeURIComponent(m[1] ?? ''));
  if (!cal) return gErr(res, 404, 'Not Found', 'notFound');
  const evId = m[2] && decodeURIComponent(m[2]);

  if (evId === 'watch') return send(res, 200, { kind: 'api#channel', id: JSON.parse(raw).id, resourceId: 'RES-1', expiration: String(Date.now() + 7 * 86400000) });
  if (!evId && req.method === 'POST') {
    const body = JSON.parse(raw);
    if (body.id && cal.events.has(body.id)) return gErr(res, 409, 'The requested identifier already exists.', 'duplicate');
    return send(res, 200, clean(upsert(cal, { status: 'confirmed', ...body, id: body.id || `ev${seq}` })));
  }
  if (!evId && req.method === 'GET') {
    const since = Number(url.searchParams.get('syncToken') || 0);
    const items = [...cal.events.values()].filter((e) => e._seq >= since && (url.searchParams.get('showDeleted') === 'true' || e.status !== 'cancelled')).map(clean);
    return send(res, 200, { items, nextSyncToken: String(seq) });
  }
  const ev = cal.events.get(evId);
  if (!ev) return gErr(res, 404, 'Not Found', 'notFound');
  if (req.method === 'PATCH') {
    const body = JSON.parse(raw);
    return send(res, 200, clean(upsert(cal, { ...ev, ...body, extendedProperties: body.extendedProperties ?? ev.extendedProperties })));
  }
  if (req.method === 'DELETE') {
    if (ev.status === 'cancelled') return gErr(res, 410, 'Resource has been deleted', 'deleted');
    upsert(cal, { ...ev, status: 'cancelled' });
    return send(res, 204);
  }
  send(res, 404, { error: 'unhandled' });
}).listen(4500, () => console.log('mock google on 4500'));
