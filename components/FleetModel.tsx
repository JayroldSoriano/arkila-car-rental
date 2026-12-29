'use client';

import { useEffect, useRef } from 'react';
import type { ResolvedModel } from '@/lib/fleetModels';
import s from './showroom.module.css';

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

/** Why the 3D view stayed closed: this browser has no 3D drawing at all, or this one file didn't load. */
export type Fail3d = 'browser' | 'file';

/** What the 3D button says. */
export function label3d(open: boolean, ready: boolean, fail: Fail3d | null): string {
  if (open) return ready ? 'Close 3D' : 'Loading 3D…';
  if (fail) return fail === 'browser' ? 'This browser can’t show 3D' : 'Try 3D again';
  return 'Turn it in 3D';
}

let has3d: boolean | null = null;
/** model-viewer needs WebGL 2. Without it the viewer reports the car as loaded but draws nothing. */
function canDraw3d(): boolean {
  if (has3d === null) {
    const gl = document.createElement('canvas').getContext('webgl2');
    has3d = !!gl;
    gl?.getExtension('WEBGL_lose_context')?.loseContext();
  }
  return has3d;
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

/** Materials that hold the body color: ours in the stand-ins, the authors' own in the files where it is one material. */
const PAINT_MATERIALS = new Set(['Paint', 'carpaint', 'carpaint_gold', 'carpaint_Second']);

export function tintOnLoad(mv: ModelEl, model: ResolvedModel, color?: string) {
  const rgba = model.tint && color ? hexToLinear(color) : null;
  if (!rgba) return;
  mv.addEventListener('load', () => {
    for (const m of mv.model?.materials ?? []) if (PAINT_MATERIALS.has(m.name)) m.pbrMetallicRoughness.setBaseColorFactor(rgba);
  });
}

/**
 * The car in 3D, standing on whatever backdrop the page gives it. `interactive` adds drag-to-turn;
 * without it the viewer ignores the pointer.
 */
export default function FleetModel({
  model,
  color,
  alt,
  eager,
  interactive,
  onReady,
  onFail,
}: {
  model: ResolvedModel;
  color?: string;
  alt: string;
  eager?: boolean;
  interactive?: boolean;
  onReady?: () => void;
  onFail?: (why: Fail3d) => void;
}) {
  const ready = useRef(onReady);
  ready.current = onReady;
  const fail = useRef(onFail);
  fail.current = onFail;
  const host = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = host.current;
    if (!el) return;
    if (!canDraw3d()) {
      fail.current?.('browser');
      return;
    }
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
    el.appendChild(mv);
    tintOnLoad(mv, model, color);
    mv.addEventListener('load', () => ready.current?.());

    let alive = true;
    const failed = () => alive && fail.current?.('file');
    mv.addEventListener('error', failed);
    loadModelViewer().then(() => {
      if (alive) mv.src = model.src;
    }, failed);

    return () => {
      alive = false;
      mv.remove();
    };
  }, [model, color, alt, eager, interactive]);

  return <div ref={host} className={s.model} />;
}
