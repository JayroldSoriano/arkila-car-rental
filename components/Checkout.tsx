'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type { PublicRenter, PublicTenant, Requirement } from '@/lib/types';
import { applicable, contractOn, contractVars, isDone, missingFor, needsAccount, PASSWORD_MIN, renderContract } from '@/lib/requirements';
import { fmtDate, peso } from '@/lib/time';
import s from './checkout.module.css';

/*
 * The part of a booking that is about the renter: account, requirements, agreement and the request itself.
 * Used by both car pages. Works on dark and light pages (colors come from currentColor and --accent).
 */

export interface Booked {
  ref: string;
  total: number;
  start: string;
  end: string;
}

type Me = { renter: PublicRenter | null };

async function call<T>(url: string, init?: RequestInit): Promise<{ ok: boolean; status: number; data: T & { error?: string } }> {
  const r = await fetch(url, { cache: 'no-store', ...init });
  const data = await r.json().catch(() => ({}));
  return { ok: r.ok, status: r.status, data };
}
const json = (method: string, body: unknown): RequestInit => ({ method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });

/** The signed-in renter for this business, kept in sync after every change. */
export function useRenter(slug: string) {
  const [renter, setRenter] = useState<PublicRenter | null>(null);
  const [loaded, setLoaded] = useState(false);
  const reload = useCallback(async () => {
    const r = await call<Me>(`/api/t/${slug}/renter/me`);
    setRenter(r.ok ? r.data.renter : null);
    setLoaded(true);
  }, [slug]);
  useEffect(() => {
    reload();
  }, [reload]);
  const logout = async () => {
    await call(`/api/t/${slug}/renter/logout`, { method: 'POST' });
    setRenter(null);
  };
  return { renter, setRenter, loaded, reload, logout };
}

/* ---------- account ---------- */

export function AccountForm({ tenant, onIn }: { tenant: PublicTenant; onIn: (r: PublicRenter) => void }) {
  const [mode, setMode] = useState<'signup' | 'login'>('signup');
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [consent, setConsent] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (e?: { preventDefault(): void; stopPropagation(): void }) => {
    e?.preventDefault();
    e?.stopPropagation();
    setError('');
    setBusy(true);
    const r =
      mode === 'signup'
        ? await call<{ renter: PublicRenter }>(`/api/t/${tenant.slug}/renter/signup`, json('POST', { name, phone, password, consent }))
        : await call<{ renter: PublicRenter }>(`/api/t/${tenant.slug}/renter/login`, json('POST', { phone, password }));
    setBusy(false);
    if (r.ok) onIn(r.data.renter);
    else setError(r.data.error || 'Something went wrong');
  };

  return (
    <div className={s.box}>
      <div className={s.tabs} role="tablist">
        <button type="button" role="tab" aria-selected={mode === 'signup'} className={mode === 'signup' ? s.tabOn : ''} onClick={() => setMode('signup')}>
          New here? Sign up
        </button>
        <button type="button" role="tab" aria-selected={mode === 'login'} className={mode === 'login' ? s.tabOn : ''} onClick={() => setMode('login')}>
          Log in
        </button>
      </div>
      <p className={s.note}>
        {mode === 'signup'
          ? `${tenant.name} asks for a few documents before renting. Make an account once and they’re saved for your next rental.`
          : 'Welcome back. Your saved documents will be used for this booking.'}
      </p>
      {/* A div, not a form: this sits inside the booking form. Enter still submits via onKeyDown. */}
      <div className={s.stack} onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLElement).tagName === 'INPUT' && submit(e)}>
        {mode === 'signup' && (
          <label className={s.field}>
            <span>Full name (as on your ID)</span>
            <input value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" placeholder="Juan Dela Cruz" />
          </label>
        )}
        <label className={s.field}>
          <span>Mobile number</span>
          <input value={phone} onChange={(e) => setPhone(e.target.value)} inputMode="tel" autoComplete="tel" placeholder="0917 123 4567" />
        </label>
        <label className={s.field}>
          <span>Password{mode === 'signup' ? ` (at least ${PASSWORD_MIN} characters)` : ''}</span>
          <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete={mode === 'signup' ? 'new-password' : 'current-password'} />
        </label>
        {mode === 'signup' && (
          <label className={s.check}>
            <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} />
            <span>
              I agree that {tenant.name} keeps my name, number and the documents I upload to verify me and process my rentals, under the Data Privacy
              Act of 2012. I can delete my saved documents anytime from my account.
            </span>
          </label>
        )}
        {error && <p className={s.bad}>{error}</p>}
        <button type="button" className={s.primary} disabled={busy} onClick={() => submit()}>
          {busy ? 'One moment…' : mode === 'signup' ? 'Create account' : 'Log in'}
        </button>
        {mode === 'login' && <p className={s.note}>Forgot your password? Message {tenant.name} and they’ll reset it for you.</p>}
      </div>
    </div>
  );
}

/* ---------- requirements ---------- */

/** Photos are shrunk in the browser (long side 2000 px, JPEG) so uploads stay small and fast on mobile data. */
async function shrink(file: File): Promise<File> {
  if (!file.type.startsWith('image/') || file.size < 1_200_000) return file;
  try {
    const bmp = await createImageBitmap(file);
    const k = Math.min(1, 2000 / Math.max(bmp.width, bmp.height));
    const c = document.createElement('canvas');
    c.width = Math.round(bmp.width * k);
    c.height = Math.round(bmp.height * k);
    c.getContext('2d')!.drawImage(bmp, 0, 0, c.width, c.height);
    const blob = await new Promise<Blob | null>((res) => c.toBlob(res, 'image/jpeg', 0.85));
    return blob ? new File([blob], file.name.replace(/\.\w+$/, '') + '.jpg', { type: 'image/jpeg' }) : file;
  } catch {
    return file; // e.g. HEIC on a browser that can't decode it: the server decides
  }
}

function RequirementRow({ slug, req, renter, onSaved }: { slug: string; req: Requirement; renter: PublicRenter; onSaved: (r: PublicRenter) => void }) {
  const doc = renter.docs[req.id];
  const done = isDone(req, doc);
  const [editing, setEditing] = useState(!done);
  const [value, setValue] = useState(doc?.value ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const fileRef = useRef<HTMLInputElement>(null);

  const save = async (file?: File) => {
    setError('');
    setBusy(true);
    const form = new FormData();
    form.set('req', req.id);
    if (file) form.set('file', await shrink(file));
    else form.set('value', value);
    const r = await call<{ renter: PublicRenter }>(`/api/t/${slug}/renter/docs`, { method: 'POST', body: form });
    setBusy(false);
    if (fileRef.current) fileRef.current.value = '';
    if (!r.ok) return setError(r.data.error || 'Could not save');
    onSaved(r.data.renter);
    setEditing(false);
  };

  return (
    <li className={`${s.req} ${done ? s.reqDone : ''}`}>
      <div className={s.reqHead}>
        <span className={s.reqMark} aria-hidden>
          {done ? '✓' : req.required ? '!' : '+'}
        </span>
        <div className={s.reqText}>
          <b>{req.title}</b>
          {!req.required && <span className={s.optional}>optional</span>}
          {req.help && <small>{req.help}</small>}
          {done && !editing && (
            <small className={s.onFile}>
              On file
              {doc?.file ? (
                <>
                  {' '}
                  ·{' '}
                  <a href={`/api/t/${slug}/renter/docs/${req.id}`} target="_blank" rel="noreferrer">
                    {doc.file.name}
                  </a>
                </>
              ) : (
                <> · {req.kind === 'date' && doc?.value ? fmtDate(doc.value) : doc?.value}</>
              )}{' '}
              · saved {fmtDate((doc?.updatedAt ?? '').slice(0, 10))}
            </small>
          )}
        </div>
        {done && !editing && (
          <button type="button" className={s.link} onClick={() => (req.kind === 'file' ? fileRef.current?.click() : setEditing(true))}>
            Replace
          </button>
        )}
      </div>
      {req.kind === 'file' ? (
        <div className={done && !editing ? s.hidden : s.reqInput}>
          <input
            ref={fileRef}
            type="file"
            accept="image/*,application/pdf"
            aria-label={`Upload ${req.title}`}
            onChange={(e) => e.target.files?.[0] && save(e.target.files[0])}
            disabled={busy}
          />
          {busy && <small>Uploading…</small>}
        </div>
      ) : (
        editing && (
          <div className={s.reqInput}>
            <input
              type={req.kind === 'date' ? 'date' : 'text'}
              value={value}
              onChange={(e) => setValue(e.target.value)}
              aria-label={req.title}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  if (value.trim()) save();
                }
              }}
            />
            <button type="button" className={s.small} disabled={busy || !value.trim()} onClick={() => save()}>
              {busy ? 'Saving…' : 'Save'}
            </button>
          </div>
        )
      )}
      {error && <p className={s.bad}>{error}</p>}
    </li>
  );
}

export function RequirementsList({
  tenant,
  renter,
  withDriver,
  onSaved,
}: {
  tenant: PublicTenant;
  renter: PublicRenter;
  withDriver: boolean | null; // null = show every requirement (account page)
  onSaved: (r: PublicRenter) => void;
}) {
  const list = withDriver === null ? tenant.requirements ?? [] : applicable(tenant, withDriver);
  if (!list.length) return null;
  return (
    <ul className={s.reqs}>
      {list.map((r) => (
        <RequirementRow key={r.id} slug={tenant.slug} req={r} renter={renter} onSaved={onSaved} />
      ))}
    </ul>
  );
}

/* ---------- signature ---------- */

/** Draw with a finger or mouse. Always ink on white, so the saved image reads on any page. */
function SignaturePad({ onChange }: { onChange: (png: string | null) => void }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const drawing = useRef(false);
  const inked = useRef(false);

  useEffect(() => {
    const c = ref.current!;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    c.width = c.clientWidth * dpr;
    c.height = c.clientHeight * dpr;
    const g = c.getContext('2d')!;
    g.scale(dpr, dpr);
    g.fillStyle = '#fff';
    g.fillRect(0, 0, c.width, c.height);
    g.lineWidth = 2.4;
    g.lineCap = 'round';
    g.lineJoin = 'round';
    g.strokeStyle = '#111827';
  }, []);

  const pos = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    return [e.clientX - r.left, e.clientY - r.top] as const;
  };
  const clear = () => {
    const c = ref.current!;
    const g = c.getContext('2d')!;
    g.save();
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.fillStyle = '#fff';
    g.fillRect(0, 0, c.width, c.height);
    g.restore();
    inked.current = false;
    onChange(null);
  };

  return (
    <div className={s.sigWrap}>
      <canvas
        ref={ref}
        className={s.sig}
        aria-label="Signature pad: draw your signature"
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId);
          drawing.current = true;
          const g = e.currentTarget.getContext('2d')!;
          const [x, y] = pos(e);
          g.beginPath();
          g.moveTo(x, y);
          g.lineTo(x + 0.1, y + 0.1);
          g.stroke();
        }}
        onPointerMove={(e) => {
          if (!drawing.current) return;
          const g = e.currentTarget.getContext('2d')!;
          const [x, y] = pos(e);
          g.lineTo(x, y);
          g.stroke();
          inked.current = true;
        }}
        onPointerUp={(e) => {
          drawing.current = false;
          if (inked.current) onChange(e.currentTarget.toDataURL('image/png'));
        }}
      />
      <div className={s.sigBar}>
        <span>Sign above</span>
        <button type="button" className={s.link} onClick={clear}>
          Clear
        </button>
      </div>
    </div>
  );
}

/* ---------- checkout ---------- */

export default function Checkout({
  tenant,
  car,
  start,
  end,
  withDriver,
  total,
  datesOk,
  onBooked,
  onConflict,
}: {
  tenant: PublicTenant;
  car: { id: string; name: string; driverRatePerDay: number | null };
  start: string;
  end: string;
  withDriver: boolean;
  total: number;
  datesOk: boolean; // the page's own date/availability checks passed
  onBooked: (b: Booked) => void;
  onConflict: () => void;
}) {
  const { renter, setRenter, loaded, logout } = useRenter(tenant.slug);
  const [guestName, setGuestName] = useState('');
  const [guestPhone, setGuestPhone] = useState('');
  const [notes, setNotes] = useState('');
  const [signer, setSigner] = useState('');
  const [signature, setSignature] = useState<string | null>(null);
  const [agree, setAgree] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (renter && !signer) setSigner(renter.name);
  }, [renter, signer]);

  const driver = withDriver && !!car.driverRatePerDay;
  const accountNeeded = needsAccount(tenant);
  const missing = renter ? missingFor(tenant, renter.docs, driver) : [];
  const hasContract = contractOn(tenant) && !!tenant.contract;
  // Same text the server renders and stores with the signature.
  const contractText =
    hasContract && renter
      ? renderContract(
          tenant.contract!.body,
          contractVars({
            business: tenant.name,
            renterName: renter.name,
            phone: renter.phone,
            carName: car.name,
            start,
            end,
            withDriver: driver,
            total,
            depositPct: tenant.depositPct,
            signedAt: Date.now(),
          }),
        )
      : '';
  const signed = !hasContract || (agree && !!signer.trim() && !!signature);
  const ready = datesOk && (accountNeeded ? !!renter && missing.length === 0 && signed : !!(renter || (guestName.trim() && guestPhone.trim())));

  const submit = async () => {
    setError('');
    setSending(true);
    try {
      const r = await call<Booked>(
        `/api/t/${tenant.slug}/bookings`,
        json('POST', {
          carId: car.id,
          start,
          end,
          withDriver: driver,
          notes,
          customerName: guestName,
          customerPhone: guestPhone,
          ...(hasContract ? { contractVersion: tenant.contract!.version, contractText, signature: { name: signer, image: signature, agree } } : {}),
        }),
      );
      if (!r.ok) {
        setError(r.data.error || 'Could not book');
        if (r.status === 409) onConflict();
        if (r.status === 401) setRenter(null);
      } else onBooked(r.data);
    } finally {
      setSending(false);
    }
  };

  if (!loaded) return <p className={s.note}>Loading…</p>;

  return (
    <div className={s.root}>
      {accountNeeded && !renter && (
        <Step n={1} title="Your account">
          <AccountForm tenant={tenant} onIn={setRenter} />
        </Step>
      )}

      {renter && (
        <div className={s.who}>
          <span>
            Booking as <b>{renter.name}</b> · {renter.phone}
          </span>
          <button type="button" className={s.link} onClick={logout}>
            Not you? Log out
          </button>
        </div>
      )}

      {renter && (tenant.requirements?.length ?? 0) > 0 && (
        <Step
          n={1}
          title="Requirements"
          aside={missing.length ? `${missing.length} still needed` : 'All set'}
          ok={missing.length === 0}
        >
          <RequirementsList tenant={tenant} renter={renter} withDriver={driver} onSaved={setRenter} />
          <p className={s.note}>Photos or PDF, up to 4 MB each. Only {tenant.name} can see them. Bring the originals at pickup.</p>
        </Step>
      )}

      {renter && hasContract && (
        <Step n={(tenant.requirements?.length ?? 0) > 0 ? 2 : 1} title={tenant.contract!.title} aside={signed ? 'Signed' : 'Read and sign'} ok={signed}>
          <div className={s.contract} tabIndex={0} aria-label="Agreement text">
            {contractText}
          </div>
          <label className={s.field}>
            <span>Type your full name</span>
            <input value={signer} onChange={(e) => setSigner(e.target.value)} autoComplete="name" />
          </label>
          <SignaturePad onChange={setSignature} />
          <label className={s.check}>
            <input type="checkbox" checked={agree} onChange={(e) => setAgree(e.target.checked)} />
            <span>
              I have read and agree to this {tenant.contract!.title.toLowerCase()}, and I sign it electronically.
            </span>
          </label>
        </Step>
      )}

      {!accountNeeded && !renter && (
        <>
          <label className={s.field}>
            <span>Full name</span>
            <input value={guestName} onChange={(e) => setGuestName(e.target.value)} placeholder="Juan Dela Cruz" autoComplete="name" />
          </label>
          <label className={s.field}>
            <span>Mobile number</span>
            <input value={guestPhone} onChange={(e) => setGuestPhone(e.target.value)} placeholder="0917 123 4567" inputMode="tel" autoComplete="tel" />
          </label>
        </>
      )}

      {(renter || !accountNeeded) && (
        <label className={s.field}>
          <span>Notes (optional)</span>
          <textarea value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Pickup location, destination, child seat…" rows={2} />
        </label>
      )}

      {error && <p className={s.bad}>{error}</p>}
      {(renter || !accountNeeded) && (
        <button type="button" className={s.primary} disabled={!ready || sending} onClick={submit}>
          {sending ? 'Checking the calendar…' : datesOk ? `Request booking · ${peso(total)}` : 'Request booking'}
        </button>
      )}
      {renter && !ready && datesOk && (
        <p className={s.note}>
          {missing.length
            ? `Add ${missing.map((m) => m.title).join(', ')} to continue.`
            : !signed
              ? 'Type your name, sign, and tick “I agree” to continue.'
              : ''}
        </p>
      )}
    </div>
  );
}

function Step({ n, title, aside, ok, children }: { n: number; title: string; aside?: string; ok?: boolean; children: React.ReactNode }) {
  return (
    <section className={s.step}>
      <header className={s.stepHead}>
        <span className={`${s.stepNo} ${ok ? s.stepOk : ''}`}>{ok ? '✓' : n}</span>
        <h3>{title}</h3>
        {aside && <span className={`${s.aside} ${ok ? s.asideOk : ''}`}>{aside}</span>}
      </header>
      {children}
    </section>
  );
}
