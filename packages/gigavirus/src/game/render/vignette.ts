import type Phaser from "phaser";

export interface Crop {
  x: number;
  y: number;
  w: number;
  h: number;
}

const BAND = 16;

/**
 * The parts of a square texture that are not fully transparent, as row bands with
 * the clear middle cut out. A cut keeps one texel of margin so linear filtering
 * never reaches a texel with any alpha.
 */
export function ringCrops(alpha: (x: number, y: number) => number, size: number): Array<Crop> {
  const crops: Array<Crop> = [];
  for (let y0 = 0; y0 < size; y0 += BAND) {
    const y1 = Math.min(size, y0 + BAND);
    let left = 0;
    let right = size;
    let clear = true;
    for (let y = Math.max(0, y0 - 1); y <= Math.min(size - 1, y1) && clear; y++) {
      let lo = -1;
      let hi = -1;
      for (let x = 0; x < size; x++) {
        if (alpha(x, y) === 0) {
          if (lo < 0) {
            lo = x;
          }
          hi = x;
        } else if (lo >= 0) {
          break;
        }
      }
      if (lo < 0) {
        clear = false;
        break;
      }
      left = Math.max(left, lo + 1);
      right = Math.min(right, hi);
    }
    if (!clear || right - left < 1) {
      crops.push({ x: 0, y: y0, w: size, h: y1 - y0 });
      continue;
    }
    crops.push(
      { x: 0, y: y0, w: left, h: y1 - y0 },
      { x: right, y: y0, w: size - right, h: y1 - y0 },
    );
  }
  return crops;
}

/**
 * The screen vignette, drawn only where it tints: its clear middle is left out, so the
 * full-screen blend no longer touches pixels it would leave unchanged.
 */
export class Vignette {
  private readonly pieces: Array<Phaser.GameObjects.Image>;

  constructor(scene: Phaser.Scene, key: string) {
    const frame = scene.textures.getFrame(key);
    const size = frame.width;
    const source = frame.source.image;
    let crops: Array<Crop> = [{ x: 0, y: 0, w: size, h: frame.height }];
    if (source && "getContext" in source && frame.height === size) {
      const data = source.getContext("2d")?.getImageData(0, 0, size, size).data;
      if (data) {
        crops = ringCrops((x, y) => data[(y * size + x) * 4 + 3], size);
      }
    }
    this.pieces = crops.map((c) =>
      scene.add.image(0, 0, key).setOrigin(0, 0).setCrop(c.x, c.y, c.w, c.h),
    );
  }

  get objects(): Array<Phaser.GameObjects.Image> {
    return this.pieces;
  }

  setDisplaySize(w: number, h: number): void {
    for (const p of this.pieces) {
      p.setDisplaySize(w, h);
    }
  }
}
