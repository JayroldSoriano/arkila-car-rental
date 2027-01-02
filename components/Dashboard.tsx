'use client';

import Link from 'next/link';
import { useCallback, useEffect, useMemo, useState, type CSSProperties } from 'react';
import type { Booking, BookingSource, Car, GoogleStatus, PublicRenter, PublicTenant, SyncIssue } from '@/lib/types';
import { isActive, rangesOverlap } from '@/lib/availability';
import { DAY, addDays, dateOf, dayStartMs, fmtDate, fmtRange, fmtTime, manilaToday, peso, timeOf, toIso, weekdayShort } from '@/lib/time';
import { backdropsFor, css, picturesFor, stageFleet, type Backdrop, type StagedCar } from '@/lib/showroom';
import { TIMES } from '@/components/useDates';
import Portal, { onColor } from '@/components/Portal';
import { Deck, Picker } from '@/components/Deck';
import { CarSwatch, modelWord, plural, specLine } from '@/components/carBits';
import { BookingRenter, RequirementsTab } from '@/components/OwnerRequirements';
import s from './showroom.module.css';
import d from './dashboard.module.css';

interface State { tenant: PublicTenant; cars: Car[]; bookings: Booking[]; google: GoogleStatus; syncIssues: SyncIssue[]; renters: PublicRenter[] }
type Tab = 'calendar' | 'requests' | 'fleet' | 'requirements' | 'share' | 'business';
interface Ctx { slug: string; base: string; isDemo: boolean; P: string }
/** The fleet as the showroom stages it: listed cars in showroom order, then hidden ones. */
interface Staged { listed: StagedCar[]; hidden: StagedCar[]; get: (id: string) => StagedCar | undefined }

export const SRC: Record<BookingSource, { label: string; color: string }> = {
  web: { label: 'Booking page', color: 'var(--src-web)' },
  messenger: { label: 'Messenger', color: 'var(--src-messenger)' },
  'walk-in': { label: 'Walk-in', color: 'var(--src-walkin)' },
  phone: { label: 'Phone / SMS', color: 'var(--src-phone)' },
  maintenance: { label: 'Maintenance', color: 'var(--src-maint)' },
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

function stage(cars: Car[]): Staged {
  const listed = stageFleet(cars);
  const hidden = stageFleet(cars.filter((c) => !c.active).map((c) => ({ ...c, active: true })));
  const byId = new Map([...listed, ...hidden].map((c) => [c.id, c]));
  return { listed, hidden, get: (id) => byId.get(id) };
}

/** What a car is doing right now, and what comes next for it. */
function carNow(bookings: Booking[], carId: string) {
  const now = Date.now();
  const mine = bookings.filter((b) => b.carId === carId && isActive(b) && Date.parse(b.end) > now).sort((a, b) => Date.parse(a.start) - Date.parse(b.start));
  const current = mine.find((b) => Date.parse(b.start) <= now);
  return { current, mine };
}

const shortDay = (iso: string) => {
  const day = dateOf(iso);
  const today = manilaToday();
  return day === today ? fmtTime(timeOf(iso)) : day < addDays(today, 6) ? weekdayShort(day) : fmtDate(day);
};

const TABS: [Tab, string][] = [
  ['calendar', 'Calendar'],
  ['requests', 'Bookings'],
  ['fleet', 'Fleet'],
  ['requirements', 'Requirements'],
  ['share', 'Share and sync'],
  ['business', 'Business'],
];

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
  const [front, setFront] = useState('');
  // Polling brings a new list every time; the deck only restarts when a car really changed.
  const carsKey = JSON.stringify(state?.cars ?? []);
  const fleet = useMemo(() => stage(JSON.parse(carsKey) as Car[]), [carsKey]);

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

  if (auth === 'loading') return <div className={s.root}><p className={d.wait}>Loading…</p></div>;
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

  const index = Math.max(0, fleet.listed.findIndex((c) => c.id === front));
  const car = fleet.listed[index] as StagedCar | undefined;
  const raw = (id: string) => state.cars.find((c) => c.id === id) ?? null;
  const onDeck = tab === 'calendar' && !!car;
  // While the deck is up it moves the backdrop itself, so the style only sets where it starts.
  const wall = (onDeck ? fleet.listed[0] : car)?.backdrop.wall;
  const shareAlert = state.syncIssues.length > 0 || !!state.google.lastError;
  const pick = (id: string) => {
    setFront(id);
    window.scrollTo({ top: 0, behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  };

  return (
    <Portal color={state.tenant.brandColor}>
      <div className={`${s.root} ${d.page}`}>
        <section
          className={`${s.stage} ${d.stage}`}
          data-tone={car?.backdrop.light ? 'light' : 'dark'}
          data-compact={!onDeck}
          style={wall ? ({ '--wall': css(wall) } as CSSProperties) : undefined}
        >
          <header className={s.top}>
            <Link href={`${base}/admin`} className={s.brand}>{state.tenant.name}</Link>
            <nav className={s.topLinks}>
              <Link href={base || '/'} target="_blank">View portal</Link>
              <button type="button" onClick={async () => { await api(`${P}/logout`, 'POST'); setAuth('out'); }}>Log out</button>
            </nav>
          </header>

          <div className={s.intro}>
            <h1>Owner dashboard</h1>
            <div className={`${s.chips} ${d.tabs}`} role="group" aria-label="Sections">
              {TABS.map(([k, label]) => (
                <button key={k} type="button" aria-pressed={tab === k} onClick={() => setTab(k)}>
                  {label}
                  {k === 'requests' && pending.length > 0 && <span className={d.n}>{pending.length}</span>}
                  {k === 'share' && shareAlert && <span className={d.n} aria-label="needs attention">!</span>}
                </button>
              ))}
            </div>
          </div>

          {onDeck && car && (
            <>
              <div className={d.deckBox}>
                <Deck
                  cars={fleet.listed}
                  index={index}
                  onIndex={(i) => setFront(fleet.listed[i].id)}
                  href={(c) => `${base}/fleet/${c.id}`}
                  onOpen={(c) => setEditCar(raw(c.id))}
                  openLabel="Edit this car"
                  can3d={false}
                >
                  <p className={s.count} aria-hidden>{index + 1} of {fleet.listed.length}</p>
                </Deck>
              </div>
              <div className={s.counter}>
                <Picker
                  cars={fleet.listed}
                  index={index}
                  onIndex={(i) => setFront(fleet.listed[i].id)}
                  note={(c) => {
                    const { current } = carNow(state.bookings, c.id);
                    return current ? { text: `Back ${shortDay(current.end)}`, out: true } : { text: 'Free now', out: false };
                  }}
                />
                <FrontCar
                  car={car}
                  bookings={state.bookings}
                  onBooking={setOpenBooking}
                  onLog={() => setBlockDraft({ carId: car.id })}
                  onEdit={() => setEditCar(raw(car.id))}
                />
              </div>
            </>
          )}
        </section>

        <div className="dash">
          <main className={d.main}>
            {tab === 'calendar' && (
              <>
                <Figures state={state} />
                <Timeline state={state} fleet={fleet} front={car?.id} onCar={pick} onCell={(carId, date) => setBlockDraft({ carId, from: date, to: addDays(date, 1) })} onBooking={setOpenBooking} />
              </>
            )}
            {tab === 'requests' && <Bookings state={state} fleet={fleet} onOpen={setOpenBooking} onStatus={setStatus} />}
            {tab === 'fleet' && <Fleet state={state} base={base} fleet={fleet} onEdit={setEditCar} onToggle={async (c) => { await api(`${P}/cars/${c.id}`, 'PATCH', { active: !c.active }); load(); }} />}
            {tab === 'requirements' && <RequirementsTab P={P} api={api} tenant={state.tenant} renters={state.renters} onSaved={(m) => { setToast(m); load(); }} />}
            {tab === 'share' && (
              <div className={d.narrow}>
                <GoogleCard cx={cx} state={state} onToast={setToast} onChanged={load} />
                <Share cx={cx} state={state} onReset={async () => { await api(`${P}/reset`, 'POST'); setToast('Demo data reset'); load(); }} />
              </div>
            )}
            {tab === 'business' && <Business cx={cx} state={state} onSaved={(m) => { setToast(m); load(); }} />}
          </main>

          {/* On the calendar the button sits beside the car in front. */}
          {tab === 'requests' && <button className="btn primary fab" onClick={() => setBlockDraft({})}>Log booking</button>}

          {blockDraft && (
            <BlockSheet
              cx={cx}
              state={state}
              fleet={fleet}
              draft={blockDraft}
              onClose={() => setBlockDraft(null)}
              onSaved={(b) => { setBlockDraft(null); setToast(`Saved ${b.id} · ${SRC[b.source].label}. Booking page updated.`); load(); }}
            />
          )}
          {openBooking && <BookingSheet cx={cx} state={state} fleet={fleet} booking={openBooking} onClose={() => setOpenBooking(null)} onStatus={setStatus} />}
          {editCar && <CarSheet cx={cx} car={editCar === 'new' ? null : editCar} onClose={() => setEditCar(null)} onSaved={() => { setEditCar(null); setToast('Fleet updated'); load(); }} />}
          {toast && <div className="toast" role="status">{toast}</div>}
        </div>
      </div>
    </Portal>
  );
}

/* ---------- Login: the same showroom, closed for the night ---------- */
function Login({ cx, tenantName, brandColor, onIn }: { cx: Ctx; tenantName: string; brandColor: string; onIn: () => void }) {
  const [pin, setPin] = useState('');
  const [err, setErr] = useState('');
  return (
    <Portal color={brandColor}>
      <div className={s.root}>
        <section className={s.stage} data-tone="dark">
          <header className={s.top}>
            <a href={cx.base || '/'} className={s.brand}>{tenantName}</a>
            <nav className={s.topLinks}><a href={cx.base || '/'}>View portal</a></nav>
          </header>
          <div className={d.door}>
            <h1>{tenantName}</h1>
            <form className={d.key} onSubmit={async (e) => { e.preventDefault(); const r = await api(`${cx.P}/login`, 'POST', { pin }); if (r.ok) onIn(); else setErr(r.data.error || 'Wrong PIN'); }}>
              <p>Owner login.{cx.isDemo ? <> Demo PIN <b>1234</b>.</> : ' Enter the PIN you chose when you created this portal.'}</p>
              <label htmlFor="pin">PIN</label>
              <input id="pin" inputMode="numeric" autoFocus value={pin} onChange={(e) => setPin(e.target.value)} />
              {err && <p role="alert">{err}</p>}
              <button className={s.cta}>Log in</button>
            </form>
          </div>
        </section>
      </div>
    </Portal>
  );
}

/* ---------- the car in front: where it is, what's next, what to do ---------- */
function FrontCar({ car, bookings, onBooking, onLog, onEdit }: { car: StagedCar; bookings: Booking[]; onBooking: (b: Booking) => void; onLog: () => void; onEdit: () => void }) {
  const { current, mine } = carNow(bookings, car.id);
  const when = current ? `${fmtDate(dateOf(current.end), true)}, ${fmtTime(timeOf(current.end))}` : '';
  return (
    <div className={s.detail}>
      <div className={s.who} key={car.id}>
        <h2>{car.name}</h2>
        <p>{peso(car.ratePerDay)} a day, {specLine(car)}</p>
        <p className={d.now} data-out={!!current}>
          {!current ? 'Free now' : current.source === 'maintenance' ? `In maintenance until ${when}` : `Out until ${when}`}
        </p>
      </div>
      {mine.length ? (
        <ul className={d.next} aria-label={`Bookings for ${car.name}`}>
          {mine.slice(0, 3).map((b) => (
            <li key={b.id}>
              <button type="button" onClick={() => onBooking(b)}>
                <b>{b.customerName}</b>
                <span>{b.status === 'pending' ? <i>To confirm</i> : b === current ? 'Out now' : ''}</span>
                <span>{fmtDate(dateOf(b.start))} to {fmtDate(dateOf(b.end))}</span>
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className={`${d.next} ${d.none}`}>No bookings ahead for this car.</p>
      )}
      <div className={d.acts}>
        <button type="button" className={s.cta} onClick={onLog}>Log booking</button>
        <button type="button" className={d.edit} onClick={onEdit}>Edit car</button>
      </div>
    </div>
  );
}

/* ---------- Figures ---------- */
function Figures({ state }: { state: State }) {
  const now = Date.now();
  const active = state.bookings.filter(isActive);
  const outNow = new Set(active.filter((b) => Date.parse(b.start) <= now && Date.parse(b.end) > now && b.source !== 'maintenance').map((b) => b.carId)).size;
  const pending = active.filter((b) => b.status === 'pending').length;
  const week = active.filter((b) => Date.parse(b.start) > now && Date.parse(b.start) < now + 7 * DAY).length;
  const revenue = active.filter((b) => b.status === 'confirmed' && Date.parse(b.end) > now && Date.parse(b.start) < now + 30 * DAY).reduce((sum, b) => sum + b.total, 0);
  const cars = state.cars.filter((c) => c.active).length;
  return (
    <dl className={d.figures}>
      <div><dt>On the road now</dt><dd>{outNow} <small>of {cars}</small></dd></div>
      <div><dt>Requests to confirm</dt><dd data-hot={pending > 0}>{pending}</dd></div>
      <div><dt>Pickups in the next 7 days</dt><dd>{week}</dd></div>
      <div><dt>Confirmed, next 30 days</dt><dd>{peso(revenue)}</dd></div>
    </dl>
  );
}

/* ---------- Timeline: cars × days ---------- */
function Timeline({ state, fleet, front, onCar, onCell, onBooking }: { state: State; fleet: Staged; front?: string; onCar: (carId: string) => void; onCell: (carId: string, date: string) => void; onBooking: (b: Booking) => void }) {
  const today = manilaToday();
  const [startDate, setStartDate] = useState(today);
  const N = 14;
  const days = Array.from({ length: N }, (_, i) => addDays(startDate, i));
  const winS = dayStartMs(startDate);
  const winE = winS + N * DAY;
  const cols = `var(--names) repeat(${N}, minmax(54px, 1fr))`;

  return (
    <section>
      <div className={d.head}>
        <div>
          <h2>Fleet calendar</h2>
          <p>Tap an empty day to log a Messenger, walk-in or phone booking. Every channel shares this calendar.</p>
        </div>
        <div className="row">
          <button className="btn sm" onClick={() => setStartDate(addDays(startDate, -7))} disabled={startDate <= today} aria-label="A week earlier">‹</button>
          <button className="btn sm" onClick={() => setStartDate(today)}>Today</button>
          <button className="btn sm" onClick={() => setStartDate(addDays(startDate, 7))} aria-label="A week later">›</button>
        </div>
      </div>
      <div className="card">
        <div className="timeline">
          <div className="tl" style={{ gridTemplateColumns: cols }}>
            <div className="hd" style={{ position: 'sticky', left: 0, zIndex: 3 }} />
            {days.map((day) => (
              <div key={day} className={`hd ${day === today ? 'today' : ''}`}>{weekdayShort(day)}<b>{Number(day.slice(8))}</b></div>
            ))}
            {fleet.listed.map((car) => {
              const bs = state.bookings.filter((b) => b.carId === car.id && isActive(b) && Date.parse(b.end) > winS && Date.parse(b.start) < winE);
              return (
                <Row key={car.id} car={car} on={car.id === front} days={days} today={today} bookings={bs} winS={winS} winE={winE} onCar={onCar} onCell={onCell} onBooking={onBooking} />
              );
            })}
          </div>
        </div>
      </div>
      <div className="legend mt16">
        {Object.entries(SRC).map(([k, v]) => <span key={k}><i className="sw" style={{ background: v.color }} />{v.label}</span>)}
        <span><i className="sw" style={{ background: 'repeating-linear-gradient(135deg,#8a8f97 0 3px,#d5d7da 3px 6px)' }} />Striped: waiting for you to confirm</span>
      </div>
    </section>
  );
}

function Row({ car, on, days, today, bookings, winS, winE, onCar, onCell, onBooking }: {
  car: StagedCar; on: boolean; days: string[]; today: string; bookings: Booking[]; winS: number; winE: number;
  onCar: (carId: string) => void; onCell: (carId: string, date: string) => void; onBooking: (b: Booking) => void;
}) {
  const span = winE - winS;
  return (
    <>
      <button type="button" className={`carname ${d.name}`} aria-pressed={on} onClick={() => onCar(car.id)} title={car.name}>
        <CarSwatch pics={car.pics} backdrop={car.backdrop} />
        <span className="grow">
          <span className={`nm ${d.long}`}>{car.name}</span>
          <span className={`nm ${d.short}`}>{modelWord(car.name)}</span>
          <span className={`tiny muted ${d.long}`}>{peso(car.ratePerDay)} a day</span>
        </span>
      </button>
      <div style={{ gridColumn: `2 / span ${days.length}`, position: 'relative', display: 'grid', gridTemplateColumns: `repeat(${days.length}, 1fr)` }}>
        {days.map((day) => (
          <button key={day} className={`cell ${day === today ? 'today' : ''}`} onClick={() => onCell(car.id, day)} aria-label={`Log booking for ${car.name} on ${day}`}>
            <span className="add">+</span>
          </button>
        ))}
        {bookings.map((b) => {
          const from = Math.max(Date.parse(b.start), winS);
          const to = Math.min(Date.parse(b.end), winE);
          const left = ((from - winS) / span) * 100;
          const width = Math.max(((to - from) / span) * 100, 2.5);
          return (
            <button
              key={b.id}
              className={`bar ${b.status === 'pending' ? 'pending' : ''}`}
              style={{ left: `${left}%`, width: `${width}%`, backgroundColor: SRC[b.source].color, color: b.source === 'web' ? 'var(--on-accent)' : undefined }}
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
function Bookings({ state, fleet, onOpen, onStatus }: { state: State; fleet: Staged; onOpen: (b: Booking) => void; onStatus: (b: Booking, s: Booking['status']) => void }) {
  const now = Date.now();
  const pending = state.bookings.filter((b) => b.status === 'pending');
  const upcoming = state.bookings.filter((b) => b.status === 'confirmed' && Date.parse(b.end) > now);
  const past = state.bookings.filter((b) => b.status === 'cancelled' || (b.status === 'confirmed' && Date.parse(b.end) <= now)).slice(-10).reverse();
  const item = (b: Booking, actions?: React.ReactNode) => {
    const car = fleet.get(b.carId);
    return (
      <div className={`item ${d.item}`} key={b.id}>
        {car && <CarSwatch pics={car.pics} backdrop={car.backdrop} className={d.rowCar} />}
        <button type="button" className={`grow ${d.rowText}`} onClick={() => onOpen(b)}>
          <b>{b.customerName}</b>
          <span>{car?.name ?? 'Removed car'}</span>
          <span>{fmtRange(b.start, b.end)}</span>
          <span><i className="dot" style={{ background: SRC[b.source].color }} /> {SRC[b.source].label}, {b.id}{b.total ? `, ${peso(b.total)}` : ''}</span>
        </button>
        {actions}
      </div>
    );
  };
  return (
    <div className={d.group}>
      <section>
        <h2>{pending.length ? `${plural(pending.length, 'request')} to confirm` : 'Nothing to confirm'}</h2>
        {pending.length === 0 ? (
          <p>New requests from your booking page land here and hold their dates.</p>
        ) : (
          <div className={`card list ${d.rows}`}>
            {pending.map((b) => item(b, <div className={`row ${d.decide}`}><button className="btn" onClick={() => onStatus(b, 'cancelled')}>Decline</button><button className="btn primary" onClick={() => onStatus(b, 'confirmed')}>Confirm</button></div>))}
          </div>
        )}
      </section>
      <section>
        <h2>Out now and coming up</h2>
        {upcoming.length ? <div className={`card list ${d.rows}`}>{upcoming.map((b) => item(b))}</div> : <p>No confirmed bookings ahead.</p>}
      </section>
      {past.length > 0 && (
        <section>
          <h2>Finished and cancelled</h2>
          <div className={`card list ${d.rows}`}>{past.map((b) => item(b, b.status === 'cancelled' ? <span className="pill bad">Cancelled</span> : <span className="pill">Done</span>))}</div>
        </section>
      )}
    </div>
  );
}

/* ---------- Fleet ---------- */
function Fleet({ state, base, fleet, onEdit, onToggle }: { state: State; base: string; fleet: Staged; onEdit: (c: Car | 'new') => void; onToggle: (c: Car) => void }) {
  return (
    <>
      <div className={d.head}>
        <div>
          <h2>{plural(state.cars.length, 'car')}</h2>
          <p>Hidden cars don’t show on your booking page.</p>
        </div>
        <button className="btn dark" onClick={() => onEdit('new')}>Add car</button>
      </div>
      <ul className={d.tiles}>
        {[...fleet.listed, ...fleet.hidden].map((c) => {
          const car = state.cars.find((x) => x.id === c.id);
          if (!car) return null;
          return (
            <li key={c.id} className={d.tile} data-hidden={!car.active}>
              <button type="button" className={d.tileArt} onClick={() => onEdit(car)} aria-label={`Edit ${c.name}`}>
                <CarSwatch pics={c.pics} backdrop={c.backdrop} />
              </button>
              <h3>{c.name}</h3>
              <p>{specLine(c)}</p>
              <p><b>{peso(c.ratePerDay)}</b> a day</p>
              <div className={d.tileFoot}>
                <label className="check"><input type="checkbox" checked={car.active} onChange={() => onToggle(car)} /> Listed</label>
                <button className="btn sm" onClick={() => onEdit(car)}>Edit</button>
              </div>
              <a className={`btn sm ${d.turnLink}`} href={`${base}/admin/turnaround/${car.id}`}>{car.turn ? 'Photo turnaround: on' : 'Photo turnaround'}</a>
            </li>
          );
        })}
      </ul>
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
    <>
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
    </>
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

/** The car a sheet is about, in its booth. */
function SheetCar({ pic, backdrop }: { pic: string; backdrop: Backdrop }) {
  return (
    <div className={d.sheetCar} style={{ '--wall': css(backdrop.wall) } as CSSProperties} aria-hidden>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={pic} alt="" width={1200} height={631} />
    </div>
  );
}

interface BlockForm { carId: string; from: string; ft: string; to: string; tt: string; customerName: string; customerPhone: string; source: BookingSource; status: 'confirmed' | 'pending'; notes: string; withDriver: boolean }

function BlockSheet({ cx, state, fleet, draft, onClose, onSaved }: { cx: Ctx; state: State; fleet: Staged; draft: Partial<BlockForm>; onClose: () => void; onSaved: (b: Booking) => void }) {
  const today = manilaToday();
  const [f, setF] = useState<BlockForm>({
    carId: fleet.listed[0]?.id ?? fleet.hidden[0]?.id ?? '', from: today, ft: '09:00', to: addDays(today, 1), tt: '09:00',
    customerName: '', customerPhone: '', source: 'messenger', status: 'confirmed', notes: '', withDriver: false, ...draft,
  });
  const [err, setErr] = useState('');
  const [saving, setSaving] = useState(false);
  const set = (p: Partial<BlockForm>) => setF((x) => ({ ...x, ...p }));
  const car = state.cars.find((c) => c.id === f.carId);
  const clashFor = (carId: string): Booking | 'bad' | null => {
    const from = toIso(f.from, f.ft), to = toIso(f.to, f.tt);
    if (!(Date.parse(to) > Date.parse(from))) return 'bad';
    const buf = state.tenant.bufferHours * 3600_000;
    return state.bookings.find((b) => b.carId === carId && isActive(b) && Date.parse(from) < Date.parse(b.end) + buf && Date.parse(b.start) < Date.parse(to) + buf) ?? null;
  };
  const preview = clashFor(f.carId);
  const choices = useMemo(() => [...fleet.listed, ...fleet.hidden], [fleet]);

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
        <div className="field mt16">
          <label>Car: {car?.name}{car && !car.active ? ' (hidden from your page)' : ''}</label>
          <div className={d.sheetPick}>
            <Picker cars={choices} index={Math.max(0, choices.findIndex((c) => c.id === f.carId))} onIndex={(i) => set({ carId: choices[i].id })} isFree={(c) => typeof clashFor(c.id) !== 'object' || clashFor(c.id) === null} />
          </div>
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

function BookingSheet({ cx, state, fleet, booking: b, onClose, onStatus }: { cx: Ctx; state: State; fleet: Staged; booking: Booking; onClose: () => void; onStatus: (b: Booking, s: Booking['status']) => void }) {
  const car = fleet.get(b.carId);
  const digits = b.customerPhone.replace(/[^\d+]/g, '');
  return (
    <Sheet title={b.customerName} onClose={onClose}>
      {car && <SheetCar pic={car.pics.hero} backdrop={car.backdrop} />}
      <div className="row wraps">
        <span className="pill"><span className="dot" style={{ background: SRC[b.source].color }} />{SRC[b.source].label}</span>
        <span className={`pill ${b.status === 'confirmed' ? 'good' : b.status === 'pending' ? 'warn' : 'bad'}`}>{b.status === 'pending' ? 'Waiting for you' : b.status === 'confirmed' ? 'Confirmed' : 'Cancelled'}</span>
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
        {b.status === 'pending' && <button className="btn primary" onClick={() => onStatus(b, 'confirmed')}>Confirm</button>}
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
        <SheetCar pic={picturesFor(f).hero} backdrop={backdropsFor([f])[0]} />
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
        <div className="field mt12"><label>3D model URL (.glb) for 360° view</label><input className="input" value={f.model3dUrl} onChange={(e) => set({ model3dUrl: e.target.value })} placeholder="https://…/my-car.glb" /><span className="tiny muted">Leave the sample, paste your own .glb link, or clear it to show the picture only.</span></div>
        {car && (
          <div className="field mt12">
            <label>Photos of the real car</label>
            <a className="btn" href={`${cx.base}/admin/turnaround/${car.id}`}>{car.turn ? 'Change the photo turnaround' : 'Make a photo turnaround'}</a>
            <span className="tiny muted">{car.turn ? 'Renters can turn your real car by dragging it.' : 'Walk once around the car. Your phone tells you where to step and takes the photos.'}</span>
          </div>
        )}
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
          <span className="pill" style={{ background: f.brandColor, color: onColor(f.brandColor) }}>Preview</span>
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
