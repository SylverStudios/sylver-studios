export type Color = number;

export const CLEAR: Color = 0;

export function rgb(hex: string): Color {
  return (0xff_00_00_00 | Number.parseInt(hex.slice(1), 16)) >>> 0;
}

export function ramp(...hexes: Array<string>): Array<Color> {
  return hexes.map(rgb);
}

export function alphaOf(c: Color): number {
  return c >>> 24;
}

export function withAlpha(c: Color, alpha: number): Color {
  return (((Math.round(clamp(alpha, 0, 1) * 255) & 0xff) << 24) | (c & 0xff_ff_ff)) >>> 0;
}

export function mix(a: Color, b: Color, t: number): Color {
  const ch = (shift: number): number => {
    const x = (a >>> shift) & 0xff;
    const y = (b >>> shift) & 0xff;
    return Math.round(x + (y - x) * t) & 0xff;
  };
  return ((0xff << 24) | (ch(16) << 16) | (ch(8) << 8) | ch(0)) >>> 0;
}

export function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

export function smoothstep(e0: number, e1: number, x: number): number {
  const t = clamp((x - e0) / (e1 - e0), 0, 1);
  return t * t * (3 - 2 * t);
}

export class Raster {
  readonly w: number;
  readonly h: number;
  readonly px: Uint32Array;

  constructor(w: number, h: number) {
    this.w = w;
    this.h = h;
    this.px = new Uint32Array(w * h);
  }

  has(x: number, y: number): boolean {
    return x >= 0 && y >= 0 && x < this.w && y < this.h;
  }

  get(x: number, y: number): Color {
    return this.has(x, y) ? this.px[y * this.w + x] : CLEAR;
  }

  set(x: number, y: number, c: Color): void {
    if (this.has(x, y)) {
      this.px[y * this.w + x] = c;
    }
  }

  solid(x: number, y: number): boolean {
    return this.get(x, y) !== CLEAR;
  }

  paint(fn: (x: number, y: number, current: Color) => Color | undefined): void {
    for (let y = 0; y < this.h; y++) {
      for (let x = 0; x < this.w; x++) {
        const i = y * this.w + x;
        const c = fn(x, y, this.px[i]);
        if (c !== undefined) {
          this.px[i] = c;
        }
      }
    }
  }

  blit(src: Raster, dx: number, dy: number): void {
    for (let y = 0; y < src.h; y++) {
      for (let x = 0; x < src.w; x++) {
        const c = src.px[y * src.w + x];
        if (c !== CLEAR) {
          this.set(dx + x, dy + y, c);
        }
      }
    }
  }

  clone(): Raster {
    const r = new Raster(this.w, this.h);
    r.px.set(this.px);
    return r;
  }

  flipX(): Raster {
    const r = new Raster(this.w, this.h);
    for (let y = 0; y < this.h; y++) {
      for (let x = 0; x < this.w; x++) {
        r.px[y * this.w + x] = this.px[y * this.w + (this.w - 1 - x)]!;
      }
    }
    return r;
  }
}

export interface Sheet {
  frames: Array<Raster>;
  fps: number;
  loop: boolean;
  bodyRadius: number;
}

export function still(r: Raster, bodyRadius: number): Sheet {
  return { frames: [r], fps: 0, loop: false, bodyRadius };
}

export function animated(
  frames: Array<Raster>,
  fps: number,
  bodyRadius: number,
  loop = true,
): Sheet {
  return { frames, fps, loop, bodyRadius };
}

export function hashString(s: string): number {
  let h = 0x81_1c_9d_c5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01_00_01_93);
  }
  return h >>> 0;
}

export type Rng = () => number;

export function makeRng(seed: number | string): Rng {
  let a = typeof seed === "string" ? hashString(seed) : seed >>> 0;
  return () => {
    a = (a + 0x6d_2b_79_f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4_294_967_296;
  };
}

export function range(rng: Rng, lo: number, hi: number): number {
  return lo + (hi - lo) * rng();
}

const BAYER4 = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];

export function bayer(x: number, y: number): number {
  return (BAYER4[(y & 3) * 4 + (x & 3)] + 0.5) / 16;
}

export class Noise {
  private readonly v: Float32Array;
  private readonly n: number;
  private readonly cell: number;
  private readonly wrap: boolean;

  constructor(seed: number | string, cell: number, extent: number, wrap = false) {
    const rng = makeRng(seed);
    this.cell = cell;
    this.wrap = wrap;
    this.n = wrap ? Math.round(extent / cell) : Math.ceil(extent / cell) + 2;
    this.v = new Float32Array(this.n * this.n);
    for (let i = 0; i < this.v.length; i++) {
      this.v[i] = rng();
    }
  }

  at(x: number, y: number): number {
    const gx = x / this.cell;
    const gy = y / this.cell;
    let x0 = Math.floor(gx);
    let y0 = Math.floor(gy);
    const fx = gx - x0;
    const fy = gy - y0;
    const sx = fx * fx * (3 - 2 * fx);
    const sy = fy * fy * (3 - 2 * fy);
    const n = this.n;
    let x1 = x0 + 1;
    let y1 = y0 + 1;
    if (this.wrap) {
      x0 = ((x0 % n) + n) % n;
      y0 = ((y0 % n) + n) % n;
      x1 = (x0 + 1) % n;
      y1 = (y0 + 1) % n;
    } else {
      x0 = clamp(x0, 0, n - 1);
      y0 = clamp(y0, 0, n - 1);
      x1 = clamp(x1, 0, n - 1);
      y1 = clamp(y1, 0, n - 1);
    }
    const a = this.v[y0 * n + x0];
    const b = this.v[y0 * n + x1];
    const c = this.v[y1 * n + x0];
    const d = this.v[y1 * n + x1];
    return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
  }
}

export function fractal(
  seed: string,
  cells: ReadonlyArray<number>,
  extent: number,
  wrap = false,
): (x: number, y: number) => number {
  const layers = cells.map((c, i) => new Noise(`${seed}:${i}`, c, extent, wrap));
  const total = cells.reduce((sum, _, i) => sum + 0.5 ** i, 0);
  return (x, y) => {
    let sum = 0;
    for (let i = 0; i < layers.length; i++) {
      sum += layers[i].at(x, y) * 0.5 ** i;
    }
    return sum / total;
  };
}
