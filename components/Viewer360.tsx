'use client';

import { useEffect, useRef, useState } from 'react';
import CarArt from './CarArt';
import type { Car } from '@/lib/types';

declare module 'react' {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace JSX {
    interface IntrinsicElements {
      'model-viewer': React.DetailedHTMLProps<React.HTMLAttributes<HTMLElement>, HTMLElement> & Record<string, unknown>;
    }
  }
}

const VARIANT_SWATCH: Record<string, string> = {
  'Carmine Candy': '#9b1b2a',
  'Pearly Swirly': '#e9e4dc',
  'Torched Graphite': '#3a3d42',
};

type MV = HTMLElement & { availableVariants?: string[]; variantName?: string | null };

export default function Viewer360({ car }: { car: Car }) {
  const [mode, setMode] = useState<'3d' | 'photo'>(car.model3dUrl ? '3d' : 'photo');
  const [ready, setReady] = useState(false);
  const [progress, setProgress] = useState(0);
  const [variants, setVariants] = useState<string[]>([]);
  const [variant, setVariant] = useState<string | null>(null);
  const ref = useRef<MV | null>(null);

  useEffect(() => {
    if (mode !== '3d') return;
    import('@google/model-viewer').then(() => {
      // model-viewer only enables its built-in meshopt decoder once a decoder script
      // location is set; it loads that script, then uses its own bundled decoder.
      // A tiny local file keeps this free of third-party CDNs.
      const MV = customElements.get('model-viewer') as unknown as { meshoptDecoderLocation?: string };
      if (MV && !MV.meshoptDecoderLocation) MV.meshoptDecoderLocation = '/meshopt-ready.js';
      setReady(true);
    });
  }, [mode]);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const onLoad = () => {
      const v = el.availableVariants ?? [];
      setVariants(v);
      setVariant(el.variantName ?? v[0] ?? null);
      setProgress(1);
    };
    const onProgress = (e: Event) => setProgress((e as CustomEvent).detail.totalProgress ?? 0);
    el.addEventListener('load', onLoad);
    el.addEventListener('progress', onProgress);
    return () => {
      el.removeEventListener('load', onLoad);
      el.removeEventListener('progress', onProgress);
    };
  }, [ready, mode]);

  const pick = (v: string) => {
    if (ref.current) ref.current.variantName = v;
    setVariant(v);
  };

  return (
    <div className="viewer">
      <div className="tabs">
        <div className="seg">
          {car.model3dUrl && (
            <button className={mode === '3d' ? 'on' : ''} onClick={() => setMode('3d')}>
              360° view
            </button>
          )}
          <button className={mode === 'photo' ? 'on' : ''} onClick={() => setMode('photo')}>
            Photo
          </button>
        </div>
      </div>

      {mode === '3d' && car.model3dUrl ? (
        <>
          {ready && (
            <model-viewer
              ref={ref as never}
              src={car.model3dUrl}
              alt={`3D model for ${car.name}`}
              camera-controls=""
              touch-action="pan-y"
              auto-rotate=""
              auto-rotate-delay="1500"
              rotation-per-second="18deg"
              interaction-prompt="none"
              shadow-intensity="1"
              shadow-softness="0.8"
              exposure="1.05"
              environment-image="neutral"
              camera-orbit="-30deg 75deg auto"
              min-camera-orbit="auto 20deg auto"
              max-camera-orbit="auto 95deg auto"
              ar=""
              ar-modes="webxr scene-viewer quick-look"
            />
          )}
          {progress < 1 && <div className="progress">Loading 3D model… {Math.round(progress * 100)}%</div>}
          {variants.length > 1 && (
            <div className="swatches" aria-label="Paint colours">
              {variants.map((v) => (
                <button
                  key={v}
                  title={v}
                  aria-label={v}
                  className={`swatch ${variant === v ? 'on' : ''}`}
                  style={{ background: VARIANT_SWATCH[v] ?? '#999' }}
                  onClick={() => pick(v)}
                />
              ))}
            </div>
          )}
          <div className="hint">Drag to rotate · pinch to zoom{car.model3dIsSample ? ' · sample model' : ''}</div>
        </>
      ) : (
        <div style={{ aspectRatio: '16/9', display: 'grid', placeItems: 'center' }}>
          <CarArt type={car.type} color={car.color} width="78%" />
        </div>
      )}
    </div>
  );
}
