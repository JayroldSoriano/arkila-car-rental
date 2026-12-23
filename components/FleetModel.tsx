'use client';

import { useEffect, useRef } from 'react';
import type { ResolvedModel } from '@/lib/fleetModels';
import s from './fleet.module.css';

/* <model-viewer>, created by hand so no JSX typings are needed. Shared by the fleet hero, the fleet
   carousel and the fleet car page. */

let viewerReady: Promise<void> | null = null;
export function loadModelViewer() {
  viewerReady ??= import('@google/model-viewer').then(() => {
    const C = customElements.get('model-viewer') as unknown as { meshoptDecoderLocation?: string } | undefined;
    // An empty local file: setting it switches on model-viewer's bundled meshopt decoder.
    if (C && !C.meshoptDecoderLocation) C.meshoptDecoderLocation = '/meshopt-ready.js';
  });
  return viewerReady;
}

export type ModelEl = HTMLElement & {
  src: string;
  cameraOrbit: string;
  turntableRotation?: number;
  getCameraOrbit?: () => { theta: number };
  model?: { materials: { name: string; pbrMetallicRoughness: { setBaseColorFactor(c: [number, number, number, number]): void } }[] };
};

export function prefersReducedMotion() {
  return typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/** '#c9ccd1' -> linear RGBA, the color space glTF base colors use. */
export function hexToLinear(hex: string): [number, number, number, number] | null {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return null;
  const n = parseInt(m[1], 16);
  const lin = (v: number) => {
    const c = v / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  return [lin((n >> 16) & 255), lin((n >> 8) & 255), lin(n & 255), 1];
}

/** Body-type stand-ins have one "Paint" material that takes the car's own color. */
export function tintOnLoad(mv: ModelEl, model: ResolvedModel, color?: string) {
  const rgba = model.tint && color ? hexToLinear(color) : null;
  if (!rgba) return;
  mv.addEventListener('load', () => {
    mv.model?.materials.find((m) => m.name === 'Paint')?.pbrMetallicRoughness.setBaseColorFactor(rgba);
  });
}

/**
 * A car standing on a showroom turntable. The plate under it turns with the car: its angle is read
 * from the viewer every frame while it is on screen, so it also follows a renter's drag.
 * `interactive` adds drag-to-turn (the car page); without it the viewer ignores the pointer, so the
 * carousel can use drags for swiping.
 */
export default function FleetModel({
  model,
  color,
  alt,
  eager,
  interactive,
}: {
  model: ResolvedModel;
  color?: string;
  alt: string;
  eager?: boolean;
  interactive?: boolean;
}) {
  const host = useRef<HTMLDivElement>(null);
  const mvHost = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = host.current;
    const slot = mvHost.current;
    if (!el || !slot) return;
    const reduced = prefersReducedMotion();

    // Wide stages frame the car closer: model-viewer fits the car's footprint to the height.
    const wide = el.clientWidth / Math.max(1, el.clientHeight) > 1.45;
    const mv = document.createElement('model-viewer') as ModelEl;
    const set = (k: string, v: string) => mv.setAttribute(k, v);
    set('alt', alt);
    set('camera-orbit', `-35deg 74deg ${wide ? '88%' : '102%'}`);
    set('field-of-view', '26deg');
    set('disable-zoom', '');
    set('disable-pan', '');
    set('interaction-prompt', 'none');
    set('shadow-intensity', '1.2');
    set('shadow-softness', '0.85');
    set('exposure', '1.05');
    set('environment-image', 'neutral');
    set('loading', eager ? 'eager' : 'lazy');
    if (!reduced) {
      set('auto-rotate', '');
      set('rotation-per-second', '16deg');
      set('auto-rotate-delay', interactive ? '2500' : '0');
    }
    if (interactive) {
      set('camera-controls', '');
      set('touch-action', 'pan-y');
      set('min-camera-orbit', 'auto 45deg auto');
      set('max-camera-orbit', 'auto 88deg auto');
    } else {
      set('disable-tap', '');
    }
    mv.className = s.mv;
    slot.appendChild(mv);
    tintOnLoad(mv, model, color);

    let alive = true;
    loadModelViewer().then(() => {
      if (alive) mv.src = model.src;
    });

    // Size the turntable to the stage, and turn it with the car while the stage is on screen.
    const fit = () => el.style.setProperty('--fit', `${Math.min(el.clientWidth, el.clientHeight * 1.5)}px`);
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(el);

    let raf = 0;
    let last = NaN;
    const spin = () => {
      const theta = mv.getCameraOrbit?.().theta ?? 0;
      const deg = (((mv.turntableRotation ?? 0) - theta) * 180) / Math.PI;
      if (Math.abs(deg - last) > 0.05) {
        last = deg;
        el.style.setProperty('--spin', `${deg.toFixed(2)}deg`);
      }
      raf = requestAnimationFrame(spin);
    };
    const io = new IntersectionObserver(([e]) => {
      cancelAnimationFrame(raf);
      if (e.isIntersecting) raf = requestAnimationFrame(spin);
    });
    io.observe(el);

    return () => {
      alive = false;
      cancelAnimationFrame(raf);
      io.disconnect();
      ro.disconnect();
      mv.remove();
    };
  }, [model, color, alt, eager, interactive]);

  return (
    <div ref={host} className={s.stage}>
      <span className={s.turntable} aria-hidden>
        <i className={s.plate} />
        <i className={s.ticks} />
        <i className={s.index} />
      </span>
      <div ref={mvHost} className={s.mvSlot} />
    </div>
  );
}
