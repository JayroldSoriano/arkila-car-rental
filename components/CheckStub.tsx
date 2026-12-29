'use client';

// Throwaway: answers the dashboard and booking calls from memory so screens can be checked without touching stored data.
import type { Booking, Car, PublicTenant, PublicRenter } from '@/lib/types';
import Dashboard from './Dashboard';
import FleetCarPage from './FleetCarPage';
import Portal from './Portal';
import { stageFleet } from '@/lib/showroom';
import { findConflict } from '@/lib/availability';

type Db = { tenant: PublicTenant; cars: Car[]; bookings: Booking[] };
let mem: Db | null = null;
let authed = true;
let renter: PublicRenter | null = null;
const reply = (data: unknown, status = 200) => new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json' } });

function install(db: Db) {
  if (typeof window === 'undefined' || mem) return;
  mem = db;
  const now = new Date().toISOString();
  authed = !location.search.includes('out');
  renter = { id: 'rn_test', name: 'Test Renter', phone: '0917 000 0000', createdAt: now, consentAt: now, docs: Object.fromEntries((db.tenant.requirements ?? []).map((r) => [r.id, { value: r.kind === 'file' ? undefined : 'test', file: r.kind === 'file' ? { key: 'x', name: 'test.jpg', type: 'image/jpeg', size: 1000 } : undefined, updatedAt: now }])) } as unknown as PublicRenter;
  if (location.search.includes('new')) renter = null;
  const real = window.fetch.bind(window);
  window.fetch = async (input, init) => {
    const url = String(input instanceof Request ? input.url : input);
    if (!url.includes('/api/')) return real(input, init);
    const m = init?.method ?? 'GET';
    const body = init?.body && typeof init.body === 'string' ? JSON.parse(init.body) : {};
    const d = mem!;
    await new Promise((r) => setTimeout(r, 150));
    if (url.endsWith('/owner/state')) return authed ? reply({ tenant: d.tenant, cars: d.cars, bookings: d.bookings, google: { configured: true, connected: false }, syncIssues: [], renters: renter ? [renter] : [], serverTime: new Date().toISOString() }) : reply({ error: 'Log in' }, 401);
    if (url.endsWith('/owner/logout')) { authed = false; return reply({ ok: true }); }
    if (url.endsWith('/renter/me')) return reply({ renter, bookings: [] });
    if (url.endsWith('/public')) return reply({ busy: d.bookings.map((b) => ({ carId: b.carId, start: b.start, end: b.end, status: b.status })) });
    let x = /\/owner\/cars\/([^/]+)$/.exec(url);
    if (x) { d.cars = d.cars.map((c) => (c.id === x![1] ? { ...c, ...body } : c)); return reply({ ok: true }); }
    x = /\/owner\/bookings\/([^/]+)$/.exec(url);
    if (x) { d.bookings = d.bookings.map((b) => (b.id === x![1] ? { ...b, ...body } : b)); return reply({ ok: true }); }
    if (/\/bookings$/.test(url) && m === 'POST') {
      const hit = findConflict(d.bookings, body.carId, body.start, body.end, d.tenant.bufferHours);
      if (hit) return reply({ error: 'Those dates were just taken.' }, 409);
      const b = { id: 'AR-TEST', status: 'pending', source: 'web', customerName: renter?.name ?? body.customerName, customerPhone: '', withDriver: false, notes: '', total: 9999, createdAt: now, updatedAt: now, ...body } as Booking;
      d.bookings = [...d.bookings, b];
      return reply({ ref: b.id, total: b.total, start: b.start, end: b.end });
    }
    return reply({ error: 'Not stubbed: ' + m + ' ' + url }, 400);
  };
}

export function CheckAdmin({ db }: { db: Db }) {
  install(db);
  return <Dashboard slug={db.tenant.slug} base={`/${db.tenant.slug}`} tenantName={db.tenant.name} brandColor={db.tenant.brandColor} isDemo={db.tenant.isDemo} />;
}

export function CheckBook({ db, carId }: { db: Db; carId: string }) {
  install(db);
  const fleet = stageFleet(db.cars);
  return (
    <Portal color={db.tenant.brandColor}>
      <FleetCarPage tenant={db.tenant} car={fleet.find((c) => c.id === carId)!} fleet={fleet} busy={db.bookings.filter((b) => b.carId === carId).map((b) => ({ carId: b.carId, start: b.start, end: b.end, status: b.status }))} base={`/${db.tenant.slug}`} />
    </Portal>
  );
}
