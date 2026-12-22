'use client';

import { useState } from 'react';
import { dayStatus } from '@/lib/availability';
import { addDays, manilaToday } from '@/lib/time';

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

export default function MonthCalendar({
  ranges,
  from,
  to,
  onPick,
}: {
  ranges: { start: string; end: string }[];
  from: string;
  to: string;
  onPick: (date: string) => void;
}) {
  const today = manilaToday();
  const [ym, setYm] = useState(() => from.slice(0, 7));
  const [y, m] = ym.split('-').map(Number);
  const first = `${ym}-01`;
  const lead = new Date(`${first}T00:00:00Z`).getUTCDay();
  const dim = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const shift = (n: number) => {
    const d = new Date(Date.UTC(y, m - 1 + n, 1));
    setYm(d.toISOString().slice(0, 7));
  };
  const canBack = ym > today.slice(0, 7);

  return (
    <div>
      <div className="row between">
        <button type="button" className="btn sm ghost" disabled={!canBack} onClick={() => shift(-1)} aria-label="Previous month">‹</button>
        <div className="bold">{MONTHS[m - 1]} {y}</div>
        <button type="button" className="btn sm ghost" onClick={() => shift(1)} aria-label="Next month">›</button>
      </div>
      <div className="cal mt8">
        {['S', 'M', 'T', 'W', 'T', 'F', 'S'].map((d, i) => <div key={i} className="wd">{d}</div>)}
        {Array.from({ length: lead }, (_, i) => <div key={`b${i}`} className="d blank" />)}
        {Array.from({ length: dim }, (_, i) => {
          const date = addDays(first, i);
          const past = date < today;
          const st = past ? 'past' : dayStatus(ranges, date);
          const sel = date === from || date === to;
          const inr = date > from && date < to;
          const cls = `d ${st} ${sel ? 'sel' : inr ? 'inrange' : ''}`;
          return (
            <button type="button" key={date} className={cls} disabled={past || st === 'busy'} onClick={() => onPick(date)} title={st === 'partial' ? 'Partly booked — check times' : undefined}>
              {i + 1}
            </button>
          );
        })}
      </div>
      <div className="legend mt12">
        <span><i className="sw" style={{ background: 'var(--good-soft)' }} />Open</span>
        <span><i className="sw" style={{ background: 'repeating-linear-gradient(135deg, var(--good-soft) 0 3px, var(--line-2) 3px 6px)' }} />Partly booked</span>
        <span><i className="sw" style={{ background: 'var(--line-2)' }} />Booked</span>
      </div>
    </div>
  );
}
