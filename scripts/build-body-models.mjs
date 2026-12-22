// Build step: generates Garahe's own body-type car models (sedan, hatchback, MPV, large MPV, SUV, van,
// pickup) as small glTF files in public/models/body/v1/. They are original, generic shapes sized like the
// cars rented most in the Philippines, with no brand badges. The body uses one material named "Paint" so
// the fleet showcase can tint it to each car's color. Non-fatal: if it fails, the showcase shows no model.
import { execSync } from 'node:child_process';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const OUT_DIR = process.argv[2] || 'public/models/body/v1';

// u = 0 at the front bumper, 1 at the rear. top = roofline (height in m) along u.
// ws/rg = windshield and rear glass range in u, gh = side glass range, pillars = where the side glass splits.
const SPECS = {
  sedan: { ws: [0.255, 0.395], rg: [0.665, 0.795], pillars: [0.5], L: 4.42, W: 1.73, H: 1.48, belt: 0.95, clear: 0.15, wb: 2.55, fo: 0.88, r: 0.31, rw: 0.72, gh: [0.25, 0.83],
    top: [[0, .62], [.02, .76], [.07, .86], [.22, .94], [.25, .97], [.40, 1.43], [.45, 1.48], [.62, 1.47], [.66, 1.44], [.80, 1.08], [.84, 1.03], [.96, 1.00], [.99, .90], [1, .70]] },
  hatchback: { ws: [0.275, 0.425], rg: [0.905, 0.955], pillars: [0.52], L: 3.70, W: 1.62, H: 1.50, belt: 0.93, clear: 0.16, wb: 2.45, fo: 0.66, r: 0.29, rw: 0.74, gh: [0.27, 0.95],
    top: [[0, .60], [.03, .76], [.10, .85], [.23, .92], [.27, .96], [.43, 1.46], [.50, 1.50], [.78, 1.47], [.90, 1.38], [.96, 1.05], [.99, .90], [1, .66]] },
  mpv: { ws: [0.245, 0.375], rg: [0.962, 0.985], pillars: [0.36, 0.74], tl: [0.42, 0.45, 0.10, 0.26], L: 4.45, W: 1.77, H: 1.70, belt: 1.02, clear: 0.20, wb: 2.75, fo: 0.85, r: 0.33, rw: 0.82, gh: [0.24, 0.97],
    top: [[0, .68], [.03, .86], [.10, .96], [.20, 1.02], [.24, 1.08], [.38, 1.66], [.46, 1.70], [.88, 1.68], [.96, 1.55], [.99, 1.20], [1, .75]] },
  'mpv-large': { ws: [0.275, 0.395], rg: [0.962, 0.985], pillars: [0.36, 0.74], tl: [0.42, 0.50, 0.10, 0.28], L: 4.75, W: 1.83, H: 1.80, belt: 1.07, clear: 0.18, wb: 2.75, fo: 0.92, r: 0.34, rw: 0.82, gh: [0.27, 0.97],
    top: [[0, .72], [.03, .90], [.12, 1.02], [.23, 1.08], [.27, 1.14], [.40, 1.75], [.48, 1.80], [.88, 1.78], [.96, 1.65], [.99, 1.25], [1, .80]] },
  suv: { ws: [0.285, 0.395], rg: [0.952, 0.985], pillars: [0.36, 0.74], tl: [0.42, 0.42, 0.10, 0.24], hl: [0.33, 0.11, 0.26, 0.08], L: 4.80, W: 1.86, H: 1.83, belt: 1.18, clear: 0.22, wb: 2.75, fo: 0.95, r: 0.38, rw: 0.80, gh: [0.28, 0.96],
    top: [[0, .80], [.03, 1.02], [.10, 1.12], [.24, 1.18], [.28, 1.24], [.40, 1.78], [.48, 1.83], [.88, 1.80], [.95, 1.72], [.99, 1.35], [1, .90]] },
  van: { ws: [0.165, 0.265], rg: [0.975, 0.995], pillars: [0.18, 0.47, 0.75], tl: [0.43, 0.75, 0.09, 0.30], grille: [0.33, 0.55, 0.18], L: 5.30, W: 1.95, H: 2.28, belt: 1.20, clear: 0.19, wb: 3.21, fo: 0.95, r: 0.35, rw: 0.88, gh: [0.16, 0.985],
    top: [[0, .75], [.02, .98], [.07, 1.10], [.13, 1.18], [.16, 1.26], [.27, 2.18], [.32, 2.28], [.97, 2.26], [.99, 2.18], [1, 1.20]] },
  pickup: { ws: [0.215, 0.315], rg: [0.58, 0.6], pillars: [0.52], tl: [0.45, 0.05, 0.09, 0.28], hl: [0.33, 0.11, 0.26, 0.08], L: 5.30, W: 1.86, H: 1.82, belt: 1.18, clear: 0.23, wb: 3.10, fo: 0.92, r: 0.38, rw: 0.80, gh: [0.21, 0.615],
    bed: [0.645, 0.985],
    top: [[0, .82], [.03, 1.02], [.09, 1.12], [.18, 1.18], [.21, 1.24], [.32, 1.78], [.38, 1.82], [.57, 1.80], [.605, 1.72], [.625, 1.24], [.64, 1.20], [.985, 1.20], [1, .95]] },
};

const MATS = {
  Paint: { color: '#c9ccd1', metal: 0.35, rough: 0.28 },
  Glass: { color: '#0e141b', metal: 0, rough: 0.06 },
  Trim: { color: '#16181b', metal: 0, rough: 0.65 },
  Light: { color: '#f4f6f8', metal: 0, rough: 0.1, emit: '#ffffff' },
  Tail: { color: '#a3121a', metal: 0, rough: 0.2, emit: '#c8101a' },
  Rubber: { color: '#101113', metal: 0, rough: 0.9 },
  Rim: { color: '#b9bec4', metal: 1, rough: 0.28 },
};

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lin = (hex) => [0, 2, 4].map((i) => {
  const c = parseInt(hex.slice(1 + i, 3 + i), 16) / 255;
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
});
function interp(pts, u) {
  if (u <= pts[0][0]) return pts[0][1];
  for (let i = 0; i < pts.length - 1; i++) {
    const [u0, z0] = pts[i], [u1, z1] = pts[i + 1];
    if (u >= u0 && u <= u1) return u1 === u0 ? z0 : z0 + ((z1 - z0) * (u - u0)) / (u1 - u0);
  }
  return pts[pts.length - 1][1];
}
// Corner cutting on a closed ring; returns the new ring.
function chaikin(ring) {
  const out = [];
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i], b = ring[(i + 1) % ring.length];
    out.push([a[0] * 0.75 + b[0] * 0.25, a[1] * 0.75 + b[1] * 0.25], [a[0] * 0.25 + b[0] * 0.75, a[1] * 0.25 + b[1] * 0.75]);
  }
  return out;
}
// Rounds the roofline a little, keeping both ends.
function soften(pts) {
  const out = [pts[0]];
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i], b = pts[i + 1];
    if (i > 0) out.push([a[0] * 0.8 + b[0] * 0.2, a[1] * 0.8 + b[1] * 0.2]);
    if (i < pts.length - 2) out.push([a[0] * 0.2 + b[0] * 0.8, a[1] * 0.2 + b[1] * 0.8]);
  }
  out.push(pts[pts.length - 1]);
  return out;
}

/** Collects triangles per material. Points are (x, y, z) with x forward, y left, z up. */
class Builder {
  constructor() { this.parts = {}; }
  part(mat) { return (this.parts[mat] ??= { pos: [], nrm: [], idx: [] }); }
  // Smooth-shaded triangles that share vertices by key.
  smooth(mat, verts, tris) {
    const p = this.part(mat), base = p.pos.length / 3, acc = verts.map(() => [0, 0, 0]);
    for (const [a, b, c] of tris) {
      const A = verts[a], B = verts[b], C = verts[c];
      const e1 = [B[0] - A[0], B[1] - A[1], B[2] - A[2]], e2 = [C[0] - A[0], C[1] - A[1], C[2] - A[2]];
      const n = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]];
      for (const k of [a, b, c]) for (let j = 0; j < 3; j++) acc[k][j] += n[j];
    }
    verts.forEach((v, i) => {
      const n = acc[i], l = Math.hypot(...n) || 1;
      p.pos.push(...v); p.nrm.push(n[0] / l, n[1] / l, n[2] / l);
    });
    for (const [a, b, c] of tris) p.idx.push(base + a, base + b, base + c);
  }
  flat(mat, verts, quads) {
    for (const q of quads) {
      const vs = q.map((i) => verts[i]);
      const tris = q.length === 4 ? [[0, 1, 2], [0, 2, 3]] : [[0, 1, 2]];
      this.smooth(mat, vs, tris);
    }
  }
  box(mat, c, s, rotY = 0) {
    const v = [];
    for (const dx of [-1, 1]) for (const dy of [-1, 1]) for (const dz of [-1, 1]) {
      const x = (dx * s[0]) / 2, z = (dz * s[2]) / 2;
      v.push([c[0] + x * Math.cos(rotY) + z * Math.sin(rotY), c[1] + (dy * s[1]) / 2, c[2] - x * Math.sin(rotY) + z * Math.cos(rotY)]);
    }
    // index = dx*4 + dy*2 + dz (0/1)
    this.flat(mat, v, [[0, 1, 3, 2], [4, 6, 7, 5], [0, 4, 5, 1], [2, 3, 7, 6], [0, 2, 6, 4], [1, 5, 7, 3]]);
  }
  // Cylinder along y, centered at c.
  cylinder(mat, c, radius, depth, seg = 32) {
    const v = [], side = [];
    for (let i = 0; i < seg; i++) {
      const a = (i / seg) * Math.PI * 2;
      for (const s of [-1, 1]) v.push([c[0] + Math.cos(a) * radius, c[1] + (s * depth) / 2, c[2] + Math.sin(a) * radius]);
    }
    for (let i = 0; i < seg; i++) {
      const j = (i + 1) % seg;
      side.push([i * 2, j * 2, j * 2 + 1], [i * 2, j * 2 + 1, i * 2 + 1]);
    }
    this.smooth(mat, v, side);
    for (const s of [0, 1]) {
      const cap = [[c[0], c[1] + ((s ? 1 : -1) * depth) / 2, c[2]]], tris = [];
      for (let i = 0; i < seg; i++) cap.push(v[i * 2 + s]);
      for (let i = 0; i < seg; i++) tris.push(s ? [0, 1 + ((i + 1) % seg), 1 + i] : [0, 1 + i, 1 + ((i + 1) % seg)]);
      this.flatTris(mat, cap, tris);
    }
  }
  flatTris(mat, verts, tris) {
    const n = (() => {
      const [A, B, C] = tris[0].map((i) => verts[i]);
      const e1 = [B[0] - A[0], B[1] - A[1], B[2] - A[2]], e2 = [C[0] - A[0], C[1] - A[1], C[2] - A[2]];
      return [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]];
    })();
    const l = Math.hypot(...n) || 1, p = this.part(mat), base = p.pos.length / 3;
    for (const v of verts) { p.pos.push(...v); p.nrm.push(n[0] / l, n[1] / l, n[2] / l); }
    for (const [a, b, c] of tris) p.idx.push(base + a, base + b, base + c);
  }
  // Tire: torus around the y axis, stretched to width tw.
  torus(mat, c, R, rr, tw, segA = 32, segB = 10) {
    const v = [], t = [];
    for (let i = 0; i < segA; i++) {
      const a = (i / segA) * Math.PI * 2;
      for (let j = 0; j < segB; j++) {
        const b = (j / segB) * Math.PI * 2, d = R + Math.cos(b) * rr;
        v.push([c[0] + Math.cos(a) * d, c[1] + Math.sin(b) * rr * (tw / 0.15), c[2] + Math.sin(a) * d]);
      }
    }
    for (let i = 0; i < segA; i++) for (let j = 0; j < segB; j++) {
      const i2 = (i + 1) % segA, j2 = (j + 1) % segB;
      t.push([i * segB + j, i2 * segB + j, i2 * segB + j2], [i * segB + j, i2 * segB + j2, i * segB + j2]);
    }
    this.smooth(mat, v, t);
  }
}

function buildCar(s) {
  const { L, W, H, belt, clear, r } = s;
  const top = soften(s.top);
  const B = new Builder();
  const xof = (u) => L / 2 - u * L;
  const axles = [s.fo / L, (s.fo + s.wb) / L].map(xof);
  const tw = r < 0.32 ? 0.2 : 0.24, ra = r + 0.065;
  const us = [...new Set([...Array.from({ length: 121 }, (_, i) => i / 120), ...s.top.map((p) => p[0])])].sort((a, b) => a - b);

  const rings = [], ringArch = [];
  for (const u of us) {
    const zt = interp(top, u), x = xof(u);
    const taper = Math.max(0, 1 - u / 0.08) ** 2 + Math.max(0, 1 - (1 - u) / 0.06) ** 2;
    const w = (W / 2) * (1 - 0.1 * taper);
    const zb = clear + 0.18 * Math.max(0, 1 - u / 0.07) ** 1.5 + 0.16 * Math.max(0, 1 - (1 - u) / 0.07) ** 1.5;
    const zbl = Math.min(belt, zt - 0.08);
    const t = clamp((zt - belt) / Math.max(0.01, H - belt), 0, 1);
    const wt = w * (0.93 - (0.93 - s.rw) * t);
    let half = [
      [0, zt], [wt * 0.6, zt - 0.006], [wt * 0.93, zt - 0.03], [wt, zt - 0.07 - 0.25 * (zt - zbl) * 0.4],
      [w * 0.985 + wt * 0.015, zbl + 0.02 * (1 - t)], [w, zbl - 0.03],
      [w * 0.995, zb + 0.45 * (zbl - zb)], [w * 0.95, zb + 0.06], [w * 0.6, zb], [0, zb],
    ];
    // Wheel arches: lift the lower side over each wheel and tuck it in, forming a dark wheel well.
    let arch = 0;
    for (const ax of axles) {
      const dx = Math.abs(x - ax);
      if (dx >= ra + 0.08) continue;
      const az = r + 0.02 + Math.sqrt(Math.max(0, ra * ra - Math.min(dx, ra) ** 2));
      const b = clamp((ra + 0.08 - dx) / 0.12, 0, 1);
      arch = Math.max(arch, b);
      const zCap = half[5][1] - 0.04;
      half[6] = [half[6][0], Math.min(zCap, Math.max(half[6][1], az))];
      half[7] = [half[7][0] * (1 - b) + (W / 2 - tw - 0.1) * b, Math.min(zCap - 0.005, half[7][1] * (1 - b) + az * b)];
      half[8] = [half[8][0] * (1 - b) + w * 0.45 * b, half[8][1]];
    }
    for (let i = 1; i < half.length; i++) half[i] = [half[i][0], Math.min(half[i][1], half[i - 1][1] - 0.004)];
    let ring = [...half, ...half.slice(1, -1).reverse().map(([y, z]) => [-y, z])];
    if (u === 0 || u === 1) {
      const cz = (zt + zb) / 2;
      ring = ring.map(([y, z]) => [y * 0.86, cz + (z - cz) * 0.9]);
    }
    ring = chaikin(chaikin(ring));
    rings.push(ring.map(([y, z]) => [x, y, z]));
    ringArch.push(arch);
  }

  // Body: one vertex grid, faces sorted into materials by where they sit.
  const n = rings[0].length, grid = rings.flat();
  const g0 = s.gh[0], g1 = s.gh[1];
  const pills = (s.pillars ?? [0.5]).map((f) => g0 + (g1 - g0) * f);
  const faces = {};
  for (let si = 0; si < rings.length - 1; si++) {
    const um = (us[si] + us[si + 1]) / 2, zt = interp(top, um), archy = (ringArch[si] + ringArch[si + 1]) / 2;
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n, o = Math.floor(i / 4), hs = o <= 8 ? o : 17 - o;
      let m = 'Paint';
      if (hs <= 1) {
        if ((s.ws[0] < um && um < s.ws[1]) || (s.rg[0] < um && um < s.rg[1])) m = 'Glass';
        if (s.bed && s.bed[0] < um && um < s.bed[1] && hs === 0) m = 'Trim';
      } else if (hs === 3) {
        const pill = pills.some((p) => Math.abs(um - p) * L < 0.045);
        if (g0 + 0.015 < um && um < g1 - 0.015 && zt - belt > 0.12 && !pill) m = 'Glass';
      } else if (hs >= 7 || (hs === 6 && archy > 0.5)) m = 'Trim';
      const a = si * n + i, b = si * n + j, c = (si + 1) * n + j, d = (si + 1) * n + i;
      (faces[m] ??= []).push([a, b, c], [a, c, d]);
    }
  }
  for (const [m, tris] of Object.entries(faces)) {
    // Copy only the vertices this material uses, so material edges stay crisp.
    const map = new Map(), verts = [];
    const re = tris.map((t) => t.map((k) => {
      if (!map.has(k)) { map.set(k, verts.length); verts.push(grid[k]); }
      return map.get(k);
    }));
    B.smooth(m, verts, re);
  }
  // End caps.
  for (const [ring, front] of [[rings[0], true], [rings[rings.length - 1], false]]) {
    const cx = ring.reduce((a, p) => a + p[2], 0) / n;
    const verts = [[ring[0][0], 0, cx], ...ring], tris = [];
    for (let i = 0; i < n; i++) tris.push(front ? [0, 1 + ((i + 1) % n), 1 + i] : [0, 1 + i, 1 + ((i + 1) % n)]);
    B.flatTris('Paint', verts, tris);
  }

  // Finds the body's front or rear surface at (y, z).
  const inside = (ring, y, z) => {
    let c = false;
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const [, yi, zi] = ring[i], [, yj, zj] = ring[j];
      if (zi > z !== zj > z && y < ((yj - yi) * (z - zi)) / (zj - zi) + yi) c = !c;
    }
    return c;
  };
  const surfaceX = (y, z, front) => {
    const order = front ? rings : [...rings].reverse();
    const hit = order.find((ring) => inside(ring, y, z));
    return hit ? hit[0][0] : null;
  };
  const stick = (y, z, front, size, mat) => {
    const x = surfaceX(y, z, front);
    if (x === null) return;
    B.box(mat, [x + (front ? 1 : -1) * size[0] * 0.15, y, z], size);
  };
  const zf = interp(top, 0.04), zr = interp(top, 0.965);
  const hl = s.hl ?? [0.33, 0.1, 0.22, 0.07], tl = s.tl ?? [0.37, 0.13, 0.22, 0.08], gr = s.grille ?? [0.27, 0.42, 0.14];
  for (const side of [1, -1]) {
    stick(side * W * hl[0], zf - hl[1], true, [0.08, hl[2], hl[3]], 'Light');
    stick(side * W * tl[0], zr - tl[1], false, [0.08, tl[2], tl[3]], 'Tail');
  }
  stick(0, clear + gr[0], true, [0.08, W * gr[1], gr[2]], 'Trim');
  stick(0, clear + 0.27, false, [0.05, 0.34, 0.11], 'Rim');

  // Wheels.
  for (const ax of axles) for (const side of [1, -1]) {
    const y = side * (W / 2 - tw / 2 - 0.035);
    B.torus('Rubber', [ax, y, r], r - 0.075, 0.075, tw);
    B.cylinder('Rim', [ax, y + side * 0.01, r], r - 0.1, tw * 0.7);
    for (let k = 0; k < 5; k++) {
      const a = (k * 2 * Math.PI) / 5, len = r - 0.12;
      B.box('Trim', [ax + (Math.sin(a) * len) / 2, y + side * tw * 0.36, r + (Math.cos(a) * len) / 2], [0.045, 0.02, len], a);
    }
    B.cylinder('Rim', [ax, y + side * (tw * 0.35 - 0.005), r], r - 0.125, 0.02, 24);
  }
  // Mirrors.
  for (const side of [1, -1]) B.box('Paint', [xof(s.gh[0] + 0.03), side * (W / 2 + 0.07), belt + 0.09], [0.09, 0.13, 0.09]);
  return B;
}

async function writeGlb(B, file) {
  const { Document, NodeIO } = await import('@gltf-transform/core');
  const doc = new Document();
  const buf = doc.createBuffer();
  const mesh = doc.createMesh('body');
  for (const [name, p] of Object.entries(B.parts)) {
    const spec = MATS[name];
    const mat = doc.createMaterial(name).setBaseColorFactor([...lin(spec.color), 1])
      .setMetallicFactor(spec.metal).setRoughnessFactor(spec.rough);
    if (spec.emit) mat.setEmissiveFactor(lin(spec.emit).map((c) => c * 0.6));
    // Blender's x forward, y left, z up -> glTF x forward, y up, z right.
    const pos = new Float32Array(p.pos.length), nrm = new Float32Array(p.nrm.length);
    for (let i = 0; i < p.pos.length; i += 3) {
      pos[i] = p.pos[i]; pos[i + 1] = p.pos[i + 2]; pos[i + 2] = -p.pos[i + 1];
      nrm[i] = p.nrm[i]; nrm[i + 1] = p.nrm[i + 2]; nrm[i + 2] = -p.nrm[i + 1];
    }
    const idx = pos.length / 3 > 65535 ? new Uint32Array(p.idx) : new Uint16Array(p.idx);
    const prim = doc.createPrimitive()
      .setAttribute('POSITION', doc.createAccessor().setType('VEC3').setArray(pos).setBuffer(buf))
      .setAttribute('NORMAL', doc.createAccessor().setType('VEC3').setArray(nrm).setBuffer(buf))
      .setIndices(doc.createAccessor().setType('SCALAR').setArray(idx).setBuffer(buf))
      .setMaterial(mat);
    mesh.addPrimitive(prim);
  }
  doc.createScene().addChild(doc.createNode('car').setMesh(mesh));
  writeFileSync(file, await new NodeIO().writeBinary(doc));
}

try {
  mkdirSync(OUT_DIR, { recursive: true });
  for (const [key, spec] of Object.entries(SPECS)) {
    const out = join(OUT_DIR, `${key}.glb`);
    if (existsSync(out)) continue;
    const raw = join(tmpdir(), `garahe-${key}.glb`);
    await writeGlb(buildCar(spec), raw);
    // --palette false keeps the "Paint" material separate so it can be tinted.
    execSync(`npx gltf-transform optimize "${raw}" "${out}" --compress meshopt --palette false --texture-compress false --simplify false`, { stdio: 'ignore' });
  }
  console.log('[body models] ready');
} catch (e) {
  console.warn('[body models] could not build:', e.message);
}
