/**
 * The pixels. The tank, the archer, the arena and the effects are the main game's atlases, taken
 * from its stage kit at build time. Its icons are imported. The dummy and the arrows are drawn here.
 */
import { PAGES, PALETTE } from "virtual:atlas";
import { icon, text } from "../../downbeat-live/src/art.ts";
import type { Button, Hero } from "./combos.ts";

export type PageName = keyof typeof PAGES;

function canvas(width: number, height: number) {
  const node = document.createElement("canvas");
  node.width = width;
  node.height = height;
  const ctx = node.getContext("2d")!;
  ctx.imageSmoothingEnabled = false;
  return { node, ctx };
}

const atlases = new Map<PageName, { colour: HTMLCanvasElement; white: HTMLCanvasElement }>();

/** The pages are palette indexes, deflated. The browser unpacks them itself, so no code is run. */
async function unpack(name: PageName) {
  const { z, w, h } = PAGES[name];
  const packed = Uint8Array.from(atob(z), (letter) => letter.charCodeAt(0));
  const stream = new Blob([packed]).stream().pipeThrough(new DecompressionStream("deflate-raw"));
  const indexes = new Uint8Array(await new Response(stream).arrayBuffer());
  const colour = canvas(w, h);
  const white = canvas(w, h);
  const pixels = colour.ctx.createImageData(w, h);
  const flat = white.ctx.createImageData(w, h);
  for (let i = 0; i < indexes.length; i++) {
    const at = indexes[i] * 3;
    if (at) {
      pixels.data.set([PALETTE[at], PALETTE[at + 1], PALETTE[at + 2], 255], i * 4);
      flat.data.set([255, 255, 255, 255], i * 4);
    }
  }
  colour.ctx.putImageData(pixels, 0, 0);
  white.ctx.putImageData(flat, 0, 0);
  atlases.set(name, { colour: colour.node, white: white.node });
}

const NAMES = ["shield", "allies", "fx", "foundry.tall", "foundry.wide"] as const;
export const loadArt = () => Promise.all(NAMES.map(unpack));

export function frames(page: PageName, animation: string) {
  return PAGES[page].a[animation];
}

/** A frame of an animation: `t` runs 0..1 and stops at the end, or goes round when looping. */
export function frameAt(page: PageName, animation: string, t: number, loop = false) {
  const list = frames(page, animation);
  const share = loop ? ((t % 1) + 1) % 1 : Math.max(0, Math.min(0.999, t));
  return list[Math.floor(share * list.length)];
}

export interface Look {
  scale?: number;
  flip?: boolean;
  alpha?: number;
  white?: boolean;
  turn?: number;
}

/** Draws a frame with its anchor, usually the feet, at x, y. */
export function sprite(
  ctx: CanvasRenderingContext2D,
  page: PageName,
  frame: number,
  x: number,
  y: number,
  { scale = 1, flip = false, alpha = 1, white = false, turn = 0 }: Look = {},
) {
  const atlas = atlases.get(page);
  if (!atlas || alpha <= 0) {
    return;
  }
  const [left, top, w, h, anchorX, anchorY] = PAGES[page].f[frame];
  ctx.save();
  ctx.globalAlpha = Math.min(1, alpha);
  ctx.translate(Math.round(x), Math.round(y));
  ctx.rotate(turn);
  ctx.scale(flip ? -scale : scale, scale);
  const image = white ? atlas.white : atlas.colour;
  ctx.drawImage(image, left, top, w, h, -anchorX, -anchorY, w, h);
  ctx.restore();
}

/** One animation frame as its own picture, for a menu button. */
export function portrait(page: PageName, animation: string) {
  const frame = frameAt(page, animation, 0);
  const [, , w, h, anchorX, anchorY] = PAGES[page].f[frame];
  const { node, ctx } = canvas(w, h);
  sprite(ctx, page, frame, anchorX, anchorY);
  return node;
}

/* -------------------------------- drawn here ------------------------------ */

const COLOURS = new Map(
  Object.entries({
    k: "#120d1f",
    w: "#f7efd8",
    g: "#f5b835",
    o: "#c47a22",
    b: "#7a4416",
    r: "#d9414d",
    h: "#8776b8",
    t: "#9ff5da",
    l: "#ffe680",
  }),
);

function plot(rows: Array<string>) {
  const { node, ctx } = canvas(rows[0].length, rows.length);
  for (const [y, row] of rows.entries()) {
    for (const [x, code] of Array.from(row).entries()) {
      const colour = COLOURS.get(code);
      if (colour) {
        ctx.fillStyle = colour;
        ctx.fillRect(x, y, 1, 1);
      }
    }
  }
  return node;
}

const OWN = {
  nock: [
    ".........kkk",
    "........kwwk",
    ".......kwwwk",
    "......kbkwk.",
    ".....kbk.k..",
    "....kbk.....",
    "..kkbk......",
    ".krkk.......",
    "krrk........",
    ".krrk.......",
    "..kk........",
  ],
  loose: [
    "...kkk......",
    "..kbbk......",
    "..kwkbk.....",
    "..kw.kbk....",
    "kkkwkkkbkkk.",
    "kbbwbbbbbwwk",
    "kkkwkkkbkkk.",
    "..kw.kbk....",
    "..kwkbk.....",
    "..kbbk......",
    "...kkk......",
  ],
  star: ["..l..", "..l..", "lllll", ".lll.", ".l.l."],
  cymbal: [
    "......kk......",
    ".....kllk.....",
    "...kkggggkk...",
    ".kkggglggggkk.",
    "kgggggggggggok",
    ".kkooooooookk.",
    "...kkkkkkkk...",
    "......kk......",
    "......kk......",
  ],
  learn: [
    "......kk......",
    "....kkwwkk....",
    "..kkwwwwwwkk..",
    "kkwwwwwwwwwwkk",
    "..kkwwwwwwkkgk",
    "...kkkwwkkk.gk",
    "...khhkkhhk.gk",
    "...khhhhhhk.ll",
    "....kkkkkk..ll",
  ],
  check: [
    "..........tt",
    ".........ttt",
    "........ttt.",
    "tt.....ttt..",
    "ttt...ttt...",
    ".ttt.ttt....",
    "..ttttt.....",
    "...ttt......",
    "....t.......",
  ],
};
export type OwnIcon = keyof typeof OWN;

const own = new Map<OwnIcon, HTMLCanvasElement>();
export function ownIcon(name: OwnIcon) {
  let node = own.get(name);
  if (!node) {
    node = plot(OWN[name]);
    own.set(name, node);
  }
  return node;
}

/** The picture for each hero's two buttons. */
export function picture(hero: Hero, button: Button) {
  if (hero === "tank") {
    return icon(button === "F" ? "shield" : "sword");
  }
  return ownIcon(button === "F" ? "nock" : "loose");
}

export const COLOUR: Record<Button, string> = { F: "#3cc7b2", J: "#f5b835" };

const words = new Map<string, HTMLCanvasElement>();
/** Small pixel lettering, the main game's. */
export function lettering(content: string, colour: string) {
  const id = `${content} ${colour}`;
  let node = words.get(id);
  if (!node) {
    node = text(content, colour);
    words.set(id, node);
  }
  return node;
}

type Test = (x: number, y: number) => boolean;
const box =
  (left: number, top: number, w: number, h: number): Test =>
  (x, y) =>
    x >= left && x < left + w && y >= top && y < top + h;
const oval =
  (cx: number, cy: number, rx: number, ry: number): Test =>
  (x, y) =>
    ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 <= 1;
/**
 * A straw training dummy: sack, target, button eyes and a dented bucket. 36 x 56, feet at the
 * bottom middle.
 */
function makeDummy() {
  const { node, ctx } = canvas(36, 56);
  /** A shape with a one pixel outline, lit from the left. */
  const shape = (test: Test, light: string, face: string, shade: string) => {
    for (let y = 0; y < 56; y++) {
      for (let x = 0; x < 36; x++) {
        if (test(x, y)) {
          const edge = [
            [1, 0],
            [-1, 0],
            [0, 1],
            [0, -1],
          ].some(([dx, dy]) => !test(x + dx, y + dy));
          ctx.fillStyle = edge
            ? "#120d1f"
            : !test(x - 3, y)
              ? light
              : !test(x + 4, y + 1)
                ? shade
                : face;
          ctx.fillRect(x, y, 1, 1);
        }
      }
    }
  };
  const wood = ["#a8683a", "#7a4416", "#4a2c1c"] as const;
  const sack = ["#e8c48a", "#c9985c", "#8c5a38"] as const;
  shape(box(15, 34, 6, 22), ...wood);
  shape(box(8, 51, 20, 5), ...wood);
  shape(box(1, 24, 34, 4), ...wood);
  const straw = (cx: number, cy: number, side: number) => {
    ctx.fillStyle = "#f5b835";
    for (const [dx, dy] of [
      [0, -3],
      [1, -2],
      [2, 0],
      [1, 2],
      [0, 3],
      [2, -4],
      [2, 4],
    ]) {
      ctx.fillRect(cx + dx * side, cy + dy, 2, 1);
    }
  };
  straw(2, 25, -1);
  straw(33, 25, 1);
  shape(oval(17.5, 31, 10.5, 12), ...sack);
  shape(box(9, 40, 18, 3), "#8c5a38", "#7a4416", "#4a2c1c");
  for (const [radius, colour] of [
    [6, "#f7efd8"],
    [4, "#d9414d"],
    [2, "#f7efd8"],
  ] as const) {
    ctx.fillStyle = colour;
    for (let y = -radius; y <= radius; y++) {
      const half = Math.floor(Math.sqrt(radius * radius - y * y));
      ctx.fillRect(17 - half, 30 + y, half * 2 + 1, 1);
    }
  }
  shape(oval(17.5, 13, 8.5, 8), ...sack);
  ctx.fillStyle = "#120d1f";
  for (const cx of [14, 21]) {
    for (let i = -1; i <= 1; i++) {
      ctx.fillRect(cx + i, 13 + i, 1, 1);
      ctx.fillRect(cx - i, 13 + i, 1, 1);
    }
  }
  ctx.fillRect(14, 17, 8, 1);
  for (const x of [15, 18, 21]) {
    ctx.fillRect(x, 16, 1, 3);
  }
  shape(box(10, 1, 16, 8), "#c9d4ee", "#8776b8", "#414a74");
  shape(box(8, 8, 20, 3), "#c9d4ee", "#8776b8", "#414a74");
  return node;
}

let dummy: HTMLCanvasElement | null = null;
export function dummyPicture() {
  dummy ??= makeDummy();
  return dummy;
}
