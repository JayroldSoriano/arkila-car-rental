/**
 * Photo turnarounds: an owner walks once around a real car, the phone takes a photo at every step, and
 * renters drag the result to turn the car. This file holds the parts that need no browser: how many photos,
 * where each one belongs, what to tell the owner next, and the file format. See components/TurnCapture.tsx
 * (taking them), lib/turnClean.ts (tidying them) and components/TurnViewer.tsx (showing them).
 *
 * A browser can't measure how far someone walks. But an owner who keeps the car in the middle of the screen
 * turns with every step, so the angle turned says where on the circle they are.
 */

/** Photos needed before a turnaround can be shown. 16 ft from the middle of the car, one step is 1 foot. */
export const SHOTS = 96;
export const STEP = 360 / SHOTS;
/** Without motion sensors the steps are the owner's own, so a lap may take a few more than SHOTS. */
export const MAX_SHOTS = 144;

/** Size of a finished frame. */
export const FRAME_W = 1120;
export const FRAME_H = 630;

/** What a car keeps about its turnaround. Every field is public. */
export interface TurnInfo {
  id: string;
  frames: number;
  width: number;
  height: number;
  /** Number of pack files, loaded in order: each one fills in the gaps of the ones before. */
  packs: number;
  bytes: number;
  createdAt: string;
}

/* ---------- where the phone is pointing ---------- */

const RAD = Math.PI / 180;
export const wrap180 = (d: number) => ((((d + 180) % 360) + 360) % 360) - 180;

export interface Pose {
  /** Compass-style direction the back camera faces, clockwise, from an arbitrary zero. */
  yaw: number;
  /** Camera tilt: 0 is level with the horizon, negative points down. */
  pitch: number;
  /** How far the picture leans; positive when the phone is turned clockwise. */
  roll: number;
}

/**
 * Turns a deviceorientation event into where the back camera points. Alpha alone is useless for a phone held
 * upright, so this builds the rotation (Z-X'-Y'') and looks along the camera.
 */
export function poseFrom(alpha: number, beta: number, gamma: number, sideways: boolean): Pose {
  const [a, b, g] = [alpha * RAD, beta * RAD, gamma * RAD];
  const [ca, sa, cb, sb, cg, sg] = [Math.cos(a), Math.sin(a), Math.cos(b), Math.sin(b), Math.cos(g), Math.sin(g)];
  const east = -(cg * sa * sb + ca * sg);
  const north = -(sa * sg - ca * cg * sb);
  const up = -(cb * cg);
  // "Up" as the phone feels it. Sideways, it is whichever long edge is on top: browsers disagree on the
  // sign of the screen angle, and nobody films a car upside down.
  let [sx, sy] = [-cb * sg, sb];
  if (sideways) [sx, sy] = sx >= 0 ? [-sy, sx] : [sy, -sx];
  return {
    yaw: (Math.atan2(east, north) / RAD + 360) % 360,
    pitch: Math.asin(Math.max(-1, Math.min(1, up))) / RAD,
    roll: -Math.atan2(sx, sy) / RAD,
  };
}

/* ---------- the walk ---------- */

/** The car as seen in the camera, in fractions of the picture. */
export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Most phone back cameras cover about this much side to side when held sideways. */
export const LENS = 65;
/** How far to the right of the picture's middle something at x (0 to 1) really is, in degrees. */
export const offAxis = (x: number) => Math.atan((2 * x - 1) * Math.tan((LENS / 2) * RAD)) / RAD;

export type Cue =
  | { kind: 'move'; side: 'left' | 'right'; feet: number }
  | { kind: 'level' | 'up' | 'down' | 'steady' | 'back' | 'find' | 'aimLeft' | 'aimRight' | 'shoot' | 'close' };

const TOLERANCE = 1.1;
const MAX_RATE = 16; // degrees a second: a slow side-step is about 3, a swing of the arm is over 40
const MAX_ROLL = 5;
const MAX_TILT = 8;

/**
 * Follows one walk around the car. `angle` counts up as the owner moves left and passes 360 when they are
 * back where they started.
 */
export class Walk {
  /** Angle each photo was taken at, by slot; null where one is still needed. */
  taken: (number | null)[];
  /** Turned since the start, before allowing for where the car sits in the picture. */
  private turned = 0;
  private lastYaw: number | null = null;
  private lastT = 0;
  private offs = 0;
  /** Corrects for sensor drift once the owner says they are back at the start. */
  scale = 1;
  closed = false;
  rate = 0;
  pose: Pose | null = null;
  box: Box | null = null;
  /** True once the car finder works on this phone; until then framing is the owner's own call. */
  sees = false;
  levelPitch: number | null = null;

  constructor(taken?: (number | null)[], closed = false) {
    this.taken = taken?.length === SHOTS ? [...taken] : Array<number | null>(SHOTS).fill(null);
    this.closed = closed;
  }

  get angle() {
    return (this.turned + this.offs) * this.scale;
  }
  get count() {
    return this.taken.reduce<number>((n, a) => n + (a === null ? 0 : 1), 0);
  }
  /** One past the furthest photo so far. */
  get frontier() {
    for (let i = SHOTS; i > 0; i--) if (this.taken[i - 1] !== null) return i;
    return 0;
  }

  /** rate is how fast the phone is turning about any axis, in degrees a second (null when unknown). */
  motion(pose: Pose, rate: number | null, t: number) {
    if (this.lastYaw !== null) {
      let d = wrap180(pose.yaw - this.lastYaw);
      const dt = Math.min(0.5, Math.max(0, (t - this.lastT) / 1000));
      if (rate !== null) {
        // A compass pulled by the car's steel says "turning" while the phone is still. Don't believe it.
        const most = rate * dt * 1.35 + 0.02;
        d = Math.max(-most, Math.min(most, d));
        this.rate = rate;
      } else if (dt > 0) this.rate = this.rate * 0.7 + (Math.abs(d) / dt) * 0.3;
      this.turned += d;
    }
    this.lastYaw = pose.yaw;
    this.lastT = t;
    this.pose = pose;
  }

  /** Where the car finder saw the car, or null if it didn't. */
  seen(box: Box | null) {
    this.box = box;
    if (!box) return;
    // Turning the phone without walking moves the car across the picture by the same angle, so this cancels it.
    const o = offAxis(box.x + box.w / 2);
    if (!this.sees) {
      this.sees = true;
      this.turned += this.offs - o;
      this.offs = o;
      return;
    }
    this.offs += (o - this.offs) * 0.6;
  }

  /** Says "I am at this angle now": at the start, and when picking up again after a break. */
  anchor(angle: number) {
    this.turned = angle / this.scale - this.offs;
    this.levelPitch = this.pose?.pitch ?? this.levelPitch;
  }

  /** The phone may sleep or the page reload between photos; the next reading must not count as a turn. */
  pause() {
    this.lastYaw = null;
  }

  /** The slot to fill next: a missed one if there is any, nearest first, otherwise the next one along. */
  target(): number | null {
    const at = this.angle;
    const front = this.closed ? SHOTS : this.frontier;
    let best: number | null = null;
    let min = Infinity;
    for (let i = 0; i < front; i++) {
      if (this.taken[i] !== null) continue;
      const d = Math.abs(this.signed(i, at));
      if (d < min) {
        min = d;
        best = i;
      }
    }
    return best ?? (front < SHOTS ? front : null);
  }

  /** Degrees to go to a slot, positive to the left. Once round, the short way is fine. */
  private signed(slot: number, at: number) {
    const d = slot * STEP - at;
    return this.closed ? wrap180(d) : d;
  }

  /** The open slot the owner is standing at, if any. */
  here(): number | null {
    const at = this.angle;
    const i = ((Math.round(at / STEP) % SHOTS) + SHOTS) % SHOTS;
    if (!this.closed && (at < -TOLERANCE || at > 360 - STEP + TOLERANCE)) return null;
    return this.taken[i] === null && Math.abs(this.signed(i, at)) <= TOLERANCE ? i : null;
  }

  /** What to tell the owner right now. Problems that would spoil a photo come before directions. */
  cue(): Cue {
    const p = this.pose;
    if (p && Math.abs(p.roll) > MAX_ROLL) return { kind: 'level' };
    if (p && this.levelPitch !== null && Math.abs(p.pitch - this.levelPitch) > MAX_TILT) return { kind: p.pitch > this.levelPitch ? 'down' : 'up' };
    if (this.sees) {
      const b = this.box;
      if (!b) return { kind: 'find' };
      const wide = b.w > 0.95;
      if (wide || (b.x < 0.012 && b.x + b.w > 0.988)) return { kind: 'back' };
      const mid = b.x + b.w / 2;
      // Turning the phone towards the car brings it back to the middle.
      if (mid < 0.36 || b.x < 0.012) return { kind: 'aimLeft' };
      if (mid > 0.64 || b.x + b.w > 0.988) return { kind: 'aimRight' };
    }
    if (this.here() !== null) return this.rate > MAX_RATE ? { kind: 'steady' } : { kind: 'shoot' };
    const t = this.target();
    if (t === null) return { kind: 'close' };
    const d = this.signed(t, this.angle);
    return { kind: 'move', side: d >= 0 ? 'left' : 'right', feet: Math.max(1, Math.round(Math.abs(d) / STEP)) };
  }

  shot(slot: number) {
    this.taken[slot] = this.angle;
  }
  drop(slot: number) {
    this.taken[slot] = null;
  }

  /**
   * The owner says the car looks the way it did in the first photo, so they have gone exactly once round.
   * Whatever the sensors made of that is their error, spread evenly over the lap. Returns where each photo
   * moves to: photos that now fall on the same spot leave only the closest, and real gaps open up again.
   */
  close(): Map<number, number> {
    const measured = this.angle;
    const k = measured > 200 && measured < 560 ? 360 / measured : 1;
    const moves = new Map<number, number>();
    const next = Array<number | null>(SHOTS).fill(null);
    const off = Array<number>(SHOTS).fill(Infinity);
    this.taken.forEach((a, from) => {
      if (a === null) return;
      const b = a * k;
      if (b > 360 - STEP / 2) return;
      const to = Math.min(SHOTS - 1, Math.max(0, Math.round(b / STEP)));
      const d = Math.abs(b - to * STEP);
      if (d >= off[to]) return;
      if (next[to] !== null) for (const [f, t] of moves) if (t === to) moves.delete(f);
      off[to] = d;
      next[to] = b;
      moves.set(from, to);
    });
    this.scale *= k;
    this.taken = next;
    this.closed = true;
    this.anchor(0);
    return moves;
  }

  /** Nothing missing, and no two neighbours so far apart that the car would jump. */
  get done() {
    return this.closed && this.count === SHOTS;
  }
}

/* ---------- words ---------- */

export function sayCue(c: Cue): string {
  switch (c.kind) {
    case 'move':
      return `Move ${c.feet === 1 ? '1 foot' : `${Math.min(c.feet, 40)} feet`} to the ${c.side}`;
    case 'level':
      return 'Hold the phone level';
    case 'up':
      return 'Point the phone a little higher';
    case 'down':
      return 'Point the phone a little lower';
    case 'steady':
      return 'Slow down and hold still';
    case 'back':
      return 'Take one step back';
    case 'find':
      return 'Point the phone at the car';
    case 'aimLeft':
      return 'Turn the phone a little to the left';
    case 'aimRight':
      return 'Turn the phone a little to the right';
    case 'shoot':
      return 'Hold still';
    case 'close':
      return 'Keep going left until the car matches your first photo';
  }
}

/** What should be in view at an angle, going left from the front of a left-hand-drive car. */
export function sideAt(angle: number): string {
  const a = ((angle % 360) + 360) % 360;
  if (a < 30 || a > 330) return 'front';
  if (a < 150) return 'passenger side';
  if (a <= 210) return 'back';
  return 'driver side';
}

/* ---------- files ---------- */

/** Request bodies on Vercel stop at 4.5 MB, and answers too. */
export const MAX_PACK = 4 * 1024 * 1024;
const MAGIC = 0x4e525554; // "TURN"

/**
 * Loading order: every 4th frame first, so the car turns (in bigger steps) after a quarter of the download,
 * then the frames half way between, then the rest.
 */
export function frameOrder(n: number): number[][] {
  const a: number[] = [];
  const b: number[] = [];
  const c: number[] = [];
  for (let i = 0; i < n; i++) (i % 4 === 0 ? a : i % 4 === 2 ? b : c).push(i);
  return [a, b, c];
}

export interface Frame {
  index: number;
  data: Uint8Array;
}

/** A pack is a small header (magic, count, then index and length of each frame) followed by the JPEGs. */
export function packFrames(frames: Frame[]): Uint8Array {
  const head = 8 + frames.length * 8;
  const out = new Uint8Array(head + frames.reduce((n, f) => n + f.data.length, 0));
  const v = new DataView(out.buffer);
  v.setUint32(0, MAGIC, true);
  v.setUint32(4, frames.length, true);
  let at = head;
  frames.forEach((f, i) => {
    v.setUint32(8 + i * 8, f.index, true);
    v.setUint32(12 + i * 8, f.data.length, true);
    out.set(f.data, at);
    at += f.data.length;
  });
  return out;
}

/** Reads a pack, or returns null if it isn't one: wrong header, lengths that don't add up, or not JPEGs. */
export function unpackFrames(buf: Uint8Array): Frame[] | null {
  if (buf.length < 16) return null;
  const v = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  const n = v.getUint32(4, true);
  if (v.getUint32(0, true) !== MAGIC || n < 1 || n > MAX_SHOTS || buf.length < 8 + n * 8) return null;
  const out: Frame[] = [];
  let at = 8 + n * 8;
  for (let i = 0; i < n; i++) {
    const index = v.getUint32(8 + i * 8, true);
    const len = v.getUint32(12 + i * 8, true);
    if (index >= MAX_SHOTS || len < 100 || at + len > buf.length) return null;
    const data = buf.subarray(at, at + len);
    if (data[0] !== 0xff || data[1] !== 0xd8 || data[2] !== 0xff) return null;
    out.push({ index, data });
    at += len;
  }
  return at === buf.length ? out : null;
}

/** Puts finished frames into as few packs as the size limit allows, in loading order. */
export function makePacks(frames: Uint8Array[]): Uint8Array[] {
  const packs: Uint8Array[] = [];
  for (const group of frameOrder(frames.length)) {
    let cur: Frame[] = [];
    let size = 8;
    for (const index of group) {
      const data = frames[index];
      if (cur.length && size + data.length + 8 > MAX_PACK) {
        packs.push(packFrames(cur));
        cur = [];
        size = 8;
      }
      cur.push({ index, data });
      size += data.length + 8;
    }
    if (cur.length) packs.push(packFrames(cur));
  }
  return packs;
}

export const MAX_PACKS = 8;
