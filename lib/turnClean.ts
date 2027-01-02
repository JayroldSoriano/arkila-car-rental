/**
 * Tidies the photos of a turnaround, on the owner's phone: the car stays level, the same size and in the same
 * place from photo to photo, and the light stops flickering. It also follows a number plate from photo to
 * photo so it can be covered. Nothing here needs a server.
 */

import { FRAME_H, FRAME_W, type Box } from './turn';

/* ---------- numbers around a circle ---------- */

/** Smooths a loop of values: the last photo is next to the first. */
export function smooth(v: number[], sigma: number): number[] {
  const n = v.length;
  const r = Math.min(Math.ceil(sigma * 3), Math.floor((n - 1) / 2));
  const k: number[] = [];
  for (let i = -r; i <= r; i++) k.push(Math.exp(-(i * i) / (2 * sigma * sigma)));
  const sum = k.reduce((a, b) => a + b, 0);
  return v.map((_, i) => k.reduce((t, w, j) => t + w * v[(((i + j - r) % n) + n) % n], 0) / sum);
}

/** Replaces values that jump away from both neighbours, which is how a bad reading from the car finder looks. */
export function despike(v: number[]): number[] {
  const n = v.length;
  return v.map((_, i) => {
    const w = [-2, -1, 0, 1, 2].map((d) => v[(i + d + n) % n]).sort((a, b) => a - b);
    return w[2];
  });
}

/** Adds up steps around the loop, then takes out the slow part: what is left is the shake. */
function shakeFrom(steps: number[], sigma: number): number[] {
  const mean = steps.reduce((a, b) => a + b, 0) / steps.length;
  let t = 0;
  const pos = steps.map((d) => {
    const at = t;
    t += d - mean;
    return at;
  });
  const slow = smooth(pos, sigma);
  return pos.map((p, i) => p - slow[i]);
}

/* ---------- pictures as plain brightness ---------- */

export interface Luma {
  w: number;
  h: number;
  v: Float32Array;
}

export function toLuma(img: { data: Uint8ClampedArray; width: number; height: number }): Luma {
  const v = new Float32Array(img.width * img.height);
  for (let i = 0, j = 0; j < v.length; i += 4, j++) v[j] = 0.299 * img.data[i] + 0.587 * img.data[i + 1] + 0.114 * img.data[i + 2];
  return { w: img.width, h: img.height, v };
}

function at(p: Luma, x: number, y: number): number {
  const cx = Math.max(0, Math.min(p.w - 1.001, x));
  const cy = Math.max(0, Math.min(p.h - 1.001, y));
  const [ix, iy] = [Math.floor(cx), Math.floor(cy)];
  const [fx, fy] = [cx - ix, cy - iy];
  const i = iy * p.w + ix;
  return (p.v[i] * (1 - fx) + p.v[i + 1] * fx) * (1 - fy) + (p.v[i + p.w] * (1 - fx) + p.v[i + p.w + 1] * fx) * fy;
}

/** How alike two patches are, from -1 to 1, whatever their brightness. b is read at its own place and size. */
function alike(a: Luma, ra: Box, b: Luma, rb: Box, nx: number, ny: number): number {
  let [sa, sb, saa, sbb, sab] = [0, 0, 0, 0, 0];
  for (let j = 0; j < ny; j++)
    for (let i = 0; i < nx; i++) {
      const [u, v] = [(i + 0.5) / nx, (j + 0.5) / ny];
      const p = at(a, ra.x + u * ra.w, ra.y + v * ra.h);
      const q = at(b, rb.x + u * rb.w, rb.y + v * rb.h);
      sa += p;
      sb += q;
      saa += p * p;
      sbb += q * q;
      sab += p * q;
    }
  const n = nx * ny;
  const d = (saa - (sa * sa) / n) * (sbb - (sb * sb) / n);
  return d <= 1e-6 ? 0 : (sab - (sa * sb) / n) / Math.sqrt(d);
}

/** How the picture moved and grew from a to b, looking only at the area r (in pixels of these small pictures). */
export function motionBetween(a: Luma, b: Luma, r: Box): { dx: number; dy: number; ds: number } {
  const [nx, ny] = [36, 20];
  const [cx, cy] = [r.x + r.w / 2, r.y + r.h];
  const score = (dx: number, dy: number, ds: number) => {
    const k = 1 + ds;
    return alike(a, r, b, { x: cx + (r.x - cx) * k + dx, y: cy + (r.y - cy) * k + dy, w: r.w * k, h: r.h * k }, nx, ny);
  };
  let best = { dx: 0, dy: 0, ds: 0 };
  let top = score(0, 0, 0);
  for (const [step, grow] of [
    [3, 0.03],
    [1.5, 0.015],
    [0.75, 0.0075],
    [0.35, 0.004],
    [0.15, 0.002],
  ]) {
    for (let turn = 0; turn < 8; turn++) {
      const from = best;
      for (const [x, y, s] of [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]]) {
        const c = { dx: from.dx + x * step, dy: from.dy + y * step, ds: from.ds + s * grow };
        if (Math.abs(c.dx) > 16 || Math.abs(c.dy) > 16 || Math.abs(c.ds) > 0.12) continue;
        const v = score(c.dx, c.dy, c.ds);
        if (v > top) {
          top = v;
          best = c;
        }
      }
      if (best === from) break;
    }
  }
  return best;
}

/* ---------- placing each photo ---------- */

export interface Shot {
  /** Lean of the phone when the photo was taken, in degrees. */
  roll: number;
  /** Where the car finder saw the car, in fractions of the photo. */
  box: Box | null;
}

/** How one photo is laid on the finished frame: point (ax, ay) of the photo goes to (bx, by), turned and scaled. */
export interface Place {
  ax: number;
  ay: number;
  bx: number;
  by: number;
  turn: number;
  scale: number;
}

/** First pass: straightens each photo and lines the cars up by what the car finder saw. */
export function firstPlaces(shots: Shot[], w: number, h: number): { places: Place[]; cars: Box[] } {
  const fill = (get: (b: Box) => number, fallback: number) => {
    const raw = shots.map((s) => (s.box ? get(s.box) : NaN));
    const known = raw.filter((x) => !Number.isNaN(x));
    if (!known.length) return raw.map(() => fallback);
    // A photo where the car wasn't found takes the nearest reading before it.
    let last = [...raw].reverse().find((x) => !Number.isNaN(x))!;
    return raw.map((x) => (Number.isNaN(x) ? last : (last = x)));
  };
  const x = smooth(despike(fill((b) => (b.x + b.w / 2) * w, w / 2)), 2);
  const y = smooth(despike(fill((b) => (b.y + b.h) * h, h * 0.82)), 2);
  const tall = smooth(despike(fill((b) => b.h * h, h * 0.45)), 2);
  const wide = smooth(despike(fill((b) => b.w * w, w * 0.8)), 2);
  // One height for the car in every photo, as large as it can be with the whole car in the frame.
  const H = Math.min(FRAME_H * 0.66, ...tall.map((t, i) => (t * FRAME_W * 0.94) / wide[i]));
  // The wheels stand where the photos reach both the top and the bottom of the frame, or miss them equally.
  const top = Math.min(...y.map((v, i) => (v * H) / tall[i]));
  const bottom = Math.max(...y.map((v, i) => FRAME_H - ((h - v) * H) / tall[i]));
  const by = Math.min(FRAME_H * 0.88, Math.max(H + FRAME_H * 0.06, FRAME_H * 0.7, (top + bottom) / 2));
  const places = shots.map((s, i) => ({ ax: x[i], ay: y[i], bx: FRAME_W / 2, by, turn: s.roll, scale: H / tall[i] }));
  const cars = places.map((p, i) => ({ x: p.bx - (wide[i] * p.scale) / 2, y: by - H, w: wide[i] * p.scale, h: H }));
  return { places, cars };
}

/**
 * Second pass: compares each small finished picture with the next and takes out the shake that is left.
 * small: the first pass drawn at 1/k size. cars: where the car is on each frame.
 */
export function steadyPlaces(places: Place[], small: Luma[], cars: Box[], k: number): Place[] {
  const n = small.length;
  // Only the body of the car: what is behind it moves the other way.
  const steps = small.map((s, i) => {
    const c = cars[i];
    return motionBetween(s, small[(i + 1) % n], { x: (c.x + c.w * 0.06) / k, y: (c.y + c.h * 0.22) / k, w: (c.w * 0.88) / k, h: (c.h * 0.74) / k });
  });
  const grow = shakeFrom(steps.map((m) => Math.log(1 + m.ds)), 3);
  const dx = shakeFrom(steps.map((m) => m.dx * k), 3);
  const dy = shakeFrom(steps.map((m) => m.dy * k), 3);
  return places.map((p, i) => ({ ...p, bx: p.bx - dx[i], by: p.by - dy[i], scale: p.scale * Math.exp(-grow[i]) }));
}

/**
 * A photo taken with the car off to one side doesn't reach the other side of the frame. Lets the car drift a
 * little off the middle there, slowly enough not to notice, so less has to be made up.
 */
export function fillSides(places: Place[], cars: Box[], w: number): Place[] {
  const n = places.length;
  const need = places.map((p, i) => {
    const left = p.bx - p.ax * p.scale;
    const right = p.bx + (w - p.ax) * p.scale - FRAME_W;
    const room = Math.max(0, (FRAME_W - cars[i].w) / 2 - 6);
    // When both sides fall short, they share it.
    const d = left > 0 && right < 0 ? -(left + right) / 2 : left > 0 ? -left : right < 0 ? -right : 0;
    return Math.max(-room, Math.min(room, d));
  });
  const wide = need.map((_, i) => {
    let most = 0;
    for (let d = -4; d <= 4; d++) {
      const v = need[(i + d + n) % n];
      if (Math.abs(v) > Math.abs(most)) most = v;
    }
    return most;
  });
  const shift = smooth(wide, 3);
  return places.map((p, i) => ({ ...p, bx: p.bx + shift[i] }));
}

/** How much to brighten each colour of each photo so the light changes slowly round the car, without flicker. */
export function evenLight(means: [number, number, number][]): [number, number, number][] {
  const slow = [0, 1, 2].map((c) => smooth(means.map((m) => Math.log(Math.max(1, m[c]))), 4));
  return means.map((m, i) => [0, 1, 2].map((c) => Math.max(0.7, Math.min(1.45, Math.exp(slow[c][i]) / Math.max(1, m[c])))) as [number, number, number]);
}

/* ---------- number plates ---------- */

/** An area to cover, in fractions of the finished frame. */
export interface Cover extends Box {
  /** False when the plate was only guessed at, so the owner should look twice. */
  sure: boolean;
}

/** Past this angle a plate is a sliver a few pixels wide, which no comparison of pictures can hold on to. */
const SLIVER = 62;

/** Least squares for v = a + b sin + c cos: how a point on a turning car moves across the picture. */
function swing(at: number[], v: number[]): (deg: number) => number {
  const row = (d: number) => [1, Math.sin((d * Math.PI) / 180), Math.cos((d * Math.PI) / 180)];
  const m = [0, 1, 2].map(() => [0, 0, 0, 0]);
  at.forEach((d, k) => {
    const r = row(d);
    for (let i = 0; i < 3; i++) {
      for (let j = 0; j < 3; j++) m[i][j] += r[i] * r[j];
      m[i][3] += r[i] * v[k];
    }
  });
  for (let i = 0; i < 3; i++) m[i][i] += 1e-4;
  for (let i = 0; i < 3; i++) {
    for (let k = i + 1; k < 3; k++) {
      const f = m[k][i] / m[i][i];
      for (let j = i; j < 4; j++) m[k][j] -= f * m[i][j];
    }
  }
  const z = [0, 0, 0];
  for (let i = 2; i >= 0; i--) z[i] = (m[i][3] - m[i].slice(i + 1, 3).reduce((a, x, j) => a + x * z[i + 1 + j], 0)) / m[i][i];
  return (d) => row(d).reduce((a, x, j) => a + x * z[j], 0);
}

/**
 * Follows a plate from the photo it was marked on to the photos on either side, until it has turned out of view.
 * Where it can't be seen well enough the cover carries on along its path, wider, and is marked as a guess.
 * drift: how far each finished photo has the car off the middle on purpose, in frame pixels (see fillSides).
 */
export async function followPlate(get: (i: number) => Promise<Luma>, n: number, from: number, mark: Box, drift: number[] = []): Promise<Map<number, Cover>> {
  const out = new Map<number, Cover>([[from, { ...mark, sure: true }]]);
  const first = await get(from);
  const off = (i: number) => ((drift[i] ?? 0) * first.w) / FRAME_W;
  const px = (b: Box): Box => ({ x: b.x * first.w, y: b.y * first.h, w: b.w * first.w, h: b.h * first.h });
  for (const dir of [1, -1]) {
    let prev = first;
    let box = px(mark);
    let vx = 0;
    let vy = 0;
    const seen: { at: number; x: number; y: number }[] = [{ at: 0, x: box.x + box.w / 2 - off(from), y: box.y + box.h / 2 }];
    let path: { x: (d: number) => number; y: (d: number) => number } | null = null;
    for (let s = 1; s * (360 / n) <= 82; s++) {
      const i = (((from + dir * s) % n) + n) % n;
      const deg = (s * 360) / n;
      if (deg > SLIVER) {
        path ??= { x: swing(seen.map((p) => p.at), seen.map((p) => p.x)), y: swing(seen.map((p) => p.at), seen.map((p) => p.y)) };
        const w = Math.max(first.w * 0.06, mark.w * first.w * Math.cos((deg * Math.PI) / 180) * 1.3);
        const h = mark.h * first.h * 1.35;
        out.set(i, { x: (path.x(deg) + off(i) - w / 2) / first.w, y: (path.y(deg) - h / 2) / first.h, w: w / first.w, h: h / first.h, sure: seen.length > (SLIVER * n) / 360 / 2 });
        continue;
      }
      const pic = await get(i);
      const turned = (Math.cos((s * 360 * Math.PI) / n / 180) / Math.cos(((s - 1) * 360 * Math.PI) / n / 180)) || 1;
      let best = box;
      let top = -2;
      const look = (c: Box) => {
        const v = alike(prev, box, pic, c, 22, 10);
        if (v > top) {
          top = v;
          best = c;
        }
      };
      // The first step has no speed to go by, so it looks further.
      const reach = s === 1 ? first.w * 0.06 : first.w * 0.022;
      const [gx, gy] = [box.x + vx, box.y + vy];
      for (const k of [turned, turned * 0.96, turned * 1.04])
        for (let x = -reach; x <= reach; x += 2)
          for (let y = -4; y <= 4; y += 2) look({ x: gx + x + (box.w * (1 - k)) / 2, y: gy + y, w: box.w * k, h: box.h });
      for (const d of [1, 0.5]) {
        const c = best;
        for (const x of [-d, 0, d]) for (const y of [-d, 0, d]) look({ ...c, x: c.x + x, y: c.y + y });
      }
      const sure = top > 0.72;
      if (sure) seen.push({ at: deg, x: best.x + best.w / 2 - off(i), y: best.y + best.h / 2 });
      if (!sure) best = { x: gx + (box.w * (1 - turned)) / 2, y: gy, w: box.w * turned, h: box.h };
      vx = best.x + best.w / 2 - (box.x + box.w / 2);
      vy = best.y - box.y;
      box = best;
      prev = pic;
      out.set(i, { x: box.x / first.w, y: box.y / first.h, w: box.w / first.w, h: box.h / first.h, sure });
    }
  }
  return out;
}

/** The cover is drawn larger than the plate, and never thinner than a sliver: the plate leans as the car turns. */
export function padded(c: Box): Box {
  const [px, py] = [Math.max(0.006, c.w * 0.14), Math.max(0.006, c.h * 0.22)];
  return { x: c.x - px, y: c.y - py, w: c.w + 2 * px, h: c.h + 2 * py };
}
