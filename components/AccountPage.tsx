'use client';

import { useCallback, useEffect, useState } from 'react';
import type { BookingStatus, PublicTenant } from '@/lib/types';
import { missingFor } from '@/lib/requirements';
import { fmtRange, peso } from '@/lib/time';
import { AccountForm, RequirementsList, useRenter } from './Checkout';
import s from './fleet.module.css';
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

export default function AccountPage({ tenant, base }: { tenant: PublicTenant; base: string }) {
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
      <nav className={s.nav}>
        <a href={`${base}/fleet`} className={s.navName}>
          {tenant.name}
        </a>
        <a href={`${base}/fleet`} className={s.navGhost}>
          See the cars
        </a>
      </nav>
      <main className={s.account}>
        {!loaded ? (
          <p className={s.small}>Loading…</p>
        ) : !renter ? (
          <>
            <p className={s.eyebrow}>Your account</p>
            <h1 className={s.h2}>Rent faster next time</h1>
            <p className={s.small}>Your documents stay saved with {tenant.name}, so you only upload them once.</p>
            <div className={s.panel}>
              <AccountForm tenant={tenant} onIn={setRenter} />
            </div>
          </>
        ) : (
          <>
            <p className={s.eyebrow}>Your account</p>
            <h1 className={s.h2}>Hi, {renter.name.split(' ')[0]}</h1>
            <p className={s.small}>
              {renter.phone} · with {tenant.name}
            </p>

            {(tenant.requirements?.length ?? 0) > 0 && (
              <section className={s.panel}>
                <h2 className={s.h3}>My documents</h2>
                <p className={s.small}>
                  {missing.length
                    ? `Still needed for self-drive: ${missing.map((m) => m.title).join(', ')}.`
                    : 'Everything is on file. Bring the originals at pickup.'}
                </p>
                <div className={ck.root}>
                  <RequirementsList tenant={tenant} renter={renter} withDriver={null} onSaved={setRenter} />
                </div>
                {msg && <p className={s.small}>{msg}</p>}
                {Object.keys(renter.docs).length > 0 && (
                  <button type="button" className={s.btnGhost} onClick={wipe}>
                    Delete my saved documents
                  </button>
                )}
              </section>
            )}

            <section className={s.panel}>
              <h2 className={s.h3}>My bookings</h2>
              {bookings.length === 0 ? (
                <p className={s.small}>No bookings yet.</p>
              ) : (
                <ul className={s.myBookings}>
                  {bookings.map((b) => (
                    <li key={b.id}>
                      <div>
                        <b>{b.carName}</b>
                        <span className={s.small}>{fmtRange(b.start, b.end)}</span>
                        <span className={s.small}>
                          Ref {b.id} · {peso(b.total)}
                          {b.withDriver ? ' · with driver' : ''}
                        </span>
                      </div>
                      <div className={s.myBookingSide}>
                        <span className={`${s.pill} ${b.status === 'confirmed' ? s.pillOpen : s.pillSome}`}>{STATUS[b.status]}</span>
                        {b.contract && (
                          <a href={`${base}/contract/${b.id}`} target="_blank" rel="noreferrer">
                            Signed agreement
                          </a>
                        )}
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            <div className={s.ctaRow}>
              <a className={s.btn} href={`${base}/fleet`}>
                Rent again
              </a>
              <button type="button" className={s.btnGhost} onClick={logout}>
                Log out
              </button>
            </div>
          </>
        )}
      </main>
    </div>
  );
}
