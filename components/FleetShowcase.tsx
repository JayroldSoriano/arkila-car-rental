'use client';

import { useEffect, useRef, type CSSProperties, type RefObject } from 'react';
import type { ModelCredit, ResolvedModel } from '@/lib/fleetModels';
import { PoweredBy } from './Portal';
import s from './fleet.module.css';

export interface FleetCar {
  id: string;
  name: string;
  year: number;
  type: string;
  transmission: string;
  fuel: string;
  seats: number;
  color: string;
  colorName: string;
  ratePerDay: number;
  driverRatePerDay: number | null;
  features: string[];
  model: ResolvedModel | null;
}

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

const peso = (n: number) => `₱${n.toLocaleString('en-PH')}`;
const pad = (n: number) => String(n).padStart(2, '0');
/** Cars that get their own pinned, scroll-turned chapter. The rest show in the grid only. */
const MAX_CHAPTERS = 6;

/* ---------- scroll engine: one rAF loop for every pinned scene, eased like a camera on a spring ---------- */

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

function prefersReducedMotion() {
  return typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/* ---------- <model-viewer>, created by hand so no JSX typings are needed ---------- */

let viewerReady: Promise<void> | null = null;
function loadModelViewer() {
  viewerReady ??= import('@google/model-viewer').then(() => {
    const C = customElements.get('model-viewer') as unknown as { meshoptDecoderLocation?: string } | undefined;
    // Same empty file the car page uses: it switches on model-viewer's bundled meshopt decoder.
    if (C && !C.meshoptDecoderLocation) C.meshoptDecoderLocation = '/meshopt-ready.js';
  });
  return viewerReady;
}

type Orbit = { from: number; to: number; phi: number; radius: string };

type ModelEl = HTMLElement & {
  cameraOrbit: string;
  src: string;
  model?: { materials: { name: string; pbrMetallicRoughness: { setBaseColorFactor(c: [number, number, number, number]): void } }[] };
};

/** '#c9ccd1' -> linear RGBA, the color space glTF base colors use. */
function hexToLinear(hex: string): [number, number, number, number] | null {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return null;
  const n = parseInt(m[1], 16);
  const lin = (v: number) => {
    const c = v / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  return [lin((n >> 16) & 255), lin((n >> 8) & 255), lin(n & 255), 1];
}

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
    const rgba = model.tint && color ? hexToLinear(color) : null;
    if (rgba) {
      mv.addEventListener('load', () => {
        mv.model?.materials.find((m) => m.name === 'Paint')?.pbrMetallicRoughness.setBaseColorFactor(rgba);
      });
    }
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
    // The stage is built once per car; props don't change after the first render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return <div ref={host} className={s.stage} />;
}

/* ---------- reveal on scroll ---------- */

function useReveal(root: RefObject<HTMLElement | null>) {
  useEffect(() => {
    const el = root.current;
    if (!el) return;
    const items = Array.from(el.querySelectorAll<HTMLElement>('[data-reveal]'));
    if (prefersReducedMotion() || !('IntersectionObserver' in window)) {
      items.forEach((i) => i.classList.add(s.in));
      return;
    }
    const io = new IntersectionObserver(
      (entries) => {
        entries.forEach((e) => {
          if (e.isIntersecting) {
            e.target.classList.add(s.in);
            io.unobserve(e.target);
          }
        });
      },
      { rootMargin: '0px 0px -12% 0px', threshold: 0.12 },
    );
    items.forEach((i) => io.observe(i));
    return () => io.disconnect();
  }, [root]);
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

/* ---------- sections ---------- */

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
        <div className={s.glow} aria-hidden />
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
            <h1 className={s.h1}>{tenant.name}</h1>
            {tenant.tagline && <p className={s.lede}>{tenant.tagline}</p>}
          </div>
          <div className={`${s.layer} ${s.layer1}`}>
            <p className={s.eyebrow}>The fleet</p>
            <h2 className={s.h1}>
              {cars.length} {cars.length === 1 ? 'car' : 'cars'} ready to book
            </h2>
            {minRate > 0 && <p className={s.lede}>From {peso(minRate)} a day</p>}
          </div>
          <div className={`${s.layer} ${s.layer2}`}>
            <p className={s.eyebrow}>Book in a minute</p>
            <h2 className={s.h1}>Pick a car. See open dates. Send your request.</h2>
            <div className={s.ctaRow}>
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

function Chapter({
  car,
  index,
  total,
  busy,
  base,
}: {
  car: FleetCar;
  index: number;
  total: number;
  busy: FleetBusy[];
  base: string;
}) {
  const ref = useRef<HTMLElement>(null);
  const flip = index % 2 === 1;
  const onProgress = (p: number) => ref.current?.style.setProperty('--p', p.toFixed(4));

  return (
    <section
      ref={ref}
      className={`${s.chapter} ${flip ? s.flip : ''}`}
      style={{ '--car': car.color } as CSSProperties}
      aria-label={car.name}
    >
      <div className={s.sticky}>
        <div className={s.glow} aria-hidden />
        <div className={s.chapterGrid}>
          <div className={s.chapterText}>
            <p className={s.count}>
              {pad(index + 1)} / {pad(total)}
            </p>
            <h2 className={s.h2}>{car.name}</h2>
            <p className={s.meta}>
              {car.type} · {car.year} · {car.seats} seats · {car.transmission} · {car.fuel}
            </p>
            <p className={s.rate}>
              {peso(car.ratePerDay)}
              <span> / day self-drive</span>
            </p>
            {car.driverRatePerDay != null && (
              <p className={s.small}>With driver: add {peso(car.driverRatePerDay)} a day</p>
            )}
            {car.features.length > 0 && (
              <ul className={s.chips}>
                {car.features.slice(0, 4).map((f) => (
                  <li key={f}>{f}</li>
                ))}
              </ul>
            )}
            <div className={s.chapterFoot}>
              <StatusPill status={weekStatus(car.id, busy)} />
              <span className={s.swatch}>
                <i style={{ background: car.color }} /> {car.colorName}
              </span>
            </div>
            <a className={s.btn} href={`${base}/cars/${car.id}`}>
              Check dates and book
            </a>
          </div>
          <div className={s.chapterModel}>
            {car.model ? (
              <ModelStage
                model={car.model}
                color={car.color}
                alt={`${car.name} in 3D`}
                sectionRef={ref}
                orbit={{ from: flip ? 210 : -30, to: flip ? 30 : 150, phi: 72, radius: '100%' }}
                onProgress={onProgress}
              />
            ) : (
              <div className={s.noModel} aria-hidden>
                {car.name.split(' ')[0]}
              </div>
            )}
            {car.model?.standIn && <p className={s.standIn}>3D model shows the body type, not the exact car</p>}
          </div>
        </div>
      </div>
    </section>
  );
}

function Grid({ cars, busy, base }: { cars: FleetCar[]; busy: FleetBusy[]; base: string }) {
  return (
    <section className={s.block} id="all-cars">
      <p className={s.eyebrow} data-reveal>
        Every car
      </p>
      <h2 className={s.h2} data-reveal>
        Choose yours
      </h2>
      <div className={s.grid}>
        {cars.map((c, i) => (
          <a
            key={c.id}
            href={`${base}/cars/${c.id}`}
            className={s.card}
            data-reveal
            style={{ '--car': c.color, transitionDelay: `${(i % 3) * 70}ms` } as CSSProperties}
          >
            <span className={s.cardTop}>
              <span className={s.cardDot} />
              <span className={s.small}>
                {c.type} · {c.seats} seats
              </span>
            </span>
            <span className={s.cardName}>{c.name}</span>
            <span className={s.cardRate}>
              {peso(c.ratePerDay)}
              <span> / day</span>
            </span>
            <StatusPill status={weekStatus(c.id, busy)} />
            <span className={s.cardGo}>See dates →</span>
          </a>
        ))}
      </div>
    </section>
  );
}

function Steps({ tenant }: { tenant: FleetTenant }) {
  const steps = [
    ['Pick a car', 'Turn it around in 3D, check the seats, rate and features.'],
    ['Choose your dates', 'Taken dates are greyed out, so what you see is what is open.'],
    [
      'Send your request',
      tenant.depositPct
        ? `The owner confirms, then a ${tenant.depositPct}% deposit holds the car.`
        : 'The owner confirms your booking and the dates are held for you.',
    ],
  ];
  return (
    <section className={s.block}>
      <p className={s.eyebrow} data-reveal>
        How booking works
      </p>
      <div className={s.steps}>
        {steps.map(([t, d], i) => (
          <div key={t} className={s.step} data-reveal style={{ transitionDelay: `${i * 90}ms` }}>
            <span className={s.stepNo}>{pad(i + 1)}</span>
            <h3 className={s.h3}>{t}</h3>
            <p className={s.small}>{d}</p>
          </div>
        ))}
      </div>
    </section>
  );
}

function Contact({ tenant, base }: { tenant: FleetTenant; base: string }) {
  const handle = tenant.messenger.replace(/[^A-Za-z0-9._-]/g, '');
  const tel = tenant.phone.replace(/[^0-9+]/g, '');
  return (
    <section className={`${s.block} ${s.contact}`} data-reveal>
      <h2 className={s.h2}>Questions before you book?</h2>
      <div className={s.ctaRow}>
        <a className={s.btn} href={base || '/'}>
          Book online
        </a>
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

function Credits({ credits }: { credits: ModelCredit[] }) {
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
  const root = useRef<HTMLDivElement>(null);
  useReveal(root);

  // Cars with their real make-and-model file come first (the most detailed 3D), then body-type
  // stand-ins, then cars with no model. Within each group the owner's own order is kept.
  const rank = (c: FleetCar) => (c.model && !c.model.standIn ? 0 : c.model ? 1 : 2);
  const ordered = cars.map((c, i) => ({ c, i })).sort((a, b) => rank(a.c) - rank(b.c) || a.i - b.i).map((x) => x.c);

  const credits: ModelCredit[] = [];
  for (const c of ordered) {
    const cr = c.model?.credit;
    if (cr?.source && !credits.some((x) => x.source === cr.source)) credits.push(cr);
  }
  const chapters = ordered.slice(0, MAX_CHAPTERS);

  return (
    <div ref={root} className={s.root}>
      <nav className={s.nav}>
        <a href={base || '/'} className={s.navName}>
          {tenant.name}
        </a>
        <a href={base || '/'} className={s.navBtn}>
          Book now
        </a>
      </nav>
      <Hero tenant={tenant} cars={ordered} base={base} />
      <div id="fleet">
        {chapters.map((c, i) => (
          <Chapter key={c.id} car={c} index={i} total={chapters.length} busy={busy} base={base} />
        ))}
      </div>
      <Grid cars={ordered} busy={busy} base={base} />
      <Steps tenant={tenant} />
      <Contact tenant={tenant} base={base} />
      <Credits credits={credits} />
    </div>
  );
}
