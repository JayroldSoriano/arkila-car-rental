'use client';

import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type PointerEvent as RPointerEvent,
} from 'react';
import type { BusyRange, PublicTenant } from '@/lib/types';
import { css, type Rgb, type StagedCar } from '@/lib/showroom';
import { fmtDate, fmtTime, manilaToday, rentalDays } from '@/lib/time';
import { nextOpenDates, tripProblem } from '@/lib/trip';
import FleetModel, { prefersReducedMotion } from './FleetModel';
import { CarSwatch, Credits, modelWord, peso, plural, specLine } from './carBits';
import Portal from './Portal';
import { TIMES, useDates, type DateSel } from './useDates';
import s from './showroom.module.css';

const useIsoLayoutEffect = typeof window === 'undefined' ? useEffect : useLayoutEffect;
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const mix = (a: Rgb, b: Rgb, t: number): Rgb => [0, 1, 2].map((i) => Math.round(a[i] + (b[i] - a[i]) * t)) as Rgb;

/* ---------- the deck ---------- */

/**
 * One car at a time on a full-width stage. Everything follows one number, the deck position: which car is
 * in front, how far the next one has come in, and the backdrop color between the two. A finger, the
 * trackpad, the arrow keys and the picker below all move that number.
 */
function Deck({
  cars,
  index,
  onIndex,
  href,
  children,
}: {
  cars: StagedCar[];
  index: number;
  onIndex: (i: number) => void;
  href: (c: StagedCar) => string;
  children: React.ReactNode;
}) {
  const root = useRef<HTMLDivElement>(null);
  const slides = useRef<(HTMLAnchorElement | null)[]>([]);
  const words = useRef<(HTMLSpanElement | null)[]>([]);
  const pos = useRef(index);
  const vel = useRef(0);
  const target = useRef(index);
  const raf = useRef(0);
  const drag = useRef<{ id: number; x: number; y: number; at: number; axis: 'x' | 'y' | null; trail: { x: number; t: number }[] } | null>(null);
  const swiped = useRef(false);
  const [in3d, setIn3d] = useState<string | null>(null);
  const [ready3d, setReady3d] = useState(false);
  const car = cars[index];
  const last = cars.length - 1;

  const width = () => root.current?.clientWidth ?? 1;
  const step = () => width() * (width() < 760 ? 0.76 : 0.56);

  const paint = useCallback(() => {
    const el = root.current;
    if (!el) return;
    const p = pos.current;
    const w = width();
    const st = step();
    const i = clamp(Math.floor(p), 0, Math.max(0, cars.length - 1));
    const j = Math.min(i + 1, cars.length - 1);
    if (cars[i]) (el.closest(`.${s.stage}`) as HTMLElement | null)?.style.setProperty('--wall', css(mix(cars[i].backdrop.wall, cars[j].backdrop.wall, clamp(p - i, 0, 1))));
    slides.current.forEach((a, n) => {
      if (!a) return;
      const d = n - p;
      const far = Math.min(1, Math.abs(d));
      a.style.visibility = Math.abs(d) > 1.8 ? 'hidden' : '';
      a.style.zIndex = String(10 - Math.round(Math.abs(d) * 4));
      a.style.transform = `translate3d(${d * st}px, ${far * -6}%, 0) scale(${1 - far * 0.46})`;
    });
    words.current.forEach((b, n) => {
      if (!b) return;
      const d = n - p;
      b.style.visibility = Math.abs(d) >= 0.98 ? 'hidden' : '';
      b.style.opacity = String(Math.max(0, 1 - Math.abs(d) * 1.5));
      // The name travels further than its car, so it reads as painted on the wall behind.
      b.style.transform = `translate3d(calc(-50% + ${d * w * 0.95}px), -50%, 0)`;
    });
  }, [cars]);

  const run = useCallback(() => {
    cancelAnimationFrame(raf.current);
    let t0 = performance.now();
    const tick = (t: number) => {
      const dt = Math.min(0.032, (t - t0) / 1000);
      t0 = t;
      const x = target.current - pos.current;
      vel.current += (x * 210 - vel.current * 27) * dt;
      pos.current += vel.current * dt;
      if (Math.abs(x) < 0.001 && Math.abs(vel.current) < 0.01) {
        pos.current = target.current;
        vel.current = 0;
        paint();
        return;
      }
      paint();
      raf.current = requestAnimationFrame(tick);
    };
    raf.current = requestAnimationFrame(tick);
  }, [paint]);

  // A new list (a filter) puts its car in front at once; a new index in the same list slides there.
  const list = useRef(cars);
  useIsoLayoutEffect(() => {
    target.current = index;
    setIn3d(null);
    setReady3d(false);
    if (list.current !== cars || prefersReducedMotion()) {
      list.current = cars;
      pos.current = index;
      vel.current = 0;
      cancelAnimationFrame(raf.current);
      paint();
    } else if (!drag.current?.axis) run();
  }, [index, cars, paint, run]);

  useEffect(() => {
    paint();
    const ro = new ResizeObserver(paint);
    if (root.current) ro.observe(root.current);
    return () => {
      ro.disconnect();
      cancelAnimationFrame(raf.current);
    };
  }, [paint]);

  // On a touch screen the deck leans once, to show that it moves.
  useEffect(() => {
    if (cars.length < 2 || prefersReducedMotion() || !window.matchMedia('(pointer: coarse)').matches) return;
    const t = setTimeout(() => {
      if (drag.current || pos.current !== target.current) return;
      vel.current = pos.current < cars.length - 1 ? 3.4 : -3.4;
      run();
    }, 1100);
    return () => clearTimeout(t);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const go = useCallback(
    (to: number) => {
      const n = clamp(to, 0, last);
      if (n !== index) onIndex(n);
      else {
        target.current = n;
        run();
      }
    },
    [index, last, onIndex, run],
  );

  const onDown = (e: RPointerEvent) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    if (in3d || (e.target as HTMLElement).closest('button')) return;
    swiped.current = false;
    drag.current = { id: e.pointerId, x: e.clientX, y: e.clientY, at: pos.current, axis: null, trail: [{ x: e.clientX, t: e.timeStamp }] };
  };
  const onMove = (e: RPointerEvent) => {
    const d = drag.current;
    if (!d || d.id !== e.pointerId) return;
    const dx = e.clientX - d.x;
    const dy = e.clientY - d.y;
    if (!d.axis) {
      if (Math.hypot(dx, dy) < 8) return;
      d.axis = Math.abs(dx) > Math.abs(dy) ? 'x' : 'y';
      if (d.axis === 'y') {
        drag.current = null;
        return;
      }
      swiped.current = true;
      d.at = pos.current;
      cancelAnimationFrame(raf.current);
      root.current?.setPointerCapture(e.pointerId);
    }
    d.trail.push({ x: e.clientX, t: e.timeStamp });
    if (d.trail.length > 6) d.trail.shift();
    let p = d.at - dx / step();
    if (p < 0) p *= 0.3;
    if (p > last) p = last + (p - last) * 0.3;
    pos.current = p;
    paint();
  };
  const onUp = (e: RPointerEvent) => {
    const d = drag.current;
    drag.current = null;
    if (!d?.axis || d.id !== e.pointerId) return;
    const a = d.trail[0];
    const dt = e.timeStamp - a.t;
    const v = dt > 0 && dt < 250 ? -(e.clientX - a.x) / dt : 0; // px per ms, forward is positive
    vel.current = (v * 1000) / step();
    const from = Math.round(d.at);
    let to = Math.round(pos.current + vel.current * 0.14);
    if (to === from && Math.abs(v) > 0.4) to = from + Math.sign(v);
    go(clamp(to, from - 3, from + 3));
  };

  // Trackpads: one sideways scroll moves one car.
  useEffect(() => {
    const el = root.current;
    if (!el) return;
    let sum = 0;
    let until = 0;
    const onWheel = (e: WheelEvent) => {
      if (Math.abs(e.deltaX) <= Math.abs(e.deltaY)) return;
      e.preventDefault();
      if (e.timeStamp < until) return;
      sum += e.deltaX;
      if (Math.abs(sum) > 50) {
        go(target.current + Math.sign(sum));
        sum = 0;
        until = e.timeStamp + 550;
      }
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [go]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
      if (e.metaKey || e.ctrlKey || e.altKey || window.scrollY > window.innerHeight * 0.6) return;
      if ((e.target as HTMLElement).closest?.('input, select, textarea, model-viewer, [role=dialog]')) return;
      e.preventDefault();
      go(target.current + (e.key === 'ArrowRight' ? 1 : -1));
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [go]);

  const show3d = in3d === car.id && car.model;

  return (
    <div
      ref={root}
      className={s.deck}
      role="group"
      aria-roledescription="carousel"
      aria-label="Our cars"
      onPointerDown={onDown}
      onPointerMove={onMove}
      onPointerUp={onUp}
      onPointerCancel={onUp}
      onClickCapture={(e) => {
        if (!swiped.current) return;
        swiped.current = false;
        e.preventDefault();
        e.stopPropagation();
      }}
    >
      {cars.map((c, i) => {
        const word = modelWord(c.name);
        const near = Math.abs(i - index) <= 2;
        const on = i === index;
        return (
          <div key={c.id} className={s.slot}>
            <span
              ref={(el) => {
                words.current[i] = el;
              }}
              className={s.word}
              style={{ '--len': Math.max(4, word.length), visibility: on ? undefined : 'hidden' } as CSSProperties}
              aria-hidden
            >
              {word}
            </span>
            <a
              ref={(el) => {
                slides.current[i] = el;
              }}
              className={`${s.slide} ${show3d && ready3d && on ? s.slideGone : ''}`}
              style={{ visibility: on ? undefined : 'hidden' }}
              href={href(c)}
              tabIndex={on ? 0 : -1}
              aria-hidden={!on}
              aria-label={`${c.name}, ${peso(c.ratePerDay)} a day. See and book`}
              draggable={false}
              onClick={(e) => {
                // A neighbor at the edge comes to the front first.
                if (on) return;
                e.preventDefault();
                go(i);
              }}
            >
              {near && (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={c.pics.hero} alt="" width={1200} height={631} draggable={false} fetchPriority={on ? 'high' : 'low'} decoding="async" />
              )}
            </a>
          </div>
        );
      })}

      {show3d && car.model && (
        <div className={`${s.live3d} ${ready3d ? s.live3dOn : ''}`}>
          <FleetModel model={car.model} color={car.color} alt={`${car.name} in 3D`} eager interactive onReady={() => setReady3d(true)} />
        </div>
      )}

      {cars.length > 1 && (
        <>
          <button type="button" className={`${s.arrow} ${s.arrowPrev}`} onClick={() => go(index - 1)} disabled={index === 0} aria-label="Previous car">
            <svg viewBox="0 0 24 24" aria-hidden>
              <path d="M15 5l-7 7 7 7" />
            </svg>
          </button>
          <button type="button" className={`${s.arrow} ${s.arrowNext}`} onClick={() => go(index + 1)} disabled={index === last} aria-label="Next car">
            <svg viewBox="0 0 24 24" aria-hidden>
              <path d="M9 5l7 7-7 7" />
            </svg>
          </button>
        </>
      )}

      {car.model && !car.model.standIn && (
        <button
          type="button"
          className={s.turn}
          onClick={() => {
            setReady3d(false);
            setIn3d(show3d ? null : car.id);
          }}
        >
          <svg viewBox="0 0 24 24" aria-hidden>
            <path d="M12 3l8 4.5v9L12 21l-8-4.5v-9L12 3zM4 7.5l8 4.5 8-4.5M12 12v9" />
          </svg>
          {show3d ? (ready3d ? 'Close 3D' : 'Loading 3D…') : 'Turn it in 3D'}
        </button>
      )}
      {children}
    </div>
  );
}

/* ---------- picker: every car on its own backdrop, the chosen one marked ---------- */

function Picker({ cars, index, onIndex, isFree }: { cars: StagedCar[]; index: number; onIndex: (i: number) => void; isFree: (c: StagedCar) => boolean }) {
  const strip = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = strip.current;
    const on = el?.children[index] as HTMLElement | undefined;
    if (!el || !on) return;
    el.scrollTo({ left: on.offsetLeft - (el.clientWidth - on.clientWidth) / 2, behavior: prefersReducedMotion() ? 'auto' : 'smooth' });
  }, [index, cars]);
  return (
    <div ref={strip} className={s.picker} role="group" aria-label="Pick a car">
      {cars.map((c, i) => (
        <button
          key={c.id}
          type="button"
          className={`${s.pick} ${i === index ? s.pickOn : ''} ${isFree(c) ? '' : s.pickBusy}`}
          onClick={() => onIndex(i)}
          aria-current={i === index}
          aria-label={`${c.name}${isFree(c) ? '' : ', booked on your dates'}`}
        >
          <CarSwatch pics={c.pics} backdrop={c.backdrop} />
          <span className={s.pickName}>{modelWord(c.name)}</span>
        </button>
      ))}
    </div>
  );
}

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
