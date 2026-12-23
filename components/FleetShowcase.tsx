'use client';

import { useCallback, useEffect, useRef, useState, type CSSProperties, type PointerEvent as RPointerEvent, type RefObject } from 'react';
import type { FleetCar, ModelCredit, ResolvedModel } from '@/lib/fleetModels';
import FleetModel, { loadModelViewer, prefersReducedMotion, tintOnLoad, type ModelEl } from './FleetModel';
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

const MAKES = ['toyota', 'honda', 'mitsubishi', 'nissan', 'suzuki', 'ford', 'hyundai', 'kia', 'isuzu', 'mazda', 'chevrolet', 'geely', 'mg', 'byd', 'chery', 'subaru', 'foton', 'gac', 'jetour', 'changan'];

/** The word painted big behind the car: "Toyota Fortuner 2.8 Q" -> "Fortuner". */
export function modelWord(name: string): string {
  const w = name.trim().split(/\s+/);
  return (w.length > 1 && MAKES.includes(w[0].toLowerCase()) ? w[1] : w[0]) || name;
}

/** The car's model name, set huge behind it on the showroom floor. */
export function BigName({ name }: { name: string }) {
  const word = modelWord(name);
  return (
    <span className={s.bigName} style={{ '--len': Math.max(4, word.length) } as CSSProperties} aria-hidden>
      {word}
    </span>
  );
}

/* ---------- opening scene: the lead car turns as you scroll through three lines (restored from the first fleet page) ---------- */

type Scene = { tick: () => void };
const scenes = new Set<Scene>();
let raf = 0;

function loop() {
  scenes.forEach((sc) => sc.tick());
  raf = scenes.size ? requestAnimationFrame(loop) : 0;
}
function addScene(sc: Scene) {
  scenes.add(sc);
  if (!raf) raf = requestAnimationFrame(loop);
  return () => {
    scenes.delete(sc);
  };
}

/** 0 when the section's top reaches the top of the screen, 1 when its bottom reaches the bottom. */
function progressOf(el: HTMLElement): number | null {
  const r = el.getBoundingClientRect();
  if (r.bottom < -50 || r.top > window.innerHeight + 50) return null;
  const span = r.height - window.innerHeight;
  if (span <= 0) return 0.5;
  return Math.min(1, Math.max(0, -r.top / span));
}

type Orbit = { from: number; to: number; phi: number; radius: string };

function ModelStage({
  model,
  color,
  alt,
  sectionRef,
  orbit,
  eager,
  onProgress,
}: {
  model: ResolvedModel;
  color?: string;
  alt: string;
  sectionRef: RefObject<HTMLElement | null>;
  orbit: Orbit;
  eager?: boolean;
  onProgress?: (p: number) => void;
}) {
  const host = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = host.current;
    const section = sectionRef.current;
    if (!el || !section) return;
    const reduced = prefersReducedMotion();
    const mv = document.createElement('model-viewer') as ModelEl;
    const set = (k: string, v: string) => mv.setAttribute(k, v);
    set('alt', alt);
    set('camera-orbit', `${orbit.from}deg ${orbit.phi}deg ${orbit.radius}`);
    set('field-of-view', '26deg');
    set('disable-zoom', '');
    set('disable-pan', '');
    set('disable-tap', '');
    set('interaction-prompt', 'none');
    set('shadow-intensity', '1.1');
    set('shadow-softness', '0.9');
    set('exposure', '1.05');
    set('environment-image', 'neutral');
    set('interpolation-decay', '60');
    set('loading', eager ? 'eager' : 'lazy');
    mv.className = s.mv;
    el.appendChild(mv);
    let alive = true;
    tintOnLoad(mv, model, color);
    loadModelViewer().then(() => {
      if (alive) mv.src = model.src;
    });

    let current = orbit.from;
    let lastP = -1;
    const remove = addScene({
      tick() {
        const p = progressOf(section);
        if (p === null) return;
        if (p !== lastP) {
          lastP = p;
          onProgress?.(p);
        }
        const target = orbit.from + (orbit.to - orbit.from) * p;
        current = reduced ? target : current + (target - current) * 0.07;
        if (Math.abs(target - current) < 0.01) current = target;
        mv.cameraOrbit = `${current.toFixed(2)}deg ${orbit.phi}deg ${orbit.radius}`;
      },
    });
    return () => {
      alive = false;
      remove();
      mv.remove();
    };
    // The stage is built once; props don't change after the first render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return <div ref={host} className={s.stage} />;
}

function Hero({ tenant, cars, base }: { tenant: FleetTenant; cars: FleetCar[]; base: string }) {
  const ref = useRef<HTMLElement>(null);
  const lead = cars.find((c) => c.model);
  const minRate = cars.length ? Math.min(...cars.map((c) => c.ratePerDay)) : 0;

  const onProgress = (p: number) => {
    const el = ref.current;
    if (!el) return;
    el.style.setProperty('--p', p.toFixed(4));
    const step = p < 0.34 ? '0' : p < 0.67 ? '1' : '2';
    if (el.dataset.step !== step) el.dataset.step = step;
  };

  // Without a 3D model nothing drives the scene, so keep the text steps moving on scroll anyway.
  useEffect(() => {
    if (lead?.model) return;
    const el = ref.current;
    if (!el) return;
    return addScene({
      tick() {
        const p = progressOf(el);
        if (p !== null) onProgress(p);
      },
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <section ref={ref} className={s.hero} data-step="0" style={{ '--car': lead?.color ?? '#888' } as CSSProperties}>
      <div className={s.sticky}>
        <div className={s.heroGlow} aria-hidden />
        {lead?.model && (
          <ModelStage
            model={lead.model}
            color={lead.color}
            alt={`${lead.name} in 3D`}
            sectionRef={ref}
            orbit={{ from: -35, to: 325, phi: 76, radius: '105%' }}
            eager
            onProgress={onProgress}
          />
        )}
        <div className={s.heroText}>
          <div className={`${s.layer} ${s.layer0}`}>
            {tenant.city && <p className={s.eyebrow}>{tenant.city}</p>}
            <h1 className={s.heroH1}>{tenant.name}</h1>
            {tenant.tagline && <p className={s.lede}>{tenant.tagline}</p>}
          </div>
          <div className={`${s.layer} ${s.layer1}`}>
            <p className={s.eyebrow}>The fleet</p>
            <h2 className={s.heroH1}>
              {cars.length} {cars.length === 1 ? 'car' : 'cars'} ready to book
            </h2>
            {minRate > 0 && <p className={s.lede}>From {peso(minRate)} a day</p>}
          </div>
          <div className={`${s.layer} ${s.layer2}`}>
            <p className={s.eyebrow}>Book in a minute</p>
            <h2 className={s.heroH1}>Pick a car. See open dates. Send your request.</h2>
            <div className={`${s.ctaRow} ${s.heroCta}`}>
              <a className={s.btn} href="#fleet">
                See the fleet
              </a>
              <a className={s.btnGhost} href={base || '/'}>
                Go to booking page
              </a>
            </div>
          </div>
        </div>
        <div className={s.progress} aria-hidden>
          <span />
        </div>
        <p className={s.scrollHint} aria-hidden>
          Scroll
        </p>
      </div>
    </section>
  );
}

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

/** Seats, gearbox, fuel and year as a row of labelled readouts. */
export function SpecPlate({ car }: { car: FleetCar }) {
  const specs: [string, string][] = [
    ['Seats', car.seats ? String(car.seats) : ''],
    ['Gearbox', car.transmission],
    ['Fuel', car.fuel],
    ['Year', car.year ? String(car.year) : ''],
  ];
  return (
    <dl className={s.specs}>
      {specs
        .filter(([, v]) => v)
        .map(([k, v]) => (
          <div key={k}>
            <dt>{k}</dt>
            <dd>{v}</dd>
          </div>
        ))}
    </dl>
  );
}

/* ---------- showroom: one car at a time; arrows, swipe, trackpad and keyboard move one car ---------- */

type Drag = { id: number; x: number; y: number; w: number; axis: 'x' | 'y' | null; t: number };

function Showroom({ cars, busy, base }: { cars: FleetCar[]; busy: FleetBusy[]; base: string }) {
  const [index, setIndex] = useState(0);
  const [dx, setDx] = useState(0);
  const [animate, setAnimate] = useState(false);
  const [ready, setReady] = useState(false);
  // 3D models load only once the showroom is on screen or about to be.
  const [armed, setArmed] = useState(false);
  const section = useRef<HTMLElement>(null);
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

  useEffect(() => {
    const el = section.current;
    if (!el) return;
    const io = new IntersectionObserver(
      ([e]) => {
        if (e.isIntersecting) {
          setArmed(true);
          io.disconnect();
        }
      },
      { rootMargin: '100% 0px' },
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);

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
  const current = cars[index];
  return (
    <section ref={section} id="fleet" className={s.showroom} aria-roledescription="carousel" aria-label="Our cars">
      <header className={s.showHead}>
        <div>
          <p className={s.eyebrow}>The showroom</p>
          <h2 className={s.showTitle}>Pick your car</h2>
        </div>
        <p className={s.counter} aria-live="polite">
          <b>{pad(index + 1)}</b>
          <span> / {pad(cars.length)}</span>
        </p>
      </header>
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
            const near = armed && Math.abs(i - index) <= 1;
            const on = i === index;
            const href = `${base}/fleet/${car.id}`;
            return (
              <article
                key={car.id}
                className={`${s.slide} ${on ? s.slideOn : ''}`}
                style={{ '--car': car.color } as CSSProperties}
                aria-roledescription="slide"
                aria-label={`${i + 1} of ${cars.length}: ${car.name}`}
                aria-hidden={!on}
              >
                <a href={href} className={s.slideStage} tabIndex={on ? 0 : -1} aria-label={`See ${car.name} and book`} draggable={false}>
                  <span className={s.floor} aria-hidden />
                  <BigName name={car.name} />
                  {car.model && near ? (
                    <FleetModel model={car.model} color={car.color} alt={`${car.name} in 3D`} eager />
                  ) : !car.model ? (
                    <span className={s.noModel} aria-hidden>
                      {modelWord(car.name)}
                    </span>
                  ) : null}
                  {car.model?.standIn && <span className={s.standIn}>3D model shows the body type, not the exact car</span>}
                </a>
                <div className={s.slideInfo}>
                  <div className={s.slideText}>
                    <p className={s.kicker}>
                      {car.type}
                      {car.colorName && (
                        <>
                          <i className={s.dot} style={{ background: car.color }} />
                          {car.colorName}
                        </>
                      )}
                    </p>
                    <h3 className={s.carName}>
                      <a href={href} tabIndex={on ? 0 : -1} draggable={false}>
                        {car.name}
                      </a>
                    </h3>
                    <SpecPlate car={car} />
                  </div>
                  <div className={s.slideBuy}>
                    <StatusPill status={weekStatus(car.id, busy)} />
                    <p className={s.rate}>
                      {peso(car.ratePerDay)}
                      <span> a day</span>
                    </p>
                    {car.driverRatePerDay != null && <p className={s.tiny}>With driver +{peso(car.driverRatePerDay)} a day</p>}
                    <a className={s.btn} href={href} tabIndex={on ? 0 : -1} draggable={false}>
                      Check dates and book
                    </a>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
        <button className={`${s.arrow} ${s.arrowPrev}`} onClick={() => go(index - 1)} disabled={index === 0} aria-label="Previous car">
          <svg viewBox="0 0 24 24" aria-hidden>
            <path d="M15 5l-7 7 7 7" />
          </svg>
        </button>
        <button className={`${s.arrow} ${s.arrowNext}`} onClick={() => go(index + 1)} disabled={index === last} aria-label="Next car">
          <svg viewBox="0 0 24 24" aria-hidden>
            <path d="M9 5l7 7-7 7" />
          </svg>
        </button>
      </div>
      <div className={s.lane} aria-hidden>
        <span style={{ width: `${((index + 1) / cars.length) * 100}%` }} />
      </div>
      <div className={s.strip} ref={strip} role="tablist" aria-label={`Choose a car${current ? `, now showing ${current.name}` : ''}`}>
        {cars.map((c, i) => (
          <button
            key={c.id}
            role="tab"
            aria-selected={i === index}
            className={`${s.thumb} ${i === index ? s.thumbOn : ''}`}
            onClick={() => go(i)}
          >
            <span className={s.thumbType}>{c.type}</span>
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
    ['Pick a car', 'Swipe through the showroom and turn each car around in 3D.'],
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
      <ol className={s.steps}>
        {steps.map(([t, d], i) => (
          <li key={t} className={s.step}>
            <span className={s.stepNo}>{pad(i + 1)}</span>
            <h3 className={s.h3}>{t}</h3>
            <p className={s.small}>{d}</p>
          </li>
        ))}
      </ol>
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
          <p className={s.creditsHead}>3D models</p>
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

  return (
    <div className={s.root}>
      <nav className={s.navFloat}>
        <a href={base || '/'} className={s.navName}>
          {tenant.name}
        </a>
        <span className={s.navLinks}>
          <a href={`${base}/account`} className={s.navGhost}>
            My account
          </a>
          <a href={base || '/'} className={s.navBtn}>
            Book now
          </a>
        </span>
      </nav>
      <Hero tenant={tenant} cars={ordered} base={base} />
      {ordered.length > 0 ? (
        <Showroom cars={ordered} busy={busy} base={base} />
      ) : (
        <p className={`${s.block} ${s.small}`}>No cars are listed yet.</p>
      )}
      <Steps tenant={tenant} />
      <Contact tenant={tenant} />
      <Credits credits={credits} />
    </div>
  );
}
