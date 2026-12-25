import Phaser from "phaser";
import { CAP_PX } from "./bodyFloor.ts";

interface Face {
  family: string;
  url: string;
}

const FACE: Face = { family: "GigaPixel", url: "fonts/Jersey20-Regular-ascii.woff2" };
export const FONT = "px";
export const FONT_OUTLINE = "px-o";
export const FONT_BOLD = FONT;
export const FONT_BOLD_OUTLINE = FONT_OUTLINE;
export const FONT_SIZE = 34;
export const LINE_HEIGHT = 28;
const CAP_PER_UI = 8.8;
export const TEXT_PITCH = CAP_PER_UI / CAP_PX;
const BASELINE = 23;
const DIGITS = "0123456789";
const CHARSET =
  " !\"#$%&'()*+,-./0123456789:;<=>?@ABCDEFGHIJKLMNOPQRSTUVWXYZ[\\]^_`abcdefghijklmnopqrstuvwxyz{|}~";

export async function loadFonts(): Promise<boolean> {
  try {
    const face = new FontFace(FACE.family, `url(${FACE.url})`);
    document.fonts.add(await face.load());
    return true;
  } catch {
    return false;
  }
}

interface Glyph {
  code: number;
  x: number;
  y: number;
  w: number;
  h: number;
  advance: number;
}

interface Raster {
  canvas: HTMLCanvasElement;
  glyphs: Array<Glyph>;
}

function chars(text: string): Array<string> {
  const out: Array<string> = [];
  for (let i = 0; i < text.length; i++) {
    out.push(text.charAt(i));
  }
  return out;
}

function rasterize(face: Face, outline: boolean): Raster {
  const pad = outline ? 1 : 0;
  const measure = document.createElement("canvas").getContext("2d");
  if (!measure) {
    throw new Error("2d canvas unavailable");
  }
  measure.font = `${FONT_SIZE}px ${face.family}, monospace`;
  const cellH = LINE_HEIGHT + pad * 2;
  const cols = 16;
  const advances = chars(CHARSET).map((ch) =>
    Math.max(1, Math.round(measure.measureText(ch).width)),
  );
  const tab = Math.max(...chars(DIGITS).map((ch) => advances[CHARSET.indexOf(ch)] ?? 1));
  const cellW = Math.max(...advances) + pad * 2 + 2;
  const rows = Math.ceil(CHARSET.length / cols);
  const canvas = document.createElement("canvas");
  canvas.width = cols * cellW;
  canvas.height = rows * cellH;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) {
    throw new Error("2d canvas unavailable");
  }
  ctx.font = measure.font;
  ctx.textBaseline = "alphabetic";
  ctx.fillStyle = "#ffffff";
  const glyphs: Array<Glyph> = [];
  chars(CHARSET).forEach((ch, i) => {
    const col = i % cols;
    const row = Math.floor(i / cols);
    const x = col * cellW;
    const y = row * cellH;
    const digit = DIGITS.includes(ch);
    const advance = digit ? tab : (advances[i] ?? 4);
    const dx = digit ? Math.floor((tab - (advances[i] ?? tab)) / 2) : 0;
    ctx.fillText(ch, x + pad + 1 + dx, y + pad + BASELINE);
    glyphs.push({
      code: ch.charCodeAt(0),
      x,
      y,
      w: cellW,
      h: cellH,
      advance,
    });
  });
  const img = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const d = img.data;
  const W = canvas.width;
  const H = canvas.height;
  const solid = new Uint8Array(W * H);
  for (let i = 0; i < W * H; i++) {
    solid[i] = (d[i * 4 + 3] ?? 0) >= 110 ? 1 : 0;
  }
  for (let i = 0; i < W * H; i++) {
    const on = solid[i] === 1;
    d[i * 4] = 255;
    d[i * 4 + 1] = 255;
    d[i * 4 + 2] = 255;
    d[i * 4 + 3] = on ? 255 : 0;
  }
  if (outline) {
    for (let y = 1; y < H; y++) {
      for (let x = 1; x < W; x++) {
        const i = y * W + x;
        if (solid[i] === 0 && solid[i - W - 1] === 1) {
          d[i * 4] = 8;
          d[i * 4 + 1] = 14;
          d[i * 4 + 2] = 20;
          d[i * 4 + 3] = 255;
        }
      }
    }
  }
  ctx.putImageData(img, 0, 0);
  return { canvas, glyphs };
}

function register(scene: Phaser.Scene, key: string, face: Face, outline: boolean): void {
  if (scene.cache.bitmapFont.exists(key)) {
    return;
  }
  const { canvas, glyphs } = rasterize(face, outline);
  const texKey = `__font_${key}`;
  const tex = scene.textures.addCanvas(texKey, canvas);
  if (!tex) {
    return;
  }
  tex.setFilter(Phaser.Textures.FilterMode.NEAREST);
  const W = canvas.width;
  const H = canvas.height;
  const pad = outline ? 1 : 0;
  const chars: Phaser.Types.GameObjects.BitmapText.BitmapFontData["chars"] = {};
  for (const g of glyphs) {
    const entry: Phaser.Types.GameObjects.BitmapText.BitmapFontCharacterData = {
      x: g.x,
      y: g.y,
      width: g.w,
      height: g.h,
      centerX: Math.floor(g.w / 2),
      centerY: Math.floor(g.h / 2),
      xOffset: -pad - 1,
      yOffset: -pad,
      u0: g.x / W,
      v0: 1 - g.y / H,
      u1: (g.x + g.w) / W,
      v1: 1 - (g.y + g.h) / H,
      data: {},
      kerning: {},
    };
    chars[g.code] = Object.assign(entry, { xAdvance: g.advance });
    tex.add(String.fromCharCode(g.code), 0, g.x, g.y, g.w, g.h);
  }
  const data: Phaser.Types.GameObjects.BitmapText.BitmapFontData = {
    font: key,
    size: FONT_SIZE,
    lineHeight: LINE_HEIGHT,
    retroFont: true,
    chars,
  };
  scene.cache.bitmapFont.add(key, { data, texture: texKey, frame: null });
}

export function registerBitmapFonts(scene: Phaser.Scene): void {
  register(scene, FONT, FACE, false);
  register(scene, FONT_OUTLINE, FACE, true);
}
