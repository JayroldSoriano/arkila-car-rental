'use client';

import { useEffect, useRef, useState, type CSSProperties } from 'react';
import type { FleetCar } from '@/lib/fleetModels';
import type { BusyRange, PublicTenant } from '@/lib/types';
import { dayStatus, rangesOverlap } from '@/lib/availability';
import { addDays, fmtDate, fmtRange, fmtTime, manilaToday, rentalDays, toIso, weekdayShort } from '@/lib/time';
import FleetModel from './FleetModel';
import MonthCalendar from './MonthCalendar';
import { BigName, Credits, SpecPlate, peso } from './FleetShowcase';
import { TIMES, useDates } from './useDates';
import s from './fleet.module.css';

interface Done {
  ref: string;
  total: number;
  start: string;
  end: string;
}

const HOUR = 3600_000;
const MAX_MS = 60 * 24 * HOUR; // same limit createBooking enforces

/** "2 days 3 hours" for the time between pickup and return. */
function duration(ms: number): string {
  const h = Math.round(ms / HOUR);
  const d = Math.floor(h / 24);
  const r = h % 24;
  const parts = [d && `${d} day${d > 1 ? 's' : ''}`, r && `${r} hour${r > 1 ? 's' : ''}`].filter(Boolean);
  return parts.join(' ') || 'Under an hour';
}

/**
 * When the chosen dates clash, the same trip length moved forward to the first dates that pass the
 * same overlap check as below (including the turnaround buffer). Only a suggestion: the server
 * still checks the request.
 */
function nextOpenDates(busy: BusyRange[], sel: { from: string; ft: string; to: string; tt: string }, bufferHours: number) {
  for (let k = 1; k <= 90; k++) {
    const from = addDays(sel.from, k);
    const to = addDays(sel.to, k);
    const end = new Date(Date.parse(toIso(to, sel.tt)) + bufferHours * HOUR).toISOString();
    if (!rangesOverlap(busy, toIso(from, sel.ft), end)) return { from, to };
  }
  return null;
}

/** One car, shop-style: the car on a turntable on the left, details and live booking on the right. */
export default function FleetCarPage({
  tenant,
  car,
  busy: initialBusy,
  base,
}: {
  tenant: PublicTenant;
  car: FleetCar;
  busy: BusyRange[];
  base: string;
}) {
  const { sel, update, start, end, valid, query } = useDates();
  const [busy, setBusy] = useState(initialBusy);
  const [picking, setPicking] = useState<'from' | 'to'>('from');
  const [withDriver, setWithDriver] = useState(false);
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [notes, setNotes] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState<Done | null>(null);

  // The same checks createBooking runs, so what the renter sees here is what the server will accept.
  // Busy ranges already carry the turnaround buffer at their end; the buffer after this rental is added here.
  const ms = Date.parse(end) - Date.parse(start);
  const bufferedEnd = new Date(Date.parse(end) + tenant.bufferHours * HOUR).toISOString();
  const problem = !valid
    ? 'Return must be after pickup.'
    : Date.parse(start) < Date.now() - 15 * 60_000
      ? 'Pickup time is in the past.'
      : ms > MAX_MS
        ? 'Bookings are limited to 60 days.'
        : rangesOverlap(busy, start, bufferedEnd)
          ? `Already booked for part of this time${tenant.bufferHours ? ` (including a ${tenant.bufferHours}-hour turnaround)` : ''}. Try other dates on the calendar.`
          : '';

  const days = valid ? rentalDays(start, end) : 0;
  const driverRate = withDriver && car.driverRatePerDay ? car.driverRatePerDay : 0;
  const rentTotal = days * car.ratePerDay;
  const driverTotal = days * driverRate;
  const total = rentTotal + driverTotal;
  const deposit = Math.round((total * tenant.depositPct) / 100);

  const refresh = async () => {
    const r = await fetch(`/api/t/${tenant.slug}/public`, { cache: 'no-store' });
    if (r.ok) setBusy(((await r.json()).busy as BusyRange[]).filter((b) => b.carId === car.id));
  };

  const onPick = (date: string) => {
    if (picking === 'from' || date < sel.from) {
      update({ from: date, to: date > sel.to ? date : sel.to });
      setPicking('to');
    } else {
      update({ to: date });
      setPicking('from');
    }
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSending(true);
    try {
      const r = await fetch(`/api/t/${tenant.slug}/bookings`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ carId: car.id, start, end, customerName: name, customerPhone: phone, withDriver, notes }),
      });
      const j = await r.json();
      if (!r.ok) {
        setError(j.error || 'Could not book');
        if (r.status === 409) refresh();
      } else {
        setDone(j);
        refresh();
      }
    } finally {
      setSending(false);
    }
  };

  const msgText = done
    ? `Hi ${tenant.name}! I requested ${car.name} on your booking page. Ref ${done.ref}, ${fmtRange(done.start, done.end)}, total ${peso(done.total)}. How do I pay the deposit?`
    : `Hi! Is the ${car.name} available ${fmtDate(sel.from)} ${fmtTime(sel.ft)} to ${fmtDate(sel.to)} ${fmtTime(sel.tt)}?`;
  const mLink = tenant.messengerUsername
    ? `https://m.me/${tenant.messengerUsername}?text=${encodeURIComponent(msgText)}`
    : tenant.phone
      ? `sms:${tenant.phone.replace(/[^\d+]/g, '')}?&body=${encodeURIComponent(msgText)}`
      : '';
  const chatLabel = tenant.messengerUsername ? 'Messenger' : 'SMS';
  const back = `${base}/fleet?car=${car.id}`;

  /* ---------- presentation only: quick date picks and the phone booking bar ---------- */

  const suggestion = problem.startsWith('Already booked') ? nextOpenDates(busy, sel, tenant.bufferHours) : null;
  const today = manilaToday();
  const twoWeeks = Array.from({ length: 14 }, (_, i) => addDays(today, i));

  // On phones the booking form sits below the car; a bar keeps the price and a way to it in reach.
  const bookRef = useRef<HTMLElement>(null);
  const [bookInView, setBookInView] = useState(true);
  useEffect(() => {
    const el = bookRef.current;
    if (!el) return;
    const io = new IntersectionObserver(([e]) => setBookInView(e.isIntersecting), { rootMargin: '0px 0px -30% 0px' });
    io.observe(el);
    return () => io.disconnect();
  }, []);
  const toBooking = () => bookRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });

  return (
    <div className={s.root}>
      <nav className={s.nav}>
        <a href={`${base || '/'}?${query}`} className={s.navName}>
          {tenant.name}
        </a>
        <a href={back} className={s.navGhost}>
          ← All cars
        </a>
      </nav>

      <main className={s.product} style={{ '--car': car.color } as CSSProperties}>
        <div className={s.productStage}>
          <span className={s.floor} aria-hidden />
          <BigName name={car.name} />
          {car.model ? (
            <FleetModel model={car.model} color={car.color} alt={`${car.name} in 3D`} eager interactive />
          ) : (
            <span className={s.noModel} aria-hidden>
              {car.name.split(' ')[0]}
            </span>
          )}
          <p className={s.stageHint}>
            {car.model && (
              <span className={s.dragHint}>
                <svg viewBox="0 0 24 24" aria-hidden>
                  <path d="M4 12h16M8 8l-4 4 4 4M16 8l4 4-4 4" />
                </svg>
                Drag to turn the car
              </span>
            )}
            {car.model?.standIn && <span>The 3D model shows the body type, not the exact car</span>}
          </p>
        </div>

        <div className={s.productInfo}>
          <p className={s.kicker}>
            {car.type}
            {car.colorName && (
              <>
                <i className={s.dot} style={{ background: car.color }} />
                {car.colorName}
              </>
            )}
          </p>
          <h1 className={s.productName}>{car.name}</h1>
          <SpecPlate car={car} />
          {car.features.length > 0 && (
            <ul className={s.chips}>
              {car.features.map((f) => (
                <li key={f}>{f}</li>
              ))}
            </ul>
          )}
          <div className={s.priceRow}>
            <p className={s.rate}>
              {peso(car.ratePerDay)}
              <span> a day, self-drive</span>
            </p>
            {car.driverRatePerDay != null && <p className={s.tiny}>With driver: add {peso(car.driverRatePerDay)} a day</p>}
          </div>

          {/* Booking. Keep this section self-contained: renter sign-in, requirement uploads and the
              contract step slot in here, between "Your details" and the request button. */}
          <section ref={bookRef} id="book" className={s.book} aria-labelledby="book-title">
            {done ? (
              <div className={s.panel}>
                <span className={`${s.pill} ${s.pillOpen}`}>Request sent · dates on hold</span>
                <h2 id="book-title" className={s.h3}>
                  Booking ref {done.ref}
                </h2>
                <p className={s.small}>{fmtRange(done.start, done.end)}</p>
                <div className={s.totals}>
                  <div>
                    <span>Total</span>
                    <b>{peso(done.total)}</b>
                  </div>
                  <div>
                    <span>Deposit to confirm ({tenant.depositPct}%)</span>
                    <b>{peso(Math.round((done.total * tenant.depositPct) / 100))}</b>
                  </div>
                </div>
                <p className={s.small}>
                  {tenant.name} will confirm and send deposit details. These dates are held for you and can’t be booked by anyone else meanwhile.
                </p>
                <div className={s.ctaRow}>
                  {mLink && (
                    <a className={s.btn} href={mLink} target="_blank" rel="noreferrer">
                      Send ref on {chatLabel}
                    </a>
                  )}
                  <button
                    type="button"
                    className={s.btnGhost}
                    onClick={() => {
                      setDone(null);
                      setName('');
                      setPhone('');
                      setNotes('');
                    }}
                  >
                    Book other dates
                  </button>
                </div>
              </div>
            ) : (
              <form className={s.panel} onSubmit={submit}>
                <h2 id="book-title" className={s.h3}>
                  Book this car
                </h2>

                <p className={s.group}>When</p>
                <div className={s.when}>
                  <label className={s.field}>
                    <span>Pickup</span>
                    <input type="date" min={manilaToday()} value={sel.from} onChange={(e) => e.target.value && update({ from: e.target.value })} />
                  </label>
                  <label className={s.field}>
                    <span>Time</span>
                    <select value={sel.ft} onChange={(e) => update({ ft: e.target.value })}>
                      {TIMES.map((t) => (
                        <option key={t} value={t}>
                          {fmtTime(t)}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className={s.field}>
                    <span>Return</span>
                    <input type="date" min={sel.from} value={sel.to} onChange={(e) => e.target.value && update({ to: e.target.value })} />
                  </label>
                  <label className={s.field}>
                    <span>Time</span>
                    <select value={sel.tt} onChange={(e) => update({ tt: e.target.value })}>
                      {TIMES.map((t) => (
                        <option key={t} value={t}>
                          {fmtTime(t)}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>

                <div className={s.days} role="group" aria-label="Next two weeks: tap a pickup day, then a return day">
                  {twoWeeks.map((d) => {
                    const st = dayStatus(busy, d);
                    const inSel = d >= sel.from && d <= sel.to;
                    return (
                      <button
                        type="button"
                        key={d}
                        className={`${s.day} ${s[`day_${st}`]} ${inSel ? (problem ? s.dayBad : s.dayOn) : ''}`}
                        disabled={st === 'busy'}
                        onClick={() => onPick(d)}
                        aria-label={`${fmtDate(d, true)}${st === 'busy' ? ', booked' : st === 'partial' ? ', partly booked' : ', open'}`}
                        aria-pressed={inSel}
                      >
                        <span>{weekdayShort(d).slice(0, 2)}</span>
                        <b>{Number(d.slice(8))}</b>
                      </button>
                    );
                  })}
                </div>

                <details className={s.calendar}>
                  <summary>Full calendar for this car</summary>
                  <p className={s.tiny}>Tap a pickup day, then a return day.</p>
                  <MonthCalendar ranges={busy} from={sel.from} to={sel.to} onPick={onPick} />
                </details>

                {car.driverRatePerDay != null && (
                  <>
                    <p className={s.group}>Driver</p>
                    <div className={s.seg} role="radiogroup" aria-label="Driver">
                      <button type="button" role="radio" aria-checked={!withDriver} className={!withDriver ? s.segOn : ''} onClick={() => setWithDriver(false)}>
                        Self-drive
                      </button>
                      <button type="button" role="radio" aria-checked={withDriver} className={withDriver ? s.segOn : ''} onClick={() => setWithDriver(true)}>
                        With driver +{peso(car.driverRatePerDay)}/day
                      </button>
                    </div>
                  </>
                )}

                <div className={`${s.avail} ${problem ? s.availBad : s.availOk}`} role="status" aria-live="polite">
                  <p>{problem || `Available ${fmtDate(sel.from, true)} ${fmtTime(sel.ft)} → ${fmtDate(sel.to, true)} ${fmtTime(sel.tt)}`}</p>
                  {suggestion && (
                    <button type="button" className={s.suggest} onClick={() => update(suggestion)}>
                      Try {fmtDate(suggestion.from)} – {fmtDate(suggestion.to)} instead
                    </button>
                  )}
                </div>

                {valid && (
                  <div className={s.totals}>
                    <div>
                      <span>
                        {peso(car.ratePerDay)} × {days} day{days > 1 ? 's' : ''}
                      </span>
                      <span>{peso(rentTotal)}</span>
                    </div>
                    {driverRate > 0 && (
                      <div>
                        <span>
                          Driver {peso(driverRate)} × {days} day{days > 1 ? 's' : ''}
                        </span>
                        <span>{peso(driverTotal)}</span>
                      </div>
                    )}
                    <div className={s.totalSum}>
                      <span>Total</span>
                      <b>{peso(total)}</b>
                    </div>
                    {tenant.depositPct > 0 && (
                      <div className={s.muted}>
                        <span>Deposit to confirm ({tenant.depositPct}%)</span>
                        <span>{peso(deposit)}</span>
                      </div>
                    )}
                    <p className={s.tiny}>
                      {duration(ms)}
                      {ms % (24 * HOUR) > 60_000 ? `, charged as ${days} day${days > 1 ? 's' : ''} (each started 24 hours counts as a day)` : ''}.
                    </p>
                  </div>
                )}

                <p className={s.group}>Your details</p>
                <label className={s.field}>
                  <span>Full name</span>
                  <input required value={name} onChange={(e) => setName(e.target.value)} placeholder="Juan Dela Cruz" autoComplete="name" />
                </label>
                <label className={s.field}>
                  <span>Mobile number</span>
                  <input required value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="0917 123 4567" inputMode="tel" autoComplete="tel" />
                </label>
                <label className={s.field}>
                  <span>Notes (optional)</span>
                  <textarea value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Pickup location, destination, child seat…" rows={2} />
                </label>

                {error && <p className={`${s.avail} ${s.availBad}`}>{error}</p>}
                <button className={`${s.btn} ${s.btnBlock}`} disabled={!!problem || sending}>
                  {sending ? 'Checking the calendar…' : valid && !problem ? `Request booking · ${peso(total)}` : 'Request booking'}
                </button>
                {mLink && (
                  <a className={`${s.btnGhost} ${s.btnBlock}`} href={mLink} target="_blank" rel="noreferrer">
                    Ask on {chatLabel} instead
                  </a>
                )}
              </form>
            )}
          </section>
        </div>
      </main>

      {!done && (
        <div className={`${s.bookBar} ${bookInView ? s.bookBarHidden : ''}`} aria-hidden={bookInView}>
          <div>
            <b>{valid && !problem ? peso(total) : peso(car.ratePerDay)}</b>
            <span>{valid && !problem ? ` for ${days} day${days > 1 ? 's' : ''}` : ' a day'}</span>
          </div>
          <button type="button" className={s.btn} onClick={toBooking} tabIndex={bookInView ? -1 : 0}>
            {problem ? 'Pick dates' : 'Book this car'}
          </button>
        </div>
      )}

      <Credits credits={car.model?.credit.source ? [car.model.credit] : []} />
    </div>
  );
}
