/** The few ways of putting pixels down that the lane, the pads, the list and the room all share. */
import { text } from "../../downbeat-live/src/art.ts";
import type { Button } from "./combos.ts";

export const COLOUR: Record<Button, string> = { F: "#3cc7b2", J: "#f5b835" };
export const INK = "#120d1f";
export const NIGHT = "#1a1330";
export const DUSK = "#3d2f6b";
export const HAZE = "#8776b8";
export const BONE = "#f7efd8";
export const LIGHT = "#ffe680";
export const RED = "#d9414d";

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export function rect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  colour: string,
  alpha = 1,
) {
  if (w <= 0 || h <= 0 || alpha <= 0) {
    return;
  }
  ctx.globalAlpha = Math.min(1, alpha);
  ctx.fillStyle = colour;
  ctx.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h));
  ctx.globalAlpha = 1;
}

export function frame(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  colour: string,
  alpha = 1,
) {
  rect(ctx, x + 1, y, w - 2, 1, colour, alpha);
  rect(ctx, x + 1, y + h - 1, w - 2, 1, colour, alpha);
  rect(ctx, x, y + 1, 1, h - 2, colour, alpha);
  rect(ctx, x + w - 1, y + 1, 1, h - 2, colour, alpha);
}

/** Centred on x, y. */
export function stamp(
  ctx: CanvasRenderingContext2D,
  image: HTMLCanvasElement,
  x: number,
  y: number,
  scale = 1,
  alpha = 1,
) {
  if (alpha <= 0) {
    return;
  }
  ctx.globalAlpha = Math.min(1, alpha);
  ctx.drawImage(
    image,
    Math.round(x - (image.width * scale) / 2),
    Math.round(y - (image.height * scale) / 2),
    image.width * scale,
    image.height * scale,
  );
  ctx.globalAlpha = 1;
}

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
