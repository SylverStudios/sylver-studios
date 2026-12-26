/**
 * The shared parts draw with a brush, so that a 2D canvas and another game's renderer can both take
 * them. Colours are "#rrggbb" and pictures are small canvases.
 */
import { text } from "../../../downbeat-live/src/art.ts";

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}
export interface Brush {
  rect(x: number, y: number, w: number, h: number, colour: string, alpha?: number): void;
  /** Centred on x, y. */
  image(picture: HTMLCanvasElement, x: number, y: number, scale?: number, alpha?: number): void;
}

export const INK = "#120d1f";
export const NIGHT = "#1a1330";
export const DUSK = "#3d2f6b";
export const HAZE = "#8776b8";
export const BONE = "#f7efd8";
export const LIGHT = "#ffe680";
export const RED = "#d9414d";
export const WHITE = "#ffffff";

/** A hollow box, one unit thick. */
export function frame(
  brush: Brush,
  x: number,
  y: number,
  w: number,
  h: number,
  colour: string,
  alpha = 1,
) {
  brush.rect(x + 1, y, w - 2, 1, colour, alpha);
  brush.rect(x + 1, y + h - 1, w - 2, 1, colour, alpha);
  brush.rect(x, y + 1, 1, h - 2, colour, alpha);
  brush.rect(x + w - 1, y + 1, 1, h - 2, colour, alpha);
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
