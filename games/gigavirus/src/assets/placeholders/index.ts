import { BACKGROUNDS } from "./bg.ts";
import { BOSS } from "./boss.ts";
import type { Sheet } from "./core.ts";
import { CORTEX } from "./cortex.ts";
import { CREATURES } from "./creatures.ts";
import { GENES } from "./genes.ts";
import { ICONS } from "./icons.ts";
import { PLAYER } from "./player.ts";
import { STRAINS } from "./strains.ts";
import { UI } from "./ui.ts";
import { VEIN } from "./vein.ts";

export interface PlaceholderArt {
  canvas: HTMLCanvasElement;
  frameWidth: number;
  frameHeight: number;
  frames: number;
  fps: number;
  loop: boolean;
  bodyRadius: number;
}

const GENERATORS = new Map<string, () => Sheet>(
  Object.entries({
    ...PLAYER,
    ...STRAINS,
    ...CREATURES,
    ...CORTEX,
    ...BOSS,
    ...BACKGROUNDS,
    ...VEIN,
    ...UI,
    ...ICONS,
    ...GENES,
  }),
);

export const PLACEHOLDER_KEYS: ReadonlyArray<string> = Object.freeze([...GENERATORS.keys()]);

export function drawPlaceholder(key: string): PlaceholderArt | null {
  const generate = GENERATORS.get(key);
  if (!generate) {
    return null;
  }
  const sheet = generate();
  const first = sheet.frames[0];
  const fw = first.w;
  const fh = first.h;
  const canvas = document.createElement("canvas");
  canvas.width = fw * sheet.frames.length;
  canvas.height = fh;
  const ctx = canvas.getContext("2d")!;
  const image = ctx.createImageData(canvas.width, fh);
  const out = new Uint32Array(image.data.buffer);
  sheet.frames.forEach((frame, f) => {
    for (let y = 0; y < fh; y++) {
      const row = y * canvas.width + f * fw;
      for (let x = 0; x < fw; x++) {
        const c = frame.px[y * fw + x];
        if (c !== 0) {
          out[row + x] =
            ((c & 0xff_00_00_00) | ((c & 0xff) << 16) | (c & 0xff_00) | ((c >>> 16) & 0xff)) >>> 0;
        }
      }
    }
  });
  ctx.putImageData(image, 0, 0);
  return {
    canvas,
    frameWidth: fw,
    frameHeight: fh,
    frames: sheet.frames.length,
    fps: sheet.fps,
    loop: sheet.loop,
    bodyRadius: sheet.bodyRadius,
  };
}
