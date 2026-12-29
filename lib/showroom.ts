/**
 * How a car is staged on screen: its studio picture and the backdrop behind it.
 *
 * Pictures are rendered ahead of time from the same models the 3D view uses (see lib/fleetModels.ts), so a
 * renter can swipe through a whole fleet before any 3D file loads. Models whose body paint can be recoloured
 * come in the colours of PAINTS, and a car gets the nearest one to its own colour.
 */

import { FLEET_MODELS, bodyTypeFor, toFleetCar, type FleetCar } from './fleetModels';
import type { Car } from './types';

const DIR = '/car-pics/v1';

const PAINTS: Record<string, string> = {
  white: '#f1f1ee',
  silver: '#c3c7cb',
  grey: '#6d747d',
  black: '#1b1d20',
  red: '#b5241c',
  maroon: '#6d1a22',
  blue: '#1f56a8',
  navy: '#1f3454',
  green: '#2f5a45',
  bronze: '#86582c',
  sand: '#b59a6c',
  orange: '#dc6420',
  yellow: '#eebc2a',
};

interface Lch {
  l: number;
  c: number;
  h: number;
}

function toLch(hex: string): Lch {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  const n = m ? parseInt(m[1], 16) : 0x8a8f98;
  const [r, g, b] = [16, 8, 0].map((sh) => {
    const v = ((n >> sh) & 255) / 255;
    return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  });
  const L = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const M = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const S = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  const a = 1.9779984951 * L - 2.428592205 * M + 0.4505937099 * S;
  const bb = 0.0259040371 * L + 0.7827717662 * M - 0.808675766 * S;
  return {
    l: 0.2104542553 * L + 0.793617785 * M - 0.0040720468 * S,
    c: Math.hypot(a, bb),
    h: ((Math.atan2(bb, a) * 180) / Math.PI + 360) % 360,
  };
}

function toRgb({ l, c, h }: Lch): Rgb {
  const a = c * Math.cos((h * Math.PI) / 180);
  const b = c * Math.sin((h * Math.PI) / 180);
  const L = (l + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const M = (l - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const S = (l - 0.0894841775 * a - 1.291485548 * b) ** 3;
  const out = [
    4.0767416621 * L - 3.3077115913 * M + 0.2309699292 * S,
    -1.2684380046 * L + 2.6097574011 * M - 0.3413193965 * S,
    -0.0041960863 * L - 0.7034186147 * M + 1.707614701 * S,
  ].map((v) => {
    const x = Math.min(1, Math.max(0, v));
    return Math.round(255 * (x <= 0.0031308 ? 12.92 * x : 1.055 * x ** (1 / 2.4) - 0.055));
  });
  return [out[0], out[1], out[2]];
}

function nearestPaint(hex: string): string {
  const { l, c, h } = toLch(hex);
  const [a, b] = [c * Math.cos((h * Math.PI) / 180), c * Math.sin((h * Math.PI) / 180)];
  let best = 'silver';
  let min = Infinity;
  for (const [name, p] of Object.entries(PAINTS)) {
    const q = toLch(p);
    // Hue matters more than lightness: a dark blue car should never come out black.
    const d = (l - q.l) ** 2 + 4 * ((a - q.c * Math.cos((q.h * Math.PI) / 180)) ** 2 + (b - q.c * Math.sin((q.h * Math.PI) / 180)) ** 2);
    if (d < min) {
      min = d;
      best = name;
    }
  }
  return best;
}

export interface CarPictures {
  /** Front three-quarter view, 1200 x 631, transparent. */
  hero: string;
  /** Side view, 600 x 240, transparent. */
  side: string;
}

const realModel = (carName: string) => {
  const name = carName.toLowerCase();
  return FLEET_MODELS.find((m) => m.match.some((w) => name.includes(w)) && !m.exclude.some((w) => name.includes(w)));
};

/** The color in the picture, when that model only comes in one and it isn't the car's own ("black"). */
export function picturedIn(car: { name: string; color?: string | null }): string | null {
  const painted = realModel(car.name)?.painted;
  return painted && painted !== nearestPaint(car.color ?? '') ? painted : null;
}

export function picturesFor(car: { name: string; type?: string | null; color?: string | null }): CarPictures {
  const real = realModel(car.name);
  const key = real?.key ?? bodyTypeFor(car.name, car.type ?? '');
  const paint = !real || real.repaint ? `-${nearestPaint(car.color ?? '')}` : '';
  return { hero: `${DIR}/${key}-hero${paint}.webp`, side: `${DIR}/${key}-side${paint}.webp` };
}

/* ---------- backdrops ---------- */

export type Rgb = [number, number, number];

export interface Backdrop {
  wall: Rgb;
  /** True when dark text reads better on the wall. */
  light: boolean;
}

/** Seamless-paper colours for cars that have no colour of their own to build on. */
const BEHIND_DARK: Lch[] = [
  { l: 0.74, c: 0.085, h: 62 }, // apricot
  { l: 0.72, c: 0.055, h: 232 }, // sky
  { l: 0.74, c: 0.06, h: 145 }, // sage
  { l: 0.7, c: 0.085, h: 28 }, // clay
  { l: 0.78, c: 0.08, h: 88 }, // straw
  { l: 0.71, c: 0.05, h: 300 }, // lilac
];
const BEHIND_LIGHT: Lch[] = [
  { l: 0.44, c: 0.075, h: 215 }, // petrol
  { l: 0.42, c: 0.11, h: 18 }, // oxblood
  { l: 0.42, c: 0.1, h: 264 }, // ultramarine
  { l: 0.43, c: 0.07, h: 155 }, // forest
  { l: 0.47, c: 0.11, h: 48 }, // rust
  { l: 0.4, c: 0.08, h: 320 }, // plum
];

function lchBackdrop(hex: string, n: number): Lch {
  const p = toLch(hex);
  if (p.c < 0.035) return p.l < 0.55 ? BEHIND_DARK[n % BEHIND_DARK.length] : BEHIND_LIGHT[n % BEHIND_LIGHT.length];
  // A coloured car stands in front of its own hue, always well lighter or darker than its paint.
  return p.l < 0.62 ? { l: 0.78, c: Math.min(0.085, p.c * 0.55), h: p.h } : { l: 0.46, c: Math.min(0.09, p.c * 0.6), h: p.h - 8 };
}

/** Backdrops for a whole fleet in display order, so neutral cars next to each other never share one. */
export function backdropsFor(cars: { name: string; color?: string | null }[]): Backdrop[] {
  let dark = 0;
  let light = 0;
  return cars.map((c) => {
    const other = picturedIn(c);
    const hex = other ? PAINTS[other] : c.color ?? '';
    const p = toLch(hex);
    const lch = lchBackdrop(hex, p.l < 0.55 ? dark++ : light++);
    return { wall: toRgb(lch), light: lch.l > 0.6 };
  });
}

export const css = ([r, g, b]: Rgb) => `rgb(${r} ${g} ${b})`;

/* ---------- a fleet, staged ---------- */

export interface StagedCar extends FleetCar {
  pics: CarPictures;
  backdrop: Backdrop;
  /** What the picture gets wrong about the car, in words for the renter. */
  picNote: string | null;
}

function picNote(c: FleetCar): string | null {
  if (c.model?.standIn) return 'The picture shows this body type, not the exact car';
  const other = picturedIn(c);
  return other && `The picture shows a ${other} one`;
}

/**
 * The listed cars in showroom order: cars with their own make-and-model file first, then body-type
 * stand-ins, keeping the owner's order within each group. Every page that shows a car goes through this, so
 * a car keeps the same backdrop everywhere.
 */
export function stageFleet(cars: Car[]): StagedCar[] {
  const rank = (c: FleetCar) => (c.model && !c.model.standIn ? 0 : 1);
  const ordered = cars
    .filter((c) => c.active)
    .map((c, i) => ({ c: toFleetCar(c), i }))
    .sort((a, b) => rank(a.c) - rank(b.c) || a.i - b.i)
    .map((x) => x.c);
  const drops = backdropsFor(ordered);
  return ordered.map((c, i) => ({ ...c, pics: picturesFor(c), backdrop: drops[i], picNote: picNote(c) }));
}
