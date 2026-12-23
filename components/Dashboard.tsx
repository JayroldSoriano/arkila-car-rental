'use client';

import Link from 'next/link';
import { useCallback, useEffect, useMemo, useState } from 'react';
import type { Booking, BookingSource, Car, GoogleStatus, PublicRenter, PublicTenant, SyncIssue } from '@/lib/types';
import { isActive, rangesOverlap } from '@/lib/availability';
import { DAY, addDays, dateOf, dayStartMs, fmtDate, fmtRange, fmtTime, manilaToday, peso, timeOf, toIso, weekdayShort } from '@/lib/time';
import TopBar from '@/components/TopBar';
import CarArt from '@/components/CarArt';
import { TIMES } from '@/components/useDates';
import Portal from '@/components/Portal';
import { BookingRenter, RequirementsTab } from '@/components/OwnerRequirements';

interface State { tenant: PublicTenant; cars: Car[]; bookings: Booking[]; google: GoogleStatus; syncIssues: SyncIssue[]; renters: PublicRenter[] }
type Tab = 'calendar' | 'requests' | 'fleet' | 'requirements' | 'share' | 'business';
interface Ctx { slug: string; base: string; isDemo: boolean; P: string }

export const SRC: Record<BookingSource, { label: string; color: string }> = {
  web: { label: 'Booking page', color: 'var(--src-web)' },
  messenger: { label: 'Messenger', color: 'var(--src-messenger)' },
  'walk-in': { label: 'Walk-in', color: 'var(--src-walk-in)' },
  phone: { label: 'Phone / SMS', color: 'var(--src-phone)' },
  maintenance: { label: 'Maintenance', color: 'var(--src-maintenance)' },
  google: { label: 'Google Calendar', color: '#0b8043' },
};

const GOOGLE_MSG: Record<string, string> = {
  connected: 'Google Calendar connected. Your bookings are being copied over now.',
  cancelled: 'Google Calendar was not connected.',
  'missing-permission': 'Google Calendar needs the calendar permission. Please connect again and allow it.',
  'not-configured': 'Google Calendar sync is not set up on this server yet.',
  error: 'Something went wrong connecting Google Calendar. Please try again.',
  login: 'Log in first, then connect Google Calendar.',
};

async function api<T = unknown>(url: string, method = 'GET', body?: unknown): Promise<{ ok: boolean; status: number; data: T & { error?: string } }> {
  const r = await fetch(url, { method, cache: 'no-store', headers: body ? { 'Content-Type': 'application/json' } : undefined, body: body ? JSON.stringify(body) : undefined });
  const data = await r.json().catch(() => ({}));
  return { ok: r.ok, status: r.status, data };
}

export default function Dashboard({ slug, base, tenantName, brandColor, isDemo }: { slug: string; base: string; tenantName: string; brandColor: string; isDemo: boolean }) {
  const P = `/api/t/${slug}/owner`;
  const cx: Ctx = { slug, base, isDemo, P };
  const [auth, setAuth] = useState<'loading' | 'out' | 'in'>('loading');
  const [state, setState] = useState<State | null>(null);
  const [tab, setTab] = useState<Tab>('calendar');
  const [toast, setToast] = useState('');
  const [blockDraft, setBlockDraft] = useState<Partial<BlockForm> | null>(null);
  const [openBooking, setOpenBooking] = useState<Booking | null>(null);
  const [editCar, setEditCar] = useState<Car | 'new' | null>(null);

  const load = useCallback(async () => {
    const r = await api<State>(`${P}/state`);
    if (r.status === 401) return setAuth('out');
    if (r.ok) { setState(r.data); setAuth('in'); }
  }, [P]);

  useEffect(() => { load(); }, [load]);
  useEffect(() => {
    const q = new URLSearchParams(window.location.search).get('google');
    if (!q) return;
    setToast(GOOGLE_MSG[q] ?? '');
    if (q !== 'login') setTab('share');
    window.history.replaceState(null, '', window.location.pathname);
  }, []);
  useEffect(() => {
    if (auth !== 'in') return;
    const t = setInterval(load, 15000);
    const onFocus = () => load();
    window.addEventListener('focus', onFocus);
    return () => { clearInterval(t); window.removeEventListener('focus', onFocus); };
  }, [auth, load]);
  useEffect(() => { if (toast) { const t = setTimeout(() => setToast(''), 3500); return () => clearTimeout(t); } }, [toast]);

  if (auth === 'loading') return <div className="wrap mt32 muted">Loading…</div>;
  if (auth === 'out') return <Login cx={cx} tenantName={tenantName} brandColor={brandColor} onIn={load} />;
  if (!state) return null;

  const pending = state.bookings.filter((b) => b.status === 'pending');

  const setStatus = async (b: Booking, status: Booking['status']) => {
    const r = await api(`${P}/bookings/${b.id}`, 'PATCH', { status });
    if (!r.ok) return setToast(r.data.error || 'Failed');
    setToast(status === 'confirmed' ? `Confirmed ${b.id}` : status === 'cancelled' ? `Released ${b.id} — dates are open again` : `Restored ${b.id}`);
    setOpenBooking(null);
    load();
  };

  return (
    <Portal color={state.tenant.brandColor}>
    <div className="dash">
      <TopBar
        title={state.tenant.name}
        href={`${base}/admin`}
        color={state.tenant.brandColor}
        right={
          <>
            <Link className="btn sm" href={base || '/'} target="_blank">View portal ↗</Link>
            <button className="btn sm ghost" onClick={async () => { await api(`${P}/logout`, 'POST'); setAuth('out'); }}>Log out</button>
          </>
        }
      />
      <main className="wrap mt16">
        <Stats state={state} />
        <div className="tabsbar mt16">
          <button className={tab === 'calendar' ? 'on' : ''} onClick={() => setTab('calendar')}>Calendar</button>
          <button className={tab === 'requests' ? 'on' : ''} onClick={() => setTab('requests')}>Bookings {pending.length > 0 && <span className="count">{pending.length}</span>}</button>
          <button className={tab === 'fleet' ? 'on' : ''} onClick={() => setTab('fleet')}>Fleet</button>
          <button className={tab === 'requirements' ? 'on' : ''} onClick={() => setTab('requirements')}>Requirements</button>
          <button className={tab === 'share' ? 'on' : ''} onClick={() => setTab('share')}>Share & sync {(state.syncIssues.length > 0 || state.google.lastError) && <span className="count">!</span>}</button>
          <button className={tab === 'business' ? 'on' : ''} onClick={() => setTab('business')}>Business</button>
        </div>
        <div className="mt16">
          {tab === 'calendar' && <Timeline state={state} onCell={(carId, date) => setBlockDraft({ carId, from: date, to: addDays(date, 1) })} onBooking={setOpenBooking} />}
          {tab === 'requests' && <Bookings state={state} onOpen={setOpenBooking} onStatus={setStatus} />}
          {tab === 'fleet' && <Fleet state={state} onEdit={setEditCar} onToggle={async (c) => { await api(`${P}/cars/${c.id}`, 'PATCH', { active: !c.active }); load(); }} />}
          {tab === 'requirements' && <RequirementsTab P={P} api={api} tenant={state.tenant} renters={state.renters} onSaved={(m) => { setToast(m); load(); }} />}
          {tab === 'share' && <><GoogleCard cx={cx} state={state} onToast={setToast} onChanged={load} /><div className="mt16" /><Share cx={cx} state={state} onReset={async () => { await api(`${P}/reset`, 'POST'); setToast('Demo data reset'); load(); }} /></>}
          {tab === 'business' && <Business cx={cx} state={state} onSaved={(m) => { setToast(m); load(); }} />}
        </div>
      </main>

      <button className="btn primary fab" onClick={() => setBlockDraft({})}>+ Log booking</button>

      {blockDraft && (
        <BlockSheet
          cx={cx}
          state={state}
          draft={blockDraft}
          onClose={() => setBlockDraft(null)}
          onSaved={(b) => { setBlockDraft(null); setToast(`Saved ${b.id} · ${SRC[b.source].label}. Booking page updated.`); load(); }}
        />
      )}
      {openBooking && <BookingSheet cx={cx} state={state} booking={openBooking} onClose={() => setOpenBooking(null)} onStatus={setStatus} />}
      {editCar && <CarSheet cx={cx} car={editCar === 'new' ? null : editCar} onClose={() => setEditCar(null)} onSaved={() => { setEditCar(null); setToast('Fleet updated'); load(); }} />}
      {toast && <div className="toast">{toast}</div>}
    </div>
    </Portal>
  );
}

/* ---------- Login ---------- */
function Login({ cx, tenantName, brandColor, onIn }: { cx: Ctx; tenantName: string; brandColor: string; onIn: () => void }) {
  const [pin, setPin] = useState('');
  const [err, setErr] = useState('');
  return (
    <Portal color={brandColor}>
      <TopBar title={tenantName} href={cx.base || '/'} color={brandColor} />
      <main className="wrap" style={{ maxWidth: 420, marginTop: 64 }}>
        <form className="card pad" onSubmit={async (e) => { e.preventDefault(); const r = await api(`${cx.P}/login`, 'POST', { pin }); if (r.ok) onIn(); else setErr(r.data.error || 'Wrong PIN'); }}>
          <h1 style={{ fontSize: 24 }}>Owner login</h1>
          <p className="muted small mt8">Admin for <b>{tenantName}</b>.{cx.isDemo ? <> Demo PIN <b>1234</b>.</> : ' Enter the PIN you chose when you created this portal.'}</p>
          <div className="field mt16"><label>PIN</label><input className="input" inputMode="numeric" autoFocus value={pin} onChange={(e) => setPin(e.target.value)} /></div>
          {err && <div className="alert bad mt12">{err}</div>}
          <button className="btn dark block mt16">Log in</button>
        </form>
      </main>
    </Portal>
  );
}

/* ---------- Stats ---------- */
function Stats({ state }: { state: State }) {
  const now = Date.now();
  const active = state.bookings.filter(isActive);
  const outNow = new Set(active.filter((b) => Date.parse(b.start) <= now && Date.parse(b.end) > now && b.source !== 'maintenance').map((b) => b.carId)).size;
  const pending = active.filter((b) => b.status === 'pending').length;
  const week = active.filter((b) => Date.parse(b.start) > now && Date.parse(b.start) < now + 7 * DAY).length;
  const revenue = active.filter((b) => b.status === 'confirmed' && Date.parse(b.end) > now && Date.parse(b.start) < now + 30 * DAY).reduce((s, b) => s + b.total, 0);
  const cars = state.cars.filter((c) => c.active).length;
  return (
    <div className="stats">
      <div className="card stat"><div className="k">On the road now</div><div className="v">{outNow}<span className="small muted"> / {cars}</span></div></div>
      <div className="card stat"><div className="k">Requests to confirm</div><div className="v" style={{ color: pending ? 'var(--accent)' : undefined }}>{pending}</div></div>
      <div className="card stat"><div className="k">Pickups next 7 days</div><div className="v">{week}</div></div>
      <div className="card stat"><div className="k">Confirmed, next 30 days</div><div className="v">{peso(revenue)}</div></div>
    </div>
  );
}

/* ---------- Timeline: cars × days ---------- */
function Timeline({ state, onCell, onBooking }: { state: State; onCell: (carId: string, date: string) => void; onBooking: (b: Booking) => void }) {
  const today = manilaToday();
  const [startDate, setStartDate] = useState(today);
  const N = 14;
  const days = Array.from({ length: N }, (_, i) => addDays(startDate, i));
  const winS = dayStartMs(startDate);
  const winE = winS + N * DAY;
  const cols = `minmax(150px, 190px) repeat(${N}, minmax(54px, 1fr))`;

  return (
    <div className="card">
      <div className="row between pad" style={{ paddingBottom: 12 }}>
        <div>
          <div className="bold">Fleet calendar</div>
          <div className="small muted">Tap an empty day to log a Messenger, walk-in or phone booking. Every channel shares this calendar.</div>
        </div>
        <div className="row">
          <button className="btn sm" onClick={() => setStartDate(addDays(startDate, -7))} disabled={startDate <= today}>‹</button>
          <button className="btn sm" onClick={() => setStartDate(today)}>Today</button>
          <button className="btn sm" onClick={() => setStartDate(addDays(startDate, 7))}>›</button>
        </div>
      </div>
      <div className="legend" style={{ padding: '0 20px 12px' }}>
        {Object.entries(SRC).map(([k, v]) => <span key={k}><i className="sw" style={{ background: v.color }} />{v.label}</span>)}
        <span><i className="sw" style={{ background: 'repeating-linear-gradient(135deg,#999 0 3px,#ddd 3px 6px)' }} />Striped = waiting for your confirmation</span>
      </div>
      <div className="timeline">
        <div className="tl" style={{ gridTemplateColumns: cols }}>
          <div className="hd" style={{ position: 'sticky', left: 0, background: 'var(--card)', zIndex: 3, borderRight: '1px solid var(--line)' }} />
          {days.map((d) => (
            <div key={d} className={`hd ${d === today ? 'today' : ''}`}>{weekdayShort(d)}<b>{Number(d.slice(8))}</b></div>
          ))}
          {state.cars.filter((c) => c.active).map((car) => {
            const bs = state.bookings.filter((b) => b.carId === car.id && isActive(b) && Date.parse(b.end) > winS && Date.parse(b.start) < winE);
            return (
              <Row key={car.id} car={car} days={days} today={today} bookings={bs} winS={winS} winE={winE} onCell={onCell} onBooking={onBooking} />
            );
          })}
        </div>
      </div>
    </div>
  );
}

function Row({ car, days, today, bookings, winS, winE, onCell, onBooking }: {
  car: Car; days: string[]; today: string; bookings: Booking[]; winS: number; winE: number;
  onCell: (carId: string, date: string) => void; onBooking: (b: Booking) => void;
}) {
  const span = winE - winS;
  return (
    <>
      <div className="carname">
        <div style={{ width: 44, flex: 'none' }}><CarArt type={car.type} color={car.color} width="44px" /></div>
        <div className="grow"><div className="nm">{car.name}</div><div className="tiny muted">{peso(car.ratePerDay)}/day</div></div>
      </div>
      <div style={{ gridColumn: `2 / span ${days.length}`, position: 'relative', display: 'grid', gridTemplateColumns: `repeat(${days.length}, 1fr)` }}>
        {days.map((d) => (
          <button key={d} className={`cell ${d === today ? 'today' : ''}`} onClick={() => onCell(car.id, d)} aria-label={`Log booking for ${car.name} on ${d}`}>
            <span className="add">+</span>
          </button>
        ))}
        {bookings.map((b) => {
          const s = Math.max(Date.parse(b.start), winS);
          const e = Math.min(Date.parse(b.end), winE);
          const left = ((s - winS) / span) * 100;
          const width = Math.max(((e - s) / span) * 100, 2.5);
          return (
            <button
              key={b.id}
              className={`bar ${b.status === 'pending' ? 'pending' : ''}`}
              style={{ left: `${left}%`, width: `${width}%`, background: SRC[b.source].color }}
              onClick={() => onBooking(b)}
              title={`${b.customerName} · ${fmtRange(b.start, b.end)}`}
            >
              {b.customerName}
            </button>
          );
        })}
      </div>
    </>
  );
}

/* ---------- Bookings list ---------- */
function Bookings({ state, onOpen, onStatus }: { state: State; onOpen: (b: Booking) => void; onStatus: (b: Booking, s: Booking['status']) => void }) {
  const car = (id: string) => state.cars.find((c) => c.id === id);
  const now = Date.now();
  const pending = state.bookings.filter((b) => b.status === 'pending');
  const upcoming = state.bookings.filter((b) => b.status === 'confirmed' && Date.parse(b.end) > now);
  const past = state.bookings.filter((b) => b.status === 'cancelled' || (b.status === 'confirmed' && Date.parse(b.end) <= now)).slice(-10).reverse();
  const Item = ({ b, actions }: { b: Booking; actions?: React.ReactNode }) => (
    <div className="item">
      <span className="dot" style={{ background: SRC[b.source].color, width: 10, height: 10 }} />
      <button className="grow" style={{ textAlign: 'left', background: 'none', border: 0, padding: 0, cursor: 'pointer' }} onClick={() => onOpen(b)}>
        <div className="bold small">{b.customerName} <span className="muted" style={{ fontWeight: 500 }}>· {car(b.carId)?.name}</span></div>
        <div className="tiny muted mt8" style={{ marginTop: 2 }}>{fmtRange(b.start, b.end)} · {SRC[b.source].label} · {b.id}{b.total ? ` · ${peso(b.total)}` : ''}</div>
      </button>
      {actions}
    </div>
  );
  return (
    <div style={{ display: 'grid', gap: 16 }}>
      <div className="card list">
        <div className="pad bold" style={{ paddingBottom: 8 }}>Waiting for confirmation ({pending.length})</div>
        {pending.length === 0 && <div className="pad small muted" style={{ paddingTop: 0 }}>No pending requests. New requests from the booking page land here and hold their dates.</div>}
        {pending.map((b) => (
          <Item key={b.id} b={b} actions={<div className="row"><button className="btn sm" onClick={() => onStatus(b, 'cancelled')}>Decline</button><button className="btn sm dark" onClick={() => onStatus(b, 'confirmed')}>Confirm</button></div>} />
        ))}
      </div>
      <div className="card list">
        <div className="pad bold" style={{ paddingBottom: 8 }}>Upcoming & ongoing ({upcoming.length})</div>
        {upcoming.map((b) => <Item key={b.id} b={b} />)}
      </div>
      {past.length > 0 && (
        <div className="card list">
          <div className="pad bold" style={{ paddingBottom: 8 }}>Recent past & cancelled</div>
          {past.map((b) => <Item key={b.id} b={b} actions={b.status === 'cancelled' ? <span className="pill bad">Cancelled</span> : <span className="pill">Done</span>} />)}
        </div>
      )}
    </div>
  );
}

/* ---------- Fleet ---------- */
function Fleet({ state, onEdit, onToggle }: { state: State; onEdit: (c: Car | 'new') => void; onToggle: (c: Car) => void }) {
  return (
    <>
      <div className="row between">
        <div className="small muted">{state.cars.length} cars · hidden cars don't show on your booking page</div>
        <button className="btn sm dark" onClick={() => onEdit('new')}>+ Add car</button>
      </div>
      <div className="cars mt12">
        {state.cars.map((c) => (
          <div key={c.id} className={`card carcard ${c.active ? '' : 'unavailable'}`}>
            <div className="art" style={{ aspectRatio: '16/7' }}><CarArt type={c.type} color={c.color} width="60%" />{c.model3dUrl && <span className="pill badge3d">360°</span>}</div>
            <div className="pad">
              <div className="row between" style={{ alignItems: 'flex-start' }}>
                <div className="grow"><div className="bold">{c.name}</div><div className="specs mt8"><span>{c.type}</span><span>{c.seats} seats</span><span>{c.transmission}</span></div></div>
                <div className="price" style={{ fontSize: 18 }}>{peso(c.ratePerDay)}</div>
              </div>
              <div className="row between mt16">
                <label className="check small"><input type="checkbox" checked={c.active} onChange={() => onToggle(c)} /> Listed</label>
                <button className="btn sm" onClick={() => onEdit(c)}>Edit</button>
              </div>
            </div>
          </div>
        ))}
      </div>
    </>
  );
}

/* ---------- Share & sync ---------- */
function Share({ cx, state, onReset }: { cx: Ctx; state: State; onReset: () => void }) {
  const [origin, setOrigin] = useState('');
  useEffect(() => setOrigin(window.location.origin), []);
  const today = manilaToday();
  const [from, setFrom] = useState(addDays(today, 1));
  const [to, setTo] = useState(addDays(today, 3));
  const [copied, setCopied] = useState('');
  const link = `${origin}${cx.base}`;
  const start = toIso(from, '09:00');
  const end = toIso(to, '09:00');
  const free = state.cars.filter((c) => c.active && !rangesOverlap(
    state.bookings.filter((b) => b.carId === c.id && isActive(b)).map((b) => ({ start: b.start, end: new Date(Date.parse(b.end) + state.tenant.bufferHours * 3600_000).toISOString() })),
    start, end));
  const reply = `Hi po! Available ${fmtDate(from)}–${fmtDate(to)}:\n${free.map((c) => `• ${c.name} — ${peso(c.ratePerDay)}/day`).join('\n') || '• Sorry, fully booked on those dates'}\n\nSee photos, 360° view and book here: ${link}?from=${from}&ft=09:00&to=${to}&tt=09:00`;
  const copy = async (k: string, text: string) => { await navigator.clipboard.writeText(text); setCopied(k); setTimeout(() => setCopied(''), 1500); };

  return (
    <div style={{ display: 'grid', gap: 16 }}>
      <div className="card pad">
        <div className="bold">Your booking link</div>
        <p className="small muted mt8">Put this in your Facebook page button, Instagram bio, TikTok bio and ad call-to-action.</p>
        <div className="row mt12"><input className="input grow" readOnly value={link} /><button className="btn dark" onClick={() => copy('link', link)}>{copied === 'link' ? 'Copied' : 'Copy'}</button></div>
      </div>
      <div className="card pad">
        <div className="bold">Messenger quick reply</div>
        <p className="small muted mt8">When someone asks “available ba?”, pick their dates and paste this. It lists only cars that are free right now.</p>
        <div className="grid2 mt12">
          <div className="field"><label>From</label><input className="input" type="date" min={today} value={from} onChange={(e) => { setFrom(e.target.value); if (e.target.value > to) setTo(e.target.value); }} /></div>
          <div className="field"><label>To</label><input className="input" type="date" min={from} value={to} onChange={(e) => setTo(e.target.value)} /></div>
        </div>
        <div className="code mt12">{reply}</div>
        <button className="btn primary mt12" onClick={() => copy('reply', reply)}>{copied === 'reply' ? 'Copied' : 'Copy reply'}</button>
      </div>
      <div className="card pad">
        <div className="bold">Calendar feeds</div>
        <p className="small muted mt8">Subscribe in Google Calendar or iPhone Calendar (Add calendar → From URL) to see each car's booked times. No customer details are included.</p>
        <div className="list mt8">
          {state.cars.map((c) => (
            <div className="item" key={c.id} style={{ padding: '10px 0' }}>
              <div className="grow small bold">{c.name}</div>
              <button className="btn sm" onClick={() => copy(c.id, `${origin}/api/t/${cx.slug}/cars/${c.id}/ical`)}>{copied === c.id ? 'Copied' : 'Copy iCal URL'}</button>
            </div>
          ))}
        </div>
      </div>
      {cx.isDemo && <div className="card pad">
        <div className="bold">Demo data</div>
        <p className="small muted mt8">Restore the sample fleet and bookings (dates move to start from today).</p>
        <button className="btn mt12" onClick={() => { if (window.confirm('Reset all demo data?')) onReset(); }}>Reset demo</button>
      </div>}
    </div>
  );
}

/* ---------- Sheets ---------- */
function Sheet({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) {
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [onClose]);
  return (
    <div className="sheet-bg" onClick={onClose}>
      <div className="sheet" onClick={(e) => e.stopPropagation()} role="dialog" aria-label={title}>
        <div className="row between"><h2 style={{ fontSize: 20 }}>{title}</h2><button className="btn sm ghost" onClick={onClose} aria-label="Close">✕</button></div>
        <div className="mt16">{children}</div>
      </div>
    </div>
  );
}

interface BlockForm { carId: string; from: string; ft: string; to: string; tt: string; customerName: string; customerPhone: string; source: BookingSource; status: 'confirmed' | 'pending'; notes: string; withDriver: boolean }

function BlockSheet({ cx, state, draft, onClose, onSaved }: { cx: Ctx; state: State; draft: Partial<BlockForm>; onClose: () => void; onSaved: (b: Booking) => void }) {
  const today = manilaToday();
  const [f, setF] = useState<BlockForm>({
    carId: state.cars.find((c) => c.active)?.id ?? '', from: today, ft: '09:00', to: addDays(today, 1), tt: '09:00',
    customerName: '', customerPhone: '', source: 'messenger', status: 'confirmed', notes: '', withDriver: false, ...draft,
  });
  const [err, setErr] = useState('');
  const [saving, setSaving] = useState(false);
  const set = (p: Partial<BlockForm>) => setF((x) => ({ ...x, ...p }));
  const car = state.cars.find((c) => c.id === f.carId);
  const preview = useMemo(() => {
    const s = toIso(f.from, f.ft), e = toIso(f.to, f.tt);
    if (!(Date.parse(e) > Date.parse(s))) return 'bad';
    const buf = state.tenant.bufferHours * 3600_000;
    const clash = state.bookings.find((b) => b.carId === f.carId && isActive(b) && Date.parse(s) < Date.parse(b.end) + buf && Date.parse(b.start) < Date.parse(e) + buf);
    return clash ?? null;
  }, [f, state]);

  return (
    <Sheet title="Log a booking" onClose={onClose}>
      <form onSubmit={async (e) => {
        e.preventDefault(); setErr(''); setSaving(true);
        const r = await api<Booking>(`${cx.P}/bookings`, 'POST', { ...f, start: toIso(f.from, f.ft), end: toIso(f.to, f.tt) });
        setSaving(false);
        if (r.ok) onSaved(r.data); else setErr(r.data.error || 'Could not save');
      }}>
        <div className="field"><label>Where did this booking come from?</label>
          <div className="srcchips">
            {(Object.keys(SRC) as BookingSource[]).filter((s) => s !== 'google').map((s) => (
              <button type="button" key={s} className={`srcchip ${f.source === s ? 'on' : ''}`} onClick={() => set({ source: s })}>
                <span className="dot" style={{ background: SRC[s].color }} />{SRC[s].label}
              </button>
            ))}
          </div>
        </div>
        <div className="field mt16"><label>Car</label>
          <select className="input" value={f.carId} onChange={(e) => set({ carId: e.target.value })}>
            {state.cars.map((c) => <option key={c.id} value={c.id}>{c.name}{c.active ? '' : ' (hidden)'}</option>)}
          </select>
        </div>
        <div className="grid2 mt12">
          <div className="field"><label>Pickup</label><input className="input" type="date" value={f.from} onChange={(e) => set({ from: e.target.value, to: e.target.value > f.to ? e.target.value : f.to })} /></div>
          <div className="field"><label>Time</label><select className="input" value={f.ft} onChange={(e) => set({ ft: e.target.value })}>{TIMES.map((t) => <option key={t} value={t}>{fmtTime(t)}</option>)}</select></div>
          <div className="field"><label>Return</label><input className="input" type="date" min={f.from} value={f.to} onChange={(e) => set({ to: e.target.value })} /></div>
          <div className="field"><label>Time</label><select className="input" value={f.tt} onChange={(e) => set({ tt: e.target.value })}>{TIMES.map((t) => <option key={t} value={t}>{fmtTime(t)}</option>)}</select></div>
        </div>
        {preview === 'bad' && <div className="alert bad mt12">Return must be after pickup.</div>}
        {preview && preview !== 'bad' && (
          <div className="alert bad mt12">Clashes with <b>{preview.customerName}</b> ({SRC[preview.source].label}, {preview.status}) · {fmtRange(preview.start, preview.end)}, plus {state.tenant.bufferHours}h turnaround.</div>
        )}
        {f.source !== 'maintenance' && (
          <div className="grid2 mt12">
            <div className="field"><label>Customer name</label><input className="input" value={f.customerName} onChange={(e) => set({ customerName: e.target.value })} placeholder="From the chat" /></div>
            <div className="field"><label>Mobile</label><input className="input" value={f.customerPhone} onChange={(e) => set({ customerPhone: e.target.value })} inputMode="tel" /></div>
          </div>
        )}
        <div className="field mt12"><label>Notes</label><input className="input" value={f.notes} onChange={(e) => set({ notes: e.target.value })} placeholder={f.source === 'maintenance' ? 'e.g. PMS at casa' : 'Deposit paid, pickup spot…'} /></div>
        {car?.driverRatePerDay && f.source !== 'maintenance' && <label className="check mt12"><input type="checkbox" checked={f.withDriver} onChange={(e) => set({ withDriver: e.target.checked })} /> With driver</label>}
        {f.source !== 'maintenance' && <label className="check mt12"><input type="checkbox" checked={f.status === 'pending'} onChange={(e) => set({ status: e.target.checked ? 'pending' : 'confirmed' })} /> Hold only (deposit not yet paid)</label>}
        {err && <div className="alert bad mt12">{err}</div>}
        <button className="btn primary block mt16" disabled={saving || preview === 'bad'}>{saving ? 'Saving…' : f.source === 'maintenance' ? 'Block these dates' : 'Save booking'}</button>
        <p className="tiny muted mt8">The server re-checks the calendar on save, so a booking made on the page a second ago still can't overlap.</p>
      </form>
    </Sheet>
  );
}

function BookingSheet({ cx, state, booking: b, onClose, onStatus }: { cx: Ctx; state: State; booking: Booking; onClose: () => void; onStatus: (b: Booking, s: Booking['status']) => void }) {
  const car = state.cars.find((c) => c.id === b.carId);
  const digits = b.customerPhone.replace(/[^\d+]/g, '');
  return (
    <Sheet title={`${b.customerName}`} onClose={onClose}>
      <div className="row wraps">
        <span className="pill"><span className="dot" style={{ background: SRC[b.source].color }} />{SRC[b.source].label}</span>
        <span className={`pill ${b.status === 'confirmed' ? 'good' : b.status === 'pending' ? 'warn' : 'bad'}`}>{b.status === 'pending' ? 'Waiting for you' : b.status}</span>
        <span className="pill">{b.id}</span>
      </div>
      <div className="totalbox mt16">
        <div className="line"><span>Car</span><b>{car?.name}</b></div>
        <div className="line"><span>Pickup</span><b>{fmtDate(dateOf(b.start), true)}, {fmtTime(timeOf(b.start))}</b></div>
        <div className="line"><span>Return</span><b>{fmtDate(dateOf(b.end), true)}, {fmtTime(timeOf(b.end))}</b></div>
        {b.customerPhone && <div className="line"><span>Mobile</span><b>{b.customerPhone}</b></div>}
        {b.withDriver && <div className="line"><span>Driver</span><b>Yes</b></div>}
        {b.total > 0 && <div className="line sum"><span>Total</span><span>{peso(b.total)}</span></div>}
      </div>
      {b.notes && <p className="small mt12">{b.notes}</p>}
      <BookingRenter P={cx.P} base={cx.base} tenant={state.tenant} renters={state.renters} booking={b} />
      <div className="row wraps mt16">
        {b.status === 'pending' && <button className="btn dark" onClick={() => onStatus(b, 'confirmed')}>Confirm</button>}
        {b.status !== 'cancelled' && <button className="btn" onClick={() => onStatus(b, 'cancelled')}>{b.status === 'pending' ? 'Decline' : 'Cancel & free dates'}</button>}
        {b.status === 'cancelled' && <button className="btn" onClick={() => onStatus(b, 'confirmed')}>Restore</button>}
        {digits && <a className="btn" href={`tel:${digits}`}>Call</a>}
        {digits && <a className="btn" href={`sms:${digits}`}>Text</a>}
      </div>
    </Sheet>
  );
}

function CarSheet({ cx, car, onClose, onSaved }: { cx: Ctx; car: Car | null; onClose: () => void; onSaved: () => void }) {
  const [f, setF] = useState({
    name: car?.name ?? '', year: car?.year ?? new Date().getFullYear(), type: car?.type ?? 'Sedan', transmission: car?.transmission ?? 'Automatic',
    fuel: car?.fuel ?? 'Gasoline', seats: car?.seats ?? 5, color: car?.color ?? '#9aa3ad', colorName: car?.colorName ?? '',
    ratePerDay: car?.ratePerDay ?? 2000, driverRatePerDay: car?.driverRatePerDay ?? '', features: car?.features.join(', ') ?? '',
    model3dUrl: car?.model3dUrl ?? '/models/car-concept.glb',
  });
  const [err, setErr] = useState('');
  const set = (p: Partial<typeof f>) => setF((x) => ({ ...x, ...p }));
  return (
    <Sheet title={car ? `Edit ${car.name}` : 'Add a car'} onClose={onClose}>
      <form onSubmit={async (e) => {
        e.preventDefault();
        const r = car ? await api(`${cx.P}/cars/${car.id}`, 'PATCH', f) : await api(`${cx.P}/cars`, 'POST', f);
        if (r.ok) onSaved(); else setErr(r.data.error || 'Could not save');
      }}>
        <div style={{ background: 'var(--bg)', borderRadius: 12, display: 'grid', placeItems: 'center', padding: 8 }}><CarArt type={f.type as Car['type']} color={f.color} width="55%" /></div>
        <div className="field mt16"><label>Name (make, model, variant)</label><input className="input" required value={f.name} onChange={(e) => set({ name: e.target.value })} placeholder="Toyota Vios 1.3 XLE" /></div>
        <div className="grid3 mt12">
          <div className="field"><label>Type</label><select className="input" value={f.type} onChange={(e) => set({ type: e.target.value as Car['type'] })}>{['Sedan', 'Hatchback', 'SUV', 'MPV', 'Pickup', 'Van'].map((t) => <option key={t}>{t}</option>)}</select></div>
          <div className="field"><label>Year</label><input className="input" type="number" value={f.year} onChange={(e) => set({ year: Number(e.target.value) })} /></div>
          <div className="field"><label>Seats</label><input className="input" type="number" min={1} max={30} value={f.seats} onChange={(e) => set({ seats: Number(e.target.value) })} /></div>
          <div className="field"><label>Transmission</label><select className="input" value={f.transmission} onChange={(e) => set({ transmission: e.target.value as Car['transmission'] })}><option>Automatic</option><option>Manual</option></select></div>
          <div className="field"><label>Fuel</label><select className="input" value={f.fuel} onChange={(e) => set({ fuel: e.target.value as Car['fuel'] })}>{['Gasoline', 'Diesel', 'Hybrid', 'Electric'].map((t) => <option key={t}>{t}</option>)}</select></div>
          <div className="field"><label>Colour</label><div className="row" style={{ gap: 6 }}><input type="color" value={f.color} onChange={(e) => set({ color: e.target.value })} style={{ width: 44, height: 44, border: 0, background: 'none', padding: 0 }} /><input className="input" value={f.colorName} onChange={(e) => set({ colorName: e.target.value })} placeholder="Name" /></div></div>
        </div>
        <div className="grid2 mt12">
          <div className="field"><label>Self-drive rate / day (₱)</label><input className="input" type="number" min={1} value={f.ratePerDay} onChange={(e) => set({ ratePerDay: Number(e.target.value) })} /></div>
          <div className="field"><label>With driver, extra / day (₱)</label><input className="input" type="number" min={0} value={f.driverRatePerDay} onChange={(e) => set({ driverRatePerDay: e.target.value === '' ? '' : Number(e.target.value) })} placeholder="Leave blank if none" /></div>
        </div>
        <div className="field mt12"><label>Features (comma separated)</label><input className="input" value={f.features} onChange={(e) => set({ features: e.target.value })} placeholder="Dashcam, Apple CarPlay, RFID" /></div>
        <div className="field mt12"><label>3D model URL (.glb) for 360° view</label><input className="input" value={f.model3dUrl} onChange={(e) => set({ model3dUrl: e.target.value })} placeholder="https://…/my-car.glb" /><span className="tiny muted">Leave the sample, paste your own .glb link, or clear it to show the illustration only.</span></div>
        {err && <div className="alert bad mt12">{err}</div>}
        <button className="btn primary block mt16">{car ? 'Save changes' : 'Add to fleet'}</button>
      </form>
    </Sheet>
  );
}

/* ---------- Business settings (this tenant only) ---------- */
const BRAND_SWATCHES = ['#ff5a1f', '#e0322b', '#0f8b8d', '#2f6bff', '#1f8a4c', '#7c3aed', '#d4a017', '#101418'];

function Business({ cx, state, onSaved }: { cx: Ctx; state: State; onSaved: (msg: string) => void }) {
  const t = state.tenant;
  const [f, setF] = useState({
    name: t.name, tagline: t.tagline, city: t.city, phone: t.phone, messengerUsername: t.messengerUsername,
    brandColor: t.brandColor, bufferHours: t.bufferHours, depositPct: t.depositPct, newPin: '',
  });
  const [err, setErr] = useState('');
  const [saving, setSaving] = useState(false);
  const [origin, setOrigin] = useState('');
  useEffect(() => setOrigin(window.location.origin), []);
  const set = (p: Partial<typeof f>) => setF((x) => ({ ...x, ...p }));

  return (
    <form
      className="card pad"
      style={{ maxWidth: 680 }}
      onSubmit={async (e) => {
        e.preventDefault(); setErr(''); setSaving(true);
        const r = await api(`${cx.P}/settings`, 'PATCH', f);
        setSaving(false);
        if (r.ok) { set({ newPin: '' }); onSaved('Business details saved. Your portal is updated.'); } else setErr(r.data.error || 'Could not save');
      }}
    >
      <div className="bold">Your portal</div>
      <p className="small muted mt8">Only your cars and bookings appear at this address. Share it in your page button, bio and ads.</p>
      <div className="code mt12">{origin}{cx.base || '/'}</div>

      <div className="grid2 mt16">
        <div className="field"><label>Business name</label><input className="input" required value={f.name} onChange={(e) => set({ name: e.target.value })} /></div>
        <div className="field"><label>City</label><input className="input" value={f.city} onChange={(e) => set({ city: e.target.value })} placeholder="e.g. Cebu City" /></div>
      </div>
      <div className="field mt12"><label>Tagline</label><input className="input" value={f.tagline} onChange={(e) => set({ tagline: e.target.value })} placeholder="Airport pickups and self-drive rentals" /></div>
      <div className="grid2 mt12">
        <div className="field"><label>Messenger username</label><input className="input" value={f.messengerUsername} onChange={(e) => set({ messengerUsername: e.target.value })} placeholder="yourpage (from m.me/yourpage)" /></div>
        <div className="field"><label>Mobile</label><input className="input" value={f.phone} onChange={(e) => set({ phone: e.target.value })} inputMode="tel" /></div>
      </div>

      <div className="field mt16"><label>Brand colour</label>
        <div className="row wraps" style={{ gap: 8 }}>
          {BRAND_SWATCHES.map((c) => (
            <button type="button" key={c} aria-label={`Use ${c}`} className={`swatch ${f.brandColor.toLowerCase() === c ? 'on' : ''}`} style={{ background: c }} onClick={() => set({ brandColor: c })} />
          ))}
          <input type="color" value={f.brandColor} onChange={(e) => set({ brandColor: e.target.value })} style={{ width: 40, height: 34, border: 0, background: 'none', padding: 0 }} aria-label="Custom colour" />
          <span className="pill" style={{ background: f.brandColor, color: '#fff' }}>Preview</span>
        </div>
      </div>

      <div className="grid2 mt16">
        <div className="field"><label>Turnaround between rentals (hours)</label><input className="input" type="number" min={0} max={24} value={f.bufferHours} onChange={(e) => set({ bufferHours: Number(e.target.value) })} /></div>
        <div className="field"><label>Deposit to confirm (%)</label><input className="input" type="number" min={0} max={100} value={f.depositPct} onChange={(e) => set({ depositPct: Number(e.target.value) })} /></div>
      </div>

      {!cx.isDemo && (
        <div className="field mt16"><label>New admin PIN (optional)</label><input className="input" inputMode="numeric" value={f.newPin} onChange={(e) => set({ newPin: e.target.value.replace(/\D/g, '').slice(0, 8) })} placeholder="4 to 8 digits; logs out other devices" /></div>
      )}
      {err && <div className="alert bad mt12">{err}</div>}
      <button className="btn primary mt16" disabled={saving}>{saving ? 'Saving…' : 'Save business details'}</button>
    </form>
  );
}

/* ---------- Google Calendar (two-way sync) ---------- */
function ago(iso?: string | null): string {
  if (!iso) return 'not yet';
  const m = Math.round((Date.now() - Date.parse(iso)) / 60000);
  if (m < 1) return 'just now';
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  return h < 24 ? `${h} h ago` : `${Math.round(h / 24)} d ago`;
}

function GoogleCard({ cx, state, onToast, onChanged }: { cx: Ctx; state: State; onToast: (m: string) => void; onChanged: () => void }) {
  const g = state.google;
  const [busy, setBusy] = useState('');
  const example = state.cars[0]?.name ?? 'Toyota Vios';

  if (!g.configured) {
    return (
      <div className="card pad">
        <div className="row"><GoogleMark /><div className="bold">Google Calendar sync</div><span className="pill">Coming soon</span></div>
        <p className="small muted mt8">Two-way sync with Google Calendar is built but not switched on for this server yet. Until then, use the calendar feeds below to view bookings in Google Calendar.</p>
      </div>
    );
  }

  if (!g.connected) {
    return (
      <div className="card pad">
        <div className="row"><GoogleMark /><div className="bold">Google Calendar sync</div></div>
        <ul className="small mt12" style={{ paddingLeft: 18, lineHeight: 1.7, margin: '12px 0 0' }}>
          <li>Every booking appears in Google Calendar seconds after it's made, changed or cancelled.</li>
          <li>Add an event there titled with a car name (e.g. “{example} – Juan”) and that car is blocked here too.</li>
          <li>Garahe makes its own calendar in your Google account and only touches that one. Your personal events stay private.</li>
        </ul>
        <a className="btn primary mt16" href={`/api/t/${cx.slug}/owner/google/connect`}>Connect Google Calendar</a>
      </div>
    );
  }

  const run = async (kind: 'sync' | 'disconnect') => {
    if (kind === 'disconnect' && !window.confirm('Stop syncing with Google Calendar? Your Garahe calendar stays in Google, but it will no longer update.')) return;
    setBusy(kind);
    const r = await api<{ pushed?: number; changes?: number }>(`${cx.P}/google/${kind}`, 'POST');
    setBusy('');
    if (!r.ok) onToast(r.data.error || 'Google sync failed');
    else onToast(kind === 'sync' ? `Synced: ${r.data.pushed ?? 0} sent to Google, ${r.data.changes ?? 0} change(s) read back.` : 'Google Calendar disconnected.');
    onChanged();
  };

  return (
    <div className="card pad">
      <div className="row between wraps">
        <div className="row"><GoogleMark /><div><div className="bold">Google Calendar sync</div><div className="tiny muted">{g.email} · “{g.calendarName}”</div></div></div>
        <div className="row wraps">
          <span className={`pill ${g.liveUpdates ? 'good' : 'warn'}`}>{g.liveUpdates ? 'Live updates on' : 'Checks daily'}</span>
          {g.pendingPush ? <span className="pill warn">{g.pendingPush} waiting to send</span> : null}
        </div>
      </div>
      <div className="totalbox mt12">
        <div className="line"><span>Last sent to Google</span><b>{ago(g.lastPushAt)}</b></div>
        <div className="line"><span>Last read from Google</span><b>{ago(g.lastPullAt)}</b></div>
      </div>
      {g.lastError && <div className="alert bad mt12">{g.lastError}</div>}
      <p className="small muted mt12">To block a car from Google Calendar, add an event in “{g.calendarName}” whose title starts with the car name, for example “{example} – Juan”. Change or cancel Garahe's own bookings here, not in Google.</p>
      {state.syncIssues.length > 0 && (
        <div className="mt12">
          <div className="bold small">Needs your attention ({state.syncIssues.length})</div>
          <div className="list mt8">
            {[...state.syncIssues].reverse().map((i) => (
              <div key={i.eventId} className="item" style={{ padding: '10px 0', alignItems: 'flex-start' }}>
                <span className="dot" style={{ background: 'var(--warn)', marginTop: 6 }} />
                <div className="grow"><div className="small bold">{i.summary}{i.start ? ` · ${fmtDate(dateOf(i.start))}` : ''}</div><div className="tiny muted">{i.message}</div></div>
              </div>
            ))}
          </div>
        </div>
      )}
      <div className="row wraps mt16">
        <button className="btn dark" disabled={!!busy} onClick={() => run('sync')}>{busy === 'sync' ? 'Syncing…' : 'Sync now'}</button>
        <a className="btn" href={`/api/t/${cx.slug}/owner/google/connect`}>Reconnect</a>
        <button className="btn ghost" disabled={!!busy} onClick={() => run('disconnect')}>Disconnect</button>
      </div>
    </div>
  );
}

function GoogleMark() {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" aria-hidden style={{ flex: 'none' }}>
      <rect x="3" y="4" width="18" height="17" rx="3" fill="#fff" stroke="#4285f4" strokeWidth="2" />
      <rect x="3" y="4" width="18" height="5" rx="2" fill="#4285f4" />
      <text x="12" y="18.5" textAnchor="middle" fontSize="8" fontWeight="700" fill="#34a853">31</text>
    </svg>
  );
}
