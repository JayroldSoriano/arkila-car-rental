'use client';

import { useCallback, useEffect, useMemo, useState, type CSSProperties } from 'react';
import type { BusyRange, PublicTenant } from '@/lib/types';
import { css, type StagedCar } from '@/lib/showroom';
import { fmtDate, fmtTime, manilaToday, rentalDays } from '@/lib/time';
import { nextOpenDates, tripProblem } from '@/lib/trip';
import { CarSwatch, Credits, peso, plural, specLine } from './carBits';
import { Deck, Picker } from './Deck';
import Portal from './Portal';
import { TIMES, useDates, type DateSel } from './useDates';
import s from './showroom.module.css';

/* ---------- dates ---------- */

export function DateFields({ sel, update }: { sel: DateSel; update: (p: Partial<DateSel>) => void }) {
  const time = (k: 'ft' | 'tt', label: string) => (
    <select aria-label={label} value={sel[k]} onChange={(e) => update({ [k]: e.target.value })}>
      {TIMES.map((t) => (
        <option key={t} value={t}>
          {fmtTime(t)}
        </option>
      ))}
    </select>
  );
  return (
    <div className={s.dates}>
      <div className={s.dateField}>
        <label htmlFor="trip-from">Pickup</label>
        <input id="trip-from" type="date" min={manilaToday()} value={sel.from} onChange={(e) => e.target.value && update({ from: e.target.value })} />
        {time('ft', 'Pickup time')}
      </div>
      <div className={s.dateField}>
        <label htmlFor="trip-to">Return</label>
        <input id="trip-to" type="date" min={sel.from} value={sel.to} onChange={(e) => e.target.value && update({ to: e.target.value })} />
        {time('tt', 'Return time')}
      </div>
    </div>
  );
}

/* ---------- page ---------- */

export default function Storefront({ tenant, cars, busy, base }: { tenant: PublicTenant; cars: StagedCar[]; busy: BusyRange[]; base: string }) {
  const { sel, update, start, end, valid, query } = useDates();
  const [type, setType] = useState('');
  const [onlyFree, setOnlyFree] = useState(false);
  const [picked, setPicked] = useState(cars[0]?.id ?? '');
  const [datesOpen, setDatesOpen] = useState(false);

  const busyByCar = useMemo(() => {
    const m = new Map<string, BusyRange[]>();
    for (const b of busy) m.set(b.carId, [...(m.get(b.carId) ?? []), b]);
    return m;
  }, [busy]);
  const problemOf = useCallback(
    (c: StagedCar) => tripProblem(busyByCar.get(c.id) ?? [], start, end, tenant.bufferHours),
    [busyByCar, start, end, tenant.bufferHours],
  );
  const isFree = useCallback((c: StagedCar) => problemOf(c) !== 'taken', [problemOf]);

  const types = useMemo(() => [...new Set(cars.map((c) => c.type).filter(Boolean))], [cars]);
  const list = useMemo(() => cars.filter((c) => (!type || c.type === type) && (!onlyFree || isFree(c))), [cars, type, onlyFree, isFree]);
  const index = Math.max(0, list.findIndex((c) => c.id === picked));
  const car = list[index];

  const pick = useCallback(
    (i: number) => {
      const c = list[i];
      if (!c) return;
      setPicked(c.id);
      const q = new URLSearchParams(window.location.search);
      q.set('car', c.id);
      window.history.replaceState(null, '', `${window.location.pathname}?${q}`);
    },
    [list],
  );
  useEffect(() => {
    const id = new URLSearchParams(window.location.search).get('car');
    if (id && cars.some((c) => c.id === id)) setPicked(id);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const href = (c: StagedCar) => `${base}/fleet/${c.id}?${query}`;
  const days = valid ? rentalDays(start, end) : 0;
  const problem = car ? problemOf(car) : null;
  const next = car && problem === 'taken' ? nextOpenDates(busyByCar.get(car.id) ?? [], sel, tenant.bufferHours) : null;

  const handle = (tenant.messengerUsername ?? '').replace(/[^A-Za-z0-9._-]/g, '');
  const tel = (tenant.phone ?? '').replace(/[^0-9+]/g, '');
  const place = (tenant.city ?? '').replace(/ City$/, '');
  const first = cars[0]?.backdrop;

  const status =
    problem === 'taken'
      ? 'Booked on these dates'
      : problem === 'order'
        ? 'Return must be after pickup'
        : problem === 'past'
          ? 'Pickup time is in the past'
          : problem === 'long'
            ? 'Bookings are limited to 60 days'
            : 'Free on your dates';

  return (
    <Portal color={tenant.brandColor ?? '#ff5a1f'}>
      <div className={s.root}>
        <section
          className={s.stage}
          data-tone={(car?.backdrop ?? first)?.light ? 'light' : 'dark'}
          style={first ? ({ '--wall': css(first.wall) } as CSSProperties) : undefined}
        >
          <header className={s.top}>
            <a href={base || '/'} className={s.brand}>
              {tenant.name}
            </a>
            <nav className={s.topLinks}>
              {handle ? (
                <a href={`https://m.me/${handle}`} target="_blank" rel="noopener noreferrer">
                  Message us
                </a>
              ) : (
                tel && <a href={`tel:${tel}`}>Call us</a>
              )}
              <a href={`${base}/account`}>My account</a>
            </nav>
          </header>

          <div className={s.intro}>
            <h1>{place ? `Rent a car in ${place}` : 'Rent a car'}</h1>
            {cars.length > 0 && (
              <div className={s.chips} role="group" aria-label="Filter cars">
                {types.length > 1 &&
                  ['', ...types].map((t) => (
                    <button key={t} type="button" aria-pressed={type === t} onClick={() => setType(t)}>
                      {t || 'All'}
                    </button>
                  ))}
                <button type="button" aria-pressed={onlyFree} onClick={() => setOnlyFree((v) => !v)}>
                  Free on my dates
                </button>
              </div>
            )}
          </div>

          {car ? (
            <>
              <Deck cars={list} index={index} onIndex={pick} href={href}>
                <p className={s.count} aria-hidden>
                  {index + 1} of {list.length}
                </p>
              </Deck>
              <p className={s.srOnly} aria-live="polite">
                {car.name}, {peso(car.ratePerDay)} a day. {status}.
              </p>

              <div className={s.counter}>
                <Picker cars={list} index={index} onIndex={pick} isFree={isFree} />
                <div className={s.detail}>
                  <div className={s.who} key={car.id}>
                    <h2>{car.name}</h2>
                    <p>{specLine(car)}</p>
                    <p className={s.paint}>
                      <i style={{ background: car.color }} />
                      {car.colorName}
                      {car.model?.standIn && <span>The picture shows this body type, not the exact car</span>}
                    </p>
                  </div>

                  <div className={s.when} data-open={datesOpen}>
                    <button type="button" className={s.whenBtn} aria-expanded={datesOpen} onClick={() => setDatesOpen((v) => !v)}>
                      <span>
                        {fmtDate(sel.from)}, {fmtTime(sel.ft)} to {fmtDate(sel.to)}, {fmtTime(sel.tt)}
                      </span>
                      <b>{datesOpen ? 'Done' : 'Change'}</b>
                    </button>
                    <DateFields sel={sel} update={update} />
                    <p className={s.status} data-ok={!problem}>
                      {status}
                      {next && (
                        <button type="button" onClick={() => update(next)}>
                          Try {fmtDate(next.from)} to {fmtDate(next.to)}
                        </button>
                      )}
                    </p>
                  </div>

                  <div className={s.buy}>
                    <p>
                      <b>{peso(car.ratePerDay)}</b> a day
                      {days > 0 && !problem && (
                        <span>
                          {peso(days * car.ratePerDay)} for {plural(days, 'day')}
                        </span>
                      )}
                    </p>
                    <a className={s.cta} href={href(car)}>
                      {problem === 'taken' ? 'See open dates' : 'Book this car'}
                    </a>
                  </div>
                </div>
              </div>
            </>
          ) : (
            <div className={s.empty}>
              <p>{cars.length ? 'No car matches. Try other dates or another type.' : 'No cars are listed yet. Message us and we’ll help you find one.'}</p>
              {cars.length > 0 && (
                <button
                  type="button"
                  className={s.cta}
                  onClick={() => {
                    setType('');
                    setOnlyFree(false);
                  }}
                >
                  Show all cars
                </button>
              )}
              {cars.length > 0 && <DateFields sel={sel} update={update} />}
            </div>
          )}
        </section>

        {list.length > 1 && (
          <section className={s.all} aria-labelledby="all-cars">
            <h2 id="all-cars">{type || onlyFree ? `${plural(list.length, 'car')} that match` : `All ${list.length} cars`}</h2>
            <ul>
              {list.map((c) => {
                const p = problemOf(c);
                return (
                  <li key={c.id}>
                    <a href={href(c)}>
                      <CarSwatch pics={c.pics} backdrop={c.backdrop} />
                      <span className={s.allName}>{c.name}</span>
                      <span className={s.allMeta}>
                        {plural(c.seats, 'seat')}, {c.transmission.toLowerCase()}
                      </span>
                      <span className={s.allPrice}>
                        <b>{peso(c.ratePerDay)}</b> a day
                      </span>
                      {p === 'taken' && <span className={s.allBusy}>Booked on your dates</span>}
                    </a>
                  </li>
                );
              })}
            </ul>
          </section>
        )}

        <footer className={s.foot}>
          <div>
            <p className={s.footName}>{tenant.name}</p>
            {tenant.tagline && <p>{tenant.tagline}</p>}
            {tenant.city && <p>{tenant.city}</p>}
          </div>
          {(handle || tel) && (
            <div className={s.footLinks}>
              {handle && (
                <a href={`https://m.me/${handle}`} target="_blank" rel="noopener noreferrer">
                  Message us on Messenger
                </a>
              )}
              {tel && <a href={`tel:${tel}`}>Call {tenant.phone}</a>}
            </div>
          )}
          <Credits cars={cars} />
        </footer>
      </div>
    </Portal>
  );
}
