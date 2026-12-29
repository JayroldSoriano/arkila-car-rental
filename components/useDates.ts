'use client';

import { useEffect, useRef, useState } from 'react';
import { addDays, manilaToday, toIso } from '@/lib/time';

export interface DateSel {
  from: string;
  ft: string;
  to: string;
  tt: string;
}

export function defaultDates(): DateSel {
  const t = manilaToday();
  return { from: addDays(t, 1), ft: '09:00', to: addDays(t, 3), tt: '09:00' };
}

/** Pickup/return selection, kept in the URL so links carry it from list to car page. */
export function useDates() {
  const [sel, setSel] = useState<DateSel>(defaultDates);
  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    const d = defaultDates();
    const v = (k: keyof DateSel) => q.get(k) || d[k];
    setSel({ from: v('from'), ft: v('ft'), to: v('to'), tt: v('tt') });
  }, []);
  // The URL is written after the render, not inside the state updater: Next's router listens to
  // history changes and must not be updated while React is rendering.
  const pending = useRef<DateSel | null>(null);
  useEffect(() => {
    const next = pending.current;
    if (!next) return;
    pending.current = null;
    // Other parameters stay, such as the car picked on the landing page.
    const q = new URLSearchParams(window.location.search);
    for (const [k, v] of Object.entries(next)) q.set(k, v);
    window.history.replaceState(null, '', `${window.location.pathname}?${q}`);
  }, [sel]);
  const update = (patch: Partial<DateSel>) => {
    setSel((prev) => {
      const next = { ...prev, ...patch };
      if (next.to < next.from) next.to = next.from;
      pending.current = next;
      return next;
    });
  };
  const start = toIso(sel.from, sel.ft);
  const end = toIso(sel.to, sel.tt);
  const query = new URLSearchParams(sel as unknown as Record<string, string>).toString();
  return { sel, update, start, end, query, valid: Date.parse(end) > Date.parse(start) };
}

export const TIMES = Array.from({ length: 24 * 2 }, (_, i) => {
  const h = String(Math.floor(i / 2)).padStart(2, '0');
  return `${h}:${i % 2 ? '30' : '00'}`;
});
