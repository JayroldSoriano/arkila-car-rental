'use client';

import { useState } from 'react';
import type { Booking, PublicRenter, PublicTenant, Requirement, RequirementKind } from '@/lib/types';
import { applicable, CONTRACT_FIELDS, DEFAULT_CONTRACT_BODY, DEFAULT_CONTRACT_TITLE, isDone, SUGGESTED_REQUIREMENTS } from '@/lib/requirements';
import { fmtDate } from '@/lib/time';

/* Owner admin: what renters must submit, the rental agreement, and renters' accounts. */

type Api = (url: string, method?: string, body?: unknown) => Promise<{ ok: boolean; status: number; data: { error?: string } & Record<string, unknown> }>;

const KIND_LABEL: Record<RequirementKind, string> = { file: 'Upload a file', text: 'Type an answer', date: 'Pick a date' };
let tmp = 0;
const draftId = () => `new_${++tmp}`; // replaced by a stable id when saved

function RequirementsCard({ P, api, tenant, onSaved }: { P: string; api: Api; tenant: PublicTenant; onSaved: (m: string) => void }) {
  const [list, setList] = useState<Requirement[]>(tenant.requirements ?? []);
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState('');
  const set = (i: number, p: Partial<Requirement>) => setList((l) => l.map((r, j) => (j === i ? { ...r, ...p } : r)));
  const move = (i: number, d: number) =>
    setList((l) => {
      const n = [...l];
      const j = i + d;
      if (j < 0 || j >= n.length) return l;
      [n[i], n[j]] = [n[j], n[i]];
      return n;
    });

  const save = async () => {
    setErr('');
    setSaving(true);
    const r = await api(`${P}/settings`, 'PATCH', { requirements: list.map((x) => (x.id.startsWith('new_') ? { ...x, id: '' } : x)) });
    setSaving(false);
    if (r.ok) onSaved('Requirements saved. Renters see them on your booking page.');
    else setErr(r.data.error || 'Could not save');
  };

  return (
    <div className="card pad">
      <div className="bold">What renters must submit</div>
      <p className="small muted mt8">
        Renters upload these once to their account with you; they’re reused on every later booking. Leave the list empty to take bookings without
        documents.
      </p>
      {list.length === 0 && (
        <button type="button" className="btn mt12" onClick={() => setList(SUGGESTED_REQUIREMENTS.map((r) => ({ ...r, id: draftId() })))}>
          Start with the usual Philippine requirements
        </button>
      )}
      <div className="mt12" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        {list.map((r, i) => (
          <div key={r.id} className="req-edit">
            <div className="grid2">
              <div className="field">
                <label>Title</label>
                <input className="input" value={r.title} onChange={(e) => set(i, { title: e.target.value })} placeholder="Driver's license (front)" />
              </div>
              <div className="field">
                <label>Renter will</label>
                <select className="input" value={r.kind} onChange={(e) => set(i, { kind: e.target.value as RequirementKind })}>
                  {Object.entries(KIND_LABEL).map(([k, v]) => (
                    <option key={k} value={k}>
                      {v}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <div className="field mt8">
              <label>Help text (optional)</label>
              <input className="input" value={r.help} onChange={(e) => set(i, { help: e.target.value })} placeholder="e.g. Not expired, photo or scan" />
            </div>
            <div className="row wraps mt8" style={{ gap: 14 }}>
              <label className="check">
                <input type="checkbox" checked={r.required} onChange={(e) => set(i, { required: e.target.checked })} /> Required
              </label>
              <label className="check">
                <input type="checkbox" checked={r.selfDriveOnly} onChange={(e) => set(i, { selfDriveOnly: e.target.checked })} /> Self-drive only
              </label>
              <span style={{ flex: 1 }} />
              <button type="button" className="btn sm ghost" onClick={() => move(i, -1)} disabled={i === 0} aria-label="Move up">
                ↑
              </button>
              <button type="button" className="btn sm ghost" onClick={() => move(i, 1)} disabled={i === list.length - 1} aria-label="Move down">
                ↓
              </button>
              <button type="button" className="btn sm" onClick={() => setList((l) => l.filter((_, j) => j !== i))}>
                Remove
              </button>
            </div>
          </div>
        ))}
      </div>
      <div className="row wraps mt12">
        <button
          type="button"
          className="btn"
          onClick={() => setList((l) => [...l, { id: draftId(), title: '', kind: 'file', help: '', required: true, selfDriveOnly: false }])}
        >
          + Add requirement
        </button>
        <button type="button" className="btn primary" disabled={saving} onClick={save}>
          {saving ? 'Saving…' : 'Save requirements'}
        </button>
      </div>
      {err && <div className="alert bad mt12">{err}</div>}
    </div>
  );
}

function ContractCard({ P, api, tenant, onSaved }: { P: string; api: Api; tenant: PublicTenant; onSaved: (m: string) => void }) {
  const c = tenant.contract;
  const [enabled, setEnabled] = useState(!!c?.enabled);
  const [title, setTitle] = useState(c?.title ?? DEFAULT_CONTRACT_TITLE);
  const [body, setBody] = useState(c?.body ?? '');
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState('');

  const save = async () => {
    setErr('');
    setSaving(true);
    const r = await api(`${P}/settings`, 'PATCH', { contract: { enabled, title, body } });
    setSaving(false);
    if (r.ok) onSaved(enabled ? 'Agreement saved. Renters sign it before each booking.' : 'Agreement saved (turned off).');
    else setErr(r.data.error || 'Could not save');
  };

  return (
    <div className="card pad">
      <div className="row between wraps">
        <div className="bold">Rental agreement</div>
        <label className="check">
          <input type="checkbox" checked={enabled} onChange={(e) => setEnabled(e.target.checked)} /> Renters sign before booking
        </label>
      </div>
      <p className="small muted mt8">
        Renters read it with their booking details filled in, type their name and draw their signature. Each booking keeps a signed copy you can
        print. Electronic signatures are valid under the E-Commerce Act (RA 8792). The starting text is a template, not legal advice: adapt it to
        your rules and have it checked.
      </p>
      <div className="field mt12">
        <label>Title</label>
        <input className="input" value={title} onChange={(e) => setTitle(e.target.value)} />
      </div>
      <div className="field mt12">
        <label>Agreement text</label>
        <textarea className="input" style={{ minHeight: 320, fontSize: 13.5, lineHeight: 1.5 }} value={body} onChange={(e) => setBody(e.target.value)} />
      </div>
      <p className="tiny muted mt8">
        Filled in for each booking:{' '}
        {Object.entries(CONTRACT_FIELDS).map(([k, v], i) => (
          <span key={k}>
            {i > 0 && ' · '}
            <code>{`{{${k}}}`}</code> {v.toLowerCase()}
          </span>
        ))}
      </p>
      <div className="row wraps mt12">
        {!body.trim() || body !== DEFAULT_CONTRACT_BODY ? (
          <button
            type="button"
            className="btn"
            onClick={() => {
              if (!body.trim() || confirm('Replace your text with the template?')) {
                setBody(DEFAULT_CONTRACT_BODY);
                if (!title.trim()) setTitle(DEFAULT_CONTRACT_TITLE);
              }
            }}
          >
            Use the template
          </button>
        ) : null}
        <button type="button" className="btn primary" disabled={saving} onClick={save}>
          {saving ? 'Saving…' : 'Save agreement'}
        </button>
      </div>
      {c && <p className="tiny muted mt8">Version {c.version}, last changed {fmtDate(c.updatedAt.slice(0, 10))}. Signed copies keep the version that was signed.</p>}
      {err && <div className="alert bad mt12">{err}</div>}
    </div>
  );
}

function RentersCard({ P, api, tenant, renters }: { P: string; api: Api; tenant: PublicTenant; renters: PublicRenter[] }) {
  const [temp, setTemp] = useState<Record<string, string>>({});
  const total = tenant.requirements?.filter((r) => r.required).length ?? 0;
  return (
    <div className="card pad">
      <div className="bold">Renter accounts ({renters.length})</div>
      <p className="small muted mt8">Renters sign up with their mobile number. If one forgets their password, reset it here and send them the temporary one.</p>
      {renters.length === 0 ? (
        <p className="small muted mt12">No renter accounts yet.</p>
      ) : (
        <div className="list mt12">
          {renters.map((r) => {
            const done = (tenant.requirements ?? []).filter((q) => q.required && isDone(q, r.docs[q.id])).length;
            return (
              <div key={r.id} className="item row between wraps">
                <div>
                  <b>{r.name}</b>
                  <div className="small muted">
                    {r.phone} · joined {fmtDate(r.createdAt.slice(0, 10))} · documents {done}/{total}
                  </div>
                  {temp[r.id] && (
                    <div className="alert good mt8">
                      Temporary password: <b>{temp[r.id]}</b>. Send it to {r.name.split(' ')[0]}; they can log in with it right away.
                    </div>
                  )}
                </div>
                <button
                  type="button"
                  className="btn sm"
                  onClick={async () => {
                    if (!confirm(`Reset ${r.name}'s password? They'll be logged out on every device.`)) return;
                    const x = await api(`${P}/renters/${r.id}`, 'POST', { action: 'reset-password' });
                    if (x.ok) setTemp((t) => ({ ...t, [r.id]: String(x.data.tempPassword) }));
                  }}
                >
                  Reset password
                </button>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

export function RequirementsTab(props: { P: string; api: Api; tenant: PublicTenant; renters: PublicRenter[]; onSaved: (m: string) => void }) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16, maxWidth: 760 }}>
      <RequirementsCard {...props} />
      <ContractCard {...props} />
      <RentersCard {...props} />
    </div>
  );
}

/** Inside an owner's booking sheet: the renter's documents and the signed agreement for a web booking. */
export function BookingRenter({ P, base, tenant, renters, booking }: { P: string; base: string; tenant: PublicTenant; renters: PublicRenter[]; booking: Booking }) {
  const r = booking.renterId ? renters.find((x) => x.id === booking.renterId) : undefined;
  if (!r && !booking.contract) return null;
  const reqs = applicable(tenant, booking.withDriver);
  return (
    <div className="totalbox mt16">
      <div className="bold">Renter’s requirements</div>
      {r ? (
        reqs.map((q) => {
          const d = r.docs[q.id];
          return (
            <div key={q.id} className="line">
              <span>{q.title}</span>
              {d?.file ? (
                <a href={`${P}/files?key=${encodeURIComponent(d.file.key)}`} target="_blank" rel="noreferrer">
                  View {d.file.type === 'application/pdf' ? 'PDF' : 'photo'}
                </a>
              ) : d?.value ? (
                <b style={{ overflowWrap: 'anywhere' }}>{q.kind === 'date' ? fmtDate(d.value) : d.value}</b>
              ) : (
                <span className="muted">{q.required ? 'Missing' : '—'}</span>
              )}
            </div>
          );
        })
      ) : (
        <div className="line muted">
          <span>Renter account was removed</span>
        </div>
      )}
      {booking.contract && (
        <div className="line">
          <span>
            {booking.contract.title} (v{booking.contract.version})
          </span>
          <a href={`${base}/contract/${booking.id}`} target="_blank" rel="noreferrer">
            Signed by {booking.contract.signerName}
          </a>
        </div>
      )}
    </div>
  );
}
