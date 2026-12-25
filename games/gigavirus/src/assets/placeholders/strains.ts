import { CLEAR, Raster, animated, clamp, ramp } from "./core.ts";
import type { Color, Sheet } from "./core.ts";
import {
  around,
  capsule,
  circle,
  curve,
  ellipse,
  len,
  line,
  outline,
  outlineOutside,
  polygon,
  shade,
  subtract,
  union,
} from "./shade.ts";
import type { Sdf } from "./shade.ts";

type Pt = readonly [number, number];

const TAU = Math.PI * 2;
const LX = -0.56;
const LY = -0.64;
const LZ = 0.53;
const PULSE = [0, 1, 2, 1] as const;

function facing(phi: number, tilt: number): number {
  const s = Math.sin(tilt);
  return Math.cos(phi) * s * LX + Math.sin(phi) * s * LY + Math.cos(tilt) * LZ;
}

function overlay(r: Raster, layer: Raster, ink: Color): void {
  outlineOutside(layer, ink);
  for (let i = 0; i < layer.px.length; i++) {
    const k = layer.px[i];
    if (k !== CLEAR && (r.px[i] === CLEAR || k !== ink)) {
      r.px[i] = k;
    }
  }
}

function unitArea(sdf: Sdf, extent: number, n = 220): number {
  const h = (2 * extent) / n;
  let count = 0;
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      if (sdf(-extent + (i + 0.5) * h, -extent + (j + 0.5) * h) < 0) {
        count++;
      }
    }
  }
  return count * h * h;
}

function strain<T extends { size: number; radius: number }>(
  list: ReadonlyArray<T>,
  draw: (t: T) => (f: number) => Raster,
): Array<() => Sheet> {
  return list.map((t) => () => {
    const frame = draw(t);
    return animated([0, 1, 2, 3].map(frame), 6, t.radius);
  });
}

function inTri(x: number, y: number, a: Pt, b: Pt, c: Pt): boolean {
  const d1 = (x - b[0]) * (a[1] - b[1]) - (a[0] - b[0]) * (y - b[1]);
  const d2 = (x - c[0]) * (b[1] - c[1]) - (b[0] - c[0]) * (y - c[1]);
  const d3 = (x - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (y - a[1]);
  return !((d1 < 0 || d2 < 0 || d3 < 0) && (d1 > 0 || d2 > 0 || d3 > 0));
}

const PHAGE = ramp("#0b1a55", "#132f80", "#1f4fc8", "#2f6bff", "#5f91ff", "#8fb8ff", "#d6e6ff");
const ICE = ramp("#132f80", "#7fb0ff", "#a9d2ff", "#d0eaff", "#eef8ff", "#ffffff");
const TAIL = ramp("#0b1a55", "#1f4fc8", "#4a82ff", "#8fb8ff", "#d6e6ff");

interface PhageTier {
  size: number;
  radius: number;
  table: number;
  split: boolean;
  studs: number;
  fiber: number;
  knee: number;
  foot: number;
  bend: number;
}

const HEX_K = Math.sqrt(TAU / (3 * Math.sqrt(3)));

function hexAt(cx: number, cy: number, r: number): Array<Pt> {
  return Array.from({ length: 6 }, (_, k) => {
    const a = -Math.PI / 2 + (k * Math.PI) / 3;
    return [cx + Math.cos(a) * r, cy + Math.sin(a) * r] as const;
  });
}

function bevelTone(l: number): number {
  return 1 + clamp((l + 0.35) / 1.3, 0, 1) * 4;
}

const PHAGE_TIERS: ReadonlyArray<PhageTier> = [
  {
    size: 32,
    radius: 12,
    table: 0.46,
    split: false,
    studs: 0,
    fiber: 0,
    knee: 13.4,
    foot: 2.6,
    bend: 1.95,
  },
  {
    size: 48,
    radius: 20,
    table: 0.44,
    split: false,
    studs: 0,
    fiber: 0,
    knee: 21.2,
    foot: 3.6,
    bend: 1.95,
  },
  {
    size: 96,
    radius: 32,
    table: 0.4,
    split: true,
    studs: 1,
    fiber: 2,
    knee: 40.5,
    foot: 9,
    bend: 1.85,
  },
  {
    size: 128,
    radius: 52,
    table: 0.38,
    split: true,
    studs: 3,
    fiber: 2.5,
    knee: 58,
    foot: 10,
    bend: 1.9,
  },
];

function phage(t: PhageTier): (f: number) => Raster {
  const c = t.size / 2;
  const R = t.radius * HEX_K;
  const ap = R * Math.cos(Math.PI / 6);
  const outer = hexAt(c, c, R);
  const inner = hexAt(c, c, R * t.table);
  const facets: Array<{ tri: readonly [Pt, Pt, Pt]; tone: number }> = [];
  for (let k = 0; k < 6; k++) {
    const phi = -Math.PI / 2 + (k * Math.PI) / 3 + Math.PI / 6;
    const o0 = outer[k];
    const o1 = outer[(k + 1) % 6];
    const i0 = inner[k];
    const i1 = inner[(k + 1) % 6];
    const m: Pt = [(o0[0] + o1[0]) / 2, (o0[1] + o1[1]) / 2];
    if (t.split) {
      facets.push(
        { tri: [i0, i1, m], tone: bevelTone(facing(phi, 0.8)) },
        { tri: [i0, o0, m], tone: bevelTone(facing(phi - 0.45, 0.95)) - 0.35 },
        { tri: [i1, m, o1], tone: bevelTone(facing(phi + 0.45, 0.95)) - 0.35 },
      );
    } else {
      const tone = bevelTone(facing(phi, 0.85));
      facets.push({ tri: [i0, o0, o1], tone }, { tri: [i0, o1, i1], tone });
    }
  }
  const facetAt = (x: number, y: number): number => {
    for (const f of facets) {
      if (inTri(x, y, f.tri[0], f.tri[1], f.tri[2])) {
        return f.tone;
      }
    }
    return 3;
  };
  const r = new Raster(t.size, t.size);
  const tails = new Raster(t.size, t.size);
  for (let k = 0; k < 6; k++) {
    const phi = -Math.PI / 2 + (k * Math.PI) / 3 + Math.PI / 6;
    const ax = c + Math.cos(phi) * (ap - 2);
    const ay = c + Math.sin(phi) * (ap - 2);
    const kx = c + Math.cos(phi) * t.knee;
    const ky = c + Math.sin(phi) * t.knee;
    const fx = kx + Math.cos(phi + t.bend) * t.foot;
    const fy = ky + Math.sin(phi + t.bend) * t.foot;
    if (t.fiber > 0) {
      const b = t.fiber + 4;
      const box = [
        Math.min(ax, kx, fx) - b,
        Math.min(ay, ky, fy) - b,
        Math.max(ax, kx, fx) + b,
        Math.max(ay, ky, fy) + b,
      ] as const;
      shade(
        r,
        union(
          capsule(ax, ay, kx, ky, t.fiber + 0.3, t.fiber),
          capsule(kx, ky, fx, fy, t.fiber, t.fiber - 0.3),
        ),
        {
          ramp: TAIL,
          bounds: box,
          dome: t.fiber + 0.3,
          steps: [0.1, 0.6],
        },
      );
      shade(r, circle(kx, ky, t.fiber + 0.9), {
        ramp: TAIL,
        bounds: around(kx, ky, t.fiber + 1),
        steps: [0.2, 0.7],
      });
      shade(r, circle(fx, fy, t.fiber + 0.5), {
        ramp: TAIL,
        bounds: around(fx, fy, t.fiber + 1),
        steps: [0.2, 0.7],
      });
    } else {
      const sx = c + Math.cos(phi) * (ap - 0.4);
      const sy = c + Math.sin(phi) * (ap - 0.4);
      line(tails, sx, sy, kx, ky, TAIL[3]);
      line(tails, kx, ky, fx, fy, TAIL[3]);
    }
  }
  shade(r, polygon(outer), {
    ramp: PHAGE,
    bounds: around(c, c, R),
    tone: (_l, _d, x, y) => facetAt(x + 0.5, y + 0.5),
    rim: PHAGE[6],
  });
  if (t.split) {
    for (let k = 0; k < 6; k++) {
      const a = -Math.PI / 2 + (k * Math.PI) / 3;
      const lit = Math.cos(a + (3 * Math.PI) / 4);
      if (Math.abs(lit) > 0.2) {
        line(
          r,
          inner[k][0],
          inner[k][1],
          outer[k][0] + (c - outer[k][0]) * 0.04,
          outer[k][1] + (c - outer[k][1]) * 0.04,
          lit > 0 ? PHAGE[6] : PHAGE[1],
        );
      }
    }
  }
  if (t.studs > 0) {
    for (const f of facets) {
      const [a, b, d] = f.tri;
      const gx = (a[0] + b[0] + d[0]) / 3;
      const gy = (a[1] + b[1] + d[1]) / 3;
      const spots: Array<Pt> =
        t.studs === 1
          ? [[gx, gy]]
          : [a, b, d].map((p) => [gx + (p[0] - gx) * 0.42, gy + (p[1] - gy) * 0.42] as const);
      for (const [sx, sy] of spots) {
        const x = Math.floor(sx);
        const y = Math.floor(sy);
        const tone = Math.round(f.tone);
        const hi = PHAGE[clamp(tone + 1, 1, 6)];
        const lo = PHAGE[clamp(tone - 1, 1, 6)];
        r.set(x, y, hi);
        r.set(x + 1, y + 1, lo);
        if (t.studs > 1) {
          r.set(x + 1, y, hi);
          r.set(x, y + 1, hi);
          r.set(x + 2, y + 1, lo);
          r.set(x + 1, y + 2, lo);
          r.set(x + 2, y + 2, lo);
        }
      }
    }
  }
  return (f) => {
    const out = r.clone();
    const pulse = PULSE[f];
    const coreR = R * t.table + (t.radius > 30 ? pulse * 0.5 : 0);
    const core = hexAt(c, c, coreR);
    shade(out, polygon(core), {
      ramp: ICE,
      bounds: around(c, c, coreR),
      edge: ICE[0],
      tone: (_l, _d, x, y) => {
        const a = Math.atan2(y + 0.5 - c, x + 0.5 - c);
        const k = Math.floor(((((a + Math.PI / 2) % TAU) + TAU) % TAU) / (Math.PI / 3));
        const phi = -Math.PI / 2 + k * (Math.PI / 3) + Math.PI / 6;
        return 1 + clamp((facing(phi, 0.45) - 0.12) / 0.72, 0, 1) * 3 + (pulse > 1 ? 1 : 0);
      },
    });
    if (t.radius > 30) {
      const nest = hexAt(c, c, coreR * 0.52);
      for (let k = 0; k < 6; k++) {
        const [ax, ay] = nest[k];
        const [bx, by] = nest[(k + 1) % 6];
        line(out, ax, ay, bx, by, ICE[1]);
      }
      const sa = (f * TAU) / 4 - Math.PI / 4;
      const sx = Math.floor(c + Math.cos(sa) * coreR * 0.28);
      const sy = Math.floor(c + Math.sin(sa) * coreR * 0.28);
      out.set(sx, sy, ICE[5]);
      out.set(sx + 1, sy, ICE[4]);
      out.set(sx - 1, sy, ICE[4]);
      out.set(sx, sy + 1, ICE[4]);
      out.set(sx, sy - 1, ICE[4]);
    }
    const gk = [0, 3, 2, 1][f];
    for (const k of [gk, gk + 3]) {
      const a = -Math.PI / 2 + (k * Math.PI) / 3;
      const gr = t.radius > 30 ? R * 0.78 : R * 0.66;
      const gx = Math.floor(c + Math.cos(a) * gr);
      const gy = Math.floor(c + Math.sin(a) * gr);
      out.set(gx, gy, PHAGE[6]);
      if (t.radius > 30) {
        out.set(gx - 1, gy, PHAGE[5]);
        out.set(gx + 1, gy, PHAGE[5]);
        out.set(gx, gy - 1, PHAGE[5]);
        out.set(gx, gy + 1, PHAGE[5]);
      }
    }
    outline(out, PHAGE[0]);
    if (t.fiber === 0) {
      overlay(out, tails.clone(), PHAGE[0]);
    }
    return out;
  };
}

const SPORE = ramp(
  "#2a1460",
  "#3f2286",
  "#5f3cc4",
  "#7d55ec",
  "#9b6bff",
  "#b897ff",
  "#d2c0ff",
  "#f1eaff",
);
const CREAM = ramp("#5a2f6a", "#d9a679", "#efc797", "#ffe1b8", "#fff1d9", "#fffaf0");

interface SporeTier {
  size: number;
  radius: number;
  plates: number;
  pr: number;
  pd: number;
  inner: number;
  ir: number;
  id: number;
  base: number;
  core: number;
  pores: boolean;
}

const SPORE_TIERS: ReadonlyArray<SporeTier> = [
  {
    size: 32,
    radius: 12,
    plates: 8,
    pr: 0.38,
    pd: 0.66,
    inner: 0,
    ir: 0,
    id: 0,
    base: 0.84,
    core: 0.34,
    pores: false,
  },
  {
    size: 48,
    radius: 20,
    plates: 9,
    pr: 0.36,
    pd: 0.7,
    inner: 0,
    ir: 0,
    id: 0,
    base: 0.84,
    core: 0.32,
    pores: false,
  },
  {
    size: 96,
    radius: 32,
    plates: 10,
    pr: 0.36,
    pd: 0.76,
    inner: 10,
    ir: 0.22,
    id: 0.46,
    base: 0.8,
    core: 0.26,
    pores: true,
  },
  {
    size: 128,
    radius: 52,
    plates: 12,
    pr: 0.32,
    pd: 0.79,
    inner: 12,
    ir: 0.2,
    id: 0.5,
    base: 0.82,
    core: 0.24,
    pores: true,
  },
];

function plateRing(
  cx: number,
  cy: number,
  n: number,
  pr: number,
  pd: number,
  phase: number,
): Array<Sdf> {
  const circles = Array.from({ length: n }, (_, k) => {
    const a = phase + (k * TAU) / n;
    return circle(cx + Math.cos(a) * pd, cy + Math.sin(a) * pd, pr);
  });
  return circles.map((s, k) => subtract(s, circles[(k + 1) % n]));
}

function spore(t: SporeTier): (f: number) => Raster {
  const unit = union(
    circle(0, 0, t.base),
    ...Array.from({ length: t.plates }, (_, k) =>
      circle(Math.cos((k * TAU) / t.plates) * t.pd, Math.sin((k * TAU) / t.plates) * t.pd, t.pr),
    ),
  );
  const s = t.radius * Math.sqrt(Math.PI / unitArea(unit, 1.3));
  const c = t.size / 2;
  const r = new Raster(t.size, t.size);
  const phase = -Math.PI / 2;
  const global = (x: number, y: number): number =>
    (((x - c) * -0.66 + (y - c) * -0.75) / (t.radius * 1.1)) * 1.1;
  shade(r, circle(c, c, t.base * s), {
    ramp: SPORE,
    bounds: around(c, c, t.base * s),
    steps: [0.2, 0.7],
    toneLo: 1,
  });
  const plates = plateRing(c, c, t.plates, t.pr * s, t.pd * s, phase);
  const shadePlate = (sdf: Sdf, cx: number, cy: number, pr: number, spec: number): void => {
    shade(r, sdf, {
      ramp: SPORE,
      bounds: around(cx, cy, pr),
      edge: SPORE[1],
      spec,
      tone: (l, _d, x, y) => 1.6 + clamp((l + 0.1) / 1, 0, 1) * 3.2 + global(x + 0.5, y + 0.5),
    });
  };
  plates.forEach((p, k) => {
    const a = phase + (k * TAU) / t.plates;
    shadePlate(p, c + Math.cos(a) * t.pd * s, c + Math.sin(a) * t.pd * s, t.pr * s + 1, 0.985);
  });
  if (t.inner > 0) {
    const iphase = phase + Math.PI / t.inner;
    plateRing(c, c, t.inner, t.ir * s, t.id * s, iphase).forEach((p, k) => {
      const a = iphase + (k * TAU) / t.inner;
      shadePlate(p, c + Math.cos(a) * t.id * s, c + Math.sin(a) * t.id * s, t.ir * s + 1, 0.985);
    });
  }
  if (t.pores) {
    for (let k = 0; k < t.plates; k++) {
      const a = phase + ((k + 0.62) * TAU) / t.plates;
      const pd = t.pd * s * 1.02;
      const x = Math.floor(c + Math.cos(a) * pd);
      const y = Math.floor(c + Math.sin(a) * pd);
      r.set(x, y, SPORE[1]);
      r.set(x + 1, y, SPORE[1]);
      r.set(x, y + 1, SPORE[1]);
      r.set(x + 1, y + 1, SPORE[2]);
    }
  }
  return (f) => {
    const out = r.clone();
    const pulse = PULSE[f];
    const shine = [0, 1, 2, 3].map((q) => (q + f) % 4 === 0);
    plates.forEach((p, k) => {
      if (!shine[k % 4] || t.radius < 16) {
        return;
      }
      const a = phase + (k * TAU) / t.plates;
      shadePlate(p, c + Math.cos(a) * t.pd * s, c + Math.sin(a) * t.pd * s, t.pr * s + 1, 0.93);
    });
    const coreR = t.core * s + (t.radius > 30 ? pulse * 0.5 : 0);
    shade(out, circle(c, c, coreR), {
      ramp: CREAM,
      bounds: around(c, c, coreR),
      edge: CREAM[0],
      toneLo: 1 + (pulse > 1 ? 1 : 0),
      steps: [0.15, 0.6],
      spec: 0.95,
    });
    if (t.radius > 30) {
      for (let k = 0; k < 5; k++) {
        const a = k * 1.26 + f * 0.3;
        const rr = coreR * (0.35 + 0.12 * (k % 3));
        out.set(Math.floor(c + Math.cos(a) * rr), Math.floor(c + Math.sin(a) * rr), CREAM[1]);
      }
    }
    outline(out, SPORE[0]);
    return out;
  };
}

const PEARL = ramp("#3a3550", "#5f5884", "#8d85b2", "#bbb3d6", "#dcd6ee", "#f4f0ff", "#ffffff");
const IRI = ramp("#8a1f6a", "#e83aa8", "#ff6fcf", "#ffb3ea");
const VOID = ramp("#07050e", "#120d22", "#1e1736", "#2e2450");

interface PrionTier {
  size: number;
  radius: number;
  lo: number;
  hi: number;
  void: number;
  ribs: number;
  band: number;
}

const PRION_TIERS: ReadonlyArray<PrionTier> = [
  { size: 32, radius: 12, lo: 0.74, hi: 1.22, void: 0.27, ribs: 0, band: 1.4 },
  { size: 48, radius: 20, lo: 0.8, hi: 1.15, void: 0.25, ribs: 0, band: 2 },
  { size: 96, radius: 32, lo: 0.76, hi: 1.22, void: 0.23, ribs: 1, band: 3 },
  { size: 128, radius: 52, lo: 0.78, hi: 1.2, void: 0.21, ribs: 2, band: 4 },
];

const LOBE_PEAK = 0.74;
const TWIST = 1.15;

function bladeU(theta: number): number {
  const u = ((theta * 3) / TAU) % 1;
  return u < 0 ? u + 1 : u;
}

function trilobe(lo: number, hi: number): Sdf {
  return (x, y) => {
    const r = len(x, y);
    const u = bladeU(Math.atan2(y, x) + TWIST * r * r);
    const h =
      u < LOBE_PEAK
        ? Math.sin((Math.PI / 2) * (u / LOBE_PEAK)) ** 2
        : Math.cos((Math.PI / 2) * ((u - LOBE_PEAK) / (1 - LOBE_PEAK))) ** 2;
    return r - (lo + (hi - lo) * h);
  };
}

function scaled(unit: Sdf, cx: number, cy: number, s: number): Sdf {
  const raw = (x: number, y: number): number => unit((x - cx) / s, (y - cy) / s);
  return (x, y) => {
    const v = raw(x, y);
    const g = len(raw(x + 0.5, y) - raw(x - 0.5, y), raw(x, y + 0.5) - raw(x, y - 0.5));
    return v / Math.max(g, 1e-4);
  };
}

function spiral(c: number, s: number, theta: number, r0: number, r1: number): Array<Pt> {
  return Array.from({ length: 49 }, (_, q) => {
    const rr = r0 + ((r1 - r0) * q) / 48;
    const a = theta - TWIST * rr * rr;
    return [c + Math.cos(a) * rr * s, c + Math.sin(a) * rr * s] as const;
  });
}

function prion(t: PrionTier): (f: number) => Raster {
  const unit = trilobe(t.lo, t.hi);
  const s = t.radius * Math.sqrt(Math.PI / unitArea(unit, 1.4));
  const c = t.size / 2;
  const r = new Raster(t.size, t.size);
  const depth = new Float32Array(t.size * t.size);
  shade(r, scaled(unit, c, c, s), {
    ramp: PEARL,
    bounds: around(c, c, t.hi * s),
    dome: t.radius * 0.45,
    rim: PEARL[6],
    bounce: IRI[1],
    tone: (l, d, x, y) => {
      depth[y * t.size + x] = d;
      const ux = (x + 0.5 - c) / s;
      const uy = (y + 0.5 - c) / s;
      const u = bladeU(Math.atan2(uy, ux) + TWIST * (ux * ux + uy * uy));
      const twist =
        u < LOBE_PEAK
          ? -1 + 1.45 * (u / LOBE_PEAK)
          : 0.45 - 1.1 * ((u - LOBE_PEAK) / (1 - LOBE_PEAK));
      return 2.5 + clamp((l + 0.1) / 0.95, 0, 1) * 2.6 + twist - (d < t.band ? 0.8 : 0);
    },
  });
  for (let k = 0; k < 3; k++) {
    const a = (k * TAU) / 3;
    if (t.radius > 16) {
      curve(r, spiral(c, s, a + 0.1, t.void + 0.08, t.lo - 0.1), PEARL[6]);
    }
    curve(r, spiral(c, s, a, t.void, t.lo - 0.02), PEARL[1]);
    for (let q = 0; q < t.ribs; q++) {
      const fa = a + (TAU / 3) * (0.36 + 0.2 * q);
      curve(r, spiral(c, s, fa, t.void + 0.16, t.lo - 0.12 + 0.08 * q), PEARL[3]);
      curve(r, spiral(c, s, fa + 0.07, t.void + 0.2, t.lo - 0.16 + 0.08 * q), PEARL[6]);
    }
  }
  const hx = c - t.radius * 0.46;
  const hy = c - t.radius * 0.4;
  shade(
    r,
    ellipse(
      hx,
      hy,
      Math.max(1.2, t.radius * 0.15),
      Math.max(0.6, t.radius * 0.065),
      -Math.PI / 3.2,
    ),
    { ramp: PEARL, bounds: around(hx, hy, t.radius * 0.2), steps: [], toneLo: 6 },
  );
  return (f) => {
    const out = r.clone();
    const pulse = PULSE[f];
    const sheen = (f * Math.PI) / 6;
    for (let y = 0; y < t.size; y++) {
      for (let x = 0; x < t.size; x++) {
        const d = depth[y * t.size + x];
        if (d <= 1.2 || d > t.band + 1.2) {
          continue;
        }
        if (Math.cos(3 * (Math.atan2(y + 0.5 - c, x + 0.5 - c) - sheen)) > 0.82) {
          out.set(x, y, d < t.band * 0.6 + 1.2 ? IRI[2] : IRI[3]);
        }
      }
    }
    const vr = t.void * s + (t.radius > 30 ? pulse * 0.45 : pulse > 1 ? 0.4 : 0);
    shade(out, circle(c, c, vr), {
      ramp: VOID,
      bounds: around(c, c, vr),
      edge: PEARL[0],
      tone: (l) => 1 + clamp((0.5 - l) / 0.6, 0, 1) * 2,
    });
    const ga = (f * TAU) / 4 + 0.6;
    const gr = Math.max(1, vr * 0.55);
    out.set(Math.floor(c + Math.cos(ga) * gr), Math.floor(c + Math.sin(ga) * gr), IRI[2]);
    if (t.radius > 30) {
      const pts = Array.from({ length: 51 }, (_, q) => {
        const u = q / 50;
        const a = u * Math.PI * 2.4 + (f * TAU) / 12;
        const rr = vr * (0.15 + 0.55 * u);
        return [c + Math.cos(a) * rr, c + Math.sin(a) * rr] as const;
      });
      curve(out, pts, IRI[0]);
    }
    outline(out, PEARL[0]);
    return out;
  };
}

const [phage1, phage2, phage3, phage4] = strain(PHAGE_TIERS, phage);
const [spore1, spore2, spore3, spore4] = strain(SPORE_TIERS, spore);
const [prion1, prion2, prion3, prion4] = strain(PRION_TIERS, prion);

export const STRAINS = {
  "player.phage.t1": phage1,
  "player.phage.t2": phage2,
  "player.phage.t3": phage3,
  "player.phage.t4": phage4,
  "player.spore.t1": spore1,
  "player.spore.t2": spore2,
  "player.spore.t3": spore3,
  "player.spore.t4": spore4,
  "player.prion.t1": prion1,
  "player.prion.t2": prion2,
  "player.prion.t3": prion3,
  "player.prion.t4": prion4,
} satisfies Record<string, () => Sheet>;
