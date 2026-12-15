export interface RouteOpts {
  hw: number;
  hh: number;
  rc: number;
  bodyR: number;
  speed: number;
  accel: number;
  react: number;
}

export interface Walker {
  x: number;
  y: number;
  vx: number;
  vy: number;
}

export interface FieldHazard {
  clear: number;
  at(t: number, out: Walker): boolean;
}

export class C3Field {
  readonly t0: number;
  readonly dt: number;
  readonly steps: number;
  readonly n: number;
  readonly hx: Float64Array;
  readonly hy: Float64Array;
  readonly clear2: Float64Array;
  readonly mx: Float64Array;
  readonly my: Float64Array;
  readonly mClear2: number;

  constructor(
    t0: number,
    dt: number,
    steps: number,
    hazards: ReadonlyArray<FieldHazard>,
    mother: (t: number, out: Walker) => void,
    mClear: number,
  ) {
    this.t0 = t0;
    this.dt = dt;
    this.steps = steps;
    const n = hazards.length;
    this.n = n;
    this.hx = new Float64Array(steps * n);
    this.hy = new Float64Array(steps * n);
    this.clear2 = new Float64Array(n);
    this.mx = new Float64Array(steps);
    this.my = new Float64Array(steps);
    this.mClear2 = mClear * mClear;
    const tmp: Walker = { x: 0, y: 0, vx: 0, vy: 0 };
    for (let i = 0; i < n; i++) {
      const c = hazards[i].clear;
      this.clear2[i] = c * c;
    }
    for (let k = 0; k < steps; k++) {
      const t = t0 + k * dt;
      mother(t, tmp);
      this.mx[k] = tmp.x;
      this.my[k] = tmp.y;
      for (let i = 0; i < n; i++) {
        const idx = k * n + i;
        if (hazards[i].at(t, tmp)) {
          this.hx[idx] = tmp.x;
          this.hy[idx] = tmp.y;
        } else {
          this.hx[idx] = Number.NaN;
          this.hy[idx] = Number.NaN;
        }
      }
    }
  }

  gap(k: number, x: number, y: number): number {
    let best = Number.POSITIVE_INFINITY;
    const n = this.n;
    const base = k * n;
    for (let i = 0; i < n; i++) {
      const hx = this.hx[base + i];
      if (Number.isNaN(hx)) {
        continue;
      }
      const dx = x - hx;
      const dy = y - this.hy[base + i];
      const g = Math.sqrt(dx * dx + dy * dy) - Math.sqrt(this.clear2[i]);
      if (g < best) {
        best = g;
      }
    }
    const mdx = x - this.mx[k];
    const mdy = y - this.my[k];
    const mg = Math.sqrt(mdx * mdx + mdy * mdy) - Math.sqrt(this.mClear2);
    return mg < best ? mg : best;
  }

  safe(k: number, x: number, y: number): boolean {
    const n = this.n;
    const base = k * n;
    for (let i = 0; i < n; i++) {
      const hx = this.hx[base + i];
      if (Number.isNaN(hx)) {
        continue;
      }
      const dx = x - hx;
      const dy = y - this.hy[base + i];
      if (dx * dx + dy * dy < this.clear2[i]) {
        return false;
      }
    }
    const mdx = x - this.mx[k];
    const mdy = y - this.my[k];
    return mdx * mdx + mdy * mdy >= this.mClear2;
  }
}

export function dishSd(x: number, y: number, hw: number, hh: number, rc: number): number {
  const qx = Math.abs(x) - (hw - rc);
  const qy = Math.abs(y) - (hh - rc);
  const ox = qx > 0 ? qx : 0;
  const oy = qy > 0 ? qy : 0;
  return Math.sqrt(ox * ox + oy * oy) + Math.min(Math.max(qx, qy), 0) - rc;
}

export function dishClamp(w: Walker, hw: number, hh: number, rc: number, inset: number): boolean {
  const iw = hw - inset;
  const ih = hh - inset;
  const ir = Math.max(1, rc - inset);
  const cx = iw - ir;
  const cy = ih - ir;
  const ax = Math.abs(w.x);
  const ay = Math.abs(w.y);
  if (ax > cx && ay > cy) {
    const sx = w.x < 0 ? -cx : cx;
    const sy = w.y < 0 ? -cy : cy;
    const dx = w.x - sx;
    const dy = w.y - sy;
    const d = Math.sqrt(dx * dx + dy * dy);
    if (d <= ir) {
      return false;
    }
    const nx = dx / d;
    const ny = dy / d;
    w.x = sx + nx * ir;
    w.y = sy + ny * ir;
    const vn = w.vx * nx + w.vy * ny;
    if (vn > 0) {
      w.vx -= vn * nx;
      w.vy -= vn * ny;
    }
    return true;
  }
  let hit = false;
  if (ax > iw) {
    w.x = w.x < 0 ? -iw : iw;
    if (w.vx * w.x > 0) {
      w.vx = 0;
    }
    hit = true;
  }
  if (ay > ih) {
    w.y = w.y < 0 ? -ih : ih;
    if (w.vy * w.y > 0) {
      w.vy = 0;
    }
    hit = true;
  }
  return hit;
}

const HEADS: ReadonlyArray<readonly [number, number]> = (() => {
  const out: Array<readonly [number, number]> = [[0, 0]];
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2;
    out.push([Math.cos(a), Math.sin(a)]);
  }
  return out;
})();

export function routeHeads(): ReadonlyArray<readonly [number, number]> {
  return HEADS;
}

export function walk(
  f: C3Field,
  s: Walker,
  k0: number,
  k1: number,
  tx: number,
  ty: number,
  o: RouteOpts,
): boolean {
  const a = 1 - Math.exp(-o.accel * f.dt);
  const end = Math.min(k1, f.steps - 1);
  for (let k = k0; k < end; k++) {
    s.vx += (tx - s.vx) * a;
    s.vy += (ty - s.vy) * a;
    s.x += s.vx * f.dt;
    s.y += s.vy * f.dt;
    dishClamp(s, o.hw, o.hh, o.rc, o.bodyR);
    if (!f.safe(k + 1, s.x, s.y)) {
      return false;
    }
  }
  return true;
}

export function walkGap(
  f: C3Field,
  s: Walker,
  k0: number,
  k1: number,
  tx: number,
  ty: number,
  o: RouteOpts,
): number {
  const a = 1 - Math.exp(-o.accel * f.dt);
  const end = Math.min(k1, f.steps - 1);
  let best = Number.POSITIVE_INFINITY;
  for (let k = k0; k < end; k++) {
    s.vx += (tx - s.vx) * a;
    s.vy += (ty - s.vy) * a;
    s.x += s.vx * f.dt;
    s.y += s.vy * f.dt;
    dishClamp(s, o.hw, o.hh, o.rc, o.bodyR);
    const g = f.gap(k + 1, s.x, s.y);
    if (g < best) {
      best = g;
      if (g < 0) {
        return g;
      }
    }
  }
  return best;
}

export function routeExists(f: C3Field, start: Walker, o: RouteOpts): boolean {
  if (!f.safe(0, start.x, start.y)) {
    return false;
  }
  const s0: Walker = { ...start };
  const kr = Math.round(o.react / f.dt);
  if (!walk(f, s0, 0, kr, start.vx, start.vy, o)) {
    return false;
  }
  const last = f.steps - 1;
  if (kr >= last) {
    return true;
  }
  const legs = [kr + Math.round(0.35 / f.dt), kr + Math.round(0.7 / f.dt)];
  for (const [hx, hy] of HEADS) {
    const s1: Walker = { ...s0 };
    let k = kr;
    for (const k1 of legs) {
      const stop = Math.min(k1, last);
      if (!walk(f, s1, k, stop, hx * o.speed, hy * o.speed, o)) {
        break;
      }
      k = stop;
      if (k >= last) {
        return true;
      }
      for (const [gx, gy] of HEADS) {
        const s2: Walker = { ...s1 };
        if (walk(f, s2, k, last, gx * o.speed, gy * o.speed, o)) {
          return true;
        }
      }
    }
  }
  return false;
}
