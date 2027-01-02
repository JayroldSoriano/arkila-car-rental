'use client';

import { useEffect, useRef, useState, type CSSProperties } from 'react';
import type { BusyRange, PublicTenant } from '@/lib/types';
import { css, type StagedCar } from '@/lib/showroom';
import { dayStatus } from '@/lib/availability';
import { addDays, fmtDate, fmtRange, fmtTime, manilaToday, rentalDays, weekdayShort } from '@/lib/time';
import { nextOpenDates, tripProblem } from '@/lib/trip';
import { turnStore, type LocalTurn } from '@/lib/turnStore';
import FleetModel, { label3d, type Fail3d } from './FleetModel';
import MonthCalendar from './MonthCalendar';
import TurnViewer, { turnPacks } from './TurnViewer';
import Checkout, { type Booked } from './Checkout';
import { CarSwatch, Credits, modelWord, peso, plural, specLine, wordEms } from './carBits';
import { DateFields } from './Storefront';
import { useDates } from './useDates';
import s from './showroom.module.css';
import b from './booking.module.css';
import t from './turn.module.css';

const HOUR = 3600_000;

/** "2 days 3 hours" for the time between pickup and return. */
function duration(ms: number): string {
  const h = Math.round(ms / HOUR);
  return [h >= 24 && plural(Math.floor(h / 24), 'day'), h % 24 && plural(h % 24, 'hour')].filter(Boolean).join(' ') || 'Under an hour';
}

/** One car: it keeps its place on the stage from the landing page, and the counter beside it takes the booking. */
export default function FleetCarPage({
  tenant,
  car,
  fleet,
  busy: initialBusy,
  base,
}: {
  tenant: PublicTenant;
  car: StagedCar;
  fleet: StagedCar[];
  busy: BusyRange[];
  base: string;
}) {
  const { sel, update, start, end, valid, query } = useDates();
  const [busy, setBusy] = useState(initialBusy);
  const [picking, setPicking] = useState<'from' | 'to'>('from');
  const [withDriver, setWithDriver] = useState(false);
  const [done, setDone] = useState<Booked | null>(null);
  const [in3d, setIn3d] = useState(false);
  const [ready3d, setReady3d] = useState(false);
  const [fail3d, setFail3d] = useState<Fail3d | null>(null);
  // Photos of the real car. In the demo they are only on the phone that took them.
  const [photos, setPhotos] = useState<'off' | 'loading' | 'on' | 'failed'>('off');
  const [local, setLocal] = useState<LocalTurn | null>(null);
  useEffect(() => {
    if (tenant.isDemo) turnStore(tenant.slug, car.id).local().then(setLocal);
  }, [tenant.isDemo, tenant.slug, car.id]);
  const turnFrames = local?.frames ?? car.turn?.frames ?? 0;
  const showing = photos === 'loading' || photos === 'on';

  const issue = tripProblem(busy, start, end, tenant.bufferHours);
  const problem =
    issue === 'order'
      ? 'Return must be after pickup.'
      : issue === 'past'
        ? 'Pickup time is in the past.'
        : issue === 'long'
          ? 'Bookings are limited to 60 days.'
          : issue === 'taken'
            ? `Already booked for part of this time${tenant.bufferHours ? ` (including a ${tenant.bufferHours}-hour turnaround)` : ''}.`
            : '';
  const suggestion = issue === 'taken' ? nextOpenDates(busy, sel, tenant.bufferHours) : null;

  const ms = Date.parse(end) - Date.parse(start);
  const days = valid ? rentalDays(start, end) : 0;
  const driverRate = withDriver && car.driverRatePerDay ? car.driverRatePerDay : 0;
  const rentTotal = days * car.ratePerDay;
  const driverTotal = days * driverRate;
  const total = rentTotal + driverTotal;
  const deposit = Math.round((total * tenant.depositPct) / 100);

  const refresh = async () => {
    const r = await fetch(`/api/t/${tenant.slug}/public`, { cache: 'no-store' });
    if (r.ok) setBusy(((await r.json()).busy as BusyRange[]).filter((x) => x.carId === car.id));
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

  const msgText = done
    ? `Hi ${tenant.name}! I requested ${car.name} on your booking page. Ref ${done.ref}, ${fmtRange(done.start, done.end)}, total ${peso(done.total)}. How do I pay the deposit?`
    : `Hi! Is the ${car.name} available ${fmtDate(sel.from)} ${fmtTime(sel.ft)} to ${fmtDate(sel.to)} ${fmtTime(sel.tt)}?`;
  const mLink = tenant.messengerUsername
    ? `https://m.me/${tenant.messengerUsername}?text=${encodeURIComponent(msgText)}`
    : tenant.phone
      ? `sms:${tenant.phone.replace(/[^\d+]/g, '')}?&body=${encodeURIComponent(msgText)}`
      : '';
  const chatLabel = tenant.messengerUsername ? 'Messenger' : 'SMS';
  const back = `${base || '/'}?${query}&car=${car.id}`;

  const today = manilaToday();
  const twoWeeks = Array.from({ length: 14 }, (_, i) => addDays(today, i));
  const word = modelWord(car.name);
  const at = fleet.findIndex((c) => c.id === car.id);
  const others = [...fleet.slice(at + 1), ...fleet.slice(0, Math.max(0, at))];
  const carHref = (c: StagedCar) => `${base}/fleet/${c.id}?${query}`;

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

  return (
    <div className={s.root}>
      <main className={b.page}>
        <section
          className={`${s.stage} ${b.stage}`}
          data-tone={car.backdrop.light ? 'light' : 'dark'}
          style={{ '--wall': css(car.backdrop.wall) } as CSSProperties}
          aria-label={`${car.name} on display`}
        >
          <header className={s.top}>
            <a href={back} className={b.back}>
              <svg viewBox="0 0 24 24" aria-hidden>
                <path d="M15 5l-7 7 7 7" />
              </svg>
              All cars
            </a>
            <nav className={s.topLinks}>
              <a href={`${base}/account`}>My account</a>
            </nav>
          </header>
          <div className={b.deck}>
            <span className={s.word} style={{ '--ems': wordEms(word), opacity: photos === 'on' ? 0 : undefined } as CSSProperties} aria-hidden>
              {word}
            </span>
            <div className={`${s.slide} ${ready3d || photos === 'on' ? s.slideGone : ''}`}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={car.pics.hero} alt={`${car.name}${car.colorName ? ` in ${car.colorName.toLowerCase()}` : ''}`} width={1200} height={631} fetchPriority="high" />
            </div>
            {in3d && car.model && (
              <div className={`${s.live3d} ${ready3d ? s.live3dOn : ''}`}>
                <FleetModel
                  model={car.model}
                  color={car.color}
                  alt={`${car.name} in 3D`}
                  eager
                  interactive
                  onReady={() => setReady3d(true)}
                  onFail={(why) => {
                    setIn3d(false);
                    setFail3d(why);
                  }}
                />
              </div>
            )}
            {showing && (
              <div className={`${t.onStage} ${photos === 'on' ? t.onStageOn : ''}`}>
                <TurnViewer
                  load={local ? local.packs.map((p) => async () => p) : turnPacks(tenant.slug, car.id, car.turn!)}
                  frames={turnFrames}
                  alt={`Photos of the real ${car.name}`}
                  onReady={() => setPhotos('on')}
                  onFail={() => setPhotos('failed')}
                />
              </div>
            )}
            {turnFrames > 0 && (
              <button
                type="button"
                className={s.turn}
                disabled={photos === 'loading'}
                onClick={() => {
                  setIn3d(false);
                  setReady3d(false);
                  setPhotos(showing ? 'off' : 'loading');
                }}
              >
                <svg viewBox="0 0 24 24" aria-hidden>
                  <path d="M4 8h3l1.5-2.5h7L17 8h3v11H4V8zM12 16.5a3.4 3.4 0 100-6.8 3.4 3.4 0 000 6.8z" />
                </svg>
                {photos === 'off' ? 'Turn the real car' : photos === 'loading' ? 'Loading photos' : photos === 'on' ? 'Close photos' : 'Try the photos again'}
              </button>
            )}
            {car.model && !car.model.standIn && (
              <button
                type="button"
                className={`${s.turn} ${turnFrames ? t.beside : ''}`}
                disabled={fail3d === 'browser'}
                onClick={() => {
                  setPhotos('off');
                  setReady3d(false);
                  setFail3d(null);
                  setIn3d(!in3d);
                }}
              >
                <svg viewBox="0 0 24 24" aria-hidden>
                  <path d="M12 3l8 4.5v9L12 21l-8-4.5v-9L12 3zM4 7.5l8 4.5 8-4.5M12 12v9" />
                </svg>
                {label3d(in3d, ready3d, fail3d)}
              </button>
            )}
          </div>
          {others.length > 0 && (
            <nav className={b.others} aria-label="Other cars">
              {others.map((c) => (
                <a key={c.id} href={carHref(c)} title={c.name}>
                  <CarSwatch pics={c.pics} backdrop={c.backdrop} />
                  <span>{modelWord(c.name)}</span>
                </a>
              ))}
            </nav>
          )}
        </section>

        <div className={b.side}>
          <div className={`${s.who} ${b.who}`}>
            <h1>{car.name}</h1>
            <p>{specLine(car)}</p>
            <p className={s.paint}>
              <i style={{ background: car.color }} />
              {car.colorName}
              {car.picNote && <span>{car.picNote}</span>}
            </p>
            {car.features.length > 0 && <p className={b.features}>{car.features.join(', ')}</p>}
            <p className={b.rate}>
              <b>{peso(car.ratePerDay)}</b> a day
              {car.driverRatePerDay != null && <span>, or {peso(car.ratePerDay + car.driverRatePerDay)} with a driver</span>}
            </p>
          </div>

          {/* Dates, driver and price here; account, requirements, agreement and the request in <Checkout>. */}
          <section ref={bookRef} id="book" className={b.book} aria-labelledby="book-title">
            {done ? (
              <>
                <h2 id="book-title">Request sent</h2>
                <p className={b.lead}>
                  {tenant.name} will confirm and send deposit details. Your dates are on hold, so nobody else can book them meanwhile.
                </p>
                <dl className={b.sum}>
                  <div>
                    <dt>Booking ref</dt>
                    <dd>{done.ref}</dd>
                  </div>
                  <div>
                    <dt>When</dt>
                    <dd>{fmtRange(done.start, done.end)}</dd>
                  </div>
                  <div>
                    <dt>Total</dt>
                    <dd>{peso(done.total)}</dd>
                  </div>
                  <div>
                    <dt>Deposit to confirm ({tenant.depositPct}%)</dt>
                    <dd>{peso(Math.round((done.total * tenant.depositPct) / 100))}</dd>
                  </div>
                </dl>
                <div className={b.actions}>
                  {mLink && (
                    <a className={s.cta} href={mLink} target="_blank" rel="noreferrer">
                      Send ref on {chatLabel}
                    </a>
                  )}
                  <a className={b.quiet} href={`${base}/account`}>
                    My bookings
                  </a>
                  <button type="button" className={b.quiet} onClick={() => setDone(null)}>
                    Book other dates
                  </button>
                </div>
              </>
            ) : (
              <>
                <h2 id="book-title">Your dates</h2>
                <div className={b.trip}>
                  <DateFields sel={sel} update={update} />
                </div>
                <div className={b.days} role="group" aria-label="Next two weeks: tap a pickup day, then a return day">
                  {twoWeeks.map((d) => {
                    const st = dayStatus(busy, d);
                    const inSel = d >= sel.from && d <= sel.to;
                    return (
                      <button
                        type="button"
                        key={d}
                        className={`${b.day} ${b[`day_${st}`]} ${inSel ? (problem ? b.dayBad : b.dayOn) : ''}`}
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
                <p className={s.status} data-ok={!problem} role="status" aria-live="polite">
                  {problem || 'Free on your dates'}
                  {suggestion && (
                    <button type="button" onClick={() => update(suggestion)}>
                      Try {fmtDate(suggestion.from)} to {fmtDate(suggestion.to)}
                    </button>
                  )}
                </p>
                <details className={b.calendar}>
                  <summary>See the full calendar</summary>
                  <p>Tap a pickup day, then a return day.</p>
                  <MonthCalendar ranges={busy} from={sel.from} to={sel.to} onPick={onPick} />
                </details>

                {car.driverRatePerDay != null && (
                  <>
                    <h2>Who drives?</h2>
                    <div className={b.seg} role="radiogroup" aria-label="Driver">
                      <button type="button" role="radio" aria-checked={!withDriver} onClick={() => setWithDriver(false)}>
                        <b>Self-drive</b>
                        <span>No added cost</span>
                      </button>
                      <button type="button" role="radio" aria-checked={withDriver} onClick={() => setWithDriver(true)}>
                        <b>With a driver</b>
                        <span>+{peso(car.driverRatePerDay)} a day</span>
                      </button>
                    </div>
                  </>
                )}

                {valid && (
                  <>
                    <h2>Price</h2>
                    <dl className={b.sum}>
                      <div>
                        <dt>
                          Car, {peso(car.ratePerDay)} × {plural(days, 'day')}
                        </dt>
                        <dd>{peso(rentTotal)}</dd>
                      </div>
                      {driverRate > 0 && (
                        <div>
                          <dt>
                            Driver, {peso(driverRate)} × {plural(days, 'day')}
                          </dt>
                          <dd>{peso(driverTotal)}</dd>
                        </div>
                      )}
                      <div className={b.total}>
                        <dt>Total</dt>
                        <dd>{peso(total)}</dd>
                      </div>
                      {tenant.depositPct > 0 && (
                        <div>
                          <dt>Deposit to confirm ({tenant.depositPct}%)</dt>
                          <dd>{peso(deposit)}</dd>
                        </div>
                      )}
                    </dl>
                    {ms % (24 * HOUR) > 60_000 && (
                      <p className={b.note}>
                        {duration(ms)}, charged as {plural(days, 'day')} (each started 24 hours counts as a day).
                      </p>
                    )}
                  </>
                )}

                <h2>Your details</h2>
                <Checkout
                  tenant={tenant}
                  car={car}
                  start={start}
                  end={end}
                  withDriver={withDriver}
                  total={total}
                  datesOk={!problem}
                  onBooked={(x) => {
                    setDone(x);
                    refresh();
                    bookRef.current?.scrollIntoView({ block: 'start' });
                  }}
                  onConflict={refresh}
                />
                {mLink && (
                  <a className={`${b.quiet} ${b.ask}`} href={mLink} target="_blank" rel="noreferrer">
                    Ask on {chatLabel} instead
                  </a>
                )}
              </>
            )}
          </section>
          <Credits cars={[car]} />
        </div>
      </main>

      {!done && (
        <div className={`${b.bar} ${bookInView ? b.barHidden : ''}`} aria-hidden={bookInView}>
          <p>
            <b>{problem ? peso(car.ratePerDay) : peso(total)}</b> {problem ? 'a day' : `for ${plural(days, 'day')}`}
          </p>
          <button type="button" className={s.cta} onClick={() => bookRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })} tabIndex={bookInView ? -1 : 0}>
            {problem ? 'Pick dates' : 'Book this car'}
          </button>
        </div>
      )}
    </div>
  );
}
