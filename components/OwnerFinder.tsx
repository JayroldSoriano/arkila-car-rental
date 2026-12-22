'use client';

import { useState } from 'react';

export default function OwnerFinder() {
  const [v, setV] = useState('');
  const [err, setErr] = useState('');
  return (
    <form
      className="card pad"
      onSubmit={async (e) => {
        e.preventDefault();
        // Accept "sakay-rentals", "/sakay-rentals" or a full portal link.
        const slug = v.trim().replace(/^https?:\/\/[^/]+/, '').replace(/^\/+/, '').split(/[/?#]/)[0].toLowerCase();
        if (!slug) return;
        const r = await fetch(`/api/t/${encodeURIComponent(slug)}/public`);
        if (r.ok) window.location.href = `/${slug}/admin`;
        else setErr("We couldn't find a portal at that address.");
      }}
    >
      <h1 style={{ fontSize: 24 }}>Owner login</h1>
      <p className="muted small mt8">Enter your portal address. You'll sign in with your PIN on your portal's admin page.</p>
      <div className="field mt16"><label>Portal address</label><input className="input" autoFocus value={v} onChange={(e) => { setV(e.target.value); setErr(''); }} placeholder="e.g. sakay-rentals" /></div>
      {err && <div className="alert bad mt12">{err}</div>}
      <button className="btn dark block mt16">Continue</button>
      <p className="tiny muted mt12">Demo portals: sakay-rentals and bayani-rentals (PIN 1234).</p>
    </form>
  );
}
