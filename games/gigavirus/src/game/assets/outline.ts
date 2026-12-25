export interface OutlineResult {
  canvas: HTMLCanvasElement;
  pad: number;
  radius: number;
  radii: Array<number>;
}

function dilate(src: Uint8Array, w: number, h: number, r: number): Uint8Array {
  const out = new Uint8Array(w * h);
  const r2 = r * r + r;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (src[y * w + x] === 1) {
        for (let dy = -r; dy <= r; dy++) {
          const ny = y + dy;
          if (ny < 0 || ny >= h) {
            continue;
          }
          for (let dx = -r; dx <= r; dx++) {
            const nx = x + dx;
            if (nx < 0 || nx >= w || dx * dx + dy * dy > r2) {
              continue;
            }
            out[ny * w + nx] = 1;
          }
        }
      }
    }
  }
  return out;
}

function erode(src: Uint8Array, w: number, h: number, r: number): Uint8Array {
  const inv = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) {
    inv[i] = src[i] === 1 ? 0 : 1;
  }
  const grown = dilate(inv, w, h, r);
  const out = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) {
    out[i] = grown[i] === 1 ? 0 : 1;
  }
  return out;
}

function maskOf(
  img: Uint8ClampedArray,
  stride: number,
  frameW: number,
  frameH: number,
  pad: number,
  frames: ReadonlyArray<number>,
): Uint8Array {
  const w = frameW + pad * 2;
  const h = frameH + pad * 2;
  let mask: Uint8Array = new Uint8Array(w * h);
  for (const f of frames) {
    for (let y = 0; y < frameH; y++) {
      for (let x = 0; x < frameW; x++) {
        const a = img[(y * stride + f * frameW + x) * 4 + 3] ?? 0;
        if (a > 96) {
          mask[(y + pad) * w + x + pad] = 1;
        }
      }
    }
  }
  mask = erode(dilate(mask, w, h, 2), w, h, 2);
  mask = dilate(erode(mask, w, h, 1), w, h, 1);
  return dilate(mask, w, h, 1);
}

export function buildOutline(
  source: CanvasImageSource,
  frameW: number,
  frameH: number,
  frames: number,
  perFrame = false,
): OutlineResult {
  const pad = 3;
  const w = frameW + pad * 2;
  const h = frameH + pad * 2;
  const cells = perFrame ? frames : 1;
  const scratch = document.createElement("canvas");
  scratch.width = frameW * frames;
  scratch.height = frameH;
  const sctx = scratch.getContext("2d", { willReadFrequently: true });
  const canvas = document.createElement("canvas");
  canvas.width = w * cells;
  canvas.height = h;
  const fallback = Math.max(frameW, frameH) / 2;
  if (!sctx) {
    return { canvas, pad, radius: fallback, radii: [] };
  }
  sctx.imageSmoothingEnabled = false;
  sctx.drawImage(source, 0, 0);
  const img = sctx.getImageData(0, 0, scratch.width, scratch.height).data;
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    return { canvas, pad, radius: fallback, radii: [] };
  }
  const all = Array.from({ length: frames }, (_, f) => f);
  const radii: Array<number> = [];
  for (let cell = 0; cell < cells; cell++) {
    const outline = maskOf(img, scratch.width, frameW, frameH, pad, perFrame ? [cell] : all);
    const out = ctx.createImageData(w, h);
    let area = 0;
    for (let i = 0; i < w * h; i++) {
      if (outline[i] === 1) {
        out.data[i * 4] = 255;
        out.data[i * 4 + 1] = 255;
        out.data[i * 4 + 2] = 255;
        out.data[i * 4 + 3] = 255;
        area++;
      }
    }
    ctx.putImageData(out, cell * w, 0);
    radii.push(Math.sqrt(area / Math.PI));
  }
  return { canvas, pad, radius: radii[0] ?? fallback, radii: perFrame ? radii : [] };
}
