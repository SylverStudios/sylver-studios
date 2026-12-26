/**
 * The pixels. The tank, the archer, the arena and the effects are the main game's atlases, taken
 * from its stage kit at build time. Its icons are imported. The arrows are drawn here, and each
 * environment draws its own target.
 */
import { PAGES, PALETTE } from "virtual:atlas";
import { icon } from "../../downbeat-live/src/art.ts";
import type { Button, Hero } from "./combos.ts";

export type PageName = keyof typeof PAGES;

export function canvas(width: number, height: number) {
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
