/** The fight's side of the shared parts: their brush, drawn with its sprites. */
import { Texture } from "pixi.js";
import type { Brush } from "../../downbeat-training/src/groove/brush.ts";
import type { Painter } from "./painter.ts";

export const hex = (colour: number) => `#${colour.toString(16).padStart(6, "0")}`;

const textures = new WeakMap<HTMLCanvasElement, Texture>();
function textureOf(picture: HTMLCanvasElement) {
  let texture = textures.get(picture);
  if (!texture) {
    texture = Texture.from(picture);
    texture.source.scaleMode = "nearest";
    textures.set(picture, texture);
  }
  return texture;
}

export const brushFor = (painter: Painter): Brush => ({
  rect: (x, y, w, h, colour, alpha) =>
    painter.rect(x, y, w, h, Number.parseInt(colour.slice(1), 16), alpha),
  image: (picture, x, y, scale, alpha) => painter.image(textureOf(picture), x, y, { scale, alpha }),
});
