'use client';

import { useEffect, useRef } from 'react';
import type { ResolvedModel } from '@/lib/fleetModels';
import s from './fleet.module.css';

/* <model-viewer>, created by hand so no JSX typings are needed. Shared by the fleet carousel and the fleet car page. */

let viewerReady: Promise<void> | null = null;
function loadModelViewer() {
  viewerReady ??= import('@google/model-viewer').then(() => {
    const C = customElements.get('model-viewer') as unknown as { meshoptDecoderLocation?: string } | undefined;
    // Same empty file the car page uses: it switches on model-viewer's bundled meshopt decoder.
    if (C && !C.meshoptDecoderLocation) C.meshoptDecoderLocation = '/meshopt-ready.js';
  });
  return viewerReady;
}

type ModelEl = HTMLElement & {
  src: string;
  model?: { materials: { name: string; pbrMetallicRoughness: { setBaseColorFactor(c: [number, number, number, number]): void } }[] };
};

export function prefersReducedMotion() {
  return typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/** '#c9ccd1' -> linear RGBA, the color space glTF base colors use. */
function hexToLinear(hex: string): [number, number, number, number] | null {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return null;
  const n = parseInt(m[1], 16);
  const lin = (v: number) => {
    const c = v / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  return [lin((n >> 16) & 255), lin((n >> 8) & 255), lin(n & 255), 1];
}

/**
 * A slowly turning car. `interactive` adds drag-to-turn (the car page); without it the viewer
 * ignores the pointer, so the carousel can use drags for swiping.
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

  useEffect(() => {
    const el = host.current;
    if (!el) return;
    const mv = document.createElement('model-viewer') as ModelEl;
    const set = (k: string, v: string) => mv.setAttribute(k, v);
    set('alt', alt);
    set('camera-orbit', '-35deg 74deg 105%');
    set('field-of-view', '26deg');
    set('disable-zoom', '');
    set('disable-pan', '');
    set('interaction-prompt', 'none');
    set('shadow-intensity', '1.1');
    set('shadow-softness', '0.9');
    set('exposure', '1.05');
    set('environment-image', 'neutral');
    set('loading', eager ? 'eager' : 'lazy');
    if (!prefersReducedMotion()) {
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
    el.appendChild(mv);
    let alive = true;
    const rgba = model.tint && color ? hexToLinear(color) : null;
    if (rgba) {
      mv.addEventListener('load', () => {
        mv.model?.materials.find((m) => m.name === 'Paint')?.pbrMetallicRoughness.setBaseColorFactor(rgba);
      });
    }
    loadModelViewer().then(() => {
      if (alive) mv.src = model.src;
    });
    return () => {
      alive = false;
      mv.remove();
    };
  }, [model.src, model.tint, color, alt, eager, interactive]);

  return <div ref={host} className={s.stage} />;
}
