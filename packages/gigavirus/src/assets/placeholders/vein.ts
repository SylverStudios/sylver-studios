import { Raster, animated, bayer, clamp, fractal, makeRng, ramp, rgb, still } from "./core.ts";
import type { Color, Sheet } from "./core.ts";
import { bokeh, upsample } from "./bg.ts";
import { gloss, scatter, shift } from "./creatures.ts";
import {
  around,
  capsule,
  circle,
  contour,
  ellipse,
  evenly,
  fill,
  outline,
  shade,
  smoothUnion,
  subtract,
  union,
} from "./shade.ts";
import type { Mask, Sdf } from "./shade.ts";

const LIGHT = [-0.05, 0.35, 0.8] as const;
const LX = -0.56;
const LY = -0.64;
const LZ = 0.53;

const PLATELET = ramp("#523018", "#a2723a", "#d6aa66", "#efd196", "#fdeecc", "#fffcf2");
const CLOT = ramp("#2a060c", "#5a141a", "#7e2222", "#a23630", "#c45444");
const FIBRIN = ramp("#3c1c16", "#a8886a", "#dcc6a2", "#fff2d8");
const RED = ramp("#3e0410", "#7a0a1e", "#a8142a", "#d0243a", "#ee5260", "#ffb4a8", "#fff0e6");
const LYMPH = ramp("#3a1420", "#8e5e58", "#c09a8a", "#e2c8b2", "#f6e8d4", "#fffaf0");
const PLUM = ramp("#24040f", "#480a1e", "#6c1230", "#8e1e40", "#ac3252", "#d06478");
const NEUTRO = ramp("#40141e", "#8a4650", "#b87272", "#dc9e90", "#f4c8b4", "#fff0e2");
const LOBE = ramp("#2a0410", "#560a20", "#801430", "#a82640", "#c84a5a");
const GRANULE = ramp("#7a3c0c", "#d08a24", "#f6c050", "#fff0b0");
const NET = ramp("#9aa81a", "#e6f03a", "#5a6010", "#7a7a3a");
const BCELL = ramp("#40220e", "#9a6430", "#cc9850", "#e8c47e", "#f8e4b4", "#fffbea");
const BNUC = ramp("#2e0a10", "#5a1820", "#843030", "#a84a40", "#c86a54");
const RECEPTOR = ramp("#4a2a10", "#c8862e", "#f4c470", "#fff0cc");
const MONO = ramp("#2c1a20", "#6c5250", "#9c847a", "#c6b2a0", "#e6d8c4", "#fff8ea");
const KIDNEY = ramp("#2a0a1c", "#4c1630", "#6c2644", "#8c3a58", "#a8546e");
const BONE = ramp("#4a3018", "#a88c64", "#dcc8a0", "#f6ecd4", "#ffffff");
const AMBER = ramp("#6a2c08", "#c06414", "#f09a2c", "#ffc860", "#ffeab0");
const MAC = ramp("#2e0410", "#5c0a1c", "#8a1428", "#b02434", "#d04a48", "#ec806c", "#ffc4aa");
const FOAM = ramp("#3a0614", "#5e0e20", "#7e1828", "#cc5c56", "#ec9a84", "#ffd8c8");
const MAC_NUC = ramp("#1c0410", "#3a0a1e", "#5a122c", "#7a1e3c", "#9a2e4c");
const GUTTED = ramp("#1e1a0a", "#3c3614", "#5a5220", "#78702e", "#968c40");
const LYSO = ramp("#4a1a06", "#a44c0c", "#e08420", "#fbb848", "#ffe29a", "#fffbea");
const DEBRIS = ramp("#160608", "#2e1012", "#4a2018", "#683424", "#86502e");
const MAC_EDGE = rgb("#1e020a");
const MAW = ramp("#12010a", "#24030f", "#3a0616", "#560c20", "#7a1628");
const PLASMA = ramp("#1a0508", "#1f060a", "#25070c", "#2b080e", "#320a10", "#3a0b12");
const PLASMA_SPECK = rgb("#110305");
const TILE = 256;

function platelet(): Sheet {
  const r = new Raster(16, 16);
  const body = smoothUnion(
    2,
    ellipse(7.6, 8.5, 5.2, 3.7, -0.42),
    ellipse(9.8, 7.2, 3.4, 2.9, 0.3),
    circle(5, 9.8, 2.4),
  );
  shade(r, body, {
    ramp: PLATELET,
    bounds: [1, 1, 15, 15],
    toneLo: 1,
    steps: LIGHT,
    rim: PLATELET[4],
    bounce: PLATELET[2],
  });
  r.set(7, 9, PLATELET[1]);
  r.set(8, 9, PLATELET[2]);
  r.set(10, 7, PLATELET[1]);
  r.set(5, 10, PLATELET[2]);
  outline(r, PLATELET[0]);
  return still(r, 5);
}

function arc(cx: number, cy: number, rad: number, a0: number, a1: number, w: number): Sdf {
  const mid = (a0 + a1) / 2;
  const half = (a1 - a0) / 2;
  const ex0 = cx + Math.cos(a0) * rad;
  const ey0 = cy + Math.sin(a0) * rad;
  const ex1 = cx + Math.cos(a1) * rad;
  const ey1 = cy + Math.sin(a1) * rad;
  return (x, y) => {
    const dx = x - cx;
    const dy = y - cy;
    let a = Math.atan2(dy, dx) - mid;
    a -= Math.round(a / (Math.PI * 2)) * Math.PI * 2;
    if (Math.abs(a) <= half) {
      return Math.abs(Math.hypot(dx, dy) - rad) - w;
    }
    return Math.min(Math.hypot(x - ex0, y - ey0), Math.hypot(x - ex1, y - ey1)) - w;
  };
}

function clot(): Sheet {
  const r = new Raster(24, 24);
  const knot = smoothUnion(
    2.5,
    circle(11.8, 12.2, 5.6),
    circle(15, 10.4, 4.2),
    circle(13.2, 15.8, 4),
    circle(8.6, 10.2, 3.8),
    circle(8.6, 15, 3.2),
  );
  shade(r, union(arc(12, 12.4, 8.2, -1.05, -0.15, 1.35), arc(11.6, 12.4, 8, 2.05, 2.95, 1.35)), {
    ramp: FIBRIN,
    bounds: [0, 0, 24, 24],
    toneLo: 1,
    steps: [0.05, 0.6],
  });
  const mask = shade(r, knot, {
    ramp: CLOT,
    bounds: around(12, 12, 10),
    toneLo: 1,
    steps: LIGHT,
    rim: CLOT[4],
    bounce: CLOT[2],
  });
  const strands = union(
    arc(11.6, 12.6, 5.3, -2.7, 0.5, 0.62),
    arc(13.6, 10.6, 5, 1.5, 3.7, 0.62),
    arc(9.5, 16, 4.5, -1.3, 0.6, 0.62),
  );
  fill(r, strands, FIBRIN[2], mask, around(12, 12, 10));
  for (let y = 23; y >= 0; y--) {
    for (let x = 23; x >= 0; x--) {
      if (
        r.get(x, y) === FIBRIN[2] &&
        mask.has(x + 1, y + 1) &&
        r.get(x + 1, y + 1) !== FIBRIN[2]
      ) {
        shift(r, x + 1, y + 1, CLOT, -1);
      }
      if (r.get(x, y) === FIBRIN[2] && r.get(x - 1, y - 1) !== FIBRIN[2] && (x + y) % 3 === 0) {
        r.set(x, y, FIBRIN[3]);
      }
    }
  }
  for (const [x, y] of [
    [17.2, 14.2],
    [7.4, 8.2],
  ] as const) {
    shade(r, circle(x, y, 2.2), {
      ramp: PLATELET,
      bounds: around(x, y, 3),
      toneLo: 2,
      steps: [0.2],
      spec: 0.9,
    });
  }
  outline(r, (c: Color) => (FIBRIN.includes(c) ? FIBRIN[0] : CLOT[0]));
  return still(r, 8);
}

function redcellFrame(f: number): Raster {
  const r = new Raster(32, 32);
  const sq = f === 0 ? 0 : 0.045;
  const ang = Math.PI / 4;
  const c = Math.cos(ang);
  const s = Math.sin(ang);
  const rx = 12 * (1 + sq);
  const ry = 12 / (1 + sq);
  const rho2 = (x: number, y: number): number => {
    const dx = x - 16;
    const dy = y - 16;
    const u = (dx * c + dy * s) / rx;
    const v = (-dx * s + dy * c) / ry;
    return u * u + v * v;
  };
  const height = (x: number, y: number): number => {
    const p = Math.min(1, rho2(x, y));
    return 7 * Math.sqrt(1 - p) * (0.207 + 2.003 * p - 1.123 * p * p);
  };
  shade(r, ellipse(16, 16, rx, ry, ang), {
    ramp: RED,
    bounds: around(16, 16, 13),
    rim: RED[5],
    tone: (_light, _depth, x, y) => {
      const px = x + 0.5;
      const py = y + 0.5;
      const gx = height(px + 0.5, py) - height(px - 0.5, py);
      const gy = height(px, py + 0.5) - height(px, py - 0.5);
      const light = (-gx * LX - gy * LY + LZ) / Math.hypot(gx, gy, 1);
      const p = rho2(px, py);
      const q = Math.sqrt(p);
      if (light > 0.93 && q > 0.6 && x + y < 30) {
        return 6;
      }
      const ao = q < 0.5 ? (0.5 - q) * 3.2 : 0;
      const crest = q > 0.58 && q < 0.86 ? 0.7 : 0;
      return clamp(1 + ((light - 0.15) / 0.8) * 3.6 + crest - ao, 1, 5);
    },
  });
  outline(r, RED[0]);
  return r;
}

function redcell(): Sheet {
  return animated([redcellFrame(0), redcellFrame(1)], 3, 12);
}

function folds(
  r: Raster,
  mask: Mask,
  tones: ReadonlyArray<Color>,
  xmin: number,
  insets: ReadonlyArray<readonly [number, number]>,
): void {
  const edges = new Float32Array(r.h).fill(-1);
  for (let y = 0; y < r.h; y++) {
    for (let x = r.w - 1; x > xmin && edges[y] < 0; x--) {
      if (mask.has(x, y)) {
        edges[y] = x;
      }
    }
  }
  for (let y = 2; y < r.h - 2; y++) {
    let sum = 0;
    let ok = true;
    for (let k = -2; k <= 2; k++) {
      ok &&= edges[y + k] >= 0;
      sum += edges[y + k];
    }
    if (!ok) {
      continue;
    }
    for (const [inset, delta] of insets) {
      const x = Math.round(sum / 5 - inset);
      if ((y + inset * 3) % 7 !== 0 && x > xmin && mask.has(x, y) && !mask.edge(x, y)) {
        shift(r, x, y, tones, delta);
      }
    }
  }
}

function lymphocyte(): Sheet {
  const r = new Raster(48, 48);
  const cx = 23.2;
  const cy = 24;
  const round = smoothUnion(5, circle(cx, cy, 16.5), ellipse(cx + 8.6, cy + 0.4, 10.4, 12.8));
  const cell: Sdf = (x, y) =>
    round(x, y) + clamp((x - cx - 12) / 4, 0, 1) * Math.sin(y * 0.95) * 0.9;
  const nubs = evenly(contour(cell, cx, cy, 180, 24), 6, 0.4).filter((p) => p.nx < 0.5);
  const body = smoothUnion(
    1,
    cell,
    ...nubs.map((p) => circle(p.x + p.nx * 0.5, p.y + p.ny * 0.5, 1.5)),
  );
  const mask = shade(r, body, {
    ramp: LYMPH,
    bounds: [2, 2, 46, 46],
    toneLo: 1,
    steps: LIGHT,
    rim: LYMPH[5],
    bounce: LYMPH[2],
  });
  folds(r, mask, LYMPH, 36, [[3, -1]]);
  const mottle = fractal("mob.vein.lymphocyte", [5, 3], 48);
  shade(r, ellipse(21.8, 24.4, 12.6, 12, 0.3), {
    ramp: PLUM,
    bounds: around(21.8, 24.4, 13),
    edge: PLUM[0],
    tone: (light, _depth, x, y) =>
      clamp(1.6 + ((light - 0.1) / 0.7) * 2.6 + (mottle(x, y) - 0.5) * 2.2, 1, 4),
  });
  gloss(r, 17.5, 18, 2.4, 0.9, PLUM[5]);
  r.set(15, 21, PLUM[4]);
  outline(r, LYMPH[0]);
  return still(r, 18);
}

function neutrophilBody(): Sdf {
  const core = smoothUnion(
    9,
    ellipse(28.5, 32, 23.8, 22.8),
    ellipse(46.5, 32, 11.5, 19, 0.05),
    capsule(36, 31, 55, 29.5, 10, 6.5),
    capsule(12, 34, 6.5, 36, 5, 3.4),
  );
  return (x, y) => {
    const a = Math.atan2(y - 32, x - 30);
    const front = clamp((x - 44) / 10, 0, 1);
    const wob = Math.sin(a * 7 + 1.1) * 0.9 + Math.sin(a * 13 + 0.3) * 0.5;
    return core(x, y) + wob * (1 - front) + front * Math.sin(y * 0.9) * 1.1;
  };
}

function neutrophil(): Sheet {
  const r = new Raster(64, 64);
  const body = neutrophilBody();
  const mask = shade(r, body, {
    ramp: NEUTRO,
    bounds: [2, 2, 62, 62],
    dome: 9,
    toneLo: 1,
    steps: LIGHT,
    rim: NEUTRO[5],
    bounce: NEUTRO[2],
  });
  for (let y = 8; y < 56; y++) {
    for (let x = 45; x < 63; x++) {
      if (mask.has(x, y) && !mask.edge(x, y) && body(x + 0.5, y + 0.5) > -6) {
        shift(r, x, y, NEUTRO, 1);
      }
    }
  }
  folds(r, mask, NEUTRO, 46, [
    [3.5, -2],
    [7, -1],
  ]);
  const lobes: Array<[number, number, number]> = [
    [20, 30.5, 4.8],
    [26, 23.5, 4.6],
    [34, 28, 4.8],
    [28.5, 38.5, 4.4],
  ];
  const parts: Array<Sdf> = lobes.map(([x, y, rad]) => circle(x, y, rad));
  for (let i = 0; i < lobes.length - 1; i++) {
    parts.push(capsule(lobes[i][0], lobes[i][1], lobes[i + 1][0], lobes[i + 1][1], 1.5));
  }
  const nucleus = shade(r, union(...parts), {
    ramp: LOBE,
    bounds: [12, 15, 42, 46],
    edge: LOBE[0],
    toneLo: 1,
    steps: [0.1, 0.6],
  });
  for (const [x, y, rad] of lobes) {
    r.set(Math.floor(x - rad * 0.45), Math.floor(y - rad * 0.45), LOBE[4]);
  }
  const rng = makeRng("mob.vein.neutrophil");
  for (const [x, y] of scatter(rng, 120, 32, 32, 27, 2.3)) {
    if (!mask.has(x, y) || mask.edge(x, y) || body(x + 0.5, y + 0.5) > -2.5) {
      continue;
    }
    if (nucleus.has(x, y) || nucleus.has(x + 1, y) || nucleus.has(x, y + 1)) {
      continue;
    }
    const k = (x * 7 + y * 11) % 6;
    r.set(x, y, k < 2 ? GRANULE[2] : GRANULE[1]);
    if (k === 0) {
      r.set(x + 1, y + 1, GRANULE[0]);
    }
  }
  outline(r, NEUTRO[0]);
  return still(r, 26);
}

function receptor(r: Raster, x: number, y: number, nx: number, ny: number, size: number): void {
  const sx = x + nx * size;
  const sy = y + ny * size;
  const arm = (t: number): [number, number] => [
    sx + (nx * Math.cos(t) - ny * Math.sin(t)) * size * 0.95,
    sy + (nx * Math.sin(t) + ny * Math.cos(t)) * size * 0.95,
  ];
  const [ax, ay] = arm(0.7);
  const [bx, by] = arm(-0.7);
  const y0 = union(
    capsule(x, y, sx, sy, 0.95),
    capsule(sx, sy, ax, ay, 0.85),
    capsule(sx, sy, bx, by, 0.85),
  );
  const box = around(x + nx * size, y + ny * size, size * 2);
  fill(r, (px, py) => y0(px - 0.8, py - 0.8), RECEPTOR[0], undefined, box);
  fill(r, y0, RECEPTOR[2], undefined, box);
  r.set(Math.floor(sx), Math.floor(sy), RECEPTOR[3]);
}

function bcell(): Sheet {
  const r = new Raster(96, 96);
  const body = smoothUnion(8, circle(46.9, 48, 37.6), ellipse(73.6, 48, 11, 16));
  const mask = shade(r, body, {
    ramp: BCELL,
    bounds: [4, 4, 92, 92],
    toneLo: 1,
    steps: LIGHT,
    rim: BCELL[5],
    bounce: BCELL[2],
  });
  const nx0 = 35;
  const ny0 = 50.5;
  for (let y = 30; y < 66; y++) {
    for (let x = 40; x < 66; x++) {
      const px = x + 0.5;
      const py = y + 0.5;
      if (
        mask.has(x, y) &&
        Math.hypot(px - 41, py - 48.5) < 18 &&
        Math.hypot(px - nx0, py - ny0) > 15
      ) {
        shift(r, x, y, BCELL, 1);
      }
    }
  }
  shade(r, circle(nx0, ny0, 15), {
    ramp: BNUC,
    bounds: around(nx0, ny0, 16),
    edge: BNUC[0],
    toneLo: 2,
    steps: [0.15, 0.65],
  });
  for (let k = 0; k < 10; k++) {
    const a = (k / 10) * Math.PI * 2 + 0.2;
    const x = nx0 + Math.cos(a) * 10.2;
    const y = ny0 + Math.sin(a) * 10.2;
    fill(r, ellipse(x, y, 2.4, 1.6, a), BNUC[1], undefined, around(x, y, 3));
  }
  fill(r, circle(nx0 + 0.5, ny0, 2.6), BNUC[1], undefined, around(nx0, ny0, 3));
  gloss(r, 28.5, 42.5, 3, 0.9, BNUC[4]);
  gloss(r, 34, 26, 8, 1.2, BCELL[5], -0.5);
  outline(r, BCELL[0]);
  const rim = contour(body, 48, 48, 360, 48);
  for (const p of evenly(rim, 13, 0.3)) {
    if (Math.abs(Math.atan2(p.y - 48, p.x - 48)) > 0.62) {
      receptor(r, p.x - p.nx * 0.5, p.y - p.ny * 0.5, p.nx, p.ny, 3.2);
    }
  }
  for (const p of evenly(rim, 8.4, 0.5)) {
    if (Math.abs(Math.atan2(p.y - 48, p.x - 48)) < 0.55) {
      receptor(r, p.x - p.nx * 0.5, p.y - p.ny * 0.5, p.nx, p.ny, 4.2);
    }
  }
  return still(r, 38);
}

function bubble(
  r: Raster,
  x: number,
  y: number,
  rad: number,
  tones: ReadonlyArray<Color>,
  within?: Mask,
): void {
  for (let py = Math.floor(y - rad); py < y + rad; py++) {
    for (let px = Math.floor(x - rad); px < x + rad; px++) {
      const dx = px + 0.5 - x;
      const dy = py + 0.5 - y;
      const d = Math.sqrt(dx * dx + dy * dy);
      if (d >= rad || (within && !within.has(px, py))) {
        continue;
      }
      r.set(px, py, d > rad - 1 ? tones[2] : (dx + dy) / rad < -0.6 ? tones[3] : tones[4]);
    }
  }
  r.set(Math.floor(x - rad * 0.4), Math.floor(y - rad * 0.4), tones[5]);
}

function monocyteBody(): Sdf {
  return (x, y) => {
    const dx = x - 64;
    const dy = y - 64;
    const k = ((Math.abs(dx) / 46) ** 2.6 + (Math.abs(dy) / 61) ** 2.6) ** (1 / 2.6);
    const a = Math.atan2(dy, dx);
    const front = Math.max(0, Math.cos(a)) ** 2;
    const ruffle = Math.sin(a * 11) * 0.8 + Math.sin(a * 19) * 0.45 * front;
    return (k - 1) * 46 + ruffle * (1 + front);
  };
}

function monocyte(): Sheet {
  const rng = makeRng("mob.vein.monocyte");
  const kidney = subtract(ellipse(55, 64, 21, 35), circle(77, 64, 13.5));
  const holes = scatter(rng, 130, 64, 64, 58, 6.8)
    .filter(([x, y]) => kidney(x + 0.5, y + 0.5) > 5)
    .map(([x, y], i): [number, number, number] => [
      x + 0.5,
      y + 0.5,
      i % 4 === 0 ? 4.4 : i % 3 === 0 ? 3.5 : 2.6,
    ]);
  const mottle = fractal("mob.vein.monocyte:chromatin", [7, 3], 128);
  const inner = new Raster(128, 128);
  const rest = monocyteBody();
  for (const [x, y, rad] of holes) {
    if (rest(x + 0.5, y + 0.5) < -rad - 4) {
      bubble(inner, x, y, rad, MONO);
    }
  }
  shade(inner, kidney, {
    ramp: KIDNEY,
    bounds: [30, 26, 80, 102],
    edge: KIDNEY[0],
    tone: (light, _depth, x, y) =>
      clamp(1.4 + ((light - 0.1) / 0.7) * 2.6 + (mottle(x, y) - 0.5) * 2, 1, 4),
  });
  gloss(inner, 46, 38, 4, 1, KIDNEY[4], -0.9);
  const base = new Raster(128, 128);
  const mask = shade(base, rest, {
    ramp: MONO,
    bounds: [2, 0, 126, 128],
    dome: 14,
    toneLo: 1,
    steps: LIGHT,
    rim: MONO[5],
    bounce: MONO[2],
  });
  base.blit(inner, 0, 0);
  folds(base, mask, MONO, 98, [
    [3, -1],
    [6, 1],
  ]);
  const frames = [0, 2].map((f) => {
    const r = membrane(base, f, 64, 64);
    outline(r, MONO[0]);
    return r;
  });
  return animated(frames, 2, 55);
}

const MAC_SIZE = 256;

function macrophageField(): Float32Array {
  const parts: Array<Sdf> = [ellipse(121, 128, 113, 111)];
  const pods: Array<[number, number, number, number]> = [
    [-2.25, 136, 38, 20],
    [2.35, 134, 38, 19],
    [3.12, 115, 34, 20],
    [-1.42, 124, 32, 17],
    [1.58, 124, 32, 16],
  ];
  for (const [a, reach, root, tip] of pods) {
    const ex = 121 + Math.cos(a) * (reach - tip);
    const ey = 128 + Math.sin(a) * (reach - tip);
    parts.push(capsule(121, 128, ex, ey, root, tip));
  }
  parts.push(capsule(176, 84, 234, 88, 36, 19), capsule(176, 172, 232, 168, 36, 19));
  const blob = smoothUnion(16, ...parts);
  const mouth = ellipse(258, 128, 42, 23);
  return upsample((x, y) => {
    const px = x + 0.5;
    const py = y + 0.5;
    let d = blob(px, py);
    const w = clamp((d + 12) / 6, 0, 1);
    if (w > 0) {
      d += Math.sin(Math.atan2(py - 128, px - 121) * 14) * 1.3 * w;
    }
    const m = mouth(px, py);
    const h = clamp(0.5 - (0.5 * (d + m)) / 8, 0, 1);
    return d + (-m - d) * h + 8 * h * (1 - h);
  }, 2);
}

function mouthOf(f: number): Sdf {
  const breath = [0, 1, 2, 1][f];
  const mouth = ellipse(258 - breath * 2, 128, 44 + breath * 2, 25 + breath * 2.5);
  return (x, y) => mouth(x, y) + Math.sin(Math.atan2(y - 128, x - 256) * 18 + f * 1.4) * 1.1;
}

function membrane(base: Raster, f: number, cx: number, cy: number): Raster {
  const r = base.clone();
  const { w, h, px } = base;
  const phase = (f * Math.PI) / 2;
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const i = y * w + x;
      const solid = px[i] !== 0;
      const near = px[i - 1] || px[i + 1] || px[i - w] || px[i + w];
      const open = !px[i - 1] || !px[i + 1] || !px[i - w] || !px[i + w];
      if (solid ? !open : !near) {
        continue;
      }
      const a = Math.atan2(y + 0.5 - cy, x + 0.5 - cx);
      const wave = Math.sin(a * 9 + phase) * 0.65 + Math.sin(a * 17 - phase * 2) * 0.35;
      if (solid && wave < -0.3) {
        r.px[i] = 0;
      } else if (!solid && wave > 0.3) {
        r.px[i] = near;
      }
    }
  }
  return r;
}

function phagosome(r: Raster, x: number, y: number, rad: number, seed: string, rod: boolean): void {
  const rng = makeRng(seed);
  const wall = ellipse(x, y, rad, rad * (0.8 + rng() * 0.15), rng() * Math.PI);
  shade(r, wall, {
    ramp: FOAM,
    bounds: around(x, y, rad + 1),
    edge: FOAM[0],
    tone: (light, depth) => clamp(1 + depth * 0.12 - (light - 0.5) * 1.6, 1, 2),
  });
  const ox = x + (rng() - 0.6) * rad * 0.4;
  const oy = y + (rng() - 0.4) * rad * 0.4;
  const bits: Sdf = rod
    ? capsule(ox - rad * 0.45, oy + rad * 0.2, ox + rad * 0.4, oy - rad * 0.25, rad * 0.3)
    : smoothUnion(
        2,
        circle(ox, oy, rad * 0.4),
        circle(ox + rad * 0.32, oy + rad * 0.22, rad * 0.26),
        circle(ox - rad * 0.2, oy + rad * 0.34, rad * 0.22),
      );
  shade(r, bits, {
    ramp: rod ? GUTTED : DEBRIS,
    bounds: around(x, y, rad),
    edge: DEBRIS[0],
    toneLo: 1,
    steps: [0.15, 0.65],
  });
}

function macrophageInner(): Raster {
  const r = new Raster(MAC_SIZE, MAC_SIZE);
  const rng = makeRng("boss.macrophage");
  const nucleus = subtract(
    smoothUnion(12, ellipse(86, 112, 30, 44, 0.25), ellipse(100, 160, 25, 19, -0.3)),
    circle(121, 128, 15),
  );
  const phago: Array<[number, number, number, boolean]> = [
    [164, 64, 14, true],
    [160, 192, 12, false],
    [52, 66, 10, false],
    [148, 128, 10, false],
    [118, 214, 9, false],
  ];
  const room = ellipse(120, 128, 102, 97);
  for (let gy = 24; gy < 236; gy += 10) {
    for (let gx = 16 + ((gy / 10) % 2) * 5; gx < 196; gx += 10) {
      const x = Math.round(gx + (rng() - 0.5) * 6);
      const y = Math.round(gy + (rng() - 0.5) * 6);
      const rad = [3, 4.2, 2.6, 5.4, 3.6][Math.floor(rng() * 5)];
      if (rng() < 0.3 || room(x, y) > 0 || nucleus(x, y) < rad + 2) {
        continue;
      }
      if (phago.some(([px, py, pr]) => Math.hypot(x - px, y - py) < pr + rad + 1)) {
        continue;
      }
      bubble(r, x + 0.5, y + 0.5, rad, FOAM);
    }
  }
  const mottle = fractal("boss.macrophage:chromatin", [9, 4], MAC_SIZE);
  shade(r, nucleus, {
    ramp: MAC_NUC,
    bounds: [50, 62, 130, 184],
    edge: MAC_NUC[0],
    tone: (light, _depth, x, y) =>
      clamp(1.3 + ((light - 0.1) / 0.7) * 2.6 + (mottle(x, y) - 0.5) * 2.2, 1, 4),
  });
  gloss(r, 72, 80, 6, 1.3, MAC_NUC[4], -0.8);
  phago.forEach(([x, y, rad, rod], i) =>
    phagosome(r, x, y, rad, `boss.macrophage:phago:${i}`, rod),
  );
  return r;
}

const LYSOSOMES: ReadonlyArray<readonly [number, number, number]> = [
  [150, 96, 5.6],
  [140, 166, 5],
  [182, 150, 4.4],
  [110, 66, 4.6],
  [60, 134, 4.8],
  [92, 206, 4.2],
  [178, 106, 4],
  [36, 106, 3.8],
  [140, 40, 4],
  [176, 214, 3.8],
];

function fieldShade(
  r: Raster,
  field: Float32Array,
  dome: number,
  rim: Color,
  tone: (light: number, depth: number, i: number) => Color,
): Uint8Array {
  const S = r.w;
  const n = S * S;
  const inside = new Uint8Array(n);
  const ring = new Uint8Array(n);
  const ht = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const depth = -field[i];
    if (depth > 0) {
      inside[i] = 1;
      const k = depth < dome ? depth : dome;
      ht[i] = Math.sqrt(k * (2 * dome - k));
    }
  }

  for (let y = 1; y < S - 1; y++) {
    for (let x = 1; x < S - 1; x++) {
      const i = y * S + x;
      if (inside[i] && (!inside[i - 1] || !inside[i + 1] || !inside[i - S] || !inside[i + S])) {
        ring[i] = 1;
      }
    }
  }
  for (let y = 1; y < S - 1; y++) {
    for (let x = 1; x < S - 1; x++) {
      const i = y * S + x;
      if (!inside[i]) {
        continue;
      }
      if (!ring[i] && (ring[i - 1] || ring[i + 1] || ring[i - S] || ring[i + S])) {
        const gx = field[i + 1] - field[i - 1];
        const gy = field[i + S] - field[i - S];
        if ((-gx - gy) / (Math.hypot(gx, gy) || 1) > 0.54) {
          r.px[i] = rim;
          continue;
        }
      }
      if (field[i] < -dome - 1.5) {
        r.px[i] = tone(LZ, -field[i], i);
        continue;
      }
      const dx = (ht[i + 1] - ht[i - 1]) / 2;
      const dy = (ht[i + S] - ht[i - S]) / 2;
      const light = (-dx * LX - dy * LY + LZ) / Math.sqrt(dx * dx + dy * dy + 1);
      r.px[i] = tone(light, -field[i], i);
    }
  }
  return inside;
}

function macrophage(): Sheet {
  const field = macrophageField();
  const inner = macrophageInner();
  const mottle = upsample(fractal("boss.macrophage:mottle", [16, 8], MAC_SIZE, true), 2);
  const base = new Raster(MAC_SIZE, MAC_SIZE);
  fieldShade(base, field, 24, MAC[6], (light, depth, i) => {
    if (depth < 3.5) {
      return light > 0.25 ? MAC[4] : MAC[2];
    }
    const t = 1.6 + ((light - 0.15) / 0.6) * 1.9 + (mottle[i] - 0.5) * 0.9;
    return MAC[clamp(Math.round(t), 1, 4)];
  });
  for (let i = 0; i < field.length; i++) {
    if (inner.px[i] !== 0 && field[i] < -6) {
      base.px[i] = inner.px[i];
    }
  }
  const frames = [0, 1, 2, 3].map((f) => {
    const r = membrane(base, f, 121, 128);
    const mouth = mouthOf(f);
    for (let y = 70; y < 190; y++) {
      for (let x = 180; x < MAC_SIZE; x++) {
        const i = y * MAC_SIZE + x;
        if (r.px[i] === 0) {
          continue;
        }
        const m = mouth(x + 0.5, y + 0.5);
        if (m < 0) {
          r.px[i] = 0;
          continue;
        }
        const t = m + clamp((y - 128) / 8, -1, 1) * 1.5;
        if (t < 1.4) {
          r.px[i] = MAW[4];
        } else if (t < 15) {
          r.px[i] = MAW[clamp(Math.floor((t - 1.4) / 2.8), 0, 4)];
        } else if (t < 17.5) {
          r.px[i] = y < 128 ? MAC[4] : MAC[5];
        }
      }
    }
    LYSOSOMES.forEach(([x, y, rad], k) => {
      const pulse = [0, 1, 2, 1][(f + k) % 4];
      const glow = rad + 1.5 + pulse * 0.5;
      for (let py = Math.floor(y - glow); py <= y + glow; py++) {
        for (let px = Math.floor(x - glow); px <= x + glow; px++) {
          if (Math.hypot(px + 0.5 - x, py + 0.5 - y) < glow && MAC.indexOf(r.get(px, py)) > 0) {
            shift(r, px, py, MAC, 1);
          }
        }
      }
      shade(r, circle(x, y, rad + pulse * 0.3), {
        ramp: LYSO,
        bounds: around(x, y, rad + 2),
        edge: LYSO[1],
        tone: (light, depth) => clamp(2 + pulse * 0.4 + depth * 0.55 - light * 0.5, 2, 5),
      });
    });
    outline(r, MAC_EDGE);
    return r;
  });
  return animated(frames, 4, 120);
}

function antibodySdf(): Sdf {
  return smoothUnion(
    1,
    capsule(2.7, 8, 7, 8, 2.1),
    capsule(7, 8, 13, 2.8, 2.25),
    capsule(7, 8, 13, 13.2, 2.25),
    circle(7, 8, 2.9),
  );
}

function antibody(): Sheet {
  const r = new Raster(16, 16);
  shade(r, antibodySdf(), {
    ramp: BONE,
    bounds: [0, 0, 16, 16],
    toneLo: 1,
    steps: LIGHT,
    rim: BONE[4],
  });
  fill(r, circle(7, 8, 1.7), AMBER[2], undefined, around(7, 8, 2));
  r.set(6, 7, AMBER[4]);
  r.set(7, 8, AMBER[1]);
  outline(r, (c: Color) => (c === BONE[4] || c === BONE[3] ? BONE[1] : BONE[0]));
  return still(r, 6);
}

function lysosome(): Sheet {
  const r = new Raster(32, 32);
  shade(r, circle(16, 16, 12), {
    ramp: LYSO,
    bounds: around(16, 16, 12),
    toneLo: 1,
    steps: [0.2],
    rim: LYSO[3],
  });
  shade(r, circle(16.4, 16.4, 9.4), {
    ramp: LYSO,
    bounds: around(16, 16, 10),
    edge: LYSO[1],
    tone: (light, depth) => clamp(2.2 + depth * 0.34 + (light - 0.5) * 0.9, 2, 5),
  });
  fill(r, circle(14.8, 14.8, 2.6), LYSO[5], undefined, around(15, 15, 3));
  gloss(r, 10.5, 10.5, 3.4, 1.1, LYSO[5]);
  r.set(21, 20, LYSO[4]);
  r.set(19, 22, LYSO[2]);
  outline(r, LYSO[0]);
  return still(r, 12);
}

function flow(seed: string, cx: number, cy: number): (x: number, y: number) => number {
  const nx = TILE / cx;
  const ny = TILE / cy;
  const rng = makeRng(seed);
  const v = Float32Array.from({ length: nx * ny }, () => rng());
  return (x, y) => {
    const gx = x / cx;
    const gy = y / cy;
    const x0 = Math.floor(gx);
    const y0 = Math.floor(gy);
    let fx = gx - x0;
    let fy = gy - y0;
    fx = fx * fx * (3 - 2 * fx);
    fy = fy * fy * (3 - 2 * fy);
    const xa = ((x0 % nx) + nx) % nx;
    const ya = ((y0 % ny) + ny) % ny;
    const xb = (xa + 1) % nx;
    const yb = (ya + 1) % ny;
    const a = v[ya * nx + xa];
    const b = v[ya * nx + xb];
    const c = v[yb * nx + xa];
    const d = v[yb * nx + xb];
    return a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy;
  };
}

function veinBase(): Sheet {
  const r = new Raster(TILE, TILE);
  const cloud = fractal("bg.vein.base:cloud", [128, 64, 32], TILE, true);
  const warp = fractal("bg.vein.base:warp", [64, 32], TILE, true);
  const broad = flow("bg.vein.base:broad", 128, 16);
  const fine = flow("bg.vein.base:fine", 64, 8);
  const field = upsample((x, y) => {
    const wy = y + (warp(x, y) - 0.5) * 36;
    const fiber = 1 - Math.abs(fine(x, wy + 5) - 0.5) * 2;
    return (cloud(x, y) - 0.5) * 2.6 + (broad(x, wy) - 0.5) * 1.6 + Math.max(0, fiber - 0.85) * 4.5;
  }, 2);
  for (let y = 0; y < TILE; y++) {
    for (let x = 0; x < TILE; x++) {
      const t = 2.3 + field[y * TILE + x] * 1.7 + (bayer(x, y) - 0.5) * 0.75;
      r.px[y * TILE + x] = PLASMA[clamp(Math.round(t), 0, PLASMA.length - 1)];
    }
  }
  const rng = makeRng("bg.vein.base:specks");
  for (let k = 0; k < 20; k++) {
    const x = Math.floor(rng() * TILE);
    const y = Math.floor(rng() * TILE);
    r.set(x, y, PLASMA_SPECK);
    if (rng() < 0.35) {
      r.set((x + 1) % TILE, y, PLASMA_SPECK);
      r.set(x, (y + 1) % TILE, PLASMA_SPECK);
      r.set((x + 1) % TILE, (y + 1) % TILE, PLASMA[0]);
    }
  }
  return { frames: [r], fps: 0, loop: false, bodyRadius: 0 };
}

function veinParticulate(): Sheet {
  return {
    frames: [
      bokeh(7, rgb("#f2c8a8"), 0.55, 0.25),
      bokeh(5, rgb("#f4b464"), 0.75, 0.2),
      bokeh(3.2, rgb("#fff0dc"), 1, 0),
      bokeh(6.2, rgb("#ec8c8c"), 0.2, 0.5),
    ],
    fps: 0,
    loop: false,
    bodyRadius: 0,
  };
}

/** A crumpled acid-yellow mesh of radius `rad` round (cx, cy), with dim loose strands out to `fringe`. */
function netMesh(r: Raster, cx: number, cy: number, rad: number, fringe: number, f: number): void {
  r.paint((x, y, cur) => {
    const dx = x + 0.5 - cx;
    const dy = y + 0.5 - cy;
    const d = Math.hypot(dx, dy);
    const a = Math.atan2(dy, dx);
    const crumple = rad * (0.88 + Math.sin(a * 5 + f) * 0.12);
    if (d <= crumple) {
      const mesh = (x + y + f) % 5 === 0 || (x - y + 60 + f) % 5 === 0;
      return mesh ? NET[1] : d < rad * 0.45 ? NET[0] : cur || undefined;
    }
    if (d <= crumple + 1.5) {
      return NET[2];
    }
    const strand = Math.abs(Math.sin(a * 7 + f * 0.7)) > 0.93;
    return d <= fringe && strand ? NET[3] : cur || undefined;
  });
}

/** STAND-IN for fx.macrophage.call.net: a crumpled acid-yellow mesh with a dim strand fringe to 1.6x its hit edge, +X its heading. */
function callNet(): Sheet {
  const frames: Array<Raster> = [];
  for (let f = 0; f < 2; f++) {
    const r = new Raster(48, 48);
    netMesh(r, 24, 24, 12, 19, f);
    frames.push(r);
  }
  return animated(frames, 8, 12);
}

/**
 * STAND-IN for fx.macrophage.call.load: the net loading at the wall cell's front, +X its
 * first heading, curling toward +Y (the side it will turn to; mirrored for the other turn):
 * a bud, a half-unfurled lean, and the taut curl held from the lock.
 */
function callLoad(): Sheet {
  const frames: Array<Raster> = [];
  for (let f = 0; f < 3; f++) {
    const r = new Raster(48, 48);
    const rad = [6, 9, 12][f];
    const bend = [0.25, 0.6, 1][f];
    for (let t = 0; t <= 1; t += 0.02) {
      const a = t * 1.6 * bend;
      const x = 24 + Math.sin(a) * 18 * (0.6 + 0.4 * bend);
      const y = 24 + (1 - Math.cos(a)) * 18 * (0.6 + 0.4 * bend);
      r.set(Math.round(x), Math.round(y), f === 2 ? NET[1] : NET[3]);
      if (f === 2) {
        r.set(Math.round(x), Math.round(y) + 1, NET[3]);
      }
    }
    netMesh(r, 24, 24, rad, rad + 4, f);
    frames.push(r);
  }
  return animated(frames, 0, 12, false);
}

export const VEIN = {
  "fx.macrophage.call.net": callNet,
  "fx.macrophage.call.load": callLoad,
  "mob.vein.platelet": platelet,
  "mob.vein.clot": clot,
  "mob.vein.redcell": redcell,
  "mob.vein.lymphocyte": lymphocyte,
  "mob.vein.neutrophil": neutrophil,
  "mob.vein.bcell": bcell,
  "mob.vein.monocyte": monocyte,
  "mob.vein.antibody": antibody,
  "boss.macrophage": macrophage,
  "boss.macrophage.lysosome": lysosome,
  "bg.vein.base": veinBase,
  "bg.vein.particulate": veinParticulate,
} satisfies Record<string, () => Sheet>;
