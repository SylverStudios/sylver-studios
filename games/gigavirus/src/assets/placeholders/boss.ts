import { Raster, animated, clamp, fractal, makeRng, ramp, still } from "./core.ts";
import type { Color, Sheet } from "./core.ts";
import {
  around,
  capsule,
  circle,
  despeckle,
  ellipse,
  outline,
  shade,
  smoothUnion,
  union,
} from "./shade.ts";

const SIZE = 256;
const MID = SIZE / 2;
const LX = -0.56;
const LY = -0.64;
const LZ = 0.53;
const POCKETS: ReadonlyArray<readonly [number, number]> = [
  [0, 9],
  [1, 5.5],
  [3, 6.5],
  [5, 6],
  [8, 4.5],
  [10, 4],
  [13, 4.5],
  [15, 4],
  [17, 3.5],
];
const OUTLINE = ramp("#1a2309")[0];
const CHANNEL = ramp("#27320d", "#334112");
const FAMILIES = [
  ramp("#2f3e0e", "#4b6015", "#6c891e", "#90ad2a", "#b6d24a"),
  ramp("#365f12", "#548c1a", "#77b824", "#9ddd36", "#c8f76a"),
  ramp("#5c560e", "#8a8015", "#b5aa1f", "#dcd030", "#f2ea6a"),
];
const POCKET = ramp("#2c3a0d", "#7e9c1c", "#c3e33a", "#ecfc78", "#ffffd2", "#ffffff");
const NODULE = ramp("#2f3d0e", "#7b981c", "#b4d630", "#e0f458", "#f7ffa6", "#ffffe8");
const STALK = ramp("#1a2309", "#34440f", "#4f6418", "#6c8424");
const HUSK = ramp("#4a4630", "#8e8a5e", "#cfcaa0", "#eeead0", "#fffff2");
const HONEY = ramp("#6a3c0c", "#b06a14", "#e8a030", "#ffd070", "#fff0b8");
const SPROUT = ramp("#24401e", "#4e8a40", "#8ed070", "#c8f4a8", "#efffe0");

interface Lobe {
  x: number;
  y: number;
  r: number;
  lift: number;
  family: number;
  phase: number;
}

function lobes(): Array<Lobe> {
  const rng = makeRng("boss.colony.lobes");
  const out: Array<Lobe> = [{ x: MID + 3, y: MID - 2, r: 52, lift: 26, family: 1, phase: 0 }];
  const rings: Array<[number, number, number, number, number]> = [
    [7, 58, 36, 16, 0.3],
    [11, 90, 25, 4, 1.1],
  ];
  for (const [count, dist, rad, lift, offset] of rings) {
    for (let k = 0; k < count; k++) {
      const a = offset + (k / count) * Math.PI * 2 + (rng() - 0.5) * 0.35;
      const d = dist + (rng() - 0.5) * 8;
      out.push({
        x: MID + Math.cos(a) * d,
        y: MID + Math.sin(a) * d,
        r: rad * (0.85 + rng() * 0.3),
        lift: lift + rng() * 6,
        family: Math.floor(rng() * 3),
        phase: k,
      });
    }
  }
  return out;
}

function mottling(): Float32Array {
  const at = fractal("boss.colony.mottle", [23, 11], SIZE);
  const out = new Float32Array(SIZE * SIZE);
  for (let y = 0; y < SIZE; y++) {
    for (let x = 0; x < SIZE; x++) {
      out[y * SIZE + x] = at(x + y * 0.37, y - x * 0.37);
    }
  }
  return out;
}

function colonyBase(all: Array<Lobe>, mottle: Float32Array): Raster {
  const n = SIZE * SIZE;
  const h1 = new Float32Array(n);
  const h2 = new Float32Array(n);
  const own = new Int16Array(n).fill(-1);
  all.forEach((L, li) => {
    const r2 = L.r * L.r;
    const x0 = Math.max(0, Math.floor(L.x - L.r - 1));
    const x1 = Math.min(SIZE, Math.ceil(L.x + L.r + 1));
    const y0 = Math.max(0, Math.floor(L.y - L.r - 1));
    const y1 = Math.min(SIZE, Math.ceil(L.y + L.r + 1));
    for (let y = y0; y < y1; y++) {
      const dy = y + 0.5 - L.y;
      for (let x = x0; x < x1; x++) {
        const dx = x + 0.5 - L.x;
        const dd = dx * dx + dy * dy;
        if (dd >= r2) {
          continue;
        }
        const i = y * SIZE + x;
        const hh = Math.sqrt(r2 - dd) * 0.8 + L.lift;
        if (hh > h1[i]) {
          h2[i] = h1[i];
          h1[i] = hh;
          own[i] = li;
        } else if (hh > h2[i]) {
          h2[i] = hh;
        }
      }
    }
  });
  const out = new Raster(SIZE, SIZE);
  const crease = new Uint8Array(n);
  for (let y = 0; y < SIZE; y++) {
    for (let x = 0; x < SIZE; x++) {
      const i = y * SIZE + x;
      const li = own[i];
      if (li < 0) {
        continue;
      }
      const gap = h1[i] - h2[i];
      if (h2[i] > 0 && gap < 1.5) {
        crease[i] = 1;
        out.px[i] = CHANNEL[0];
        continue;
      }
      const L = all[li];
      const dx = (x + 0.5 - L.x) / L.r;
      const dy = (y + 0.5 - L.y) / L.r;
      const nz = Math.sqrt(Math.max(0, 1 - dx * dx - dy * dy)) * 1.25;
      const nl = Math.sqrt(dx * dx + dy * dy + nz * nz) || 1;
      const global = (x - MID + (y - MID)) / (SIZE * 1.6);
      const light = (dx * LX + dy * LY + nz * LZ) / nl - global + (mottle[i] - 0.5) * 0.3;
      const t = light < 0.12 ? 0 : light < 0.45 ? 1 : light < 0.8 ? 2 : light < 1.02 ? 3 : 4;
      out.px[i] = FAMILIES[L.family][t];
    }
  }
  for (let y = 1; y < SIZE - 1; y++) {
    for (let x = 1; x < SIZE - 1; x++) {
      const i = y * SIZE + x;
      if (!crease[i]) {
        continue;
      }
      const near =
        crease[i - SIZE - 1] +
        crease[i - SIZE] +
        crease[i - SIZE + 1] +
        crease[i - 1] +
        crease[i + 1] +
        crease[i + SIZE - 1] +
        crease[i + SIZE] +
        crease[i + SIZE + 1];
      if (near < 2) {
        out.px[i] = FAMILIES[all[own[i]].family][1];
        crease[i] = 0;
      }
    }
  }
  const body = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    body[i] = own[i] >= 0 && !crease[i] ? 1 : 0;
  }
  despeckle(out, body, 0, 0, SIZE, SIZE);
  return out;
}

function swell(src: Raster, step: number): Raster {
  const r = src.clone();
  if (step === 0) {
    return r;
  }
  const { w, h, px } = src;
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const i = y * w + x;
      const solid = px[i] !== 0;
      if (
        step < 0 &&
        solid &&
        (px[i - 1] === 0 || px[i + 1] === 0 || px[i - w] === 0 || px[i + w] === 0)
      ) {
        r.px[i] = 0;
      } else if (step > 0 && !solid) {
        const n = px[i - 1] || px[i + 1] || px[i - w] || px[i + w];
        if (n !== 0) {
          r.px[i] = n;
        }
      }
    }
  }
  return r;
}

function colony(): Sheet {
  const all = lobes();
  const base = colonyBase(all, mottling());
  const frames = [0, 1, 2, 3].map((f) => {
    const r = swell(base, [-1, 0, 1, 0][f]);
    POCKETS.forEach(([li, rad], k) => {
      const L = all[li];
      const x = L.x - L.r * 0.12;
      const y = L.y - L.r * 0.08;
      const glow = [0, 1, 2, 1][(f + k) % 4];
      shade(r, circle(x, y, rad + glow * 0.3), {
        ramp: POCKET,
        bounds: around(x, y, rad + 1),
        edge: POCKET[0],
        tone: (light, depth) => clamp(1 + glow * 0.5 + depth * 0.55 - light * 0.8, 1, 5),
      });
    });
    outline(r, OUTLINE);
    return r;
  });
  return animated(frames, 4, 120);
}

function nodule(): Sheet {
  const r = new Raster(32, 32);
  shade(r, capsule(1.5, 16, 7, 16, 3.2, 4.2), {
    ramp: STALK,
    bounds: [0, 10, 9, 22],
    toneLo: 1,
    steps: [0.2],
  });
  shade(r, circle(16, 16, 12), {
    ramp: NODULE,
    bounds: around(16, 16, 12),
    toneLo: 1,
    steps: [0.1, 0.55],
    rim: NODULE[4],
  });
  shade(r, circle(17, 16.5, 7.2), {
    ramp: NODULE,
    bounds: around(17, 16.5, 8),
    toneLo: 3,
    tone: (light, depth) => clamp(3 + depth * 0.45 + (light - 0.5) * 0.6, 3, 5),
  });
  r.set(12, 10, NODULE[5]);
  r.set(13, 10, NODULE[4]);
  r.set(12, 11, NODULE[4]);
  outline(r, (c: Color) => (STALK.includes(c) ? STALK[0] : NODULE[0]));
  return still(r, 12);
}

function seed(): Sheet {
  const r = new Raster(32, 32);
  const sprout = union(
    capsule(16, 13, 16.6, 6.5, 1.3, 1),
    ellipse(12.6, 6, 3.6, 1.9, -0.45),
    ellipse(20.2, 5.4, 3.8, 2, 0.4),
  );
  shade(r, sprout, {
    ramp: SPROUT,
    bounds: [7, 1, 26, 15],
    toneLo: 1,
    steps: [0.2, 0.6],
    rim: SPROUT[4],
  });
  shade(r, smoothUnion(1.2, circle(11.4, 19.5, 6.8), circle(20.6, 19.5, 6.8)), {
    ramp: HUSK,
    bounds: [3, 10, 29, 28],
    toneLo: 1,
    steps: [0.15, 0.55],
    rim: HUSK[4],
  });
  shade(r, circle(16, 19.8, 3.4), {
    ramp: HONEY,
    bounds: around(16, 19.8, 4.4),
    toneLo: 1,
    steps: [0.25, 0.65],
  });
  r.set(15, 18, HONEY[4]);
  outline(r, (c: Color) => (SPROUT.includes(c) ? SPROUT[0] : HUSK[0]));
  return still(r, 11);
}

export const BOSS = {
  "boss.colony": colony,
  "boss.colony.nodule": nodule,
  "boss.colony.seed": seed,
} satisfies Record<string, () => Sheet>;
