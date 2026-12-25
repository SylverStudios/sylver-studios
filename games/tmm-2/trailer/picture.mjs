// Drawing in art pixels, with the game's own fonts and art, and blowing it up without blurring it.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { PNG } from "pngjs";
import { PUBLIC } from "./paths.mjs";

export class Picture {
  constructor(width, height, pixels = new Uint32Array(width * height)) {
    Object.assign(this, { width, height, pixels });
  }

  static load(file) {
    const { width, height, data } = PNG.sync.read(readFileSync(join(PUBLIC, file)));
    return new Picture(
      width,
      height,
      new Uint32Array(data.buffer, data.byteOffset, width * height),
    );
  }

  fill(colour, x = 0, y = 0, width = this.width, height = this.height) {
    const right = Math.min(this.width, x + width);
    for (let row = Math.max(0, y); row < Math.min(this.height, y + height); row++) {
      this.pixels.fill(paint(colour), row * this.width + Math.max(0, x), row * this.width + right);
    }
    return this;
  }

  /** Part of another picture, `scale` times the size. A tint multiplies, as it does in the game. */
  draw(from, x, y, { scale = 1, tint = 0xff_ff_ff, crop } = {}) {
    const { x: left, y: top, width, height } = crop ?? { x: 0, y: 0, ...from };
    for (let down = 0; down < height * scale; down++) {
      const row = y + down;
      if (row < 0 || row >= this.height) {
        continue;
      }
      for (let across = 0; across < width * scale; across++) {
        const column = x + across;
        if (column < 0 || column >= this.width) {
          continue;
        }
        const pixel =
          from.pixels[
            (top + Math.floor(down / scale)) * from.width + left + Math.floor(across / scale)
          ];
        if (pixel >>> 24 > 127) {
          this.pixels[row * this.width + column] = dye(pixel, tint);
        }
      }
    }
    return this;
  }
}

const paint = (rgb) =>
  (0xff_00_00_00 | ((rgb & 0xff) << 16) | (rgb & 0xff_00) | ((rgb >> 16) & 0xff)) >>> 0;

function dye(pixel, tint) {
  if (tint === 0xff_ff_ff) {
    return pixel;
  }
  const red = ((pixel & 0xff) * (tint >> 16)) / 255;
  const green = (((pixel >> 8) & 0xff) * ((tint >> 8) & 0xff)) / 255;
  const blue = (((pixel >> 16) & 0xff) * (tint & 0xff)) / 255;
  return (0xff_00_00_00 | (blue << 16) | (green << 8) | red) >>> 0;
}

const fonts = new Map();
function font(name) {
  if (!fonts.has(name)) {
    const xml = readFileSync(join(PUBLIC, `fonts/${name}.xml`), "utf8");
    const letters = new Map(
      [...xml.matchAll(/<char ([^/]*)\/>/g)].map(([, row]) => {
        const letter = Object.fromEntries(
          [...row.matchAll(/(\w+)="(-?\d+)"/g)].map(([, key, value]) => [key, Number(value)]),
        );
        return [letter.id, letter];
      }),
    );
    const size = Number(/size="(\d+)"/.exec(xml)[1]);
    fonts.set(name, { sheet: Picture.load(`fonts/${name}.png`), letters, size });
  }
  return fonts.get(name);
}

const lettersOf = (words, letters) =>
  [...words].map((letter) => {
    const found = letters.get(letter.codePointAt(0));
    if (!found) {
      throw new Error(`The font has no ${letter}`);
    }
    return found;
  });

export function widthOf(words, name, scale = 1) {
  return lettersOf(words, font(name).letters).reduce((sum, each) => sum + each.xadvance, 0) * scale;
}

/** One line, centred on `x`, with its middle at `y`. */
export function write(picture, words, x, y, { font: name = "cash", scale = 1, tint } = {}) {
  const { sheet, letters, size } = font(name);
  let pen = Math.round(x - widthOf(words, name, scale) / 2);
  const top = Math.round(y - (size * scale) / 2);
  for (const letter of lettersOf(words, letters)) {
    picture.draw(sheet, pen + letter.xoffset * scale, top + letter.yoffset * scale, {
      crop: letter,
      scale,
      tint,
    });
    pen += letter.xadvance * scale;
  }
}

/** The curtain the game opens on, in half light. The numbers are the ones in src/ui/curtain.ts. */
export function curtain(width, height) {
  const picture = new Picture(width, height).fill(0x7a_0c_18);
  const half = Math.round(width / 2);
  for (let x = half % 26; x < width; x += 26) {
    picture.fill(0x9c_12_20, x - 22, 0, 7, height);
    picture.fill(0xb8_1c_2a, x - 20, 0, 2, height);
    picture.fill(0x52_06_10, x - 9, 0, 6, height);
  }
  return new Picture(width, height).draw(picture, 0, 0, { tint: 0xb4_a8_b4 });
}

/** Fills `out` with `picture`, each pixel `scale` across, from (`left`, `top`) in art pixels. */
export function enlarge(picture, out, { scale, x: left, y: top }) {
  const { width, height, pixels } = out;
  const [across, down] = [Math.round(left * scale), Math.round(top * scale)];
  let last = -1;
  for (let y = 0; y < height; y++) {
    const row = Math.floor((y + down) / scale);
    const start = y * width;
    if (row === last) {
      pixels.copyWithin(start, start - width, start);
      continue;
    }
    last = row;
    for (let x = 0; x < width; x++) {
      const column = Math.floor((x + across) / scale);
      const inside = row >= 0 && row < picture.height && column >= 0 && column < picture.width;
      pixels[start + x] = inside ? picture.pixels[row * picture.width + column] : 0xff_00_00_00;
    }
  }
}
