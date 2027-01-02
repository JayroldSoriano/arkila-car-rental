/** The canvas side of tidying a turnaround: turns stored photos into finished, covered, compressed frames. */

import { FRAME_H, FRAME_W, makePacks } from './turn';
import { evenLight, fillSides, firstPlaces, padded, steadyPlaces, toLuma, type Cover, type Luma, type Place, type Shot } from './turnClean';

export type Canvas = HTMLCanvasElement;
type Pic = CanvasImageSource & { width: number; height: number };

export function canvas(w: number, h: number): [Canvas, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const x = c.getContext('2d', { willReadFrequently: true })!;
  x.imageSmoothingQuality = 'high';
  return [c, x];
}

/** Older iPhones can't make a bitmap from a blob in every mode, so fall back to an image element. */
export async function decode(blob: Blob): Promise<Pic & { close?: () => void }> {
  try {
    return await createImageBitmap(blob);
  } catch {
    const url = URL.createObjectURL(blob);
    try {
      const im = new Image();
      im.src = url;
      await im.decode();
      return im;
    } finally {
      setTimeout(() => URL.revokeObjectURL(url), 2000);
    }
  }
}

export const toJpeg = (c: Canvas, q: number) =>
  new Promise<Blob>((ok, no) => c.toBlob((b) => (b ? ok(b) : no(new Error('This phone could not save the photo.'))), 'image/jpeg', q));

const breathe = () => new Promise<void>((r) => setTimeout(r, 0));

/** Draws a photo on the finished frame, at 1/k size. Past its edges the photo goes on as in a mirror. */
function lay(x: CanvasRenderingContext2D, pic: Pic, p: Place, k: number) {
  const s = p.scale / k;
  const r = (p.turn * Math.PI) / 180;
  x.setTransform(s * Math.cos(r), s * Math.sin(r), -s * Math.sin(r), s * Math.cos(r), p.bx / k, p.by / k);
  x.translate(-p.ax, -p.ay);
  for (const i of [-1, 1, 0])
    for (const j of [-1, 1, 0]) {
      x.save();
      // Half a pixel of overlap keeps the seam from showing.
      x.translate(i === 1 ? 2 * pic.width - 0.5 : i ? 0.5 : 0, j === 1 ? 2 * pic.height - 0.5 : j ? 0.5 : 0);
      x.scale(i ? -1 : 1, j ? -1 : 1);
      x.drawImage(pic, 0, 0);
      x.restore();
    }
  x.setTransform(1, 0, 0, 1, 0, 0);
}

export interface Tidied {
  /** Finished frames before any cover is baked in. They never leave the phone. */
  frames: Blob[];
  /** How each photo was laid on its frame. */
  places: Place[];
}

const SMALL = 4;

/** All photos in, all finished frames out. `tell` gets progress from 0 to 1. */
export async function tidy(photos: Blob[], shots: Shot[], tell: (p: number) => void): Promise<Tidied> {
  const n = photos.length;
  const one = await decode(photos[0]);
  const [pw, ph] = [one.width, one.height];
  one.close?.();
  const { places: first, cars } = firstPlaces(shots, pw, ph);
  const [sc, sx] = canvas(FRAME_W / SMALL, Math.round(FRAME_H / SMALL));
  const small: Luma[] = [];
  const means: [number, number, number][] = [];
  for (let i = 0; i < n; i++) {
    const pic = await decode(photos[i]);
    lay(sx, pic, first[i], SMALL);
    pic.close?.();
    const img = sx.getImageData(0, 0, sc.width, sc.height);
    small.push(toLuma(img));
    const m: [number, number, number] = [0, 0, 0];
    for (let j = 0; j < img.data.length; j += 4) for (let c = 0; c < 3; c++) m[c] += img.data[j + c];
    means.push(m.map((v) => v / (sc.width * sc.height)) as [number, number, number]);
    tell((i / n) * 0.35);
    await breathe();
  }
  const places = fillSides(steadyPlaces(first, small, cars, SMALL), cars, pw);
  tell(0.45);
  await breathe();
  const light = evenLight(means);
  const [fc, fx] = canvas(FRAME_W, FRAME_H);
  const frames: Blob[] = [];
  for (let i = 0; i < n; i++) {
    const pic = await decode(photos[i]);
    lay(fx, pic, places[i], 1);
    pic.close?.();
    const g = light[i];
    if (g.some((v) => Math.abs(v - 1) > 0.012)) {
      const img = fx.getImageData(0, 0, FRAME_W, FRAME_H);
      const lut = g.map((v) => Uint8ClampedArray.from({ length: 256 }, (_, j) => j * v));
      for (let j = 0; j < img.data.length; j += 4) for (let c = 0; c < 3; c++) img.data[j + c] = lut[c][img.data[j + c]];
      fx.putImageData(img, 0, 0);
    }
    frames.push(await toJpeg(fc, 0.92));
    tell(0.45 + ((i + 1) / n) * 0.55);
    await breathe();
  }
  return { frames, places };
}

/** Half-size brightness pictures of finished frames, for following a plate. */
export function halfLuma(frames: Blob[]): (i: number) => Promise<Luma> {
  const [c, x] = canvas(FRAME_W / 2, FRAME_H / 2);
  return async (i) => {
    const pic = await decode(frames[i]);
    x.drawImage(pic, 0, 0, c.width, c.height);
    pic.close?.();
    return toLuma(x.getImageData(0, 0, c.width, c.height));
  };
}

/**
 * Covers an area for good. What is under it is first averaged down to a few flat patches, so nothing readable
 * is left to sharpen back.
 */
export function cover(x: CanvasRenderingContext2D, box: Cover, w = FRAME_W, h = FRAME_H) {
  const p = padded(box);
  const r = { x: p.x * w, y: p.y * h, w: p.w * w, h: p.h * h };
  const [tc, tx] = canvas(3, 2);
  tx.drawImage(x.canvas, r.x, r.y, r.w, r.h, 0, 0, 3, 2);
  // drawImage may sample rather than average when shrinking this far, so flatten the patches towards their mean.
  const img = tx.getImageData(0, 0, 3, 2);
  for (let c = 0; c < 3; c++) {
    let m = 0;
    for (let i = 0; i < 6; i++) m += img.data[i * 4 + c] / 6;
    for (let i = 0; i < 6; i++) img.data[i * 4 + c] = m * 0.75 + img.data[i * 4 + c] * 0.25;
  }
  tx.putImageData(img, 0, 0);
  const rad = Math.min(r.w, r.h) * 0.28;
  x.save();
  x.beginPath();
  x.moveTo(r.x + rad, r.y);
  x.arcTo(r.x + r.w, r.y, r.x + r.w, r.y + r.h, rad);
  x.arcTo(r.x + r.w, r.y + r.h, r.x, r.y + r.h, rad);
  x.arcTo(r.x, r.y + r.h, r.x, r.y, rad);
  x.arcTo(r.x, r.y, r.x + r.w, r.y, rad);
  x.clip();
  x.drawImage(tc, r.x, r.y, r.w, r.h);
  x.restore();
}

/** About what a finished car should weigh: 96 photos at roughly 60 KB. */
const TARGET = 6 * 1024 * 1024;

/** Bakes the covers in and compresses every frame, then packs them for the server. */
export async function finish(frames: Blob[], covers: Cover[][], tell: (p: number) => void): Promise<{ packs: Uint8Array[]; bytes: number }> {
  const [c, x] = canvas(FRAME_W, FRAME_H);
  const draw = async (i: number) => {
    const pic = await decode(frames[i]);
    x.drawImage(pic, 0, 0, FRAME_W, FRAME_H);
    pic.close?.();
    for (const b of covers[i] ?? []) cover(x, b);
  };
  // Pick one quality for the whole set from a few samples, so neighbouring photos look alike.
  let q = 0.76;
  const probe = [0, 0.12, 0.25, 0.37, 0.5, 0.62, 0.75, 0.87].map((f) => Math.floor(f * frames.length));
  for (; q > 0.5; q -= 0.06) {
    let sum = 0;
    for (const i of probe) {
      await draw(i);
      sum += (await toJpeg(c, q)).size;
    }
    if ((sum / probe.length) * frames.length <= TARGET) break;
  }
  const out: Uint8Array[] = [];
  for (let i = 0; i < frames.length; i++) {
    await draw(i);
    out.push(new Uint8Array(await (await toJpeg(c, q)).arrayBuffer()));
    tell((i + 1) / frames.length);
    await breathe();
  }
  const packs = makePacks(out);
  return { packs, bytes: packs.reduce((t, p) => t + p.length, 0) };
}
