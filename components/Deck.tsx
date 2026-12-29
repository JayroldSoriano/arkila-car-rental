'use client';

import { Fragment, useCallback, useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type PointerEvent as RPointerEvent } from 'react';
import { css, type Rgb, type StagedCar } from '@/lib/showroom';
import FleetModel, { label3d, prefersReducedMotion, type Fail3d } from './FleetModel';
import { CarSwatch, modelWord, peso, wordEms } from './carBits';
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
export function Deck({
  cars,
  index,
  onIndex,
  href,
  onOpen,
  openLabel = 'See and book',
  can3d = true,
  children,
}: {
  cars: StagedCar[];
  index: number;
  onIndex: (i: number) => void;
  href: (c: StagedCar) => string;
  /** Handles a tap on the front car in place of following its link. */
  onOpen?: (c: StagedCar) => void;
  openLabel?: string;
  can3d?: boolean;
  children?: React.ReactNode;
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
  const [fail3d, setFail3d] = useState<Fail3d | null>(null);
  const car = cars[index];
  const last = cars.length - 1;

  const width = () => root.current?.clientWidth ?? 1;
  const step = () => width() * (width() < 760 ? 0.69 : 0.56);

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
      b.style.opacity = `calc(var(--word-a) * ${Math.max(0, 1 - Math.abs(d) * 1.5).toFixed(3)})`;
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
    setFail3d((f) => (f === 'browser' ? f : null));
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
    if (!e.isPrimary || (e.pointerType === 'mouse' && e.button !== 0)) return;
    // First, whatever is pressed: a touch swipe ends without a click, so the flag may still be up.
    swiped.current = false;
    if (in3d || (e.target as HTMLElement).closest('button')) return;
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
      if ((e.target as HTMLElement).closest?.('input, select, textarea, model-viewer') || document.querySelector('[role=dialog]')) return;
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
        // Swallows the click a mouse makes at the end of a swipe. A key press (detail 0) is never one.
        if (!swiped.current || e.detail === 0) return;
        swiped.current = false;
        e.preventDefault();
        e.stopPropagation();
      }}
    >
      <div className={s.booth}>
      {cars.map((c, i) => {
        const word = modelWord(c.name);
        const near = Math.abs(i - index) <= 2;
        const on = i === index;
        return (
          <Fragment key={c.id}>
            <span
              ref={(el) => {
                words.current[i] = el;
              }}
              className={s.word}
              style={{ '--ems': wordEms(word), visibility: on ? undefined : 'hidden' } as CSSProperties}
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
              aria-label={`${c.name}, ${peso(c.ratePerDay)} a day. ${openLabel}`}
              draggable={false}
              onClick={(e) => {
                // A neighbor at the edge comes to the front first.
                if (on && (!onOpen || e.metaKey || e.ctrlKey)) return;
                e.preventDefault();
                if (on) onOpen?.(c);
                else go(i);
              }}
            >
              {near && (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={c.pics.hero} alt="" width={1200} height={631} draggable={false} fetchPriority={on ? 'high' : 'low'} decoding="async" />
              )}
            </a>
          </Fragment>
        );
      })}
      </div>

      {show3d && car.model && (
        <div className={`${s.live3d} ${ready3d ? s.live3dOn : ''}`}>
          <FleetModel
            model={car.model}
            color={car.color}
            alt={`${car.name} in 3D`}
            eager
            interactive
            onReady={() => setReady3d(true)}
            onFail={(why) => {
              setIn3d(null);
              setFail3d(why);
            }}
          />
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

      {can3d && car.model && !car.model.standIn && (
        <button
          type="button"
          className={s.turn}
          disabled={fail3d === 'browser'}
          onClick={() => {
            setReady3d(false);
            setFail3d(null);
            setIn3d(show3d ? null : car.id);
          }}
        >
          <svg viewBox="0 0 24 24" aria-hidden>
            <path d="M12 3l8 4.5v9L12 21l-8-4.5v-9L12 3zM4 7.5l8 4.5 8-4.5M12 12v9" />
          </svg>
          {label3d(!!show3d, ready3d, fail3d)}
        </button>
      )}
      {children}
    </div>
  );
}

/* ---------- picker: every car on its own backdrop, the chosen one marked ---------- */

export function Picker({
  cars,
  index,
  onIndex,
  isFree,
  note,
}: {
  cars: StagedCar[];
  index: number;
  onIndex: (i: number) => void;
  isFree?: (c: StagedCar) => boolean;
  /** A second line under the name (the dashboard: where the car is right now). */
  note?: (c: StagedCar) => { text: string; out: boolean };
}) {
  const strip = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = strip.current;
    const on = el?.children[index] as HTMLElement | undefined;
    if (!el || !on) return;
    el.scrollTo({ left: on.offsetLeft - (el.clientWidth - on.clientWidth) / 2, behavior: prefersReducedMotion() ? 'auto' : 'smooth' });
  }, [index, cars]);
  return (
    <div ref={strip} className={s.picker} role="group" aria-label="Pick a car">
      {cars.map((c, i) => {
        const free = !isFree || isFree(c);
        const n = note?.(c);
        return (
          <button
            key={c.id}
            type="button"
            className={`${s.pick} ${i === index ? s.pickOn : ''} ${free ? '' : s.pickBusy}`}
            onClick={() => onIndex(i)}
            aria-current={i === index}
            aria-label={`${c.name}${free ? '' : ', booked on your dates'}${n ? `, ${n.text}` : ''}`}
          >
            <CarSwatch pics={c.pics} backdrop={c.backdrop} />
            <span className={s.pickName}>{modelWord(c.name)}</span>
            {n && (
              <span className={s.pickNote} data-out={n.out}>
                {n.text}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}
