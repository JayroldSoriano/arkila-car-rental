'use client';

import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { FRAME_W, MAX_SHOTS, SHOTS, STEP, Walk, poseFrom, sayCue, sideAt, type Box, type Cue, type TurnInfo } from '@/lib/turn';
import type { Cover } from '@/lib/turnClean';
import { canvas, finish, tidy, toJpeg } from '@/lib/turnDraw';
import { turnStore, type Draft, type StoredShot } from '@/lib/turnStore';
import type { CarFinder } from '@/lib/carFinder';
import TurnPlates from './TurnPlates';
import TurnViewer from './TurnViewer';
import s from './showroom.module.css';
import t from './turn.module.css';

type Phase = 'intro' | 'starting' | 'shoot' | 'tidy' | 'plates' | 'send' | 'done';
type Mode = Draft['mode'];
/** A moment when the owner lines the car up with an earlier photo, and says so. */
interface Align {
  why: 'start' | 'resume' | 'close' | 'retake';
  ref: number | null;
  url: string | null;
}

const FIRST_WORDS = 4; // how many steps are spoken in full before the voice only speaks up when needed
const LOOK = 240; // ms between looks by the car finder

export default function TurnCapture({
  slug,
  base,
  carId,
  carName,
  turn,
  isDemo,
}: {
  slug: string;
  base: string;
  carId: string;
  carName: string;
  turn: TurnInfo | null;
  isDemo: boolean;
}) {
  const store = useMemo(() => turnStore(slug, carId), [slug, carId]);
  const [phase, setPhase] = useState<Phase>('intro');
  const [draft, setDraft] = useState<Draft | null>(null);
  const [err, setErr] = useState('');
  const [progress, setProgress] = useState(0);
  const [frames, setFrames] = useState<Blob[]>([]);
  const [published, setPublished] = useState(turn);
  const [localTurn, setLocalTurn] = useState(false);
  const [result, setResult] = useState<{ packs: Uint8Array[]; frames: number; bytes: number } | null>(null);
  const kept = useRef<Cover[][]>([]);
  const drift = useRef<number[]>([]);
  const session = useRef<{ mode: Mode; retake: number | null }>({ mode: 'angle', retake: null });
  const camera = useRef<Camera | null>(null);

  useEffect(() => {
    store.draft().then(setDraft);
    if (isDemo) store.local().then((l) => setLocalTurn(!!l));
    return () => camera.current?.stop();
  }, [store, isDemo]);

  const count = draft ? draft.taken.filter((x) => x !== null).length : 0;
  const ready = !!draft && draft.closed && count >= SHOTS;

  const tidyUp = useCallback(
    async (n: number) => {
      setPhase('tidy');
      setProgress(0);
      try {
        const shots: StoredShot[] = [];
        for (let i = 0; i < n; i++) {
          const one = await store.shot(i);
          if (!one) throw new Error(`Photo ${i + 1} is missing. Carry on from the start page to take it again.`);
          shots.push(one);
        }
        const out = await tidy(
          shots.map((x) => x.blob),
          shots,
          setProgress,
        );
        drift.current = out.places.map((p) => p.bx - FRAME_W / 2);
        setFrames(out.frames);
        setPhase('plates');
      } catch (e) {
        setErr(e instanceof Error ? e.message : 'Could not tidy the photos.');
        setDraft(await store.draft());
        setPhase('intro');
      }
    },
    [store],
  );

  /** Everything here hangs on one tap: browsers only hand out motion, sound and the camera after one. */
  const start = async (fresh: boolean) => {
    setErr('');
    const voice = new Voice();
    const asked = askMotion();
    setPhase('starting');
    try {
      const motion = await asked;
      const cam = await openCamera();
      camera.current?.stop();
      camera.current = { ...cam, voice };
      if (fresh) {
        await store.clearDraft();
        setDraft(null);
      }
      session.current.retake = null;
      session.current.mode = !fresh && draft ? draft.mode : motion ? 'angle' : 'steps';
      if (session.current.mode === 'angle' && !motion) throw new Error('This walk was started with motion on. Allow motion to carry on, or start over.');
      setPhase('shoot');
    } catch (e) {
      camera.current?.stop();
      voice.close();
      setErr(cameraProblem(e));
      setPhase('intro');
    }
  };

  const send = async (covers: Cover[][]) => {
    kept.current = covers;
    setPhase('send');
    setProgress(0);
    setErr('');
    try {
      const out = await finish(frames, covers, (p) => setProgress(p * (isDemo ? 1 : 0.5)));
      if (isDemo) {
        await store.saveLocal({ packs: out.packs, frames: frames.length, at: new Date().toISOString() });
        setLocalTurn(true);
      } else {
        const url = `/api/t/${slug}/owner/cars/${carId}/turn`;
        const id = [...crypto.getRandomValues(new Uint8Array(12))].map((b) => b.toString(16).padStart(2, '0')).join('');
        try {
          for (let k = 0; k < out.packs.length; k++) {
            await call(`${url}?id=${id}&part=${k}`, 'POST', out.packs[k]);
            setProgress(0.5 + (0.45 * (k + 1)) / out.packs.length);
          }
          setPublished(await call<TurnInfo>(url, 'PUT', JSON.stringify({ id, packs: out.packs.length })));
        } catch (e) {
          fetch(`${url}?id=${id}`, { method: 'DELETE' }).catch(() => undefined);
          throw e;
        }
      }
      setResult({ packs: out.packs, frames: frames.length, bytes: out.bytes });
      await store.clearDraft();
      setDraft(null);
      setPhase('done');
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Could not send the photos. Check your signal and try again.');
      setPhase('plates');
    }
  };

  const remove = async () => {
    setErr('');
    try {
      if (isDemo) {
        await store.clearLocal();
        setLocalTurn(false);
      } else {
        await call(`/api/t/${slug}/owner/cars/${carId}/turn`, 'DELETE');
        setPublished(null);
      }
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Could not remove it.');
    }
  };

  if (phase === 'shoot' && camera.current) {
    return (
      <Shoot
        cam={camera.current}
        mode={session.current.mode}
        retake={session.current.retake}
        store={store}
        onLeave={async () => {
          camera.current?.stop();
          setDraft(await store.draft());
          setPhase('intro');
        }}
        onDone={async (n) => {
          camera.current?.stop();
          setDraft(await store.draft());
          tidyUp(n);
        }}
      />
    );
  }

  const shown = isDemo ? localTurn : !!published;
  const carPage = `${base}/fleet/${carId}`;
  return (
    <main className={`${s.root} ${t.page}`}>
      <header className={t.head}>
        <a href={`${base}/admin`}>
          <svg viewBox="0 0 24 24" aria-hidden>
            <path d="M15 5l-7 7 7 7" />
          </svg>
          Dashboard
        </a>
      </header>

      {(phase === 'intro' || phase === 'starting') && (
        <div className={t.col}>
          <h1>Photo turnaround</h1>
          <p className={t.lead}>
            Walk once around the {carName}. Your phone says where to step and takes each photo by itself. Renters then drag the car to turn it.
          </p>
          {err && (
            <p className={t.bad} role="alert">
              {err}
            </p>
          )}
          {ready ? (
            <div className={t.box}>
              <b>All {count} photos are taken</b>
              <p>Next, your phone tidies them and you cover the plates.</p>
              <button type="button" className={s.cta} onClick={() => tidyUp(count)}>
                Finish the turnaround
              </button>
            </div>
          ) : (
            count > 0 && (
              <div className={t.box}>
                <b>
                  {count} of {SHOTS} photos taken
                </b>
                <p>They are saved on this phone. You’ll line up with your last photo and go on from there.</p>
                <button type="button" className={s.cta} disabled={phase === 'starting'} onClick={() => start(false)}>
                  Carry on
                </button>
              </div>
            )
          )}
          <ol className={t.steps}>
            <li>
              <b>Give the car room</b>
              Leave about 10 feet clear on every side. Shade or a cloudy sky beats hard sun.
            </li>
            <li>
              <b>Find your distance</b>
              Stand at the side of the car and step back until all of it fits with a little space left over, about 16 feet from its middle. Stay that far all the way around.
            </li>
            <li>
              <b>Start at the front</b>
              Face the front plate and turn your phone sideways. Keep the car in the middle of the screen.
            </li>
            <li>
              <b>Step to your left</b>
              The phone says “Move 1 foot to the left”, then takes the photo when you’re there. {SHOTS} photos take about 4 minutes.
            </li>
          </ol>
          <button type="button" className={count ? t.quiet : s.cta} disabled={phase === 'starting'} onClick={() => start(true)}>
            {phase === 'starting' ? 'Opening the camera…' : count ? 'Start over' : 'Start the camera'}
          </button>
          <p className={t.fine}>
            Your browser will ask for the camera and for motion. Motion tells the phone how far around you are.
            {isDemo && ' This is the demo, so your photos stay on this phone and nobody else sees them.'}
          </p>
          {shown && (
            <div className={t.now}>
              <p>{isDemo ? 'A turnaround is saved on this phone.' : 'Renters can turn this car now.'}</p>
              <a href={carPage}>See it on the car’s page</a>
              <button type="button" onClick={remove}>
                Remove it
              </button>
            </div>
          )}
        </div>
      )}

      {(phase === 'tidy' || phase === 'send') && (
        <div className={t.col} role="status">
          <h1>{phase === 'tidy' ? 'Tidying your photos' : isDemo ? 'Finishing' : 'Putting it on your page'}</h1>
          <p className={t.lead}>
            {phase === 'tidy'
              ? 'Lining the car up from photo to photo and evening out the light. This takes about a minute. Keep this page open.'
              : 'Covering the plates for good and making the photos light to load. Keep this page open.'}
          </p>
          <div className={t.meter} style={{ '--p': progress } as CSSProperties} />
        </div>
      )}

      {phase === 'plates' && (
        <TurnPlates
          frames={frames}
          drift={drift.current}
          carName={carName}
          start={kept.current.length === frames.length ? kept.current : null}
          error={err}
          sendLabel={isDemo ? 'See it the way renters do' : 'Show it to renters'}
          onSend={send}
          onRetake={
            draft?.mode === 'angle'
              ? async (i) => {
                  kept.current = [];
                  session.current = { mode: 'angle', retake: i };
                  const voice = new Voice();
                  const asked = askMotion();
                  setPhase('starting');
                  try {
                    if (!(await asked)) throw new Error('Allow motion to retake a photo.');
                    const cam = await openCamera();
                    camera.current = { ...cam, voice };
                    setPhase('shoot');
                  } catch (e) {
                    voice.close();
                    setErr(cameraProblem(e));
                    setPhase('plates');
                  }
                }
              : undefined
          }
        />
      )}

      {phase === 'done' && result && (
        <div className={t.col}>
          <h1>{isDemo ? 'Your turnaround is ready' : 'Renters can turn this car now'}</h1>
          <div className={t.show}>
            <TurnViewer load={result.packs.map((p) => async () => p)} frames={result.frames} alt={carName} />
          </div>
          <p className={t.lead}>
            {result.frames} photos, {(result.bytes / 1e6).toFixed(1)} MB in all. {isDemo ? 'It is saved on this phone only.' : ''}
          </p>
          <a className={s.cta} href={carPage}>
            See it on the car’s page
          </a>
          <button type="button" className={t.quiet} onClick={() => setPhase('intro')}>
            Back
          </button>
        </div>
      )}
    </main>
  );
}

/* ---------- the phone's own parts ---------- */

interface Askable {
  requestPermission?: () => Promise<string>;
}
interface Camera {
  stream: MediaStream;
  voice: Voice;
  stop: () => void;
}

/** Spoken directions and the shutter tone. Made inside a tap, or the phone keeps it silent. */
class Voice {
  on = true;
  private ctx: AudioContext | null = null;
  private said = '';
  private at = 0;
  constructor() {
    try {
      const A = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      this.ctx = new A();
      this.ctx.resume();
    } catch {
      /* no sound: the screen says everything too */
    }
    try {
      speechSynthesis.cancel();
      const u = new SpeechSynthesisUtterance(' ');
      u.volume = 0;
      speechSynthesis.speak(u);
    } catch {
      /* no voice */
    }
  }
  /** Repeats itself only after `again` ms. */
  say(text: string, again = 4500) {
    const now = performance.now();
    if (!this.on || (text === this.said && now - this.at < again)) return;
    this.said = text;
    this.at = now;
    try {
      speechSynthesis.cancel();
      const u = new SpeechSynthesisUtterance(text);
      u.lang = 'en-US';
      u.rate = 1.1;
      speechSynthesis.speak(u);
    } catch {
      /* no voice */
    }
  }
  forget() {
    this.said = '';
  }
  tone(hz = 880) {
    if (!this.on || this.ctx?.state !== 'running') return;
    const o = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    const t0 = this.ctx.currentTime;
    o.frequency.value = hz;
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(0.25, t0 + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.12);
    o.connect(g).connect(this.ctx.destination);
    o.start(t0);
    o.stop(t0 + 0.13);
  }
  close() {
    try {
      speechSynthesis.cancel();
    } catch {
      /* no voice */
    }
    this.ctx?.close().catch(() => undefined);
  }
}

/** Call it straight from a tap: iPhones only ask for motion then. */
async function askMotion(): Promise<boolean> {
  const answers = await Promise.all(
    [globalThis.DeviceOrientationEvent, globalThis.DeviceMotionEvent].map((E) => {
      const ask = (E as unknown as Askable | undefined)?.requestPermission;
      return ask ? ask.call(E).catch(() => 'denied') : 'granted';
    }),
  );
  return answers.every((a) => a === 'granted') && (await feelsMotion());
}

/** Some browsers grant motion and then send nothing (a laptop, or a blocked sensor). */
const feelsMotion = () =>
  new Promise<boolean>((ok) => {
    const end = (v: boolean) => {
      clearTimeout(timer);
      removeEventListener('deviceorientation', got);
      ok(v);
    };
    const got = (e: DeviceOrientationEvent) => e.alpha !== null && e.beta !== null && e.gamma !== null && end(true);
    const timer = setTimeout(() => end(false), 1500);
    addEventListener('deviceorientation', got);
  });

async function openCamera(): Promise<Omit<Camera, 'voice'>> {
  if (!navigator.mediaDevices?.getUserMedia) throw new Error('This browser can’t open the camera. Use Safari or Chrome on your phone.');
  const stream = await navigator.mediaDevices.getUserMedia({
    audio: false,
    video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 } },
  });
  return { stream, stop: () => stream.getTracks().forEach((x) => x.stop()) };
}

function cameraProblem(e: unknown): string {
  const name = e instanceof Error ? e.name : '';
  if (name === 'NotAllowedError') return 'The camera is blocked for this page. Allow it in your browser’s settings for this site, then reload.';
  if (name === 'NotFoundError' || name === 'OverconstrainedError') return 'No camera found on this device.';
  if (name === 'NotReadableError') return 'Another app is using the camera. Close it and try again.';
  return e instanceof Error && e.message ? e.message : 'Could not open the camera.';
}

async function call<T = unknown>(url: string, method: string, body?: Uint8Array | string): Promise<T> {
  const r = await fetch(url, {
    method,
    headers: body ? { 'Content-Type': typeof body === 'string' ? 'application/json' : 'application/octet-stream' } : undefined,
    body: body as BodyInit | undefined,
  });
  const data = await r.json().catch(() => ({}));
  if (r.status === 401) throw new Error('You are signed out. Sign in to your dashboard in another tab, then try again.');
  if (!r.ok) throw new Error(data.error || 'Could not send the photos. Check your signal and try again.');
  return data as T;
}

/* ---------- taking the photos ---------- */

interface View {
  cue: Cue | null;
  text: string;
  count: number;
  total: number;
  angle: number;
  taken: boolean[];
}

function Shoot({
  cam,
  mode,
  retake,
  store,
  onLeave,
  onDone,
}: {
  cam: Camera;
  mode: Mode;
  retake: number | null;
  store: ReturnType<typeof turnStore>;
  onLeave: () => void;
  onDone: (n: number) => void;
}) {
  const video = useRef<HTMLVideoElement>(null);
  const [view, setView] = useState<View>({ cue: null, text: 'Getting ready', count: 0, total: SHOTS, angle: 0, taken: Array(SHOTS).fill(false) });
  const [align, setAlign] = useState<Align | null>(null);
  const [ghost, setGhost] = useState<string | null>(null);
  const [showGhost, setShowGhost] = useState(false);
  const [flash, setFlash] = useState(0);
  const [voiceOn, setVoiceOn] = useState(cam.voice.on);
  const [tall, setTall] = useState(false);
  const [finder, setFinder] = useState<'loading' | 'on' | 'off'>('loading');
  const [short, setShort] = useState(0);
  const act = useRef<{ match: () => void; backAtStart: () => void; startOver: () => void }>({ match() {}, backAtStart() {}, startOver() {} });
  const done = useRef(onDone);
  done.current = onDone;

  useEffect(() => {
    const v = video.current!;
    v.srcObject = cam.stream;
    v.play().catch(() => undefined);
    const voice = cam.voice;

    let dead = false;
    let walk = new Walk();
    /** Steps mode: how many photos, and where in "move, settle, shoot" the owner is. */
    let steps = 0;
    let stepAt = 0;
    let waiting: Align | null = null;
    let find: CarFinder | null = null;
    let lastLook = 0;
    let lastBox: Box | null = null;
    let busy = true;
    let asleep = false;
    let rates: [number, number][] = [];
    let sharp: number[] = [];
    let urls: string[] = [];
    let lock: { release: () => Promise<void> } | null = null;
    let calm = 0;
    let before: Float32Array | null = null;

    const [look, lookX] = canvas(640, 360);
    const [full, fullX] = canvas(1600, 900);
    const [mini, miniX] = canvas(160, 90);

    const urlOf = (b: Blob) => {
      const u = URL.createObjectURL(b);
      urls.push(u);
      if (urls.length > 4) URL.revokeObjectURL(urls.shift()!);
      return u;
    };
    const save = () =>
      store.saveDraft({
        mode,
        taken: mode === 'angle' ? walk.taken : Array.from({ length: steps }, (_, i) => i),
        closed: mode === 'angle' ? walk.closed : stepsClosed,
        at: new Date().toISOString(),
      });
    let stepsClosed = false;

    const ask = async (why: Align['why'], ref: number | null) => {
      const old = ref === null ? null : await store.shot(ref);
      waiting = { why, ref, url: old ? urlOf(old.blob) : null };
      setAlign(waiting);
      voice.forget();
    };
    /** The tap itself shakes the phone. */
    const settle = () => {
      busy = true;
      voice.say('Hold still');
      setTimeout(() => (busy = false), 1100);
    };
    const release = () => {
      waiting = null;
      setAlign(null);
    };

    /* sensors */
    const onMotion = (e: DeviceMotionEvent) => {
      const r = e.rotationRate;
      if (!r || r.alpha === null) return;
      const now = performance.now();
      rates.push([now, Math.hypot(r.alpha ?? 0, r.beta ?? 0, r.gamma ?? 0)]);
      rates = rates.filter(([at]) => now - at < 220);
    };
    const onTurn = (e: DeviceOrientationEvent) => {
      if (e.alpha === null || e.beta === null || e.gamma === null) return;
      const now = performance.now();
      const recent = rates.filter(([at]) => now - at < 400);
      walk.motion(poseFrom(e.alpha, e.beta, e.gamma, innerWidth > innerHeight), recent.length ? Math.max(...recent.map((x) => x[1])) : null, now);
    };

    /* taking one photo */
    const take = async (slot: number) => {
      busy = true;
      const [vw, vh] = [v.videoWidth, v.videoHeight];
      const h = Math.round((1600 * vh) / vw);
      if (full.height !== h) full.height = h;
      fullX.drawImage(v, 0, 0, 1600, h);
      const roll = walk.pose?.roll ?? 0;
      const at = walk.angle;
      // A smeared photo has soft edges next to the ones just taken.
      miniX.drawImage(full, 0, 0, 1600, h, 0, 0, 160, 90);
      const edge = edges(full, fullX);
      const usual = [...sharp].sort((a, b) => a - b)[sharp.length >> 1];
      if (sharp.length >= 4 && edge < usual * 0.55) {
        sharp.push(edge); // if the light really has changed, this soon becomes the new normal
        sharp = sharp.slice(-7);
        voice.say('Hold still');
        busy = false;
        return false;
      }
      sharp = [...sharp, edge].slice(-7);
      lookX.drawImage(full, 0, 0, 640, 360);
      const box = find ? find(look, lastBox) : null;
      const blob = await toJpeg(full, 0.88);
      if (dead) return false;
      await store.saveShot(slot, { blob, roll: Math.abs(roll) < 12 ? roll : 0, box });
      if (mode === 'angle') walk.taken[slot] = at;
      voice.tone();
      setFlash((n) => n + 1);
      setGhost(urlOf(blob));
      await save();
      busy = false;
      return true;
    };

    const show = (cue: Cue | null, text: string) => {
      const n = mode === 'angle' ? walk.count : steps;
      const a = mode === 'angle' ? walk.angle : n * STEP;
      setView((o) => {
        if (o.text === text && o.count === n && Math.abs(o.angle - a) < 0.5) return o;
        const taken = mode === 'angle' ? walk.taken.map((x) => x !== null) : Array.from({ length: SHOTS }, (_, i) => i < n);
        return { cue, text, count: n, total: SHOTS, angle: a, taken };
      });
    };
    const quarter = (n: number) => {
      if (n === SHOTS / 4) voice.say('A quarter done. You should be at the passenger side.');
      else if (n === SHOTS / 2) voice.say('Half way. You should be at the back.');
      else if (n === (SHOTS * 3) / 4) voice.say('Three quarters done. Nearly there.');
      else return false;
      return true;
    };

    const finished = () => {
      busy = true;
      voice.say('All done. You can put the phone down.');
      setTimeout(() => !dead && done.current(mode === 'angle' ? SHOTS : steps), 900);
    };

    /* the loop */
    const tick = async () => {
      if (dead || busy || asleep) return;
      const now = performance.now();
      const upright = innerHeight > innerWidth || v.videoHeight > v.videoWidth;
      setTall(upright);
      if (upright) {
        voice.say('Turn your phone sideways', 9000);
        return;
      }
      if (!v.videoWidth) return;
      if (find && now - lastLook > LOOK) {
        lastLook = now;
        lookX.drawImage(v, 0, 0, 640, 360);
        lastBox = find(look, lastBox);
        walk.seen(lastBox);
      }
      if (waiting) {
        const w = waiting;
        const text =
          w.why === 'start'
            ? 'Face the front plate, with the whole car in view'
            : w.why === 'close'
              ? 'Keep going left until the car matches your first photo'
              : w.why === 'retake'
                ? 'Go to where the car matches this photo'
                : 'Line the car up with your last photo';
        show({ kind: 'close' }, text);
        voice.say(text, 15000);
        return;
      }

      if (mode === 'angle') {
        const cue = walk.cue();
        const text = sayCue(cue);
        if (cue.kind === 'shoot') {
          const slot = walk.here()!;
          show(cue, text);
          const first = walk.count < FIRST_WORDS;
          if (await take(slot)) {
            voice.forget();
            if (walk.done) return finished();
            if (!quarter(walk.count) && first) voice.say('Good. Move 1 foot to the left');
            lastSpoke = performance.now();
          }
          return;
        }
        show(cue, text);
        if (cue.kind === 'close') {
          if (!walk.closed) ask('close', 0);
          return;
        }
        // Everyone is moving for a moment as they arrive. Only say so when they don't settle.
        if (cue.kind !== 'steady') steadyAt = now;
        else if (now - steadyAt < 900) return;
        // One foot to the left is the normal rhythm: the tone is enough unless the owner has stopped.
        const normal = cue.kind === 'move' && cue.side === 'left' && cue.feet === 1;
        if (!normal || now - lastSpoke > 3500) {
          voice.say(text);
          if (normal) lastSpoke = now;
        }
        return;
      }

      // Steps mode: no motion sensors, so give the owner time to step, then wait for the picture to settle.
      miniX.drawImage(v, 0, 0, 160, 90);
      const px = miniX.getImageData(0, 0, mini.width, mini.height).data;
      const g = new Float32Array(160 * 90);
      for (let i = 0; i < g.length; i++) g[i] = px[i * 4 + 1];
      const moved = before ? g.reduce((a, x, i) => a + Math.abs(x - before![i]), 0) / g.length : 99;
      before = g;
      calm = moved < 5 ? calm + 1 : 0;
      const text = now - stepAt < 1900 ? 'Move 1 foot to the left' : 'Hold still';
      show(text === 'Hold still' ? { kind: 'steady' } : { kind: 'move', side: 'left', feet: 1 }, text);
      if (text !== 'Hold still') voice.say(text, 1900);
      else if (calm >= 2) {
        if (await take(steps)) {
          steps += 1;
          await save();
          voice.forget();
          if (steps >= MAX_SHOTS) return act.current.backAtStart();
          quarter(steps);
          stepAt = performance.now();
        }
      }
    };
    let lastSpoke = 0;
    let steadyAt = 0;

    act.current = {
      match: () => {
        const w = waiting;
        if (!w || busy) return;
        if (w.why === 'start') {
          walk.anchor(0);
          release();
          stepAt = performance.now() - 5000;
          settle();
          return;
        }
        if (w.why === 'close') {
          const moves = walk.close();
          busy = true;
          store
            .moveShots(moves)
            .then(save)
            .then(() => {
              busy = false;
              release();
              if (walk.done) finished();
              else voice.say('Almost. A few spots need one more photo.');
            });
          return;
        }
        walk.anchor(w.why === 'retake' ? w.ref! * STEP : (walk.taken[w.ref!] ?? w.ref! * STEP));
        if (w.why === 'retake') walk.drop(w.ref!);
        stepAt = performance.now();
        release();
        settle();
      },
      backAtStart: () => {
        if (mode === 'angle') {
          ask('close', 0);
          return;
        }
        if (steps < SHOTS) {
          setShort(steps);
          asleep = true;
          return;
        }
        stepsClosed = true;
        save().then(finished);
      },
      startOver: async () => {
        await store.clearDraft();
        walk = new Walk();
        steps = 0;
        setShort(0);
        asleep = false;
        ask('start', null);
      },
    };

    /* a call, a locked screen, another tab: pick up where they left off */
    const onHide = () => {
      if (document.hidden) {
        asleep = true;
        walk.pause();
      } else if (asleep) {
        asleep = false;
        walk.pause();
        v.play().catch(() => undefined);
        wake();
        const last = mode === 'angle' ? walk.frontier - 1 : steps - 1;
        if (!waiting && last >= 0) ask('resume', last);
      }
    };
    const wake = () => {
      (navigator as unknown as { wakeLock?: { request: (k: string) => Promise<typeof lock> } }).wakeLock
        ?.request('screen')
        .then((l) => {
          if (dead) l?.release().catch(() => undefined);
          else lock = l;
        })
        .catch(() => undefined);
    };

    addEventListener('devicemotion', onMotion);
    addEventListener('deviceorientation', onTurn);
    document.addEventListener('visibilitychange', onHide);
    wake();

    (async () => {
      const d = await store.draft();
      if (d && d.mode === mode) {
        if (mode === 'angle') walk = new Walk(d.taken, d.closed);
        else steps = d.taken.length;
      }
      const last = mode === 'angle' ? walk.frontier - 1 : steps - 1;
      if (retake !== null) await ask('retake', retake);
      else if (last >= 0) await ask('resume', last);
      else await ask('start', null);
      busy = false;
      // Worth having, never worth waiting for.
      try {
        const m = await import('@/lib/carFinder');
        const f = await m.loadCarFinder();
        if (dead) return;
        find = f;
        setFinder('on');
      } catch (e) {
        console.warn('[turnaround] car finder not available', e);
        if (!dead) setFinder('off');
      }
    })();
    const timer = setInterval(tick, 80);

    return () => {
      dead = true;
      clearInterval(timer);
      removeEventListener('devicemotion', onMotion);
      removeEventListener('deviceorientation', onTurn);
      document.removeEventListener('visibilitychange', onHide);
      lock?.release().catch(() => undefined);
      urls.forEach((u) => URL.revokeObjectURL(u));
      urls = [];
      voice.close();
    };
    // One walk per mount.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const k = view.cue?.kind;
  const tone = align ? 'wait' : k === 'move' ? 'go' : k === 'shoot' ? 'ok' : 'fix';
  const over = align?.url ?? (showGhost ? ghost : null);
  return (
    <div className={`${s.root} ${t.shoot}`}>
      <div className={t.tools}>
        <button type="button" onClick={onLeave} aria-label="Stop and save">
          <svg viewBox="0 0 24 24" aria-hidden>
            <path d="M6 6l12 12M18 6L6 18" />
          </svg>
          Stop
        </button>
        <button
          type="button"
          aria-pressed={voiceOn}
          onClick={() => {
            cam.voice.on = !voiceOn;
            setVoiceOn(!voiceOn);
          }}
        >
          <svg viewBox="0 0 24 24" aria-hidden>
            <path d={voiceOn ? 'M4 10v4h4l5 4V6L8 10H4zM16.5 9a4 4 0 010 6M19 6.5a8 8 0 010 11' : 'M4 10v4h4l5 4V6L8 10H4zM17 10l4 4M21 10l-4 4'} />
          </svg>
          {voiceOn ? 'Voice on' : 'Voice off'}
        </button>
        <button type="button" aria-pressed={showGhost} onClick={() => setShowGhost(!showGhost)}>
          <svg viewBox="0 0 24 24" aria-hidden>
            <path d="M4 8h10v10H4zM10 8V5h10v10h-6" />
          </svg>
          Last photo
        </button>
      </div>

      <div className={t.sight}>
        <video ref={video} playsInline muted autoPlay />
        {over && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={over} alt="" className={t.ghost} data-strong={!!align} />
        )}
        <i className={t.middle} aria-hidden />
        <div key={flash} className={flash ? t.flash : undefined} aria-hidden />
        <div className={t.cue} data-tone={tone} role="status" aria-live="polite">
          {k === 'move' && !align && (
            <svg viewBox="0 0 24 24" aria-hidden data-side={(view.cue as { side: string }).side}>
              <path d="M20 12H5M11 5l-7 7 7 7" />
            </svg>
          )}
          {view.text}
        </div>
      </div>

      <div className={t.dial}>
        <Ring taken={view.taken} angle={view.angle} />
        <p>
          <b>{view.count}</b> of {view.total}
        </p>
        {align ? (
          <button type="button" className={s.cta} onClick={() => act.current.match()}>
            {align.why === 'start' ? 'Start' : 'It matches'}
          </button>
        ) : (
          (mode === 'steps' ? view.count >= 24 : view.angle > 320 && view.count < SHOTS) && (
            <button type="button" className={t.small} onClick={() => act.current.backAtStart()}>
              I’m back at the front
            </button>
          )
        )}
        {finder === 'loading' && !align && <small>Loading framing help</small>}
        {mode === 'steps' && <small>{`By now you should see the ${sideAt(view.angle)}`}</small>}
      </div>

      {tall && (
        <div className={t.block}>
          <svg viewBox="0 0 48 48" aria-hidden>
            <rect x="6" y="14" width="36" height="20" rx="4" />
            <path d="M14 8a18 18 0 0120 0M34 8l-5-1M34 8l-1 5" />
          </svg>
          <b>Turn your phone sideways</b>
          <p>If the screen doesn’t turn, switch off the rotation lock in Control Center.</p>
          <button type="button" className={t.quiet} onClick={onLeave}>
            Stop
          </button>
        </div>
      )}
      {short > 0 && (
        <div className={t.block}>
          <b>You got around in {short} photos</b>
          <p>A smooth turn needs at least {SHOTS}. Start over with smaller steps, each about the length of your shoe.</p>
          <button type="button" className={s.cta} onClick={() => act.current.startOver()}>
            Start over
          </button>
        </div>
      )}
    </div>
  );
}

/** How much fine detail a photo has, from its middle where the car is. */
function edges(c: HTMLCanvasElement, x: CanvasRenderingContext2D): number {
  const [w, h] = [320, 180];
  const d = x.getImageData((c.width - w) / 2, (c.height - h) / 2, w, h).data;
  let sum = 0;
  for (let y = 0; y < h; y += 2) for (let i = (y * w + 1) * 4; i < (y * w + w - 1) * 4; i += 8) sum += Math.abs(d[i + 1] - d[i + 5]);
  return sum / (w * h);
}

/** The walk from above: a tick for each photo, filled once taken, and a dot for where the owner is. */
function Ring({ taken, angle }: { taken: boolean[]; angle: number }) {
  // The front of the car is at the bottom, nearest the owner; going left is clockwise from there.
  const at = (deg: number, r: number) => {
    const a = (deg * Math.PI) / 180;
    return [50 - r * Math.sin(a), 50 + r * Math.cos(a)];
  };
  const [px, py] = at(angle, 41);
  return (
    <svg viewBox="0 0 100 100" className={t.ring} role="img" aria-label={`${taken.filter(Boolean).length} of ${taken.length} photos around the car`}>
      <rect x="40" y="31" width="20" height="38" rx="7" />
      <path d="M43 58h14M44 42h12" />
      {taken.map((on, i) => {
        const [x1, y1] = at((i * 360) / taken.length, 41);
        const [x2, y2] = at((i * 360) / taken.length, 48);
        return <line key={i} x1={x1} y1={y1} x2={x2} y2={y2} data-on={on} />;
      })}
      <circle cx={px} cy={py} r="4.2" />
    </svg>
  );
}
