'use client';

import Link from 'next/link';
import { useMemo, useState, type ComponentProps, type CSSProperties } from 'react';
import { useDates, TIMES } from './useDates';
import { manilaToday } from '@/lib/time';
import CarArt from './CarArt';
import TopBar from './TopBar';
import Portal, { PoweredBy } from './Portal';

type ArtType = ComponentProps<typeof CarArt>['type'];

interface StoreCar {
  id: string;
  name: string;
  year: number;
  type: ArtType;
  transmission: string;
  fuel: string;
  seats: number;
  color: string;
  ratePerDay: number;
  driverRatePerDay?: number | null;
  model3dUrl?: string | null;
}

interface StoreTenant {
  name: string;
  tagline?: string | null;
  city?: string | null;
  phone?: string | null;
  messengerUsername?: string | null;
  brandColor: string;
}

interface BusyRange {
  carId: string;
  start: string;
  end: string;
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function peso(n: number) {
  return '₱' + n.toLocaleString('en-PH', { maximumFractionDigits: 0 });
}

function timeLabel(t: string) {
  const [h, m] = t.split(':').map(Number);
  return `${h % 12 === 0 ? 12 : h % 12}:${String(m).padStart(2, '0')} ${h >= 12 ? 'PM' : 'AM'}`;
}

function dateLabel(iso: string) {
  const d = new Date(`${iso}T00:00:00Z`);
  return `${MONTHS[d.getUTCMonth()]} ${d.getUTCDate()}`;
}

function dayCount(start: string, end: string) {
  return Math.max(1, Math.ceil((Date.parse(end) - Date.parse(start) - 60000) / 86400000));
}

function overlaps(ranges: BusyRange[], start: string, end: string) {
  const s = Date.parse(start);
  const e = Date.parse(end);
  return ranges.some((r) => s < Date.parse(r.end) && Date.parse(r.start) < e);
}

export default function Storefront({
  tenant,
  cars,
  busy,
  base,
}: {
  tenant: StoreTenant;
  cars: StoreCar[];
  busy: BusyRange[];
  base: string;
}) {
  const { sel, update, start, end, query, valid } = useDates();
  const [type, setType] = useState('All');
  const [onlyFree, setOnlyFree] = useState(false);

  const days = valid ? dayCount(start, end) : 0;
  const types = ['All', ...Array.from(new Set(cars.map((c) => String(c.type))))];

  const list = useMemo(() => {
    const free = (car: StoreCar) => valid && !overlaps(busy.filter((b) => b.carId === car.id), start, end);
    return cars
      .filter((c) => type === 'All' || String(c.type) === type)
      .map((car) => ({ car, free: free(car) }))
      .filter((x) => !onlyFree || x.free)
      .sort((a, b) => Number(b.free) - Number(a.free) || a.car.ratePerDay - b.car.ratePerDay);
  }, [cars, busy, type, onlyFree, start, end, valid]);

  const freeCount = cars.filter((car) => valid && !overlaps(busy.filter((b) => b.carId === car.id), start, end)).length;
  const today = manilaToday();
  const place = tenant.city ? tenant.city.replace(/ City$/, '') : '';
  const fromCity = tenant.city ? tenant.city : null;

  const contact = tenant.messengerUsername ? (
    <a className="btn sm messenger" href={`https://m.me/${tenant.messengerUsername}`} target="_blank" rel="noreferrer">
      Message us
    </a>
  ) : tenant.phone ? (
    <a className="btn sm" href={`tel:${tenant.phone.replace(/[^\d+]/g, '')}`}>
      Call us
    </a>
  ) : null;

  return (
    <Portal color={tenant.brandColor}>
      <TopBar title={tenant.name} href={base || '/'} color={tenant.brandColor} right={contact} />

      <section className="sf-hero">
        <div className="wrap">
          <div className="sf-meta">
            {fromCity && <span>{fromCity}</span>}
            {tenant.phone && <span>{tenant.phone}</span>}
          </div>
          <h1 className="sf-title">{place ? `Rent a car in ${place}` : 'Rent a car'}</h1>
          {tenant.tagline && <p className="sf-tagline">{tenant.tagline}.</p>}

          <div className="sf-trip" role="group" aria-label="Your rental dates">
            <div className="sf-leg">
              <span className="sf-legname">Pickup</span>
              <div className="sf-legfields">
                <input
                  className="sf-input"
                  type="date"
                  aria-label="Pickup date"
                  min={today}
                  value={sel.from}
                  onChange={(e) => update({ from: e.target.value })}
                />
                <select
                  className="sf-input"
                  aria-label="Pickup time"
                  value={sel.ft}
                  onChange={(e) => update({ ft: e.target.value })}
                >
                  {TIMES.map((t) => (
                    <option key={t} value={t}>
                      {timeLabel(t)}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <div className="sf-road" aria-hidden />
            <div className="sf-leg">
              <span className="sf-legname">Return</span>
              <div className="sf-legfields">
                <input
                  className="sf-input"
                  type="date"
                  aria-label="Return date"
                  min={sel.from}
                  value={sel.to}
                  onChange={(e) => update({ to: e.target.value })}
                />
                <select
                  className="sf-input"
                  aria-label="Return time"
                  value={sel.tt}
                  onChange={(e) => update({ tt: e.target.value })}
                >
                  {TIMES.map((t) => (
                    <option key={t} value={t}>
                      {timeLabel(t)}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <div className={`sf-days ${valid ? '' : 'off'}`}>
              {valid ? (
                <>
                  <b>{days}</b>
                  <span>{days > 1 ? 'days' : 'day'}</span>
                </>
              ) : (
                <span>Check your dates</span>
              )}
            </div>
          </div>
        </div>
        <div className="lane" aria-hidden />
      </section>

      <main className="wrap sf-main">
        {cars.length > 0 && (
          <div className="sf-bar">
            <p className="sf-summary">
              {valid ? (
                <>
                  <b>
                    {freeCount} of {cars.length}
                  </b>{' '}
                  {cars.length === 1 ? 'car is' : 'cars are'} free from {dateLabel(sel.from)} to {dateLabel(sel.to)}
                </>
              ) : (
                'Pick a return time after your pickup time.'
              )}
            </p>
            <div className="sf-filters">
              <div className="sf-tabs" role="tablist" aria-label="Car type">
                {types.map((t) => (
                  <button
                    key={t}
                    role="tab"
                    aria-selected={type === t}
                    className={`sf-tab ${type === t ? 'on' : ''}`}
                    onClick={() => setType(t)}
                  >
                    {t}
                  </button>
                ))}
              </div>
              <label className="sf-toggle">
                <input type="checkbox" checked={onlyFree} onChange={(e) => setOnlyFree(e.target.checked)} />
                <span className="sf-switch" aria-hidden />
                Free cars only
              </label>
            </div>
          </div>
        )}

        <div className="sf-grid">
          {list.map(({ car, free }, i) => (
            <Link
              key={car.id}
              href={`${base}/fleet/${car.id}?${query}`}
              className={`sf-car ${free ? '' : 'taken'}`}
              style={{ '--car': car.color, '--i': i } as CSSProperties}
            >
              <div className="sf-art">
                <span className={`sf-status ${free ? 'free' : 'busy'}`}>
                  {free ? 'Free on your dates' : 'Booked on your dates'}
                </span>
                {car.model3dUrl && <span className="sf-360">360° view</span>}
                <div className="sf-artcar">
                  <CarArt type={car.type} color={car.color} width="82%" />
                </div>
              </div>
              <div className="sf-info">
                <div className="sf-head">
                  <h2 className="sf-name">{car.name}</h2>
                  <div className="sf-price">
                    <b>{peso(car.ratePerDay)}</b>
                    <span>a day</span>
                  </div>
                </div>
                <div className="specs">
                  <span>{car.year}</span>
                  <span>{String(car.type)}</span>
                  <span>{car.seats} seats</span>
                  <span>{car.transmission}</span>
                  <span>{car.fuel}</span>
                </div>
                {valid && free && (
                  <div className="sf-total">
                    <span>
                      {peso(days * car.ratePerDay)} for {days} {days > 1 ? 'days' : 'day'}, self-drive
                    </span>
                    {car.driverRatePerDay ? <span className="muted">Driver +{peso(car.driverRatePerDay)} a day</span> : null}
                  </div>
                )}
              </div>
            </Link>
          ))}
        </div>

        {cars.length === 0 && (
          <p className="sf-empty">No cars are listed yet. Message us and we&apos;ll tell you what&apos;s free.</p>
        )}
        {cars.length > 0 && list.length === 0 && (
          <p className="sf-empty">No cars match. Try other dates or another car type.</p>
        )}
      </main>

      <footer className="wrap footer sf-foot">
        <div>
          <b>{tenant.name}</b>
          {[tenant.city, tenant.phone].filter(Boolean).map((x) => (
            <span key={String(x)}>{x}</span>
          ))}
        </div>
        <PoweredBy />
      </footer>
    </Portal>
  );
}
