import { Raster, bayer, fractal, makeRng, ramp, rgb, withAlpha } from "./core.ts";
import type { Color, Sheet } from "./core.ts";

const AGAR = ramp("#061a1c", "#071e20", "#092324", "#0a2726", "#0c2b2a", "#0f3230");
const SPECK = rgb("#03111a");
const TILE = 256;
const CELLS = 8;

export function upsample(fn: (x: number, y: number) => number, step: number): Float32Array {
  const n = TILE / step;
  const coarse = new Float32Array(n * n);
  for (let gy = 0; gy < n; gy++) {
    for (let gx = 0; gx < n; gx++) {
      coarse[gy * n + gx] = fn(gx * step, gy * step);
    }
  }
  const out = new Float32Array(TILE * TILE);
  for (let y = 0; y < TILE; y++) {
    const gy = Math.floor(y / step);
    const fy = (y - gy * step) / step;
    const ya = gy * n;
    const yb = ((gy + 1) % n) * n;
    for (let x = 0; x < TILE; x++) {
      const gx = Math.floor(x / step);
      const fx = (x - gx * step) / step;
      const xb = (gx + 1) % n;
      const top = coarse[ya + gx] + (coarse[ya + xb] - coarse[ya + gx]) * fx;
      const bottom = coarse[yb + gx] + (coarse[yb + xb] - coarse[yb + gx]) * fx;
      out[y * TILE + x] = top + (bottom - top) * fy;
    }
  }
  return out;
}

function veins(): Uint8Array {
  const rng = makeRng("bg.dish.base:cells");
  const step = TILE / CELLS;
  const span = CELLS + 4;
  const px = new Float64Array(span * span);
  const py = new Float64Array(span * span);
  const base: Array<[number, number]> = [];
  for (let k = 0; k < CELLS * CELLS; k++) {
    base.push([0.15 + rng() * 0.7, 0.15 + rng() * 0.7]);
  }
  for (let gy = -2; gy <= CELLS + 1; gy++) {
    for (let gx = -2; gx <= CELLS + 1; gx++) {
      const [ox, oy] = base[((gy + CELLS) % CELLS) * CELLS + ((gx + CELLS) % CELLS)];
      px[(gy + 2) * span + gx + 2] = (gx + ox) * step;
      py[(gy + 2) * span + gx + 2] = (gy + oy) * step;
    }
  }
  const warpX = upsample(fractal("bg.dish.base:warp-x", [32], TILE, true), 4);
  const warpY = upsample(fractal("bg.dish.base:warp-y", [32], TILE, true), 4);
  const out = new Uint8Array(TILE * TILE);
  for (let y = 0; y < TILE; y++) {
    for (let x = 0; x < TILE; x++) {
      const i = y * TILE + x;
      const wx = x + (warpX[i] - 0.5) * 18;
      const wy = y + (warpY[i] - 0.5) * 18;
      const gx = Math.floor(wx / step);
      const gy = Math.floor(wy / step);
      let d1 = Infinity;
      let d2 = Infinity;
      for (let oy = -1; oy <= 1; oy++) {
        const row = (gy + oy + 2) * span;
        for (let ox = -1; ox <= 1; ox++) {
          const k = row + gx + ox + 2;
          const dx = wx - px[k];
          const dy = wy - py[k];
          const d = dx * dx + dy * dy;
          if (d < d1) {
            d2 = d1;
            d1 = d;
          } else if (d < d2) {
            d2 = d;
          }
        }
      }
      out[i] = Math.sqrt(d2) - Math.sqrt(d1) < 1.6 ? 1 : 0;
    }
  }
  return out;
}

function base(): Sheet {
  const r = new Raster(TILE, TILE);
  const cloud = upsample(fractal("bg.dish.base:cloud", [64, 32, 16, 8], TILE, true), 2);
  const wall = veins();
  for (let y = 0; y < TILE; y++) {
    for (let x = 0; x < TILE; x++) {
      const i = y * TILE + x;
      let t = (cloud[i] - 0.3) * 5.4 + (bayer(x, y) - 0.5) * 0.7;
      if (wall[i]) {
        t += 1.2;
      }
      r.px[i] = AGAR[Math.max(0, Math.min(AGAR.length - 1, Math.round(t)))];
    }
  }
  const rng = makeRng("bg.dish.base:specks");
  for (let k = 0; k < 22; k++) {
    const x = Math.floor(rng() * TILE);
    const y = Math.floor(rng() * TILE);
    const big = rng() < 0.35;
    r.set(x, y, SPECK);
    if (big) {
      r.set((x + 1) % TILE, y, SPECK);
      r.set(x, (y + 1) % TILE, SPECK);
      r.set((x + 1) % TILE, (y + 1) % TILE, AGAR[0]);
    }
  }
  return { frames: [r], fps: 0, loop: false, bodyRadius: 0 };
}

export function bokeh(radius: number, color: Color, peak: number, ring: number): Raster {
  const r = new Raster(16, 16);
  for (let y = 0; y < 16; y++) {
    for (let x = 0; x < 16; x++) {
      const d = Math.hypot(x + 0.5 - 8, y + 0.5 - 8) / radius;
      if (d > 1) {
        continue;
      }
      const edge = d > 0.78 ? ring : 0;
      const level = (1 - d * d) * peak + edge + (bayer(x, y) - 0.5) * 0.12;
      const step = Math.max(0, Math.round(level * 4) / 4);
      if (step > 0) {
        r.set(x, y, withAlpha(color, step * 0.42));
      }
    }
  }
  return r;
}

function particulate(): Sheet {
  return {
    frames: [
      bokeh(7, rgb("#8fe8d6"), 0.55, 0.25),
      bokeh(5, rgb("#c4ef8a"), 0.75, 0.2),
      bokeh(3.2, rgb("#bff6e4"), 1, 0),
      bokeh(6.2, rgb("#a8e8c0"), 0.2, 0.5),
    ],
    fps: 0,
    loop: false,
    bodyRadius: 0,
  };
}

export const BACKGROUNDS = {
  "bg.dish.base": base,
  "bg.dish.particulate": particulate,
} satisfies Record<string, () => Sheet>;
