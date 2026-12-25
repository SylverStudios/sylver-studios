import { Raster, animated, clamp, makeRng, ramp, still } from "./core.ts";
import type { Color, Rng, Sheet } from "./core.ts";
import {
  around,
  capsule,
  circle,
  contour,
  ellipse,
  evenly,
  curve,
  fill,
  line,
  outline,
  shade,
  smoothUnion,
  subtract,
  union,
} from "./shade.ts";
import type { Sdf } from "./shade.ts";

const MOTE = ramp("#4f4a12", "#9c9424", "#d6d24a", "#f4f19a", "#fffde0", "#ffffff");
const COCCUS = ramp("#173f12", "#2c761b", "#48ab27", "#71d636", "#adf26a", "#e6ffc0");
const BACILLUS = ramp("#3f4210", "#7f8a17", "#b3c225", "#dbe23f", "#f3f78f", "#fffee0");
const VIBRIO = ramp("#0c2f45", "#145f80", "#1c8fb6", "#2fbcdc", "#7fe2f2", "#dcfaff");
const PARAMECIUM = ramp("#2a4a1d", "#58863a", "#86b65a", "#b2db82", "#d8f3b0", "#f6ffe8");
const AMOEBA = ramp("#1c4419", "#3a7a2c", "#5ea83f", "#88cd5c", "#b6ea8a", "#e4ffcc");
const FOOD = ramp("#58863a", "#6f7a2a", "#9a9a3c", "#c4c070", "#e8e6b0");
const NEEDLE = ramp("#4a1606", "#9c3a0c", "#d9661a", "#ffa035", "#ffd685", "#fff4d6");
const ROTIFER = ramp("#4a2608", "#8a4b0f", "#c47a17", "#eba62a", "#ffd062", "#fff0b4");

const LIGHT = [-0.05, 0.35, 0.8] as const;

export function shift(
  r: Raster,
  x: number,
  y: number,
  tones: ReadonlyArray<Color>,
  d: number,
): void {
  const idx = tones.indexOf(r.get(x, y));
  if (idx >= 1) {
    r.set(x, y, tones[clamp(idx + d, 1, tones.length - 1)]);
  }
}

function sparkle(r: Raster, x: number, y: number, core: Color, arm: Color): void {
  r.set(x, y, core);
  r.set(x - 1, y, arm);
  r.set(x + 1, y, arm);
  r.set(x, y - 1, arm);
  r.set(x, y + 1, arm);
}

export function gloss(
  r: Raster,
  x: number,
  y: number,
  rx: number,
  ry: number,
  c: Color,
  angle = -Math.PI / 4,
): void {
  fill(r, ellipse(x, y, rx, ry, angle), c, undefined, around(x, y, Math.max(rx, ry)));
}

function mote(): Sheet {
  const r = new Raster(16, 16);
  const specks: Array<[number, number, number]> = [
    [10.8, 10.6, 2],
    [10.5, 5.8, 2.4],
    [6.6, 8.6, 3.4],
  ];
  for (const [x, y, rad] of specks) {
    shade(r, circle(x, y, rad), {
      ramp: MOTE,
      bounds: around(x, y, rad),
      edge: MOTE[0],
      toneLo: 1,
      steps: [0, 0.5],
      spec: 0.95,
    });
  }
  sparkle(r, 13, 3, MOTE[5], MOTE[3]);
  return still(r, 5);
}

function coccus(): Sheet {
  const r = new Raster(24, 24);
  shade(r, circle(12, 12, 8), {
    ramp: COCCUS,
    bounds: around(12, 12, 8),
    toneLo: 1,
    steps: LIGHT,
    rim: COCCUS[4],
    bounce: COCCUS[2],
  });
  gloss(r, 9.2, 8.8, 1.9, 1, COCCUS[5]);
  for (const [x, y] of [
    [14, 13],
    [10, 15],
  ] as const) {
    r.set(x, y, COCCUS[1]);
    r.set(x + 1, y, COCCUS[2]);
    r.set(x, y - 1, COCCUS[4]);
  }
  r.set(15, 9, COCCUS[2]);
  outline(r, COCCUS[0]);
  return still(r, 8);
}

function bacillus(): Sheet {
  const r = new Raster(32, 32);
  const body = capsule(10, 16, 22, 16, 6);
  const mask = shade(r, body, {
    ramp: BACILLUS,
    bounds: [3, 9, 29, 23],
    toneLo: 1,
    steps: LIGHT,
    rim: BACILLUS[4],
    bounce: BACILLUS[2],
  });
  for (let y = 11; y <= 21; y++) {
    const x = 16 + (y > 18 ? 1 : 0);
    if (mask.has(x, y) && !mask.edge(x, y)) {
      shift(r, x, y, BACILLUS, -1);
    }
  }
  gloss(r, 9.5, 12.6, 3, 0.9, BACILLUS[5]);
  gloss(r, 21.5, 12.6, 2.2, 0.8, BACILLUS[5]);
  r.set(25, 17, BACILLUS[2]);
  r.set(24, 18, BACILLUS[2]);
  r.set(8, 19, BACILLUS[2]);
  outline(r, BACILLUS[0]);
  return still(r, 12);
}

function vibrioPoint(u: number): [number, number] {
  return [12 + 26 * u, 27 - 9 * Math.sin(Math.PI * (0.15 + 0.7 * u))];
}

function vibrioRadius(u: number): number {
  return 4.2 + 2.6 * Math.sqrt(u);
}

function vibrioBody(): Sdf {
  const parts: Array<Sdf> = [];
  const n = 10;
  for (let i = 0; i < n; i++) {
    const [ax, ay] = vibrioPoint(i / n);
    const [bx, by] = vibrioPoint((i + 1) / n);
    parts.push(capsule(ax, ay, bx, by, vibrioRadius(i / n), vibrioRadius((i + 1) / n)));
  }
  return union(...parts);
}

function vibrio(): Sheet {
  const r = new Raster(48, 48);
  const body = vibrioBody();
  shade(r, body, {
    ramp: VIBRIO,
    bounds: [5, 12, 46, 36],
    toneLo: 1,
    steps: LIGHT,
    rim: VIBRIO[4],
    bounce: VIBRIO[2],
  });
  gloss(r, 27, 17.4, 3.6, 0.9, VIBRIO[5], -0.35);
  outline(r, VIBRIO[0]);
  const whip: Array<[number, number]> = [];
  for (let k = 0; k <= 90; k++) {
    const u = k / 90;
    const bx = 8.8 - 7 * u;
    const by = 24.2 + 9 * u;
    const wave = Math.sin(u * Math.PI * 3) * 2.2 * Math.min(1, u * 3);
    whip.push([bx + wave * 0.8, by - wave * 0.6]);
  }
  curve(r, whip, (i, n) => (i < n * 0.4 ? VIBRIO[3] : i < n * 0.75 ? VIBRIO[2] : VIBRIO[1]), true);
  return still(r, 18);
}

function vacuole(
  r: Raster,
  x: number,
  y: number,
  phase: number,
  tones: ReadonlyArray<Color>,
): void {
  for (let k = 0; k < 6; k++) {
    const a = phase + (k / 6) * Math.PI * 2;
    line(
      r,
      x + Math.cos(a) * 2.2,
      y + Math.sin(a) * 2.2,
      x + Math.cos(a) * 4,
      y + Math.sin(a) * 4,
      tones[2],
    );
  }
  shade(r, circle(x + 0.5, y + 0.5, 2), {
    ramp: tones,
    bounds: around(x, y, 3),
    edge: tones[2],
    toneLo: 4,
    steps: [0.6],
  });
}

function paramecium(): Sheet {
  const W = 64;
  const body = subtract(
    smoothUnion(6, ellipse(36, 32, 22, 10.5), ellipse(23, 32.5, 16, 12.2)),
    circle(41, 46.5, 6.5),
  );
  const under = new Raster(W, W);
  const mask = shade(under, body, {
    ramp: PARAMECIUM,
    bounds: [5, 18, 60, 46],
    toneLo: 2,
    steps: [0.1, 0.75],
    rim: PARAMECIUM[5],
    bounce: PARAMECIUM[3],
  });
  const groove = capsule(51, 33.5, 40.5, 40.5, 1.2, 2.4);
  for (let y = 28; y < 46; y++) {
    for (let x = 36; x < 56; x++) {
      if (!mask.has(x, y) || mask.edge(x, y) || groove(x + 0.5, y + 0.5) >= 0) {
        continue;
      }
      const top = groove(x + 0.5, y - 0.5) >= 0;
      under.set(x, y, top ? PARAMECIUM[1] : PARAMECIUM[2]);
    }
  }
  shade(under, ellipse(29, 32.5, 6.5, 4.2, 0.2), {
    ramp: PARAMECIUM,
    bounds: around(29, 32.5, 7),
    edge: PARAMECIUM[1],
    toneLo: 2,
    steps: [0.3],
  });
  for (const [x, y, rad] of [
    [18, 35, 1.8],
    [22, 38.5, 1.5],
    [35, 37.5, 1.7],
  ] as const) {
    shade(under, circle(x, y, rad), {
      ramp: FOOD,
      bounds: around(x, y, rad),
      edge: PARAMECIUM[1],
      toneLo: 2,
      steps: [0.4],
    });
  }
  vacuole(under, 14, 29, 0.3, PARAMECIUM);
  vacuole(under, 48, 27, 0.1, PARAMECIUM);
  gloss(under, 31, 24.5, 5, 0.8, PARAMECIUM[5], -0.08);
  outline(under, PARAMECIUM[0]);
  const rim = evenly(contour(body, 32, 32, 360, 40), 3);
  const frames = [0, 1].map((f) => {
    const r = under.clone();
    rim.forEach((p, i) => {
      const tilt = (f === 0 ? -0.55 : 0.35) + 0.25 * Math.sin(i * 0.5 + f * 2);
      const c = Math.cos(tilt);
      const s = Math.sin(tilt);
      const dx = p.nx * c - p.ny * s;
      const dy = p.nx * s + p.ny * c;
      const hair: Array<[number, number]> = [];
      for (let k = 0; k <= 4; k++) {
        const u = 0.6 + (k / 4) * 2.6;
        hair.push([p.x + dx * u, p.y + dy * u]);
      }
      curve(r, hair, PARAMECIUM[3], true);
    });
    return r;
  });
  return animated(frames, 8, 26);
}

function amoebaBody(f: number): Sdf {
  const pods: Array<[number, number, number, number]> =
    f === 0
      ? [
          [-0.95, 39, 8, 12],
          [-0.05, 41, 8.5, 12.5],
          [0.85, 37, 7.5, 11.5],
          [2.95, 30, 8, 12],
        ]
      : [
          [-0.85, 41, 8, 12],
          [0.05, 38, 8.5, 12.5],
          [0.95, 39.5, 7.5, 11.5],
          [3.05, 31.5, 8, 12],
        ];
  const parts: Array<Sdf> = [ellipse(44, 49, 25, 22, 0.25), ellipse(50, 45, 19, 17)];
  for (const [a, reach, tip, root] of pods) {
    const ex = 48 + Math.cos(a) * (reach - tip);
    const ey = 48 + Math.sin(a) * (reach - tip);
    parts.push(capsule(48, 48, ex, ey, root, tip));
  }
  const blob = smoothUnion(7, ...parts);
  return (x, y) => blob(x, y) + Math.sin(Math.atan2(y - 48, x - 48) * 7 + f * 0.9) * 0.9;
}

export function scatter(
  rng: Rng,
  n: number,
  cx: number,
  cy: number,
  rad: number,
  minGap: number,
): Array<[number, number]> {
  const pts: Array<[number, number]> = [];
  const gap2 = minGap * minGap;
  for (let tries = 0; pts.length < n && tries < n * 40; tries++) {
    const a = rng() * Math.PI * 2;
    const d = Math.sqrt(rng()) * rad;
    const x = Math.round(cx + Math.cos(a) * d);
    const y = Math.round(cy + Math.sin(a) * d);
    let ok = true;
    for (let i = 0; i < pts.length && ok; i++) {
      const dx = pts[i][0] - x;
      const dy = pts[i][1] - y;
      ok = dx * dx + dy * dy >= gap2;
    }
    if (ok) {
      pts.push([x, y]);
    }
  }
  return pts;
}

function amoeba(): Sheet {
  const rng = makeRng("mob.dish.amoeba");
  const granules = scatter(rng, 70, 48, 48, 34, 3.2);
  const frames = [0, 1].map((f) => {
    const r = new Raster(96, 96);
    const body = amoebaBody(f);
    const mask = shade(r, body, {
      ramp: AMOEBA,
      bounds: [4, 4, 92, 92],
      dome: 10,
      rim: AMOEBA[5],
      tone: (light, depth) =>
        depth < 3.2 ? (light > 0.15 ? 4 : 3) : 2.2 + clamp((light - 0.1) / 0.5, 0, 1) * 1.3,
    });
    const vacuoles: Array<[number, number, number]> = [
      [33, 57, 3.3],
      [56, 60, 2.4],
      [60, 38, 2],
      [30, 41, 1.8],
    ];
    for (const [x, y] of granules) {
      if (!mask.has(x, y) || mask.edge(x, y) || body(x + 0.5, y + 0.5) > -4.5) {
        continue;
      }
      if (Math.hypot(x - 43, y - 48) < 11.5) {
        continue;
      }
      if (vacuoles.some(([vx, vy, vr]) => Math.hypot(x - vx, y - vy) < vr + 2)) {
        continue;
      }
      const k = (x * 7 + y * 13) % 5;
      r.set(x, y, k === 0 ? AMOEBA[4] : AMOEBA[1]);
      if (k === 1) {
        r.set(x + 1, y, AMOEBA[2]);
      }
    }
    shade(r, circle(43, 48, 9.5), {
      ramp: AMOEBA,
      bounds: around(43, 48, 10),
      edge: AMOEBA[1],
      toneLo: 2,
      steps: [0.25, 0.7],
    });
    shade(r, circle(41, 46, 3), {
      ramp: AMOEBA,
      bounds: around(41, 46, 3),
      toneLo: 4,
      steps: [0.5],
      spec: 0.95,
    });
    const [cv, ...food] = vacuoles;
    shade(r, circle(cv[0], cv[1], cv[2] + (f === 0 ? 0 : 0.9)), {
      ramp: AMOEBA,
      bounds: around(cv[0], cv[1], 6),
      edge: AMOEBA[2],
      toneLo: 5,
      steps: [],
    });
    r.set(cv[0] - 2, cv[1] - 2, AMOEBA[3]);
    for (const [x, y, rad] of food) {
      shade(r, circle(x, y, rad), {
        ramp: ramp("#3a7a2c", "#5c5a20", "#8a8030", "#b0a84a", "#d8d07a"),
        bounds: around(x, y, rad),
        edge: AMOEBA[1],
        toneLo: 2,
        steps: [0.4],
      });
    }
    outline(r, AMOEBA[0]);
    return r;
  });
  return animated(frames, 3, 38);
}

function rotiferBody(): Sdf {
  return smoothUnion(
    5,
    ellipse(62, 64, 27, 17),
    ellipse(88, 64, 12, 13),
    ellipse(99, 64, 7, 16),
    capsule(42, 64, 17, 65, 9.5, 4),
    capsule(17, 65, 10.5, 61.5, 2.2, 1.2),
    capsule(17, 65, 10.5, 68.5, 2.2, 1.2),
  );
}

const WHEELS: ReadonlyArray<readonly [number, number]> = [
  [104, 48.5],
  [104, 79.5],
];

function rotifer(): Sheet {
  const W = 128;
  const under = new Raster(W, W);
  const body = rotiferBody();
  const mask = shade(under, body, {
    ramp: ROTIFER,
    bounds: [4, 40, 110, 88],
    toneLo: 1,
    steps: LIGHT,
    rim: ROTIFER[4],
    bounce: ROTIFER[2],
  });
  for (const fx of [23, 29, 35]) {
    for (let y = 50; y <= 80; y++) {
      const x = Math.round(fx + Math.abs(y - 64.5) * 0.25);
      if (mask.has(x, y) && !mask.edge(x, y) && !mask.edge(x, y - 1) && !mask.edge(x, y + 1)) {
        shift(under, x, y, ROTIFER, -1);
      }
    }
  }
  shade(under, ellipse(64, 64.5, 14, 8.5), {
    ramp: ROTIFER,
    bounds: around(64, 64.5, 15),
    edge: ROTIFER[1],
    toneLo: 1,
    steps: [0.1, 0.6],
  });
  const rng = makeRng("mob.dish.rotifer");
  for (const [x, y] of scatter(rng, 12, 64, 64.5, 8, 3)) {
    if (Math.abs(x - 64) / 12 + Math.abs(y - 64.5) / 7 > 1) {
      continue;
    }
    under.set(x, y, ROTIFER[4]);
  }
  gloss(under, 56, 51, 7, 1.3, ROTIFER[5]);
  gloss(under, 86, 55, 2.6, 0.9, ROTIFER[5]);
  for (const [x, y] of WHEELS) {
    const wheel = shade(under, circle(x, y, 11), {
      ramp: ROTIFER,
      bounds: around(x, y, 12),
      toneLo: 2,
      steps: [0.05, 0.6],
      rim: ROTIFER[5],
    });
    for (let py = Math.floor(y - 10); py <= y + 10; py++) {
      for (let px = Math.floor(x - 10); px <= x + 10; px++) {
        const d = Math.sqrt((px + 0.5 - x) ** 2 + (py + 0.5 - y) ** 2);
        if (d > 7.6 && d < 8.8 && wheel.has(px, py) && !wheel.edge(px, py)) {
          shift(under, px, py, ROTIFER, -1);
        }
      }
    }
  }
  outline(under, ROTIFER[0]);
  for (const [x, y] of WHEELS) {
    fill(under, circle(x, y, 2.6), ROTIFER[1], undefined, around(x, y, 3));
    under.set(Math.floor(x) - 1, Math.floor(y) - 1, ROTIFER[3]);
  }
  fill(under, ellipse(105.5, 64, 2.4, 4.6), ROTIFER[0], undefined, around(105.5, 64, 5));
  line(under, 97, 64, 103, 64, ROTIFER[1]);
  const frames = [0, 1, 2, 3].map((f) => {
    const r = under.clone();
    shade(r, ellipse(91, 64, 5, 4.5), {
      ramp: ROTIFER,
      bounds: around(91, 64, 6),
      edge: ROTIFER[0],
      toneLo: 1,
      steps: [0.4],
    });
    const bite = f % 2;
    r.set(90, 62 + bite, ROTIFER[4]);
    r.set(90, 66 - bite, ROTIFER[4]);
    r.set(92, 64, ROTIFER[3]);
    WHEELS.forEach(([x, y], wi) => {
      const dir = wi === 0 ? -1 : 1;
      const cilia = 22;
      for (let k = 0; k < cilia; k++) {
        const a = ((k + f / 4) / cilia) * Math.PI * 2 * dir;
        const ca = Math.cos(a);
        const sa = Math.sin(a);
        if (ca < -0.2 || (wi === 0 ? sa > 0.45 : sa < -0.45)) {
          continue;
        }
        const hair: Array<[number, number]> = [];
        for (let s = 0; s <= 6; s++) {
          const u = s / 6;
          const aa = a + u * 0.35 * dir;
          hair.push([x + Math.cos(aa) * (11.5 + u * 4.8), y + Math.sin(aa) * (11.5 + u * 4.8)]);
        }
        curve(r, hair, (i, n) => (i === n - 1 ? ROTIFER[5] : ROTIFER[4]), true);
      }
      for (let k = 0; k < 10; k++) {
        const a = ((k + f / 4) / 10) * Math.PI * 2 * dir;
        const px = Math.floor(x + Math.cos(a) * 5.4);
        const py = Math.floor(y + Math.sin(a) * 5.4);
        shift(r, px, py, ROTIFER, k % 2 === 0 ? 1 : -1);
      }
    });
    return r;
  });
  return animated(frames, 10, 55);
}

function needle(): Sheet {
  const r = new Raster(16, 16);
  const body = smoothUnion(0.8, capsule(3, 8, 10, 8, 1.7), capsule(10, 8, 14, 8, 0.7));
  shade(r, body, {
    ramp: NEEDLE,
    bounds: [1, 5, 16, 11],
    toneLo: 1,
    steps: LIGHT,
    rim: NEEDLE[4],
  });
  r.set(13, 8, NEEDLE[5]);
  r.set(5, 7, NEEDLE[4]);
  outline(r, NEEDLE[0]);
  return still(r, 4);
}

export const CREATURES = {
  "mob.dish.mote": mote,
  "mob.dish.coccus": coccus,
  "mob.dish.bacillus": bacillus,
  "mob.dish.vibrio": vibrio,
  "mob.dish.paramecium": paramecium,
  "mob.dish.amoeba": amoeba,
  "mob.dish.rotifer": rotifer,
  "mob.dish.needle": needle,
} satisfies Record<string, () => Sheet>;
