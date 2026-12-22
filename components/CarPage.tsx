'use client';

import Link from 'next/link';
import { useState } from 'react';
import type { BusyRange, Car, PublicTenant } from '@/lib/types';
import { rangesOverlap } from '@/lib/availability';
import { fmtDate, fmtRange, fmtTime, manilaToday, peso, rentalDays } from '@/lib/time';
import TopBar from './TopBar';
import Viewer360 from './Viewer360';
import MonthCalendar from './MonthCalendar';
import Portal, { PoweredBy } from './Portal';
import { TIMES, useDates } from './useDates';

interface Done { ref: string; total: number; start: string; end: string }

export default function CarPage({ tenant, car, busy: initialBusy, base }: { tenant: PublicTenant; car: Car; busy: BusyRange[]; base: string }) {
  const company = tenant;
  const { sel, update, start, end, query, valid } = useDates();
  const [busy, setBusy] = useState(initialBusy);
  const [picking, setPicking] = useState<'from' | 'to'>('from');
  const [withDriver, setWithDriver] = useState(false);
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [notes, setNotes] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState<Done | null>(null);

  const days = valid ? rentalDays(start, end) : 0;
  const perDay = car.ratePerDay + (withDriver && car.driverRatePerDay ? car.driverRatePerDay : 0);
  const clash = valid && rangesOverlap(busy, start, end);
  const deposit = Math.round((days * perDay * company.depositPct) / 100);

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
    ? `Hi ${company.name}! I requested ${car.name} on your booking page. Ref ${done.ref}, ${fmtRange(done.start, done.end)}, total ${peso(done.total)}. How do I pay the deposit?`
    : `Hi! Is the ${car.name} available ${fmtDate(sel.from)} to ${fmtDate(sel.to)}?`;
  const mLink = company.messengerUsername
    ? `https://m.me/${company.messengerUsername}?text=${encodeURIComponent(msgText)}`
    : company.phone
      ? `sms:${company.phone.replace(/[^\d+]/g, '')}?&body=${encodeURIComponent(msgText)}`
      : '';
  const list = `${base}?${query}`;
  const chatLabel = company.messengerUsername ? 'Messenger' : 'SMS';

  return (
    <Portal color={tenant.brandColor}>
      <TopBar title={company.name} href={list} color={tenant.brandColor} right={<Link className="btn sm" href={list}>← All cars</Link>} />
      <main className="wrap mt24" style={{ paddingBottom: 48 }}>
        <div className="carpage">
          <div>
            <Viewer360 car={car} />
            <div className="card pad mt16">
              <div className="row between wraps" style={{ alignItems: 'flex-start' }}>
                <div>
                  <h1 style={{ fontSize: 26 }}>{car.name}</h1>
                  <div className="specs mt8">
                    <span>{car.year}</span><span>{car.type}</span><span>{car.seats} seats</span><span>{car.transmission}</span><span>{car.fuel}</span><span>{car.colorName}</span>
                  </div>
                </div>
                <div style={{ textAlign: 'right' }}>
                  <div className="price">{peso(car.ratePerDay)}<span className="small muted"> /day</span></div>
                  {car.driverRatePerDay && <div className="small muted">With driver +{peso(car.driverRatePerDay)}/day</div>}
                </div>
              </div>
              {car.features.length > 0 && (
                <div className="featurelist mt16">{car.features.map((f) => <span key={f} className="pill">{f}</span>)}</div>
              )}
              {car.model3dIsSample && (
                <p className="tiny muted mt16">
                  The 360° view uses a sample 3D model (“CarConcept” by Eric Chadwick / Darmstadt Graphics Group, CC BY 4.0) to show the feature. Owners replace it with a model or photo spin of their own car.
                </p>
              )}
            </div>
            <div className="card pad mt16">
              <div className="bold">Availability</div>
              <p className="small muted mt8">Tap a pickup day, then a return day.</p>
              <div className="mt12"><MonthCalendar ranges={busy} from={sel.from} to={sel.to} onPick={onPick} /></div>
            </div>
          </div>

          <div className="sticky">
            {done ? (
              <div className="card pad">
                <span className="pill good">Request sent · dates on hold</span>
                <h2 className="mt12" style={{ fontSize: 22 }}>Booking ref {done.ref}</h2>
                <p className="small muted mt8">{fmtRange(done.start, done.end)}</p>
                <div className="totalbox mt16">
                  <div className="line"><span>Total</span><b>{peso(done.total)}</b></div>
                  <div className="line"><span>Deposit to confirm ({company.depositPct}%)</span><b>{peso(Math.round(done.total * company.depositPct / 100))}</b></div>
                </div>
                <p className="small mt16">{company.name} will confirm and send deposit details. These dates are held for you and can't be booked by anyone else meanwhile.</p>
                {mLink && <a className="btn messenger block mt16" href={mLink} target="_blank" rel="noreferrer">Send ref on {chatLabel}</a>}
                <button className="btn block mt8" onClick={() => { setDone(null); setName(''); setPhone(''); setNotes(''); }}>Book another date</button>
              </div>
            ) : (
              <form className="card pad" onSubmit={submit}>
                <div className="bold" style={{ fontSize: 18 }}>Book this car</div>
                <div className="grid2 mt16">
                  <div className="field">
                    <label>Pickup</label>
                    <input className="input" type="date" min={manilaToday()} value={sel.from} onChange={(e) => update({ from: e.target.value })} />
                  </div>
                  <div className="field">
                    <label>Time</label>
                    <select className="input" value={sel.ft} onChange={(e) => update({ ft: e.target.value })}>{TIMES.map((t) => <option key={t} value={t}>{fmtTime(t)}</option>)}</select>
                  </div>
                  <div className="field">
                    <label>Return</label>
                    <input className="input" type="date" min={sel.from} value={sel.to} onChange={(e) => update({ to: e.target.value })} />
                  </div>
                  <div className="field">
                    <label>Time</label>
                    <select className="input" value={sel.tt} onChange={(e) => update({ tt: e.target.value })}>{TIMES.map((t) => <option key={t} value={t}>{fmtTime(t)}</option>)}</select>
                  </div>
                </div>
                {clash && <div className="alert bad mt12">Already booked for part of this time. Pick other dates on the calendar.</div>}
                {car.driverRatePerDay && (
                  <label className="check mt16"><input type="checkbox" checked={withDriver} onChange={(e) => setWithDriver(e.target.checked)} /> Add a driver (+{peso(car.driverRatePerDay)}/day)</label>
                )}
                <div className="field mt16"><label>Full name</label><input className="input" required value={name} onChange={(e) => setName(e.target.value)} placeholder="Juan Dela Cruz" autoComplete="name" /></div>
                <div className="field mt12"><label>Mobile number</label><input className="input" required value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="0917 123 4567" inputMode="tel" autoComplete="tel" /></div>
                <div className="field mt12"><label>Notes (optional)</label><textarea className="input" value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Pickup location, destination, child seat…" /></div>
                {valid && (
                  <div className="totalbox mt16">
                    <div className="line"><span>{peso(perDay)} × {days} day{days > 1 ? 's' : ''}</span><span>{peso(days * perDay)}</span></div>
                    <div className="line muted"><span>Deposit to confirm ({company.depositPct}%)</span><span>{peso(deposit)}</span></div>
                    <div className="line sum"><span>Total</span><span>{peso(days * perDay)}</span></div>
                  </div>
                )}
                {error && <div className="alert bad mt12">{error}</div>}
                <button className="btn primary block mt16" disabled={!valid || clash || sending}>{sending ? 'Checking the calendar…' : 'Request booking'}</button>
                {mLink && <a className="btn block mt8" href={mLink} target="_blank" rel="noreferrer">Ask on {chatLabel} instead</a>}
              </form>
            )}
          </div>
        </div>
      </main>
      <footer className="wrap footer"><PoweredBy /></footer>
    </Portal>
  );
}
