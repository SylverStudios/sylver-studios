import type { Raster } from "./core.ts";
import { CLEAR, bayer, clamp } from "./core.ts";
import type { Color } from "./core.ts";

export type Sdf = (x: number, y: number) => number;

export type Bounds = readonly [number, number, number, number];

export function clip(w: number, h: number, b?: Bounds): [number, number, number, number] {
  if (!b) {
    return [0, 0, w, h];
  }
  return [
    Math.max(0, Math.floor(b[0]) - 1),
    Math.max(0, Math.floor(b[1]) - 1),
    Math.min(w, Math.ceil(b[2]) + 1),
    Math.min(h, Math.ceil(b[3]) + 1),
  ];
}

export function around(cx: number, cy: number, rx: number, ry = rx): Bounds {
  return [cx - rx - 1, cy - ry - 1, cx + rx + 1, cy + ry + 1];
}

export function len(x: number, y: number): number {
  return Math.sqrt(x * x + y * y);
}

export const circle =
  (cx: number, cy: number, r: number): Sdf =>
  (x, y) =>
    len(x - cx, y - cy) - r;

export const ellipse = (cx: number, cy: number, rx: number, ry: number, angle = 0): Sdf => {
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  const m = Math.min(rx, ry);
  return (x, y) => {
    const dx = x - cx;
    const dy = y - cy;
    const u = (dx * c + dy * s) / rx;
    const v = (-dx * s + dy * c) / ry;
    return (len(u, v) - 1) * m;
  };
};

export const capsule =
  (ax: number, ay: number, bx: number, by: number, ra: number, rb = ra): Sdf =>
  (x, y) => {
    const px = x - ax;
    const py = y - ay;
    const vx = bx - ax;
    const vy = by - ay;
    const t = clamp((px * vx + py * vy) / (vx * vx + vy * vy || 1), 0, 1);
    return len(px - vx * t, py - vy * t) - (ra + (rb - ra) * t);
  };

export const polygon = (pts: ReadonlyArray<readonly [number, number]>): Sdf => {
  const n = pts.length;
  const xs = Float64Array.from(pts, (p) => p[0]);
  const ys = Float64Array.from(pts, (p) => p[1]);
  return (x, y) => {
    let d = Infinity;
    let inside = false;
    for (let i = 0, j = n - 1; i < n; j = i++) {
      const xi = xs[i];
      const yi = ys[i];
      const xj = xs[j];
      const yj = ys[j];
      const ex = xj - xi;
      const ey = yj - yi;
      const wx = x - xi;
      const wy = y - yi;
      const t = clamp((wx * ex + wy * ey) / (ex * ex + ey * ey || 1), 0, 1);
      const dx = wx - ex * t;
      const dy = wy - ey * t;
      const dd = dx * dx + dy * dy;
      if (dd < d) {
        d = dd;
      }
      if (yi > y !== yj > y && x < ex * ((y - yi) / ey) + xi) {
        inside = !inside;
      }
    }
    d = Math.sqrt(d);
    return inside ? -d : d;
  };
};

export const union =
  (...parts: Array<Sdf>): Sdf =>
  (x, y) => {
    let d = Infinity;
    for (let i = 0; i < parts.length; i++) {
      const v = parts[i](x, y);
      if (v < d) {
        d = v;
      }
    }
    return d;
  };

export const smoothUnion =
  (k: number, ...parts: Array<Sdf>): Sdf =>
  (x, y) => {
    let d = parts[0](x, y);
    for (let i = 1; i < parts.length; i++) {
      const b = parts[i](x, y);
      const h = clamp(0.5 + (0.5 * (b - d)) / k, 0, 1);
      d = b + (d - b) * h - k * h * (1 - h);
    }
    return d;
  };

export const subtract =
  (a: Sdf, b: Sdf): Sdf =>
  (x, y) =>
    Math.max(a(x, y), -b(x, y));

export const intersect =
  (a: Sdf, b: Sdf): Sdf =>
  (x, y) =>
    Math.max(a(x, y), b(x, y));

export const offset =
  (a: Sdf, r: number): Sdf =>
  (x, y) =>
    a(x, y) - r;

export class Mask {
  readonly x0: number;
  readonly y0: number;
  readonly w: number;
  readonly h: number;
  readonly m: Uint8Array;

  constructor(x0: number, y0: number, w: number, h: number) {
    this.x0 = x0;
    this.y0 = y0;
    this.w = w;
    this.h = h;
    this.m = new Uint8Array(w * h);
  }

  static of(w: number, h: number, sdf: Sdf, bounds?: Bounds): Mask {
    const [x0, y0, x1, y1] = clip(w, h, bounds);
    const k = new Mask(x0, y0, x1 - x0, y1 - y0);
    for (let y = y0; y < y1; y++) {
      for (let x = x0; x < x1; x++) {
        if (sdf(x + 0.5, y + 0.5) < 0) {
          k.m[(y - y0) * k.w + (x - x0)] = 1;
        }
      }
    }
    return k;
  }

  has(x: number, y: number): boolean {
    const lx = x - this.x0;
    const ly = y - this.y0;
    return lx >= 0 && ly >= 0 && lx < this.w && ly < this.h && this.m[ly * this.w + lx] === 1;
  }

  edge(x: number, y: number): boolean {
    return (
      this.has(x, y) &&
      (!this.has(x - 1, y) || !this.has(x + 1, y) || !this.has(x, y - 1) || !this.has(x, y + 1))
    );
  }
}

const LX = -0.56;
const LY = -0.64;
const LZ = 0.53;
const HL = Math.hypot(LX, LY, LZ + 1);
const HX = LX / HL;
const HY = LY / HL;
const HZ = (LZ + 1) / HL;
const RX = -Math.SQRT1_2;
const RY = -Math.SQRT1_2;

export interface ShadeOptions {
  ramp: ReadonlyArray<Color>;
  dome?: number;
  lo?: number;
  hi?: number;
  toneLo?: number;
  toneHi?: number;
  dither?: number;
  steps?: ReadonlyArray<number>;
  spec?: number;
  rim?: Color | null;
  rimCos?: number;
  bounce?: Color | null;
  edge?: Color | null;
  within?: Mask;
  bounds?: Bounds;
  tone?: (light: number, depth: number, x: number, y: number) => number;
}

let scratch = new Float32Array(4096);

function buffers(size: number): [Float32Array, Float32Array, Uint8Array, Uint8Array] {
  if (scratch.length < size * 3) {
    scratch = new Float32Array(size * 3);
  }
  const ring = new Uint8Array(scratch.buffer, size * 8, size).fill(0);
  const tone = new Uint8Array(scratch.buffer, size * 9, size).fill(0);
  return [scratch.subarray(0, size).fill(1), scratch.subarray(size, size * 2), ring, tone];
}

export function shade(r: Raster, sdf: Sdf, o: ShadeOptions): Mask {
  const [x0, y0, x1, y1] = clip(r.w, r.h, o.bounds);
  const gx0 = x0 - 2;
  const gy0 = y0 - 2;
  const gw = x1 - x0 + 4;
  const gh = y1 - y0 + 4;
  const [d, ht, ring, marks] = buffers(gw * gh);
  let deepest = 0;
  for (let y = y0; y < y1; y++) {
    for (let x = x0; x < x1; x++) {
      if (o.within && !o.within.has(x, y)) {
        continue;
      }
      const v = sdf(x + 0.5, y + 0.5);
      d[(y - gy0) * gw + (x - gx0)] = v;
      if (-v > deepest) {
        deepest = -v;
      }
    }
  }
  const n = o.ramp.length;
  const toneLo = o.toneLo ?? 1;
  const toneHi = o.toneHi ?? n - 2;
  const lo = o.lo ?? -0.15;
  const hi = o.hi ?? 0.95;
  const dither = o.dither ?? 0;
  const spec = o.spec ?? 0;
  const rimCos = o.rimCos ?? 0.38;
  const dome = o.dome && o.dome > 0 ? o.dome : Math.max(deepest, 1);
  for (let i = 0; i < d.length; i++) {
    const depth = Math.min(-d[i], dome);
    ht[i] = depth <= 0 ? 0 : Math.sqrt(depth * (2 * dome - depth));
  }
  for (let y = 1; y < gh - 1; y++) {
    for (let x = 1; x < gw - 1; x++) {
      const i = y * gw + x;
      if (d[i] >= 0) {
        continue;
      }
      ring[i] = d[i - 1] >= 0 || d[i + 1] >= 0 || d[i - gw] >= 0 || d[i + gw] >= 0 ? 1 : 0;
    }
  }
  const mask = new Mask(gx0, gy0, gw, gh);
  for (let y = 1; y < gh - 1; y++) {
    for (let x = 1; x < gw - 1; x++) {
      const i = y * gw + x;
      if (d[i] >= 0) {
        continue;
      }
      const px = x + gx0;
      const py = y + gy0;
      mask.m[i] = 1;
      const ring1 = ring[i] === 1;
      if (ring1 && o.edge) {
        r.set(px, py, o.edge);
        continue;
      }
      const ring2 =
        !ring1 &&
        (ring[i - 1] === 1 || ring[i + 1] === 1 || ring[i - gw] === 1 || ring[i + gw] === 1);
      if (ring2 && (o.rim || o.bounce)) {
        const gx = d[i + 1] - d[i - 1];
        const gy = d[i + gw] - d[i - gw];
        const gl = len(gx, gy) || 1;
        const facing = (gx * RX + gy * RY) / gl;
        if (o.rim && facing > rimCos) {
          r.set(px, py, o.rim);
          continue;
        }
        if (o.bounce && -facing > 0.55) {
          r.set(px, py, o.bounce);
          continue;
        }
      }
      const dx = (ht[i + 1] - ht[i - 1]) / 2;
      const dy = (ht[i + gw] - ht[i - gw]) / 2;
      const nl = Math.sqrt(dx * dx + dy * dy + 1);
      const nx = -dx / nl;
      const ny = -dy / nl;
      const nz = 1 / nl;
      const light = nx * LX + ny * LY + nz * LZ;
      if (spec > 0 && nx * HX + ny * HY + nz * HZ > spec) {
        r.set(px, py, o.ramp[n - 1]);
        continue;
      }
      let t: number;
      if (o.steps) {
        const lit = light + (dither > 0 ? (bayer(px, py) - 0.5) * dither : 0);
        t = toneLo;
        for (let k = 0; k < o.steps.length; k++) {
          if (lit > o.steps[k]) {
            t++;
          }
        }
      } else {
        t = o.tone
          ? o.tone(light, -d[i], px, py)
          : toneLo + clamp((light - lo) / (hi - lo), 0, 1) * (toneHi - toneLo);
        if (dither > 0) {
          t += (bayer(px, py) - 0.5) * dither;
        }
      }
      r.set(px, py, o.ramp[clamp(Math.round(t), 0, n - 1)]);
      marks[i] = 1;
    }
  }
  if (dither === 0) {
    despeckle(r, marks, gx0, gy0, gw, gh);
  }
  return mask;
}

export function despeckle(
  r: Raster,
  eligible: Uint8Array,
  ox: number,
  oy: number,
  ew: number,
  eh: number,
): void {
  const fixes: Array<number> = [];
  const near = [0, 0, 0, 0];
  for (let ly = 1; ly < eh - 1; ly++) {
    for (let lx = 1; lx < ew - 1; lx++) {
      const i = ly * ew + lx;
      if (!eligible[i]) {
        continue;
      }
      const x = lx + ox;
      const y = ly + oy;
      const c = r.get(x, y);
      let n = 0;
      let same = false;
      if (eligible[i - 1]) {
        near[n++] = r.get(x - 1, y);
      }
      if (eligible[i + 1]) {
        near[n++] = r.get(x + 1, y);
      }
      if (eligible[i - ew]) {
        near[n++] = r.get(x, y - 1);
      }
      if (eligible[i + ew]) {
        near[n++] = r.get(x, y + 1);
      }
      for (let k = 0; k < n; k++) {
        same ||= near[k] === c;
      }
      if (n < 3 || same) {
        continue;
      }
      let best = near[0];
      let bestCount = 0;
      for (let k = 0; k < n; k++) {
        let count = 0;
        for (let j = 0; j < n; j++) {
          count += near[j] === near[k] ? 1 : 0;
        }
        if (count > bestCount) {
          bestCount = count;
          best = near[k];
        }
      }
      fixes.push(x, y, best);
    }
  }
  for (let k = 0; k < fixes.length; k += 3) {
    r.set(fixes[k], fixes[k + 1], fixes[k + 2]);
  }
}

export function fill(r: Raster, sdf: Sdf, color: Color, within?: Mask, bounds?: Bounds): void {
  const [x0, y0, x1, y1] = clip(r.w, r.h, bounds);
  for (let y = y0; y < y1; y++) {
    for (let x = x0; x < x1; x++) {
      if (within && !within.has(x, y)) {
        continue;
      }
      if (sdf(x + 0.5, y + 0.5) < 0) {
        r.set(x, y, color);
      }
    }
  }
}

export function outline(r: Raster, color: Color | ((c: Color) => Color)): void {
  const { w, h, px } = r;
  const marks: Array<number> = [];
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      if (px[i] === CLEAR) {
        continue;
      }
      if (
        x === 0 ||
        y === 0 ||
        x === w - 1 ||
        y === h - 1 ||
        px[i - 1] === CLEAR ||
        px[i + 1] === CLEAR ||
        px[i - w] === CLEAR ||
        px[i + w] === CLEAR
      ) {
        marks.push(i);
      }
    }
  }
  for (const i of marks) {
    px[i] = typeof color === "function" ? color(px[i]) : color;
  }
}

export function outlineOutside(r: Raster, color: Color | ((c: Color) => Color)): void {
  const { w, h } = r;
  const src = r.px.slice();
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      if (src[i] !== CLEAR) {
        continue;
      }
      const n =
        x > 0 && src[i - 1] !== CLEAR
          ? src[i - 1]
          : x < w - 1 && src[i + 1] !== CLEAR
            ? src[i + 1]
            : y > 0 && src[i - w] !== CLEAR
              ? src[i - w]
              : y < h - 1 && src[i + w] !== CLEAR
                ? src[i + w]
                : CLEAR;
      if (n !== CLEAR) {
        r.px[i] = typeof color === "function" ? color(n) : color;
      }
    }
  }
}

export function line(
  r: Raster,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  color: Color,
): void {
  let x = Math.round(x0);
  let y = Math.round(y0);
  const xe = Math.round(x1);
  const ye = Math.round(y1);
  const dx = Math.abs(xe - x);
  const dy = -Math.abs(ye - y);
  const sx = x < xe ? 1 : -1;
  const sy = y < ye ? 1 : -1;
  let err = dx + dy;
  for (;;) {
    r.set(x, y, color);
    if (x === xe && y === ye) {
      break;
    }
    const e2 = 2 * err;
    if (e2 >= dy) {
      err += dy;
      x += sx;
    }
    if (e2 <= dx) {
      err += dx;
      y += sy;
    }
  }
}

export function curve(
  r: Raster,
  pts: ReadonlyArray<readonly [number, number]>,
  color: Color | ((i: number, n: number) => Color),
  skipSolid = false,
): void {
  const path: Array<[number, number]> = [];
  const push = (x: number, y: number): void => {
    const last = path.at(-1);
    if (!last || last[0] !== x || last[1] !== y) {
      path.push([x, y]);
    }
  };
  for (const [fx, fy] of pts) {
    const x = Math.floor(fx);
    const y = Math.floor(fy);
    const last = path.at(-1);
    if (last) {
      let cx = last[0];
      let cy = last[1];
      while (cx !== x || cy !== y) {
        cx += Math.sign(x - cx);
        cy += Math.sign(y - cy);
        push(cx, cy);
      }
    } else {
      push(x, y);
    }
  }
  const keep: Array<[number, number]> = [];
  for (let i = 0; i < path.length; i++) {
    const prev = keep.at(-1);
    const next = path[i + 1];
    const p = path[i];
    if (prev && next && Math.abs(prev[0] - next[0]) === 1 && Math.abs(prev[1] - next[1]) === 1) {
      continue;
    }
    keep.push(p);
  }
  keep.forEach(([x, y], i) => {
    if (skipSolid && r.solid(x, y)) {
      return;
    }
    r.set(x, y, typeof color === "function" ? color(i, keep.length) : color);
  });
}

export interface ContourPoint {
  x: number;
  y: number;
  nx: number;
  ny: number;
  a: number;
}

export function contour(
  sdf: Sdf,
  cx: number,
  cy: number,
  count: number,
  maxR: number,
): Array<ContourPoint> {
  const pts: Array<ContourPoint> = [];
  for (let k = 0; k < count; k++) {
    const a = (k / count) * Math.PI * 2;
    const dx = Math.cos(a);
    const dy = Math.sin(a);
    let lo = 0;
    let hi = maxR;
    for (let it = 0; it < 14; it++) {
      const mid = (lo + hi) / 2;
      if (sdf(cx + dx * mid, cy + dy * mid) < 0) {
        lo = mid;
      } else {
        hi = mid;
      }
    }
    const x = cx + dx * lo;
    const y = cy + dy * lo;
    const gx = sdf(x + 0.5, y) - sdf(x - 0.5, y);
    const gy = sdf(x, y + 0.5) - sdf(x, y - 0.5);
    const gl = Math.hypot(gx, gy) || 1;
    pts.push({ x, y, nx: gx / gl, ny: gy / gl, a });
  }
  return pts;
}

export function evenly(
  pts: ReadonlyArray<ContourPoint>,
  spacing: number,
  phase = 0,
): Array<ContourPoint> {
  const out: Array<ContourPoint> = [];
  let carry = spacing * phase;
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i];
    const q = pts[(i + 1) % pts.length];
    const seg = Math.hypot(q.x - p.x, q.y - p.y);
    while (carry <= seg) {
      const t = seg > 0 ? carry / seg : 0;
      const nx = p.nx + (q.nx - p.nx) * t;
      const ny = p.ny + (q.ny - p.ny) * t;
      const nl = Math.hypot(nx, ny) || 1;
      out.push({
        x: p.x + (q.x - p.x) * t,
        y: p.y + (q.y - p.y) * t,
        nx: nx / nl,
        ny: ny / nl,
        a: p.a,
      });
      carry += spacing;
    }
    carry -= seg;
  }
  return out;
}
