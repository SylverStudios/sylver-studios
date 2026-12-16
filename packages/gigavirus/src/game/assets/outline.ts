export interface OutlineResult {
  canvas: HTMLCanvasElement;
  pad: number;
  radius: number;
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

function markFrame(
  mask: Uint8Array,
  img: Uint8ClampedArray,
  stride: number,
  frame: number,
  frameW: number,
  frameH: number,
  pad: number,
): void {
  const w = frameW + pad * 2;
  for (let y = 0; y < frameH; y++) {
    for (let x = 0; x < frameW; x++) {
      const a = img[(y * stride + frame * frameW + x) * 4 + 3] ?? 0;
      if (a > 96) {
        mask[(y + pad) * w + x + pad] = 1;
      }
    }
  }
}

function ring(src: Uint8Array, w: number, h: number): Uint8Array {
  let mask = erode(dilate(src, w, h, 2), w, h, 2);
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
  const scratch = document.createElement("canvas");
  scratch.width = frameW * frames;
  scratch.height = frameH;
  const sctx = scratch.getContext("2d", { willReadFrequently: true });
  const sheets = perFrame ? frames : 1;
  const canvas = document.createElement("canvas");
  canvas.width = w * sheets;
  canvas.height = h;
  if (!sctx) {
    return { canvas, pad, radius: Math.max(frameW, frameH) / 2 };
  }
  sctx.imageSmoothingEnabled = false;
  sctx.drawImage(source, 0, 0);
  const img = sctx.getImageData(0, 0, scratch.width, scratch.height).data;
  const outlines: Array<Uint8Array> = [];
  if (perFrame) {
    for (let f = 0; f < frames; f++) {
      const mask = new Uint8Array(w * h);
      markFrame(mask, img, scratch.width, f, frameW, frameH, pad);
      outlines.push(ring(mask, w, h));
    }
  } else {
    const mask = new Uint8Array(w * h);
    for (let f = 0; f < frames; f++) {
      markFrame(mask, img, scratch.width, f, frameW, frameH, pad);
    }
    outlines.push(ring(mask, w, h));
  }
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    return { canvas, pad, radius: Math.max(frameW, frameH) / 2 };
  }
  const out = ctx.createImageData(w * sheets, h);
  let area = 0;
  outlines.forEach((outline, f) => {
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        if (outline[y * w + x] !== 1) {
          continue;
        }
        const i = (y * w * sheets + f * w + x) * 4;
        out.data[i] = 255;
        out.data[i + 1] = 255;
        out.data[i + 2] = 255;
        out.data[i + 3] = 255;
        if (f === 0) {
          area++;
        }
      }
    }
  });
  ctx.putImageData(out, 0, 0);
  return { canvas, pad, radius: Math.sqrt(area / Math.PI) };
}
