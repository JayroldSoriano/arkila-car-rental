'use client';

import { useEffect, useRef, type ReactNode } from 'react';
import { FRAME_H, FRAME_W, unpackFrames } from '@/lib/turn';
import { decode } from '@/lib/turnDraw';
import t from './turn.module.css';

/** Decoded photos are about 3 MB each in memory, so only the ones near the current view are kept ready. */
const KEEP = 26;
const AHEAD = 7;

export interface TurnHandle {
  /** The photo on show. */
  frame: () => number;
  go: (frame: number) => void;
  redraw: () => void;
}

/**
 * Turns a car by showing one photo after another. It works after the first pack has loaded and gets smoother
 * as the rest arrive.
 */
export default function TurnViewer({
  load,
  frames,
  alt,
  fit = 'cover',
  intro = true,
  drag = true,
  paint,
  handle,
  onFrame,
  onReady,
  onFail,
  children,
}: {
  /** One entry per pack, in loading order; or the photos themselves. */
  load: (() => Promise<Uint8Array>)[] | Blob[];
  frames: number;
  alt: string;
  fit?: 'cover' | 'contain';
  intro?: boolean;
  drag?: boolean;
  /** Draws on top of a photo, in frame pixels. */
  paint?: (x: CanvasRenderingContext2D, frame: number) => void;
  handle?: (h: TurnHandle) => void;
  onFrame?: (frame: number) => void;
  onReady?: () => void;
  onFail?: () => void;
  children?: ReactNode;
}) {
  const box = useRef<HTMLDivElement>(null);
  const cv = useRef<HTMLCanvasElement>(null);
  const live = useRef({ paint, onFrame, onReady, onFail, drag });
  live.current = { paint, onFrame, onReady, onFail, drag };

  useEffect(() => {
    const el = box.current!;
    const c = cv.current!;
    const x = c.getContext('2d')!;
    const blobs: (Blob | null)[] = Array(frames).fill(null);
    const ready = new Map<number, Awaited<ReturnType<typeof decode>>>();
    const busy = new Set<number>();
    let pos = 0;
    let speed = 0;
    let held = false;
    let shown = -1;
    let dead = false;
    let raf = 0;
    let last = 0;
    let started = false;
    let way = 1;
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const wrap = (i: number) => ((i % frames) + frames) % frames;
    const apart = (a: number, b: number) => Math.min(wrap(a - b), wrap(b - a));
    const now = () => wrap(Math.round(pos));
    const near = (i: number, has: (k: number) => boolean) => {
      for (let d = 0; d <= frames / 2; d++) {
        if (has(wrap(i + d * way))) return wrap(i + d * way);
        if (has(wrap(i - d * way))) return wrap(i - d * way);
      }
      return -1;
    };

    const draw = (force = false) => {
      const i = near(now(), (k) => ready.has(k));
      if (i < 0 || (i === shown && !force)) return;
      const changed = i !== shown;
      shown = i;
      x.drawImage(ready.get(i)!, 0, 0, FRAME_W, FRAME_H);
      live.current.paint?.(x, i);
      if (changed) live.current.onFrame?.(i);
    };
    const want = async (i: number) => {
      const blob = blobs[i];
      if (!blob || ready.has(i) || busy.has(i) || busy.size > 3) return;
      busy.add(i);
      try {
        const pic = await decode(blob);
        if (dead) return pic.close?.();
        ready.set(i, pic);
        if (ready.size > KEEP) {
          const far = [...ready.keys()].sort((a, b) => apart(b, now()) - apart(a, now()))[0];
          ready.get(far)!.close?.();
          ready.delete(far);
          if (far === shown) shown = -1;
        }
        draw();
      } catch {
        blobs[i] = null; // a photo that won't open is skipped, its neighbours stand in
      } finally {
        busy.delete(i);
        if (!dead) fill();
      }
    };
    const fill = () => {
      const at = now();
      for (let d = 0; d <= AHEAD && busy.size <= 3; d++) {
        const a = near(at + d * way, (k) => !!blobs[k]);
        if (a >= 0) want(a);
        if (d < 4) {
          const b = near(at - d * way, (k) => !!blobs[k]);
          if (b >= 0) want(b);
        }
      }
    };
    const tick = (time: number) => {
      raf = 0;
      const dt = Math.min(50, time - last || 16);
      last = time;
      if (!held) {
        pos += speed * dt;
        speed *= Math.exp(-dt / 420);
        if (Math.abs(speed) < 0.0012) speed = 0;
      }
      draw();
      fill();
      if (speed && !held) run();
    };
    const run = () => {
      if (!raf && !dead) raf = requestAnimationFrame(tick);
    };
    const start = () => {
      if (started || dead) return;
      started = true;
      live.current.onReady?.();
      // A short turn on arrival shows that the car can be turned.
      if (intro && !still) {
        speed = (frames / 4.5) / 420;
        run();
      }
    };

    // Keep the drawing as sharp as the photo, and let CSS size it.
    c.width = FRAME_W;
    c.height = FRAME_H;

    (async () => {
      try {
        if (typeof load[0] !== 'function') {
          (load as Blob[]).forEach((b, i) => (blobs[i] = b));
          await want(0);
          start();
          return;
        }
        for (const get of load as (() => Promise<Uint8Array>)[]) {
          const pack = unpackFrames(await get());
          if (dead) return;
          if (!pack) throw new Error('not a turnaround');
          for (const f of pack) if (f.index < frames) blobs[f.index] = new Blob([f.data as BlobPart], { type: 'image/jpeg' });
          await want(near(now(), (k) => !!blobs[k]));
          fill();
          start();
        }
      } catch {
        if (!dead && !started) live.current.onFail?.();
      }
    })();

    let px = 0;
    let pt = 0;
    const down = (e: PointerEvent) => {
      if (!live.current.drag || (e.target as HTMLElement).closest('button,[data-hold]')) return;
      held = true;
      speed = 0;
      px = e.clientX;
      pt = e.timeStamp;
      el.setPointerCapture(e.pointerId);
    };
    const move = (e: PointerEvent) => {
      if (!held) return;
      const d = ((e.clientX - px) / el.clientWidth) * frames * 0.55;
      const dt = Math.max(1, e.timeStamp - pt);
      px = e.clientX;
      pt = e.timeStamp;
      pos += d;
      if (d) way = Math.sign(d);
      speed = speed * 0.6 + (d / dt) * 0.4;
      run();
    };
    const up = (e: PointerEvent) => {
      if (!held) return;
      held = false;
      if (still || e.timeStamp - pt > 90) speed = 0;
      run();
    };
    const key = (e: KeyboardEvent) => {
      const s = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
      if (!s || !live.current.drag) return;
      e.preventDefault();
      speed = 0;
      way = s;
      pos = Math.round(pos) + s;
      run();
    };
    el.addEventListener('pointerdown', down);
    el.addEventListener('pointermove', move);
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
    el.addEventListener('keydown', key);
    handle?.({
      frame: () => Math.max(0, shown),
      go: (i) => {
        speed = 0;
        pos = i;
        shown = -1;
        run();
      },
      redraw: () => draw(true),
    });
    return () => {
      dead = true;
      cancelAnimationFrame(raf);
      el.removeEventListener('pointerdown', down);
      el.removeEventListener('pointermove', move);
      el.removeEventListener('pointerup', up);
      el.removeEventListener('pointercancel', up);
      el.removeEventListener('keydown', key);
      for (const p of ready.values()) p.close?.();
    };
    // A new set of photos mounts a new viewer (see the key at each use).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div ref={box} className={t.viewer} data-fit={fit} data-drag={drag} tabIndex={0} role="img" aria-label={`${alt}. Drag, or use the left and right arrow keys, to turn it.`}>
      <canvas ref={cv} />
      {children}
    </div>
  );
}

/** Loaders for a car's published packs. */
export const turnPacks = (slug: string, carId: string, turn: { id: string; packs: number }) =>
  Array.from({ length: turn.packs }, (_, k) => async () => {
    const r = await fetch(`/api/t/${slug}/turn/${carId}/${turn.id}/${k}`);
    if (!r.ok) throw new Error(String(r.status));
    return new Uint8Array(await r.arrayBuffer());
  });
