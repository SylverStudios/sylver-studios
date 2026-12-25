import { Raster, ramp, rgb, still } from "./core.ts";
import type { Color, Sheet } from "./core.ts";
import { Glyph, pal } from "./glyph.ts";
import { around, circle, outline, outlineOutside, polygon, shade } from "./shade.ts";

const OUT = rgb("#041416");

interface Bevel {
  hi: ReadonlyArray<Color>;
  lo: ReadonlyArray<Color>;
  fill: (y: number) => Color;
}

function roundRect(
  w: number,
  h: number,
  top: number,
  bottom: number,
  insets: ReadonlyArray<number>,
): Uint8Array {
  const m = new Uint8Array(w * h);
  for (let y = top; y <= bottom; y++) {
    const k = Math.min(y - top, bottom - y);
    const inset = insets[k] ?? 0;
    for (let x = inset; x < w - inset; x++) {
      m[y * w + x] = 1;
    }
  }
  return m;
}

function bevel(r: Raster, m: Uint8Array, b: Bevel): void {
  const { w, h } = r;
  const depth = new Int8Array(w * h).fill(-1);
  const at = (x: number, y: number): number =>
    x < 0 || y < 0 || x >= w || y >= h ? -2 : depth[y * w + x];
  for (let i = 0; i < m.length; i++) {
    if (m[i]) {
      depth[i] = 99;
    }
  }
  for (let k = 0; k < 4; k++) {
    const ring: Array<number> = [];
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        if (at(x, y) !== 99) {
          continue;
        }
        const n = [at(x - 1, y), at(x + 1, y), at(x, y - 1), at(x, y + 1)];
        if (n.some((v) => v !== 99)) {
          ring.push(y * w + x);
        }
      }
    }
    for (const i of ring) {
      depth[i] = k;
    }
  }
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const d = at(x, y);
      if (d < 0) {
        continue;
      }
      if (d === 0) {
        r.set(x, y, OUT);
        continue;
      }
      if (d > b.hi.length) {
        r.set(x, y, b.fill(y));
        continue;
      }
      const outer = d - 1;
      const top = at(x, y - 1) === outer || at(x - 1, y) === outer;
      r.set(x, y, top ? b.hi[d - 1] : b.lo[d - 1]);
    }
  }
}

const CORNER = [3, 1, 1];

function panel(): Sheet {
  const r = new Raster(24, 24);
  bevel(r, roundRect(24, 24, 0, 23, CORNER), {
    hi: [rgb("#4f9c8f"), rgb("#2a6b63"), rgb("#071f1e")],
    lo: [rgb("#1d4d47"), rgb("#22594f"), rgb("#0c2b2a")],
    fill: () => rgb("#0c2b2a"),
  });
  return still(r, 0);
}

function button(): Sheet {
  const r = new Raster(24, 24);
  bevel(r, roundRect(24, 24, 3, 23, CORNER), {
    hi: [rgb("#1a5b53")],
    lo: [rgb("#0f3d38")],
    fill: () => rgb("#134a44"),
  });
  bevel(r, roundRect(24, 24, 0, 20, CORNER), {
    hi: [rgb("#b4f2df"), rgb("#5bb5a5")],
    lo: [rgb("#2c7d71"), rgb("#3f9688")],
    fill: (y) => (y < 11 ? rgb("#2b7f73") : rgb("#24705f")),
  });
  outline(r, OUT);
  return still(r, 0);
}

const HEX: ReadonlyArray<readonly [number, number]> = [
  [6, 0.2],
  [11.4, 3.1],
  [11.4, 8.9],
  [6, 11.8],
  [0.6, 8.9],
  [0.6, 3.1],
];

function capsidFull(): Sheet {
  const r = new Raster(12, 12);
  shade(r, polygon(HEX), {
    ramp: ramp("#3b0b55", "#c43ae8", "#ec6cff", "#ffa6f3", "#ffd9f6", "#ffffff"),
    toneLo: 1,
    dome: 4,
    steps: [0.05, 0.45, 0.8],
  });
  outline(r, rgb("#3b0b55"));
  r.set(4, 3, rgb("#ffffff"));
  r.set(3, 4, rgb("#ffffff"));
  r.set(5, 3, rgb("#ffe6fa"));
  return still(r, 0);
}

function capsidEmpty(): Sheet {
  const r = new Raster(12, 12);
  shade(r, polygon(HEX), {
    ramp: ramp("#2a0b3a", "#1a0826", "#1f0a2e", "#2a0f3d"),
    toneLo: 1,
    dome: 4,
    steps: [-0.2, 0.5],
    rim: rgb("#130620"),
    bounce: rgb("#4a1a66"),
  });
  outline(r, rgb("#7a2fa0"));
  return still(r, 0);
}

function lunge(): Sheet {
  const g = new Glyph(24);
  const ink = pal("#3b0b55", "#f4a6ef", "#ffe3f9", "#ffffff");
  g.add(
    polygon([
      [10, 2.5],
      [21.5, 12],
      [10, 21.5],
      [6.5, 18],
      [14.5, 12],
      [6.5, 6],
    ]),
    ink,
  );
  for (const [y, x0, x1] of [
    [7, 1.5, 6.5],
    [11, 0.5, 9.5],
    [15, 1.5, 6.5],
  ] as const) {
    g.add(
      polygon([
        [x0, y],
        [x1, y],
        [x1, y + 2],
        [x0, y + 2],
      ]),
      ink,
    );
  }
  return g.sheet(ink[0]);
}

const LETTERS = {
  G: [".###.", "#...#", "#....", "#.###", "#...#", "#...#", ".###."],
  I: ["...", "...", ".#.", ".#.", ".#.", ".#.", ".#."],
  A: [".###.", "#...#", "#...#", "#####", "#...#", "#...#", "#...#"],
  V: ["#...#", "#...#", "#...#", "#...#", "#...#", ".#.#.", "..#.."],
  R: ["####.", "#...#", "#...#", "####.", "#.#..", "#..#.", "#...#"],
  U: ["#...#", "#...#", "#...#", "#...#", "#...#", "#...#", ".###."],
  S: [".####", "#....", "#....", ".###.", "....#", "....#", "####."],
} satisfies Record<string, ReadonlyArray<string>>;

const WORD = ["G", "I", "G", "A", "V", "I", "R", "U", "S"] as const;

const BANDS = ramp("#ffe4fa", "#ffb8f2", "#ff82f0", "#ec5cff", "#c23aec", "#8e22c4");
const DEEP = ramp("#6d179b", "#4a0f6e");
const INK = rgb("#22052f");

function logo(): Sheet {
  const W = 160;
  const H = 40;
  const cell = 3;
  const widths = WORD.map((ch) => LETTERS[ch][0].length);
  const total = widths.reduce((a, b) => a + b, 0) * cell + (WORD.length - 1) * cell + 1;
  const ox = Math.floor((W - total) / 2);
  const oy = 10;
  const m = new Uint8Array(W * H);
  const dots: Array<number> = [];
  let cx = ox;
  WORD.forEach((ch, li) => {
    const rows = LETTERS[ch];
    rows.forEach((row, ry) => {
      row.split("").forEach((bit, rx) => {
        if (bit !== "#") {
          return;
        }
        for (let y = 0; y <= cell; y++) {
          for (let x = 0; x <= cell; x++) {
            m[(oy + ry * cell + y) * W + cx + rx * cell + x] = 1;
          }
        }
      });
    });
    if (ch === "I") {
      dots.push(cx + (widths[li] * cell) / 2 + 0.5);
    }
    cx += (widths[li] + 1) * cell;
  });
  const solid = (x: number, y: number): boolean =>
    x >= 0 && y >= 0 && x < W && y < H && m[y * W + x] === 1;
  const round = m.slice();
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      if (!solid(x, y)) {
        continue;
      }
      const corner =
        (!solid(x - 1, y) && !solid(x, y - 1) && !solid(x - 1, y - 1)) ||
        (!solid(x + 1, y) && !solid(x, y - 1) && !solid(x + 1, y - 1)) ||
        (!solid(x - 1, y) && !solid(x, y + 1) && !solid(x - 1, y + 1)) ||
        (!solid(x + 1, y) && !solid(x, y + 1) && !solid(x + 1, y + 1));
      if (corner) {
        round[y * W + x] = 0;
      }
    }
  }
  const r = new Raster(W, H);
  const letterH = 7 * cell + 1;
  for (let depth = 3; depth >= 1; depth--) {
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        if (round[y * W + x]) {
          r.set(x, y + depth, depth === 1 ? DEEP[0] : DEEP[1]);
        }
      }
    }
  }
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      if (!round[y * W + x]) {
        continue;
      }
      const ly = y - oy;
      const top = !round[(y - 1) * W + x];
      const span = letterH / (BANDS.length - 1);
      const pos = ly / span;
      const edge = pos - Math.floor(pos) < 1 / span && (x + y) % 2 === 0 ? 1 : 0;
      const band = Math.max(1, Math.min(BANDS.length - 1, Math.floor(pos) + 1 - edge));
      r.set(x, y, top ? BANDS[0] : BANDS[band]);
    }
  }
  for (const dx of dots) {
    virion(r, dx, oy + 2.5);
  }
  outlineOutside(r, INK);
  return still(r, 0);
}

function virion(r: Raster, x: number, y: number): void {
  const body = ramp("#3b0b55", "#a126d0", "#e03cff", "#ff9cf2", "#ffd4f4", "#ffffff");
  for (let k = 0; k < 6; k++) {
    const a = -Math.PI / 2 + (k * Math.PI) / 3;
    const kx = x + Math.cos(a) * 4.6;
    const ky = y + Math.sin(a) * 4.6;
    shade(r, circle(kx, ky, 1.3), {
      ramp: body,
      bounds: around(kx, ky, 2),
      toneLo: 3,
      steps: [0.5],
    });
  }
  shade(r, circle(x, y, 3.6), {
    ramp: body,
    bounds: around(x, y, 4),
    toneLo: 1,
    steps: [0, 0.4, 0.8],
    spec: 0.95,
  });
}

export const UI = {
  "ui.panel": panel,
  "ui.button": button,
  "ui.capsid.full": capsidFull,
  "ui.capsid.empty": capsidEmpty,
  "ui.logo": logo,
  "ui.lunge": lunge,
} satisfies Record<string, () => Sheet>;
