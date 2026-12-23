'use client';

import { useCallback, useEffect, useRef, useState, type CSSProperties, type PointerEvent as RPointerEvent } from 'react';
import type { FleetCar, ModelCredit } from '@/lib/fleetModels';
import FleetModel, { prefersReducedMotion } from './FleetModel';
import { PoweredBy } from './Portal';
import s from './fleet.module.css';

export type { FleetCar };

export interface FleetBusy {
  carId: string;
  start: string;
  end: string;
}

export interface FleetTenant {
  name: string;
  tagline: string;
  city: string;
  phone: string;
  messenger: string;
  depositPct: number | null;
}

export const peso = (n: number) => `₱${n.toLocaleString('en-PH')}`;
const pad = (n: number) => String(n).padStart(2, '0');

/* ---------- availability for the coming week (busy times only, no names) ---------- */

function weekStatus(carId: string, busy: FleetBusy[]): 'open' | 'some' {
  const now = Date.now();
  const end = now + 7 * 864e5;
  return busy.some((b) => b.carId === carId && Date.parse(b.start) < end && Date.parse(b.end) > now) ? 'some' : 'open';
}

function StatusPill({ status }: { status: 'open' | 'some' }) {
  return (
    <span className={`${s.pill} ${status === 'open' ? s.pillOpen : s.pillSome}`}>
      {status === 'open' ? 'Open this week' : 'Some dates taken this week'}
    </span>
  );
}

/* ---------- carousel: arrows, swipe, trackpad and keyboard all move one car at a time ---------- */

type Drag = { id: number; x: number; y: number; w: number; axis: 'x' | 'y' | null; t: number };

function Carousel({ cars, busy, base }: { cars: FleetCar[]; busy: FleetBusy[]; base: string }) {
  const [index, setIndex] = useState(0);
  const [dx, setDx] = useState(0);
  const [animate, setAnimate] = useState(false);
  const [ready, setReady] = useState(false);
  const drag = useRef<Drag | null>(null);
  const swiped = useRef(false);
  const wheel = useRef({ acc: 0, until: 0 });
  const strip = useRef<HTMLDivElement>(null);
  const last = cars.length - 1;

  const go = useCallback((i: number) => setIndex(Math.max(0, Math.min(last, i))), [last]);

  // Open on ?car=<id> (coming back from a car page), then animate only user moves.
  useEffect(() => {
    const id = new URLSearchParams(window.location.search).get('car');
    const i = id ? cars.findIndex((c) => c.id === id) : -1;
    if (i > 0) setIndex(i);
    setReady(true);
    const t = requestAnimationFrame(() => setAnimate(!prefersReducedMotion()));
    return () => cancelAnimationFrame(t);
  }, [cars]);

  // Keep the URL on the current car so Back from its page lands here again.
  useEffect(() => {
    const car = cars[index];
    if (!ready || !car) return;
    const q = new URLSearchParams(window.location.search);
    if (q.get('car') === car.id || (index === 0 && !q.get('car'))) return;
    q.set('car', car.id);
    window.history.replaceState(null, '', `${window.location.pathname}?${q}`);
  }, [index, cars, ready]);

  // Center the active name in the strip without scrolling the page.
  useEffect(() => {
    const el = strip.current;
    const btn = el?.children[index] as HTMLElement | undefined;
    if (!el || !btn) return;
    el.scrollTo({ left: btn.offsetLeft - el.clientWidth / 2 + btn.clientWidth / 2, behavior: animate ? 'smooth' : 'auto' });
  }, [index, animate]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (t.closest('input, textarea, select, [contenteditable]')) return;
      if (e.key === 'ArrowRight') go(index + 1);
      else if (e.key === 'ArrowLeft') go(index - 1);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [index, go]);

  const onPointerDown = (e: RPointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    swiped.current = false;
    drag.current = { id: e.pointerId, x: e.clientX, y: e.clientY, w: e.currentTarget.clientWidth, axis: null, t: e.timeStamp };
  };
  const onPointerMove = (e: RPointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    if (!d || d.id !== e.pointerId) return;
    const mx = e.clientX - d.x;
    const my = e.clientY - d.y;
    if (!d.axis) {
      if (Math.abs(mx) < 8 && Math.abs(my) < 8) return;
      d.axis = Math.abs(mx) > Math.abs(my) ? 'x' : 'y';
      if (d.axis === 'x') e.currentTarget.setPointerCapture(e.pointerId);
    }
    if (d.axis !== 'x') return;
    swiped.current = true;
    const edge = (index === 0 && mx > 0) || (index === last && mx < 0);
    setDx(edge ? mx * 0.3 : mx);
  };
  const onPointerUp = (e: RPointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    drag.current = null;
    if (!d || d.id !== e.pointerId || d.axis !== 'x') return;
    const mx = e.clientX - d.x;
    const fast = Math.abs(mx) / Math.max(1, e.timeStamp - d.t) > 0.5;
    if (mx < -Math.min(120, d.w * 0.18) || (fast && mx < -30)) go(index + 1);
    else if (mx > Math.min(120, d.w * 0.18) || (fast && mx > 30)) go(index - 1);
    setDx(0);
  };
  // Two-finger trackpad swipes: one car per gesture.
  const onWheel = (e: React.WheelEvent) => {
    if (Math.abs(e.deltaX) <= Math.abs(e.deltaY)) return;
    const w = wheel.current;
    if (e.timeStamp < w.until) return;
    w.acc += e.deltaX;
    if (Math.abs(w.acc) > 50) {
      go(index + (w.acc > 0 ? 1 : -1));
      w.acc = 0;
      w.until = e.timeStamp + 650;
    }
  };

  const dragging = dx !== 0;
  return (
    <section className={s.carousel} aria-roledescription="carousel" aria-label="Our cars">
      <div
        className={s.viewport}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        onWheel={onWheel}
        onClickCapture={(e) => {
          // A swipe that ends over a link must not open it.
          if (swiped.current) {
            e.preventDefault();
            e.stopPropagation();
            swiped.current = false;
          }
        }}
      >
        <div
          className={s.track}
          style={{
            transform: `translate3d(calc(${-index * 100}% + ${dx}px), 0, 0)`,
            transition: animate && !dragging ? undefined : 'none',
          }}
        >
          {cars.map((car, i) => {
            const near = Math.abs(i - index) <= 1;
            const href = `${base}/fleet/${car.id}`;
            return (
              <article
                key={car.id}
                className={`${s.slide} ${i === index ? s.slideOn : ''}`}
                style={{ '--car': car.color } as CSSProperties}
                aria-roledescription="slide"
                aria-label={`${i + 1} of ${cars.length}: ${car.name}`}
                aria-hidden={i !== index}
              >
                <a href={href} className={s.slideStage} tabIndex={i === index ? 0 : -1} aria-label={`See ${car.name} and book`} draggable={false}>
                  <span className={s.glow} aria-hidden />
                  {car.model && near ? (
                    <FleetModel model={car.model} color={car.color} alt={`${car.name} in 3D`} eager={i === index} />
                  ) : !car.model ? (
                    <span className={s.noModel} aria-hidden>
                      {car.name.split(' ')[0]}
                    </span>
                  ) : null}
                  {car.model?.standIn && <span className={s.standIn}>3D model shows the body type, not the exact car</span>}
                </a>
                <div className={s.slideInfo}>
                  <div>
                    <p className={s.count}>
                      {pad(i + 1)} / {pad(cars.length)}
                    </p>
                    <h2 className={s.h2}>
                      <a href={href} tabIndex={i === index ? 0 : -1} draggable={false}>
                        {car.name}
                      </a>
                    </h2>
                    <p className={s.meta}>
                      {car.type} · {car.year} · {car.seats} seats · {car.transmission} · {car.fuel}
                    </p>
                    <StatusPill status={weekStatus(car.id, busy)} />
                  </div>
                  <div className={s.slideBuy}>
                    <p className={s.rate}>
                      {peso(car.ratePerDay)}
                      <span> / day</span>
                    </p>
                    {car.driverRatePerDay != null && <p className={s.small}>With driver +{peso(car.driverRatePerDay)} a day</p>}
                    <a className={s.btn} href={href} tabIndex={i === index ? 0 : -1} draggable={false}>
                      Check dates and book →
                    </a>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
        <button className={`${s.arrow} ${s.arrowPrev}`} onClick={() => go(index - 1)} disabled={index === 0} aria-label="Previous car">
          ‹
        </button>
        <button className={`${s.arrow} ${s.arrowNext}`} onClick={() => go(index + 1)} disabled={index === last} aria-label="Next car">
          ›
        </button>
      </div>
      <div className={s.strip} ref={strip} role="tablist" aria-label="Choose a car">
        {cars.map((c, i) => (
          <button
            key={c.id}
            role="tab"
            aria-selected={i === index}
            className={`${s.thumb} ${i === index ? s.thumbOn : ''}`}
            style={{ '--car': c.color } as CSSProperties}
            onClick={() => go(i)}
          >
            <span className={s.cardDot} />
            <span className={s.thumbName}>{c.name}</span>
            <span className={s.thumbRate}>{peso(c.ratePerDay)}</span>
          </button>
        ))}
      </div>
    </section>
  );
}

/* ---------- sections ---------- */

function Steps({ tenant }: { tenant: FleetTenant }) {
  const steps = [
    ['Pick a car', 'Swipe through the fleet, turn each car around in 3D.'],
    ['Choose your dates', 'The price updates as you pick, and taken dates are greyed out.'],
    [
      'Send your request',
      tenant.depositPct
        ? `The owner confirms, then a ${tenant.depositPct}% deposit holds the car.`
        : 'The owner confirms your booking and the dates are held for you.',
    ],
  ];
  return (
    <section className={s.block}>
      <p className={s.eyebrow}>How booking works</p>
      <div className={s.steps}>
        {steps.map(([t, d], i) => (
          <div key={t} className={s.step}>
            <span className={s.stepNo}>{pad(i + 1)}</span>
            <h3 className={s.h3}>{t}</h3>
            <p className={s.small}>{d}</p>
          </div>
        ))}
      </div>
    </section>
  );
}

function Contact({ tenant }: { tenant: FleetTenant }) {
  const handle = tenant.messenger.replace(/[^A-Za-z0-9._-]/g, '');
  const tel = tenant.phone.replace(/[^0-9+]/g, '');
  if (!handle && !tel) return null;
  return (
    <section className={`${s.block} ${s.contact}`}>
      <h2 className={s.h2}>Questions before you book?</h2>
      <div className={s.ctaRow}>
        {handle && (
          <a className={s.btnGhost} href={`https://m.me/${handle}`} target="_blank" rel="noopener noreferrer">
            Message on Messenger
          </a>
        )}
        {tel && (
          <a className={s.btnGhost} href={`tel:${tel}`}>
            Call {tenant.phone}
          </a>
        )}
      </div>
    </section>
  );
}

export function Credits({ credits }: { credits: ModelCredit[] }) {
  return (
    <footer className={s.credits}>
      {credits.length > 0 && (
        <>
          <p className={s.small}>3D models</p>
          <ul>
            {credits.map((c) => (
              <li key={c.source} className={s.tiny}>
                “
                <a href={c.source} target="_blank" rel="noopener noreferrer">
                  {c.title}
                </a>
                ” by {c.author}, licensed under{' '}
                <a href={c.licenseUrl} target="_blank" rel="noopener noreferrer">
                  {c.license}
                </a>
                .
              </li>
            ))}
          </ul>
        </>
      )}
      {credits.some((c) => !c.source.includes('KhronosGroup')) && (
        <p className={s.tiny}>Car makers’ names and badges belong to their owners. Models are shown for illustration only.</p>
      )}
      <PoweredBy />
    </footer>
  );
}

/* ---------- page ---------- */

export default function FleetShowcase({
  tenant,
  cars,
  busy,
  base,
}: {
  tenant: FleetTenant;
  cars: FleetCar[];
  busy: FleetBusy[];
  base: string;
}) {
  // Cars with their real make-and-model file come first (the most detailed 3D), then body-type
  // stand-ins, then cars with no model. Within each group the owner's own order is kept.
  const rank = (c: FleetCar) => (c.model && !c.model.standIn ? 0 : c.model ? 1 : 2);
  const ordered = cars.map((c, i) => ({ c, i })).sort((a, b) => rank(a.c) - rank(b.c) || a.i - b.i).map((x) => x.c);

  const credits: ModelCredit[] = [];
  for (const c of ordered) {
    const cr = c.model?.credit;
    if (cr?.source && !credits.some((x) => x.source === cr.source)) credits.push(cr);
  }
  const minRate = cars.length ? Math.min(...cars.map((c) => c.ratePerDay)) : 0;

  return (
    <div className={s.root}>
      <nav className={s.nav}>
        <a href={base || '/'} className={s.navName}>
          {tenant.name}
        </a>
        <span className={s.navLinks}>
          <a href={`${base}/account`} className={s.navGhost}>
            My account
          </a>
          <a href={base || '/'} className={s.navBtn}>
            All rentals
          </a>
        </span>
      </nav>
      <header className={s.head}>
        <div>
          {tenant.city && <p className={s.eyebrow}>{tenant.city}</p>}
          <h1 className={s.h1}>{tenant.name}</h1>
        </div>
        <p className={s.small}>
          {cars.length} {cars.length === 1 ? 'car' : 'cars'}
          {minRate > 0 && <> · from {peso(minRate)} a day</>} · swipe or use the arrows, tap a car to book
        </p>
      </header>
      {ordered.length > 0 ? (
        <Carousel cars={ordered} busy={busy} base={base} />
      ) : (
        <p className={`${s.block} ${s.small}`}>No cars are listed yet.</p>
      )}
      <Steps tenant={tenant} />
      <Contact tenant={tenant} />
      <Credits credits={credits} />
    </div>
  );
}
