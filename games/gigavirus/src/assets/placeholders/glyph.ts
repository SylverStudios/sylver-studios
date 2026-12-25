import { CLEAR, Raster, rgb, still } from "./core.ts";
import type { Color, Sheet } from "./core.ts";
import { outlineOutside } from "./shade.ts";
import type { Sdf } from "./shade.ts";

export type Pal = readonly [Color, Color, Color, Color];

export function pal(outline: string, shade: string, base: string, light: string): Pal {
  return [rgb(outline), rgb(shade), rgb(base), rgb(light)];
}

export interface LayerOptions {
  sep?: boolean;
  flat?: boolean;
}

export class Glyph {
  readonly r: Raster;
  private readonly owners = new Map<Color, Color>();

  constructor(w = 32, h = w) {
    this.r = new Raster(w, h);
  }

  add(sdf: Sdf, p: Pal, o: LayerOptions = {}): this {
    const { w, h } = this.r;
    const m = new Uint8Array(w * h);
    for (let by = 0; by < h; by += 4) {
      for (let bx = 0; bx < w; bx += 4) {
        if (sdf(bx + 2, by + 2) > 3.2) {
          continue;
        }
        for (let y = by; y < by + 4 && y < h; y++) {
          for (let x = bx; x < bx + 4 && x < w; x++) {
            if (sdf(x + 0.5, y + 0.5) < 0) {
              m[y * w + x] = 1;
            }
          }
        }
      }
    }
    const px = this.r.px;
    const before = px.slice();
    const at = (x: number, y: number): number =>
      x < 0 || y < 0 || x >= w || y >= h ? 2 : m[y * w + x];
    const other = (x: number, y: number): boolean => at(x, y) === 0 && before[y * w + x] !== CLEAR;
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        if (m[y * w + x] === 0) {
          continue;
        }
        let c = p[2];
        if (!o.flat) {
          if (at(x, y - 1) !== 1 || at(x - 1, y) !== 1) {
            c = p[3];
          } else if (at(x, y + 1) !== 1 || at(x + 1, y) !== 1) {
            c = p[1];
          }
        }
        if (o.sep && (other(x - 1, y) || other(x + 1, y) || other(x, y - 1) || other(x, y + 1))) {
          c = p[0];
        }
        px[y * w + x] = c;
      }
    }
    for (const c of p) {
      this.owners.set(c, p[0]);
    }
    return this;
  }

  cut(sdf: Sdf): this {
    const { w, h } = this.r;
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        if (sdf(x + 0.5, y + 0.5) < 0) {
          this.r.set(x, y, CLEAR);
        }
      }
    }
    return this;
  }

  dot(x: number, y: number, c: Color): this {
    this.r.set(x, y, c);
    return this;
  }

  done(fallback: Color): Raster {
    outlineOutside(this.r, (c) => this.owners.get(c) ?? fallback);
    return this.r;
  }

  sheet(fallback: Color): Sheet {
    return still(this.done(fallback), 0);
  }
}
