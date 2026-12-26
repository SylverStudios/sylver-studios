/** Putting pixels on the training room's canvas. */
import type { Brush } from "./groove/brush.ts";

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

/** The canvas as the shared parts see it. */
export const canvasBrush = (ctx: CanvasRenderingContext2D): Brush => ({
  rect: (x, y, w, h, colour, alpha) => rect(ctx, x, y, w, h, colour, alpha),
  image: (picture, x, y, scale, alpha) => stamp(ctx, picture, x, y, scale, alpha),
});
