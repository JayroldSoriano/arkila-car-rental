'use client';

import { useEffect, useState } from 'react';

const SWATCHES = ['#ff5a1f', '#e0322b', '#0f8b8d', '#2f6bff', '#1f8a4c', '#7c3aed', '#d4a017', '#101418'];
const toSlug = (s: string) =>
  s.toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40);

export default function SignupForm() {
  const [f, setF] = useState({ name: '', slug: '', city: '', messengerUsername: '', phone: '', brandColor: SWATCHES[0], pin: '', sampleFleet: true });
  const [slugEdited, setSlugEdited] = useState(false);
  const [check, setCheck] = useState<{ available: boolean; reason: string | null } | null>(null);
  const [err, setErr] = useState('');
  const [saving, setSaving] = useState(false);
  const [origin, setOrigin] = useState('');
  useEffect(() => setOrigin(window.location.origin), []);
  const set = (p: Partial<typeof f>) => setF((x) => ({ ...x, ...p }));

  useEffect(() => {
    if (!f.slug) return setCheck(null);
    const t = setTimeout(async () => {
      const r = await fetch(`/api/tenants?slug=${encodeURIComponent(f.slug)}`);
      if (r.ok) setCheck(await r.json());
    }, 350);
    return () => clearTimeout(t);
  }, [f.slug]);

  return (
    <form
      className="card pad mt24"
      onSubmit={async (e) => {
        e.preventDefault(); setErr(''); setSaving(true);
        const r = await fetch('/api/tenants', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(f) });
        const j = await r.json().catch(() => ({}));
        setSaving(false);
        if (r.ok) window.location.href = `/${j.slug}/admin`;
        else setErr(j.error || 'Could not create the portal');
      }}
    >
      <div className="field"><label>Business name</label>
        <input className="input" required value={f.name} placeholder="e.g. Bayani Car Rentals"
          onChange={(e) => set({ name: e.target.value, ...(slugEdited ? {} : { slug: toSlug(e.target.value) }) })} />
      </div>
      <div className="field mt12"><label>Portal address</label>
        <div className="row" style={{ gap: 0 }}>
          <span className="input" style={{ width: 'auto', borderRadius: '10px 0 0 10px', borderRight: 0, background: 'var(--bg)', color: 'var(--muted)', whiteSpace: 'nowrap', display: 'flex', alignItems: 'center' }}>{origin.replace(/^https?:\/\//, '')}/</span>
          <input className="input" required value={f.slug} style={{ borderRadius: '0 10px 10px 0' }}
            onChange={(e) => { setSlugEdited(true); set({ slug: toSlug(e.target.value) }); }} />
        </div>
        {check && <span className={`tiny ${check.available ? '' : 'bad-text'}`} style={{ color: check.available ? 'var(--good)' : 'var(--bad)' }}>{check.available ? 'Available' : check.reason}</span>}
      </div>
      <div className="grid2 mt12">
        <div className="field"><label>City</label><input className="input" value={f.city} onChange={(e) => set({ city: e.target.value })} placeholder="Cebu City" /></div>
        <div className="field"><label>Mobile</label><input className="input" value={f.phone} onChange={(e) => set({ phone: e.target.value })} inputMode="tel" placeholder="0917 123 4567" /></div>
      </div>
      <div className="field mt12"><label>Messenger username (optional)</label><input className="input" value={f.messengerUsername} onChange={(e) => set({ messengerUsername: e.target.value })} placeholder="yourpage, from m.me/yourpage" /></div>
      <div className="field mt16"><label>Brand colour</label>
        <div className="row wraps" style={{ gap: 8 }}>
          {SWATCHES.map((c) => <button type="button" key={c} aria-label={`Use ${c}`} className={`swatch ${f.brandColor === c ? 'on' : ''}`} style={{ background: c }} onClick={() => set({ brandColor: c })} />)}
        </div>
      </div>
      <div className="field mt16"><label>Admin PIN</label>
        <input className="input" required inputMode="numeric" value={f.pin} onChange={(e) => set({ pin: e.target.value.replace(/\D/g, '').slice(0, 8) })} placeholder="4 to 8 digits" />
        <span className="tiny muted">You'll use this to open your admin at {origin.replace(/^https?:\/\//, '')}/{f.slug || 'your-address'}/admin</span>
      </div>
      <label className="check mt16"><input type="checkbox" checked={f.sampleFleet} onChange={(e) => set({ sampleFleet: e.target.checked })} /> Start with 4 sample cars I can edit</label>
      {err && <div className="alert bad mt12">{err}</div>}
      <button className="btn primary block mt16" disabled={saving || (check !== null && !check.available)}>{saving ? 'Creating…' : 'Create my portal'}</button>
    </form>
  );
}
