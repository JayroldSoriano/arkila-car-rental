'use client';

import Link from 'next/link';
import { useMemo, useState } from 'react';
import type { BusyRange, Car, PublicTenant } from '@/lib/types';
import { rangesOverlap } from '@/lib/availability';
import { fmtTime, manilaToday, peso, rentalDays } from '@/lib/time';
import TopBar from './TopBar';
import CarArt from './CarArt';
import Portal, { PoweredBy } from './Portal';
import { TIMES, useDates } from './useDates';

export default function Storefront({ tenant, cars, busy, base }: { tenant: PublicTenant; cars: Car[]; busy: BusyRange[]; base: string }) {
  const { sel, update, start, end, query, valid } = useDates();
  const [type, setType] = useState<string>('All');
  const [onlyFree, setOnlyFree] = useState(false);
  const days = valid ? rentalDays(start, end) : 0;
  const types = ['All', ...Array.from(new Set(cars.map((c) => c.type)))];
  const home = base || '/';

  const rows = useMemo(
    () =>
      cars
        .filter((c) => type === 'All' || c.type === type)
        .map((c) => ({ car: c, free: valid && !rangesOverlap(busy.filter((b) => b.carId === c.id), start, end) }))
        .filter((r) => !onlyFree || r.free)
        .sort((a, b) => Number(b.free) - Number(a.free) || a.car.ratePerDay - b.car.ratePerDay),
    [cars, busy, type, onlyFree, start, end, valid],
  );
  const freeCount = cars.filter((c) => valid && !rangesOverlap(busy.filter((b) => b.carId === c.id), start, end)).length;
  const today = manilaToday();

  return (
    <Portal color={tenant.brandColor}>
      <TopBar
        title={tenant.name}
        href={home}
        color={tenant.brandColor}
        right={
          tenant.messengerUsername ? (
            <a className="btn sm messenger" href={`https://m.me/${tenant.messengerUsername}`} target="_blank" rel="noreferrer">
              Message us
            </a>
          ) : tenant.phone ? (
            <a className="btn sm" href={`tel:${tenant.phone.replace(/[^\d+]/g, '')}`}>Call us</a>
          ) : null
        }
      />
      <main className="wrap">
        <section className="hero">
          <h1>{tenant.city ? `Rent a car in ${tenant.city.replace(/ City$/, '')}` : 'Rent a car'}</h1>
          <p className="muted mt8">{tenant.tagline}. Pick your dates to see what's free.</p>
        </section>

        <div className="card searchbar mt16">
          <div className="field">
            <label>Pickup date</label>
            <input className="input" type="date" min={today} value={sel.from} onChange={(e) => update({ from: e.target.value })} />
          </div>
          <div className="field">
            <label>Pickup time</label>
            <select className="input" value={sel.ft} onChange={(e) => update({ ft: e.target.value })}>
              {TIMES.map((t) => <option key={t} value={t}>{fmtTime(t)}</option>)}
            </select>
          </div>
          <div className="field">
            <label>Return date</label>
            <input className="input" type="date" min={sel.from} value={sel.to} onChange={(e) => update({ to: e.target.value })} />
          </div>
          <div className="field">
            <label>Return time</label>
            <select className="input" value={sel.tt} onChange={(e) => update({ tt: e.target.value })}>
              {TIMES.map((t) => <option key={t} value={t}>{fmtTime(t)}</option>)}
            </select>
          </div>
          <div className="pill" style={{ height: 44, padding: '0 16px', justifyContent: 'center' }}>
            {valid ? `${days} day${days > 1 ? 's' : ''}` : 'Check dates'}
          </div>
        </div>

        {cars.length > 0 && (
          <div className="row between wraps mt24">
            <div className="srcchips">
              {types.map((t) => (
                <button key={t} className={`srcchip ${type === t ? 'on' : ''}`} onClick={() => setType(t)}>{t}</button>
              ))}
            </div>
            <label className="check small">
              <input type="checkbox" checked={onlyFree} onChange={(e) => setOnlyFree(e.target.checked)} />
              Only show available ({freeCount})
            </label>
          </div>
        )}

        <div className="cars mt16">
          {rows.map(({ car, free }) => (
            <Link key={car.id} href={`${base}/cars/${car.id}?${query}`} className={`card carcard ${free ? '' : 'unavailable'}`}>
              <div className="art">
                <span className={`pill badge ${free ? 'good' : 'bad'}`}>
                  <span className="dot" style={{ background: 'currentColor' }} />
                  {free ? 'Available' : 'Booked these dates'}
                </span>
                {car.model3dUrl && <span className="pill badge3d">360°</span>}
                <CarArt type={car.type} color={car.color} />
              </div>
              <div className="pad" style={{ paddingTop: 14 }}>
                <div className="row between" style={{ alignItems: 'flex-start' }}>
                  <div className="grow">
                    <div className="bold">{car.name}</div>
                    <div className="specs mt8">
                      <span>{car.year}</span><span>{car.type}</span><span>{car.seats} seats</span><span>{car.transmission}</span><span>{car.fuel}</span>
                    </div>
                  </div>
                  <div style={{ textAlign: 'right' }}>
                    <div className="price">{peso(car.ratePerDay)}</div>
                    <div className="tiny muted">per day</div>
                  </div>
                </div>
                {valid && free && (
                  <div className="small mt12" style={{ color: 'var(--ink-2)' }}>
                    {peso(days * car.ratePerDay)} for {days} day{days > 1 ? 's' : ''} self-drive
                    {car.driverRatePerDay ? ` · with driver +${peso(car.driverRatePerDay)}/day` : ''}
                  </div>
                )}
              </div>
            </Link>
          ))}
        </div>
        {cars.length === 0 && <p className="muted mt24">No cars are listed yet. Please message us for availability.</p>}
        {cars.length > 0 && rows.length === 0 && <p className="muted mt24">No cars match. Try other dates or types.</p>}
      </main>
      <footer className="wrap footer row between wraps">
        <span>{[tenant.name, tenant.city, tenant.phone].filter(Boolean).join(' · ')}</span>
        <PoweredBy />
      </footer>
    </Portal>
  );
}
