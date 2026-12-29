'use client';

import { useCallback, useEffect, useState } from 'react';
import type { BookingStatus, PublicTenant } from '@/lib/types';
import { missingFor } from '@/lib/requirements';
import { fmtRange, peso } from '@/lib/time';
import { AccountForm, RequirementsList, useRenter } from './Checkout';
import type { StagedCar } from '@/lib/showroom';
import { CarSwatch } from './carBits';
import s from './showroom.module.css';
import b from './booking.module.css';
import ck from './checkout.module.css';

interface MyBooking {
  id: string;
  carId: string;
  carName: string;
  start: string;
  end: string;
  status: BookingStatus;
  total: number;
  withDriver: boolean;
  contract: boolean;
}

const STATUS: Record<BookingStatus, string> = { pending: 'Waiting for confirmation', confirmed: 'Confirmed', cancelled: 'Cancelled' };

export default function AccountPage({ tenant, fleet, base }: { tenant: PublicTenant; fleet: StagedCar[]; base: string }) {
  const { renter, setRenter, loaded, logout } = useRenter(tenant.slug);
  const [bookings, setBookings] = useState<MyBooking[]>([]);
  const [msg, setMsg] = useState('');

  const loadBookings = useCallback(async () => {
    const r = await fetch(`/api/t/${tenant.slug}/renter/me`, { cache: 'no-store' });
    if (r.ok) setBookings((await r.json()).bookings ?? []);
  }, [tenant.slug]);
  useEffect(() => {
    if (renter) loadBookings();
  }, [renter?.id, loadBookings]); // eslint-disable-line react-hooks/exhaustive-deps

  const wipe = async () => {
    if (!confirm(`Delete every document you saved with ${tenant.name}? You'll need to upload them again for your next booking.`)) return;
    const r = await fetch(`/api/t/${tenant.slug}/renter/me`, { method: 'DELETE' });
    if (r.ok && renter) {
      setRenter({ ...renter, docs: {} });
      setMsg('Your saved documents were deleted.');
    }
  };

  const missing = renter ? missingFor(tenant, renter.docs, false) : [];

  return (
    <div className={s.root}>
      <header className={`${s.top} ${b.accountTop}`}>
        <a href={base || '/'} className={s.brand}>
          {tenant.name}
        </a>
        <nav className={s.topLinks}>
          <a href={base || '/'}>See the cars</a>
          {renter && (
            <button type="button" onClick={logout}>
              Log out
            </button>
          )}
        </nav>
      </header>
      <main className={b.account}>
        {!loaded ? (
          <p>Loading…</p>
        ) : !renter ? (
          <>
            <h1>Rent faster next time</h1>
            <p>Your documents stay saved with {tenant.name}, so you only upload them once.</p>
            <div className={b.card}>
              <AccountForm tenant={tenant} onIn={setRenter} />
            </div>
          </>
        ) : (
          <>
            <h1>Hi, {renter.name.split(' ')[0]}</h1>
            <p>
              {renter.phone}, renting with {tenant.name}
            </p>

            <section className={b.card}>
              <h2>My bookings</h2>
              {bookings.length === 0 ? (
                <p className={b.lead}>
                  No bookings yet. <a href={base || '/'}>Pick a car</a>
                </p>
              ) : (
                <ul className={b.trips}>
                  {bookings.map((x) => {
                    const car = fleet.find((c) => c.id === x.carId);
                    return (
                      <li key={x.id}>
                        {car ? <CarSwatch pics={car.pics} backdrop={car.backdrop} /> : <span />}
                        <div>
                          <b>{x.carName}</b>
                          <small>{fmtRange(x.start, x.end)}</small>
                          <small>
                            Ref {x.id}, {peso(x.total)}
                            {x.withDriver ? ' with driver' : ''}
                          </small>
                        </div>
                        <div className={b.tripSide}>
                          <span className={b.state} data-state={x.status}>
                            {STATUS[x.status]}
                          </span>
                          {x.contract && (
                            <a href={`${base}/contract/${x.id}`} target="_blank" rel="noreferrer">
                              Signed agreement
                            </a>
                          )}
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>

            {(tenant.requirements?.length ?? 0) > 0 && (
              <section className={b.card}>
                <h2>My documents</h2>
                <p className={b.lead}>
                  {missing.length
                    ? `Still needed for self-drive: ${missing.map((m) => m.title).join(', ')}.`
                    : 'Everything is on file. Bring the originals at pickup.'}
                </p>
                <div className={ck.root}>
                  <RequirementsList tenant={tenant} renter={renter} withDriver={null} onSaved={setRenter} />
                </div>
                {msg && <p className={b.lead}>{msg}</p>}
                {Object.keys(renter.docs).length > 0 && (
                  <div className={b.actions}>
                    <button type="button" className={b.quiet} onClick={wipe}>
                      Delete my saved documents
                    </button>
                  </div>
                )}
              </section>
            )}
          </>
        )}
      </main>
    </div>
  );
}
