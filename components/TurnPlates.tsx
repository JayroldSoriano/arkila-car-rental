'use client';

import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type PointerEvent as Press } from 'react';
import { FRAME_H, FRAME_W, type Box } from '@/lib/turn';
import { followPlate, type Cover } from '@/lib/turnClean';
import { cover, halfLuma } from '@/lib/turnDraw';
import TurnViewer, { type TurnHandle } from './TurnViewer';
import s from './showroom.module.css';
import t from './turn.module.css';

type Step = 'front' | 'back' | 'extra' | 'check';
/** Covers that belong together: one plate, followed from photo to photo. */
type Layer = Map<number, Cover>;

const PLATE: Box = { x: 0.42, y: 0.69, w: 0.16, h: 0.07 };
const SPOT: Box = { x: 0.42, y: 0.4, w: 0.16, h: 0.16 };

/** Covers number plates (and anything else private) before a renter can see a photo. */
export default function TurnPlates({
  frames,
  drift,
  carName,
  start,
  error,
  sendLabel,
  onSend,
  onRetake,
}: {
  frames: Blob[];
  /** How far off the middle the car is in each photo. */
  drift: number[];
  carName: string;
  /** Covers from before, when sending them failed. */
  start: Cover[][] | null;
  error: string;
  sendLabel: string;
  onSend: (covers: Cover[][]) => void;
  onRetake?: (frame: number) => void;
}) {
  const n = frames.length;
  const [step, setStep] = useState<Step>(start ? 'check' : 'front');
  const [front, setFront] = useState<Layer>(new Map());
  const [back, setBack] = useState<Layer>(new Map());
  const [extra, setExtra] = useState<Layer[]>([]);
  const [box, setBox] = useState<Box>(PLATE);
  const [spot, setSpot] = useState(0);
  const [working, setWorking] = useState(false);
  const [sure, setSure] = useState(false);
  const [asked, setAsked] = useState(false);
  const viewer = useRef<TurnHandle | null>(null);
  const luma = useMemo(() => halfLuma(frames), [frames]);

  const covers = useMemo(() => {
    const all: Cover[][] = Array.from({ length: n }, (_, i) => [...(start?.[i] ?? [])]);
    for (const layer of [front, back, ...extra]) for (const [i, c] of layer) all[i].push(c);
    return all;
  }, [n, start, front, back, extra]);
  const guessed = useMemo(() => covers.flatMap((c, i) => (c.some((x) => !x.sure) ? [i] : [])), [covers]);
  const held = useRef(covers);
  held.current = covers;
  useEffect(() => viewer.current?.redraw(), [covers]);

  const at = step === 'front' ? 0 : step === 'back' ? Math.round(n / 2) : spot;
  const next = (to: Step) => {
    setBox(to === 'extra' ? SPOT : PLATE);
    setSure(false);
    setStep(to);
  };
  const apply = async () => {
    setWorking(true);
    const found = await followPlate(luma, n, at, box, drift);
    if (step === 'front') setFront(found);
    else if (step === 'back') setBack(found);
    else {
      // Something other than a plate is only followed as far as it is really seen.
      const keep: Layer = new Map();
      for (const dir of [1, -1])
        for (let d = 0; d < n / 2; d++) {
          const i = (((at + dir * d) % n) + n) % n;
          const c = found.get(i);
          if (!c || !c.sure) break;
          keep.set(i, c);
        }
      setExtra((l) => [...l, keep]);
    }
    setWorking(false);
    next(step === 'front' ? 'back' : 'check');
  };

  if (step !== 'check') {
    return (
      <div className={t.col} key={step}>
        <h1>{step === 'front' ? 'Cover the front plate' : step === 'back' ? 'Cover the back plate' : 'Cover another spot'}</h1>
        <p className={t.lead}>
          {step === 'extra'
            ? 'Drag the box over it and pull the corner to fit. It is covered in this photo and in the ones beside it.'
            : 'Drag the box over the plate and pull the corner to fit. Your phone follows it around the car.'}
        </p>
        <Marker frame={frames[at]} box={box} onBox={setBox} zoom={step === 'extra' ? 1 : 2} />
        <button type="button" className={s.cta} disabled={working} onClick={apply}>
          {working ? 'Following it around the car…' : 'Cover it'}
        </button>
        <button type="button" className={t.quiet} disabled={working} onClick={() => next(step === 'front' ? 'back' : 'check')}>
          {step === 'extra' ? 'Back' : 'No plate in this photo'}
        </button>
      </div>
    );
  }

  return (
    <div className={t.col}>
      <h1>Check it all the way around</h1>
      <p className={t.lead}>Drag the car to turn it, the way a renter will.</p>
      {error && (
        <p className={t.bad} role="alert">
          {error}
        </p>
      )}
      <div className={t.show}>
        <TurnViewer
          load={frames}
          frames={n}
          alt={carName}
          intro={false}
          handle={(h) => (viewer.current = h)}
          paint={(x, i) => held.current[i].forEach((c) => cover(x, c, FRAME_W, FRAME_H))}
        />
      </div>
      {guessed.length > 0 && (
        <p className={t.look}>
          In {guessed.length === 1 ? '1 photo' : `${guessed.length} photos`} the phone lost sight of the plate and guessed where it is.
          <button
            type="button"
            onClick={() => {
              const now = viewer.current?.frame() ?? 0;
              viewer.current?.go(guessed.find((i) => i > now) ?? guessed[0]);
            }}
          >
            Show me the next one
          </button>
        </p>
      )}
      <div className={t.pair}>
        <button
          type="button"
          className={t.quiet}
          onClick={() => {
            setSpot(viewer.current?.frame() ?? 0);
            next('extra');
          }}
        >
          Cover another spot
        </button>
        {!start && (
          <button
            type="button"
            className={t.quiet}
            onClick={() => {
              setFront(new Map());
              setBack(new Map());
              setExtra([]);
              next('front');
            }}
          >
            Redo the plates
          </button>
        )}
        {onRetake && (
          <button type="button" className={t.quiet} onClick={() => onRetake(viewer.current?.frame() ?? 0)}>
            Retake this photo
          </button>
        )}
      </div>
      <label className={t.tick} data-miss={asked && !sure}>
        <input type="checkbox" checked={sure} onChange={(e) => setSure(e.target.checked)} />
        I turned the car all the way around. No plate can be read and nobody’s face can be seen.
      </label>
      <button type="button" className={s.cta} onClick={() => (sure ? onSend(covers) : setAsked(true))}>
        {sendLabel}
      </button>
    </div>
  );
}

/** One photo with a box to drag and resize. Plates are small, so the photo can be shown closer up. */
function Marker({ frame, box, onBox, zoom }: { frame: Blob; box: Box; onBox: (b: Box) => void; zoom: number }) {
  const [src, setSrc] = useState('');
  const el = useRef<HTMLDivElement>(null);
  const grip = useRef<{ x: number; y: number; box: Box; size: boolean } | null>(null);
  useEffect(() => {
    const u = URL.createObjectURL(frame);
    setSrc(u);
    return () => URL.revokeObjectURL(u);
  }, [frame]);

  const fit = useCallback((b: Box): Box => {
    const w = Math.min(0.9, Math.max(0.03, b.w));
    const h = Math.min(0.9, Math.max(0.02, b.h));
    return { w, h, x: Math.min(1 - w, Math.max(0, b.x)), y: Math.min(1 - h, Math.max(0, b.y)) };
  }, []);
  const down = (e: Press<HTMLDivElement>) => {
    grip.current = { x: e.clientX, y: e.clientY, box, size: !!(e.target as HTMLElement).closest('[data-size]') };
    el.current!.setPointerCapture(e.pointerId);
  };
  const move = (e: Press<HTMLDivElement>) => {
    const g = grip.current;
    if (!g) return;
    const r = el.current!.getBoundingClientRect();
    const dx = (e.clientX - g.x) / (r.width * zoom);
    const dy = (e.clientY - g.y) / (r.height * zoom);
    onBox(fit(g.size ? { ...g.box, w: g.box.w + dx, h: g.box.h + dy } : { ...g.box, x: g.box.x + dx, y: g.box.y + dy }));
  };
  const key = (e: React.KeyboardEvent) => {
    const arrows: Partial<Record<string, [number, number]>> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
    const d = arrows[e.key];
    if (!d) return;
    e.preventDefault();
    const k = 0.005;
    onBox(fit(e.shiftKey ? { ...box, w: box.w + d[0] * k, h: box.h + d[1] * k } : { ...box, x: box.x + d[0] * k, y: box.y + d[1] * k }));
  };

  // Close up, the view shows the lower middle of the photo, where plates are.
  const [ox, oy] = zoom > 1 ? [0.25, 0.44] : [0, 0];
  const pc = (v: number) => `${v * 100}%`;
  return (
    <div
      ref={el}
      className={t.marker}
      onPointerDown={down}
      onPointerMove={move}
      onPointerUp={() => (grip.current = null)}
      onPointerCancel={() => (grip.current = null)}
    >
      <div className={t.sheet} style={{ width: pc(zoom), height: pc(zoom), left: pc(-ox * zoom), top: pc(-oy * zoom) }}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {src && <img src={src} alt="" draggable={false} />}
        <div
          className={t.mark}
          style={{ left: pc(box.x), top: pc(box.y), width: pc(box.w), height: pc(box.h) } as CSSProperties}
          tabIndex={0}
          role="group"
          aria-label="Cover. Arrow keys move it, Shift with the arrow keys resizes it."
          onKeyDown={key}
        >
          <i data-size />
        </div>
      </div>
    </div>
  );
}
