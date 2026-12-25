import { bokeh } from "./bg.ts";
import { Raster, animated, bayer, clamp, fractal, makeRng, ramp, rgb, still } from "./core.ts";
import type { Color, Rng, Sheet } from "./core.ts";
import { gloss, scatter } from "./creatures.ts";
import {
  around,
  capsule,
  circle,
  clip,
  curve,
  ellipse,
  offset,
  outline,
  outlineOutside,
  polygon,
  shade,
  smoothUnion,
  union,
} from "./shade.ts";
import type { Bounds, Sdf } from "./shade.ts";

const TRANSMIT = ramp("#231f6c", "#4b5ec0", "#5fb4ec", "#a2e6ff", "#e2faff", "#ffffff");
const VESICLE = ramp("#1a1342", "#281f5e", "#372d7c", "#6a62c2", "#a6a0ec", "#ecebff");
const LAV = ramp("#1e1748", "#3b3188", "#5f54b8", "#8e84de", "#bdb6f6", "#f0edff");
const PERI = ramp("#181e50", "#2d3c8c", "#4862bc", "#6f8ee0", "#a4bcf6", "#e2ecff");
const STEEL = ramp("#0f1844", "#1d3280", "#2a50b4", "#3f7ad8", "#78b4f4", "#d8f8ff");
const INDIGO = ramp("#110b32", "#22185e", "#36298a", "#4f42b0", "#7266d2", "#a49cee");
const VIOLET = ramp("#20163f", "#43307e", "#6a52b0", "#9880d8", "#c6b6f2", "#f2ecff");
const WARDEN = ramp("#0b0624", "#170f40", "#21165a", "#2d1f74", "#3d2d90", "#6a58c4");
const CYAN = ramp("#0c2452", "#104e8a", "#1786c2", "#30bfee", "#7ce6ff", "#e4fcff");
const PINK = ramp("#4a0c36", "#8e1a5e", "#d22f7e", "#ff5aa0", "#ffa4ca", "#ffeaf4");
const SPARK = ramp("#16204e", "#38c8ff", "#a8ecff", "#d8f8ff", "#f2fcff", "#ffffff");
const TISSUE = ramp("#0a0620", "#0c0725", "#0f092b", "#120b31", "#150d37", "#190f3d", "#1b1040");
const RIM_PALE = rgb("#b4a4f0");

const LIGHT = [-0.05, 0.35, 0.8] as const;
const FAR = 1e4;

type Pt = readonly [number, number];

interface Seg {
  ax: number;
  ay: number;
  bx: number;
  by: number;
  ra: number;
  rb: number;
}

interface Limb {
  segs: Array<Seg>;
  at: (t: number) => [number, number];
  heading: (t: number) => number;
}

function bez(a: Pt, b: Pt, c: Pt, t: number): [number, number] {
  const u = 1 - t;
  return [
    u * u * a[0] + 2 * u * t * b[0] + t * t * c[0],
    u * u * a[1] + 2 * u * t * b[1] + t * t * c[1],
  ];
}

function limb(a: Pt, b: Pt, c: Pt, r0: number, r1: number, n = 6): Limb {
  const segs: Array<Seg> = [];
  let prev = bez(a, b, c, 0);
  for (let i = 1; i <= n; i++) {
    const p = bez(a, b, c, i / n);
    segs.push({
      ax: prev[0],
      ay: prev[1],
      bx: p[0],
      by: p[1],
      ra: r0 + ((r1 - r0) * (i - 1)) / n,
      rb: r0 + ((r1 - r0) * i) / n,
    });
    prev = p;
  }
  return {
    segs,
    at: (t) => bez(a, b, c, t),
    heading: (t) => {
      const p = bez(a, b, c, Math.max(0, t - 0.03));
      const q = bez(a, b, c, Math.min(1, t + 0.03));
      return Math.atan2(q[1] - p[1], q[0] - p[0]);
    },
  };
}

function branch(L: Limb, fork: Fork, away: Pt): [Pt, Pt, Pt] {
  const [t, turn, len, side = 1] = fork;
  const s = L.at(t);
  const h = L.heading(t);
  const end = (sign: number): [number, number] => [
    s[0] + Math.cos(h + turn * sign) * len,
    s[1] + Math.sin(h + turn * sign) * len,
  ];
  const a = end(1);
  const b = end(-1);
  const far =
    (a[0] - away[0]) ** 2 + (a[1] - away[1]) ** 2 > (b[0] - away[0]) ** 2 + (b[1] - away[1]) ** 2;
  const pick = far === side > 0 ? 1 : -1;
  const tip = end(pick);
  const mid: Pt = [
    s[0] + Math.cos(h + turn * pick * 0.45) * len * 0.55,
    s[1] + Math.sin(h + turn * pick * 0.45) * len * 0.55,
  ];
  return [s, mid, tip];
}

let scratch = new Float32Array(0);

class Field {
  readonly w: number;
  readonly h: number;
  readonly d: Float32Array;

  constructor(w: number, h: number, from?: Field) {
    this.w = w;
    this.h = h;
    this.d = from ? from.d.slice() : new Float32Array(w * h).fill(FAR);
  }

  add(sdf: Sdf, b: Bounds, pad = 2): void {
    const [x0, y0, x1, y1] = clip(this.w, this.h, [b[0] - pad, b[1] - pad, b[2] + pad, b[3] + pad]);
    for (let y = y0; y < y1; y++) {
      for (let x = x0; x < x1; x++) {
        const i = y * this.w + x;
        const v = sdf(x + 0.5, y + 0.5);
        if (v < this.d[i]) {
          this.d[i] = v;
        }
      }
    }
  }

  limb(L: Limb, k: number, blend = 2): void {
    const { w, h, d } = this;
    if (scratch.length < w * h) {
      scratch = new Float32Array(w * h).fill(FAR);
    }
    const boxes = L.segs.map((s, n) => {
      const pad = Math.max(s.ra, s.rb) + (n < blend ? k + 2 : 3);
      return [
        Math.max(0, Math.floor(Math.min(s.ax, s.bx) - pad)),
        Math.max(0, Math.floor(Math.min(s.ay, s.by) - pad)),
        Math.min(w, Math.ceil(Math.max(s.ax, s.bx) + pad)),
        Math.min(h, Math.ceil(Math.max(s.ay, s.by) + pad)),
      ];
    });
    L.segs.forEach((s, n) => {
      const sdf = capsule(s.ax, s.ay, s.bx, s.by, s.ra, s.rb);
      const [x0, y0, x1, y1] = boxes[n];
      for (let y = y0; y < y1; y++) {
        for (let x = x0; x < x1; x++) {
          const i = y * w + x;
          const v = sdf(x + 0.5, y + 0.5);
          if (v < scratch[i]) {
            scratch[i] = v;
          }
        }
      }
    });
    for (const [x0, y0, x1, y1] of boxes) {
      for (let y = y0; y < y1; y++) {
        for (let x = x0; x < x1; x++) {
          const i = y * w + x;
          const v = scratch[i];
          if (v >= FAR) {
            continue;
          }
          scratch[i] = FAR;
          const a = d[i];
          const t = clamp(0.5 + (0.5 * (v - a)) / k, 0, 1);
          d[i] = v + (a - v) * t - k * t * (1 - t);
        }
      }
    }
  }

  sdf(): Sdf {
    const { w, h, d } = this;
    return (x, y) => {
      const ix = Math.floor(x);
      const iy = Math.floor(y);
      return ix >= 0 && iy >= 0 && ix < w && iy < h ? d[iy * w + ix] : FAR;
    };
  }
}

function recolor(
  r: Raster,
  x: number,
  y: number,
  rad: number,
  from: ReadonlyArray<Color>,
  to: ReadonlyArray<Color>,
  lift = 0,
): void {
  for (let py = Math.floor(y - rad); py <= y + rad; py++) {
    for (let px = Math.floor(x - rad); px <= x + rad; px++) {
      if ((px + 0.5 - x) ** 2 + (py + 0.5 - y) ** 2 > rad * rad) {
        continue;
      }
      const idx = from.indexOf(r.get(px, py));
      if (idx >= 1) {
        r.set(px, py, to[clamp(idx + lift, 1, to.length - 1)]);
      }
    }
  }
}

function bolt(rng: Rng, a: Pt, b: Pt, jag: number, depth: number): Array<[number, number]> {
  let pts: Array<[number, number]> = [
    [a[0], a[1]],
    [b[0], b[1]],
  ];
  let amp = jag;
  for (let d = 0; d < depth; d++) {
    const next: Array<[number, number]> = [];
    for (let i = 0; i < pts.length - 1; i++) {
      const p = pts[i];
      const q = pts[i + 1];
      const dx = q[0] - p[0];
      const dy = q[1] - p[1];
      const l = Math.hypot(dx, dy) || 1;
      const off = (rng() - 0.5) * 2 * amp;
      next.push(p, [(p[0] + q[0]) / 2 - (dy / l) * off, (p[1] + q[1]) / 2 + (dx / l) * off]);
    }
    next.push(pts.at(-1)!);
    pts = next;
    amp *= 0.55;
  }
  return pts;
}

function path(a: Pt, b: Pt, c: Pt, from: number, steps: number): Array<[number, number]> {
  const pts: Array<[number, number]> = [];
  for (let k = 0; k <= steps; k++) {
    pts.push(bez(a, b, c, from + ((1 - from) * k) / steps));
  }
  return pts;
}

function transmitter(): Sheet {
  const r = new Raster(16, 16);
  const beads: Array<[number, number, number]> = [
    [9.6, 10.6, 2.6],
    [9.8, 5.5, 2.8],
    [5.3, 8.2, 3],
  ];
  for (const [x, y, rad] of beads) {
    shade(r, circle(x, y, rad), {
      ramp: TRANSMIT,
      bounds: around(x, y, rad),
      edge: TRANSMIT[0],
      toneLo: 1,
      steps: [-0.1, 0.45],
      spec: 0.95,
    });
  }
  return still(r, 4.7);
}

function vesicle(): Sheet {
  const r = new Raster(24, 24);
  const c = 12;
  const rad = 8;
  shade(r, circle(c, c, rad), {
    ramp: VESICLE,
    bounds: around(c, c, rad),
    tone: (light, depth, x, y) => {
      if (depth < 2.6) {
        return light > 0.5 ? 4 : 3;
      }
      const back = (x + 0.5 - c + (y + 0.5 - c)) / (rad * Math.SQRT2);
      return back > 0.3 && depth < 3.8 ? 2 : 1;
    },
  });
  for (const [x, y, big] of [
    [9, 11, true],
    [13, 9, false],
    [13, 13, true],
    [10, 15, false],
  ] as const) {
    r.set(x, y, CYAN[4]);
    if (big) {
      r.set(x + 1, y, CYAN[3]);
      r.set(x, y + 1, CYAN[3]);
      r.set(x + 1, y + 1, CYAN[2]);
    }
  }
  gloss(r, 8.6, 7.6, 2.2, 0.7, VESICLE[5]);
  outline(r, VESICLE[0]);
  return still(r, 8);
}

function teardrop(cx: number, cy: number, rad: number, tipX: number): Sdf {
  const dist = tipX - cx;
  const cos = rad / dist;
  const sin = Math.sqrt(1 - cos * cos);
  const kite = polygon([
    [cx, cy],
    [cx + rad * cos, cy - rad * sin],
    [tipX, cy],
    [cx + rad * cos, cy + rad * sin],
  ]);
  return smoothUnion(1.5, circle(cx, cy, rad), kite);
}

function glia(): Sheet {
  const r = new Raster(32, 32);
  const body = teardrop(14.6, 16, 10.4, 30.6);
  shade(r, body, {
    ramp: LAV,
    bounds: [3, 4, 31, 28],
    toneLo: 1,
    steps: LIGHT,
    rim: LAV[4],
    bounce: LAV[2],
  });
  shade(r, circle(15.5, 16.5, 3.8), {
    ramp: CYAN,
    bounds: around(15.5, 16.5, 4),
    edge: CYAN[1],
    toneLo: 2,
    steps: [0.25, 0.7],
  });
  r.set(14, 15, CYAN[5]);
  gloss(r, 12.5, 9.6, 3.4, 0.8, LAV[5], -0.35);
  r.set(23, 19, LAV[2]);
  r.set(21, 21, LAV[2]);
  r.set(9, 20, LAV[2]);
  outline(r, (c: Color) => (CYAN.includes(c) ? CYAN[0] : LAV[0]));
  const tails: Array<[Pt, Pt, Pt]> = [
    [
      [7.5, 10],
      [3.5, 7.5],
      [1.5, 2.5],
    ],
    [
      [5.5, 16],
      [2.5, 17.5],
      [1.5, 15],
    ],
    [
      [7.5, 22],
      [4, 25],
      [2.5, 29.5],
    ],
  ];
  for (const [a, b, c] of tails) {
    curve(r, path(a, b, c, 0, 10), (i, n) =>
      i < n * 0.35 ? LAV[4] : i < n * 0.7 ? LAV[3] : LAV[2],
    );
  }
  return still(r, 11);
}

function astrocyte(): Sheet {
  const r = new Raster(48, 48);
  const c = 24;
  const n = 7;
  const field = new Field(48, 48);
  field.add(circle(c, c, 12.4), around(c, c, 13), 6);
  const feet: Array<[number, number]> = [];
  for (let k = 0; k < n; k++) {
    const a = -Math.PI / 2 + (k / n) * Math.PI * 2 + Math.sin(k * 2.3) * 0.12;
    const reach = 19 + Math.sin(k * 1.7) * 1;
    const bend = Math.sin(k * 3.1) * 0.2;
    const tip: Pt = [c + Math.cos(a) * reach, c + Math.sin(a) * reach];
    const mid: Pt = [c + Math.cos(a + bend) * reach * 0.6, c + Math.sin(a + bend) * reach * 0.6];
    field.limb(limb([c, c], mid, tip, 3.8, 1.5, 4), 3);
    field.add(ellipse(tip[0], tip[1], 1.7, 3.3, a), around(tip[0], tip[1], 4));
    feet.push([tip[0], tip[1]]);
  }
  shade(r, field.sdf(), {
    ramp: PERI,
    bounds: [0, 0, 48, 48],
    toneLo: 1,
    steps: LIGHT,
    rim: PERI[4],
    bounce: PERI[2],
  });
  for (const [x, y] of feet) {
    recolor(r, x, y, 3, PERI, PERI, 1);
  }
  shade(r, circle(c + 0.5, c + 0.5, 4.6), {
    ramp: PINK,
    bounds: around(c, c, 5),
    edge: PINK[1],
    toneLo: 2,
    steps: [0.2, 0.65],
  });
  r.set(c - 2, c - 2, PINK[5]);
  gloss(r, 20, 16.6, 3, 0.8, PERI[5]);
  outline(r, (col: Color) => (PINK.includes(col) ? PINK[0] : PERI[0]));
  return still(r, 15.5);
}

type Fork = readonly [number, number, number, number?];

interface Process {
  root: Pt;
  ctrl: Pt;
  tip: Pt;
  r0: number;
  r1: number;
  forks?: ReadonlyArray<Fork>;
}

function microglia(): Sheet {
  const W = 64;
  const r = new Raster(W, W);
  const field = new Field(W, W);
  const centre: Pt = [35.5, 32];
  field.add(
    smoothUnion(
      8,
      ellipse(35.5, 32, 17, 14.5),
      ellipse(43.5, 32, 11, 13),
      ellipse(26.5, 32, 12, 11),
    ),
    [8, 12, 58, 52],
    8,
  );
  const procs: Array<Process> = [
    {
      root: [38.5, 22],
      ctrl: [32.5, 9],
      tip: [18.5, 4],
      r0: 4.4,
      r1: 0.6,
      forks: [[0.5, 0.75, 9]],
    },
    {
      root: [26.5, 24],
      ctrl: [14.5, 15],
      tip: [1.5, 12],
      r0: 4.6,
      r1: 0.6,
      forks: [[0.5, 0.7, 7]],
    },
    { root: [22.5, 32], ctrl: [10.5, 33], tip: [1, 31], r0: 4, r1: 0.6 },
    {
      root: [26.5, 41],
      ctrl: [14.5, 50],
      tip: [2.5, 54],
      r0: 4.6,
      r1: 0.6,
      forks: [[0.5, 0.7, 7]],
    },
    {
      root: [38.5, 43],
      ctrl: [31.5, 55],
      tip: [18.5, 61],
      r0: 4.4,
      r1: 0.6,
      forks: [[0.5, 0.75, 9]],
    },
    { root: [48.5, 22], ctrl: [48.5, 14], tip: [42.5, 9], r0: 2.8, r1: 0.6 },
    { root: [48.5, 42], ctrl: [48.5, 50], tip: [42.5, 55], r0: 2.8, r1: 0.6 },
  ];
  for (const p of procs) {
    const L = limb(p.root, p.ctrl, p.tip, p.r0, p.r1, 6);
    field.limb(L, 4);
    for (const fork of p.forks ?? []) {
      const [a, b, c] = branch(L, fork, centre);
      field.limb(limb(a, b, c, 1.8, 0.5, 3), 1.5, 1);
    }
  }
  shade(r, field.sdf(), {
    ramp: STEEL,
    bounds: [0, 0, W, W],
    toneLo: 1,
    steps: LIGHT,
    rim: STEEL[5],
    bounce: STEEL[2],
  });
  shade(r, smoothUnion(2.5, ellipse(37.5, 31, 6.5, 4.4, -0.25), circle(33, 34, 3.4)), {
    ramp: STEEL,
    bounds: [25, 24, 46, 40],
    edge: STEEL[0],
    toneLo: 1,
    steps: [0.5],
  });
  r.set(39, 29, CYAN[5]);
  r.set(40, 29, CYAN[4]);
  r.set(39, 30, CYAN[4]);
  gloss(r, 32.5, 21, 5, 1, STEEL[5], -0.2);
  gloss(r, 48.5, 25.5, 1.8, 0.8, STEEL[5], -0.9);
  outline(r, STEEL[0]);
  return still(r, 22);
}

function interneuron(): Sheet {
  const W = 96;
  const c = 48;
  const r = new Raster(W, W);
  const field = new Field(W, W);
  field.add(circle(c, c, 34), around(c, c, 34), 8);
  const tips: Array<[number, number]> = [];
  const n = 5;
  for (let k = 0; k < n; k++) {
    const a = -Math.PI / 2 + 0.3 + (k / n) * Math.PI * 2 + Math.sin(k * 2.1) * 0.1;
    const reach = 40 + Math.sin(k * 1.3) * 1;
    const tip: Pt = [c + Math.cos(a) * reach, c + Math.sin(a) * reach];
    const mid: Pt = [c + Math.cos(a) * reach * 0.6, c + Math.sin(a) * reach * 0.6];
    field.limb(limb([c, c], mid, tip, 9.5, 4.8, 3), 6, 3);
    field.add(circle(tip[0], tip[1], 5.2), around(tip[0], tip[1], 6));
    tips.push([tip[0], tip[1]]);
  }
  shade(r, field.sdf(), {
    ramp: INDIGO,
    bounds: [0, 0, W, W],
    toneLo: 1,
    steps: LIGHT,
    rim: INDIGO[5],
    bounce: INDIGO[2],
  });
  const rng = makeRng("mob.cortex.interneuron");
  for (const [x, y] of tips) {
    const from: Pt = [c + (x - c) * 0.25, c + (y - c) * 0.25];
    const to: Pt = [c + (x - c) * 0.88, c + (y - c) * 0.88];
    curve(r, bolt(rng, from, to, 3, 3), (i, m) => (i < m * 0.3 ? CYAN[3] : CYAN[2]));
  }
  for (const [x, y] of tips) {
    shade(r, circle(x, y, 4.4), {
      ramp: CYAN,
      bounds: around(x, y, 5),
      edge: CYAN[1],
      toneLo: 3,
      steps: [0.2, 0.7],
      spec: 0.97,
    });
  }
  shade(r, circle(c, c, 12), {
    ramp: INDIGO,
    bounds: around(c, c, 13),
    edge: INDIGO[0],
    toneLo: 1,
    steps: [],
  });
  shade(r, circle(c, c, 10), {
    ramp: CYAN,
    bounds: around(c, c, 11),
    edge: CYAN[2],
    tone: (light, depth) => clamp(2.5 + depth * 0.35 + (light - 0.5) * 1.2, 2, 5),
  });
  gloss(r, 36, 25, 7, 1.3, INDIGO[5], -0.5);
  outline(r, (col: Color) => (CYAN.includes(col) ? CYAN[0] : INDIGO[0]));
  return still(r, 36.7);
}

function neuron(): Sheet {
  const W = 128;
  const field = new Field(W, W);
  field.add(
    offset(
      polygon([
        [64, 30.4],
        [94.8, 80.8],
        [33.2, 80.8],
      ]),
      16,
    ),
    [17, 14, 111, 97],
    10,
  );
  const tips: Array<[number, number, number]> = [];
  const dendrites: Array<[Pt, Pt, Pt, number, number, number, number]> = [
    [[64, 39], [64, 27], [64, 18], 9, 5.6, 0.5, 16],
    [[46, 71], [38, 81], [31, 88], 9.5, 5.6, 0.5, 30],
    [[82, 71], [90, 81], [97, 88], 9.5, 5.6, 0.5, 30],
    [[48, 53], [38, 49], [30, 47], 8, 5, 0.5, 26],
    [[80, 53], [90, 49], [98, 47], 8, 5, 0.5, 26],
  ];
  for (const [root, ctrl, split, r0, rs, spread, len] of dendrites) {
    const L = limb(root, ctrl, split, r0, rs, 4);
    field.limb(L, 8);
    const h = L.heading(1);
    for (const side of [-1, 1]) {
      const a = h + spread * side;
      const tip: [number, number] = [
        clamp(split[0] + Math.cos(a) * len, 4, 124),
        clamp(split[1] + Math.sin(a) * len, 4, 124),
      ];
      const mid: Pt = [
        split[0] + Math.cos(h + spread * side * 0.3) * len * 0.5,
        split[1] + Math.sin(h + spread * side * 0.3) * len * 0.5,
      ];
      field.limb(limb(split, mid, tip, rs * 0.8, 2.6, 5), 3, 1);
      tips.push([tip[0], tip[1], 2.6]);
    }
  }
  field.limb(limb([64, 83], [63, 103], [64, 122], 6, 3, 5), 8);
  tips.push([64, 122, 3]);
  const base = new Raster(W, W);
  const body = field.sdf();
  shade(base, body, {
    ramp: VIOLET,
    bounds: [0, 0, W, W],
    dome: 14,
    toneLo: 1,
    steps: LIGHT,
    rim: VIOLET[4],
    bounce: VIOLET[2],
  });
  const rng = makeRng("mob.cortex.neuron");
  for (const [x, y] of scatter(rng, 30, 64, 64, 32, 5)) {
    if (body(x + 0.5, y + 0.5) < -5 && (x - 64) ** 2 + (y - 65) ** 2 > 400) {
      base.set(x, y, VIOLET[2]);
      base.set(x + 1, y, VIOLET[(x + y) % 3 === 0 ? 4 : 2]);
    }
  }
  shade(base, ellipse(64, 65, 17.5, 15.5), {
    ramp: VIOLET,
    bounds: around(64, 65, 18),
    edge: VIOLET[2],
    toneLo: 3,
    steps: [0.25, 0.75],
  });
  gloss(base, 54, 40, 6.5, 1.2, VIOLET[5], -1.05);
  gloss(base, 58, 54, 4, 0.9, VIOLET[5], -0.6);
  outline(base, VIOLET[0]);
  const frames = [0, 1, 2, 3].map((f) => {
    const r = base.clone();
    const glow = [0, 1, 2, 1][f];
    shade(r, circle(66, 66, 5.5 + glow * 0.5), {
      ramp: CYAN,
      bounds: around(66, 66, 8),
      edge: CYAN[1],
      tone: (light, depth) => clamp(2 + glow * 0.5 + depth * 0.6 + (light - 0.5), 2, 5),
    });
    tips.forEach(([x, y, rad], k) => {
      const g = [0, 1, 2, 1][(f + k) % 4];
      recolor(r, x, y, rad + 2.5 + g * 0.6, VIOLET, CYAN, g > 0 ? 1 : 0);
    });
    return r;
  });
  return animated(frames, 4, 40.8);
}

function sparkFrame(f: number): Raster {
  const r = new Raster(16, 16);
  const c = 8;
  const n = 5;
  const parts: Array<Sdf> = [circle(c, c, 2.7)];
  const arms: Array<number> = [];
  for (let k = 0; k < n; k++) {
    const a =
      -Math.PI / 2 + (k / n) * Math.PI * 2 + f * (Math.PI / n) + Math.sin(k * 2.7 + f) * 0.1;
    arms.push(a);
    const reach = (k + f) % 2 === 0 ? 5.9 : 5.3;
    const kink = (k + f) % 2 === 0 ? 0.4 : -0.4;
    const mx = c + Math.cos(a + kink) * reach * 0.55;
    const my = c + Math.sin(a + kink) * reach * 0.55;
    parts.push(
      capsule(c, c, mx, my, 1.55, 1.2),
      capsule(mx, my, c + Math.cos(a) * reach, c + Math.sin(a) * reach, 1.2, 0.5),
    );
  }
  const body = union(...parts);
  for (let y = 0; y < 16; y++) {
    for (let x = 0; x < 16; x++) {
      if (body(x + 0.5, y + 0.5) >= 0) {
        continue;
      }
      const dx = x + 0.5 - c;
      const dy = y + 0.5 - c;
      const d = Math.hypot(dx, dy);
      const ang = Math.atan2(dy, dx);
      let best = 0;
      let bestD = Infinity;
      arms.forEach((a, k) => {
        const diff = Math.abs(Math.atan2(Math.sin(ang - a), Math.cos(ang - a)));
        if (diff < bestD) {
          bestD = diff;
          best = k;
        }
      });
      const warm = (best + f) % 2 === 0;
      r.set(x, y, d < 1.9 ? SPARK[5] : d < 3.3 ? SPARK[warm ? 4 : 3] : SPARK[warm ? 2 : 1]);
    }
  }
  outlineOutside(r, SPARK[0]);
  return r;
}

function spark(): Sheet {
  return animated([sparkFrame(0), sparkFrame(1)], 10, 5.5);
}

function wardenProcesses(): Array<Process> {
  return [
    { root: [201, 92], ctrl: [211, 60], tip: [197, 38], r0: 7, r1: 1.2 },
    {
      root: [181, 86],
      ctrl: [183, 44],
      tip: [157, 14],
      r0: 9,
      r1: 1.4,
      forks: [[0.6, 0.8, 20]],
    },
    {
      root: [155, 76],
      ctrl: [147, 34],
      tip: [113, 10],
      r0: 11,
      r1: 1.6,
      forks: [
        [0.5, 0.7, 26],
        [0.75, 0.6, 14, -1],
      ],
    },
    {
      root: [125, 72],
      ctrl: [105, 30],
      tip: [61, 16],
      r0: 12,
      r1: 1.6,
      forks: [
        [0.45, 0.65, 30],
        [0.72, 0.6, 15, -1],
      ],
    },
    {
      root: [97, 82],
      ctrl: [69, 48],
      tip: [23, 38],
      r0: 12,
      r1: 1.6,
      forks: [
        [0.5, 0.7, 24],
        [0.75, 0.6, 14, -1],
      ],
    },
    { root: [75, 100], ctrl: [45, 88], tip: [5, 80], r0: 10, r1: 1.4, forks: [[0.6, 0.7, 18]] },
    { root: [63, 124], ctrl: [33, 120], tip: [2, 120], r0: 9, r1: 1.4, forks: [[0.65, 0.6, 12]] },
    { root: [67, 146], ctrl: [37, 156], tip: [5, 166], r0: 9, r1: 1.4, forks: [[0.6, 0.7, 16]] },
    {
      root: [81, 166],
      ctrl: [49, 192],
      tip: [13, 206],
      r0: 11,
      r1: 1.6,
      forks: [
        [0.5, 0.7, 24],
        [0.75, 0.6, 14, -1],
      ],
    },
    {
      root: [107, 180],
      ctrl: [85, 222],
      tip: [41, 238],
      r0: 12,
      r1: 1.6,
      forks: [
        [0.45, 0.65, 28],
        [0.72, 0.6, 15, -1],
      ],
    },
    {
      root: [137, 184],
      ctrl: [125, 228],
      tip: [89, 249],
      r0: 11,
      r1: 1.6,
      forks: [
        [0.5, 0.7, 26],
        [0.75, 0.6, 14, -1],
      ],
    },
    {
      root: [167, 178],
      ctrl: [169, 218],
      tip: [139, 242],
      r0: 10,
      r1: 1.4,
      forks: [[0.6, 0.75, 20]],
    },
    { root: [195, 168], ctrl: [203, 200], tip: [187, 222], r0: 7, r1: 1.2 },
  ];
}

function warp(src: Raster, reach: Float32Array, amount: number, cx: number, cy: number): Raster {
  const W = src.w;
  const out = new Raster(W, W);
  for (let y = 0; y < W; y++) {
    for (let x = 0; x < W; x++) {
      const a = reach[(y >> 2) * 64 + (x >> 2)] * amount;
      const sx = Math.floor(x + (y + 0.5 - cy) * a);
      const sy = Math.floor(y - (x + 0.5 - cx) * a);
      if (sx >= 0 && sy >= 0 && sx < W && sy < W) {
        out.px[y * W + x] = src.px[sy * W + sx];
      }
    }
  }
  return out;
}

function wardenEye(glow: number): Raster {
  const r = new Raster(40, 40);
  const c = 20;
  shade(r, circle(c, c, 19), { ramp: WARDEN, bounds: around(c, c, 20), toneLo: 0, steps: [0.6] });
  shade(r, circle(c, c, 16), {
    ramp: CYAN,
    bounds: around(c, c, 17),
    edge: CYAN[1],
    tone: (light, depth) => clamp(2 + depth * 0.18 + glow * 0.35 + (light - 0.5) * 1.4, 2, 5),
  });
  shade(r, circle(c + 5, c + 1, 5.5 + glow * 0.4), {
    ramp: CYAN,
    bounds: around(c + 5, c + 1, 7),
    edge: CYAN[3],
    toneLo: 5,
    steps: [],
  });
  gloss(r, c - 7, c - 8, 3.4, 1.2, CYAN[5], -0.7);
  for (let y = 0; y < 26; y++) {
    for (let x = 0; x < 40; x++) {
      if (!r.solid(x, y)) {
        continue;
      }
      const lid = c - 6 + (x - c) * 0.42 - y;
      if (lid > 1) {
        r.set(x, y, lid > 3 ? WARDEN[3] : WARDEN[4]);
      } else if (lid > -0.6) {
        r.set(x, y, WARDEN[0]);
      }
    }
  }
  return r;
}

function warden(): Sheet {
  const W = 256;
  const cx = 135;
  const cy = 128;
  const procs = wardenProcesses();
  const field = new Field(W, W);
  field.add(
    smoothUnion(30, ellipse(cx, cy, 84, 62), ellipse(185, cy, 42, 50)),
    [51, 66, 227, 190],
    12,
  );
  const centre: Pt = [cx, cy];
  const tips: Array<[number, number, number]> = [];
  for (const p of procs) {
    const L = limb(p.root, p.ctrl, p.tip, p.r0, p.r1, 6);
    field.limb(L, 10, 1);
    tips.push([p.tip[0], p.tip[1], 12]);
    for (const fork of p.forks ?? []) {
      const [a, b, c] = branch(L, fork, centre);
      field.limb(limb(a, b, c, p.r0 * (fork[2] > 18 ? 0.4 : 0.3), 1.2, 4), 4, 1);
      tips.push([c[0], c[1], fork[2] > 18 ? 9 : 7]);
    }
  }
  const body = field.sdf();
  const front = new Raster(W, W);
  shade(front, body, {
    ramp: WARDEN,
    bounds: [0, 0, 233, W],
    dome: 48,
    toneLo: 1,
    steps: LIGHT,
    rim: RIM_PALE,
    bounce: WARDEN[2],
  });
  for (const [x, y, rad] of tips) {
    recolor(front, x, y, rad, WARDEN, PINK, 1);
  }
  const rng = makeRng("boss.warden");
  for (const [x, y] of scatter(rng, 9, 117, 128, 52, 20)) {
    const rad = 2.5 + rng() * 2.5;
    if ((x - 193) ** 2 + (y - 120) ** 2 < 900 || body(x + 0.5, y + 0.5) > -rad - 8) {
      continue;
    }
    shade(front, circle(x, y, rad), {
      ramp: WARDEN,
      bounds: around(x, y, rad + 1),
      edge: WARDEN[1],
      toneLo: 1,
      steps: [0.7],
    });
  }
  const reach = new Float32Array(64 * 64);
  for (let gy = 0; gy < 64; gy++) {
    for (let gx = 0; gx < 64; gx++) {
      const dx = gx * 4 + 2 - cx;
      const dy = gy * 4 + 2 - cy;
      const l = Math.sqrt(dx * dx + dy * dy) || 1;
      const v = dy / l;
      const t = clamp((Math.sqrt((dx * dx) / 7056 + (dy * dy) / 3844) - 1) * 0.75, 0, 1);
      reach[gy * 64 + gx] = t * t * (3 - 2 * t) * 0.045 * (3 * v - 4 * v * v * v + (0.6 * dx) / l);
    }
  }
  const eye: Pt = [193, 120];
  const veins = procs.map((p) => {
    const from: Pt = [eye[0] - 15, eye[1] + (p.root[1] - eye[1]) * 0.15];
    const to: Pt = [p.root[0] + (eye[0] - p.root[0]) * 0.1, p.root[1] + (cy - p.root[1]) * 0.2];
    return bolt(rng, from, to, 12, 4).filter((q) => body(q[0] + 0.5, q[1] + 0.5) < -4);
  });
  const edge = (col: Color): Color => (PINK.includes(col) ? PINK[0] : WARDEN[0]);
  const poses = [front, warp(front, reach, 1, cx, cy), warp(front, reach, -1, cx, cy)];
  for (const pose of poses) {
    outline(pose, edge);
  }
  const pulse = [0, 1, 2, 1];
  const eyes = [0, 1, 2].map(wardenEye);
  const frames = [0, 1, 0, 2].map((pose, f) => {
    const r = poses[pose].clone();
    veins.forEach((v, k) => {
      const g = pulse[(f + k) % 4];
      const lit = g === 2 ? CYAN[5] : g === 1 ? CYAN[4] : CYAN[3];
      const dim = g === 0 ? CYAN[1] : CYAN[2];
      curve(r, v, (i, m) => (i > m * 0.8 ? dim : lit));
    });
    r.blit(eyes[pulse[f]], eye[0] - 20, eye[1] - 20);
    return r;
  });
  return animated(frames, 6, 96);
}

const TILE = 256;

function tissue(): Sheet {
  const rng = makeRng("bg.cortex.base");
  const cloud = fractal("bg.cortex.base:cloud", [32, 16, 8], TILE, true);
  const G = TILE / 4;
  const coarse = new Float32Array(G * G);
  for (let gy = 0; gy < G; gy++) {
    for (let gx = 0; gx < G; gx++) {
      coarse[gy * G + gx] = 1.4 + (cloud(gx * 4, gy * 4) - 0.5) * 3.4;
    }
  }
  const bend = fractal("bg.cortex.base:bend", [64, 32], TILE, true);
  const lift = new Float32Array(TILE * TILE);
  const M = TILE - 1;
  const raise = (x: number, y: number, v: number): void => {
    const i = (Math.floor(y) & M) * TILE + (Math.floor(x) & M);
    if (v > lift[i]) {
      lift[i] = v;
    }
  };
  const strand = (
    x: number,
    y: number,
    heading: number,
    len: number,
    v: number,
    beads: boolean,
  ): void => {
    let dx = 0;
    let dy = 0;
    for (let k = 0; k < len; k++) {
      if (k % 3 === 0) {
        const h = heading + (bend(x & M, y & M) - 0.5) * 2.2;
        dx = Math.cos(h) * 0.8;
        dy = Math.sin(h) * 0.8;
      }
      x += dx;
      y += dy;
      raise(x, y, v);
      if (beads && k % 13 === 0) {
        raise(x + 1, y, v);
        raise(x, y + 1, v);
        raise(x + 1, y + 1, v);
      }
    }
  };
  for (let s = 0; s < 110; s++) {
    const axon = s < 14;
    strand(
      rng() * TILE,
      rng() * TILE,
      (rng() < 0.6 ? 0.4 : 2.1) + (rng() - 0.5) * 1.2 + (rng() < 0.5 ? Math.PI : 0),
      100 + rng() * 220,
      axon ? 2.3 : 1 + rng() * 0.5,
      axon,
    );
  }
  for (let s = 0; s < 5; s++) {
    const sx = rng() * TILE;
    const sy = rng() * TILE;
    const rad = 5 + rng() * 3.5;
    for (let k = 0; k < 4; k++) {
      const a = rng() * Math.PI * 2;
      strand(sx + Math.cos(a) * rad, sy + Math.sin(a) * rad, a, 30 + rng() * 50, 1.6, false);
    }
    for (let y = -rad - 1; y <= rad + 1; y++) {
      for (let x = -rad - 1; x <= rad + 1; x++) {
        const d = Math.sqrt(x * x + y * y) / rad;
        if (d <= 1) {
          raise(sx + x, sy + y, d > 0.8 ? 2.4 : d < 0.4 ? 0.9 : 1.7);
        }
      }
    }
  }
  const r = new Raster(TILE, TILE);
  const top = TISSUE.length - 1;
  for (let y = 0; y < TILE; y++) {
    const gy = y >> 2;
    const fy = (y & 3) / 4;
    const ya = gy * G;
    const yb = ((gy + 1) % G) * G;
    for (let x = 0; x < TILE; x++) {
      const gx = x >> 2;
      const fx = (x & 3) / 4;
      const xb = (gx + 1) % G;
      const a = coarse[ya + gx] + (coarse[ya + xb] - coarse[ya + gx]) * fx;
      const b = coarse[yb + gx] + (coarse[yb + xb] - coarse[yb + gx]) * fx;
      const i = y * TILE + x;
      const v = Math.round(a + (b - a) * fy + lift[i] + (bayer(x, y) - 0.5) * 0.5);
      r.px[i] = TISSUE[v < 0 ? 0 : v > top ? top : v];
    }
  }
  return { frames: [r], fps: 0, loop: false, bodyRadius: 0 };
}

function particulate(): Sheet {
  return {
    frames: [
      bokeh(7, rgb("#b4a8f4"), 0.55, 0.25),
      bokeh(5, rgb("#8fe4ff"), 0.75, 0.2),
      bokeh(3.2, rgb("#e2ddff"), 1, 0),
      bokeh(6.2, rgb("#a8c0f8"), 0.2, 0.5),
    ],
    fps: 0,
    loop: false,
    bodyRadius: 0,
  };
}

export const CORTEX = {
  "mob.cortex.transmitter": transmitter,
  "mob.cortex.vesicle": vesicle,
  "mob.cortex.glia": glia,
  "mob.cortex.astrocyte": astrocyte,
  "mob.cortex.microglia": microglia,
  "mob.cortex.interneuron": interneuron,
  "mob.cortex.neuron": neuron,
  "mob.cortex.spark": spark,
  "boss.warden": warden,
  "bg.cortex.base": tissue,
  "bg.cortex.particulate": particulate,
} satisfies Record<string, () => Sheet>;
