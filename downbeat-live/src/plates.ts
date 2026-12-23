import { Texture } from "pixi.js";
import { icon, keycap, plate, text } from "./art.ts";
import type { IconName, Plate } from "./art.ts";

const cache = new Map<string, Texture>();

function keep(name: string, make: () => HTMLCanvasElement) {
  let texture = cache.get(name);
  if (!texture) {
    texture = Texture.from(make());
    texture.source.scaleMode = "nearest";
    cache.set(name, texture);
  }
  return texture;
}

export const iconTexture = (name: IconName) => keep(`icon ${name}`, () => icon(name));
export const plateTexture = (kind: Plate, picture: IconName, ghost = false) =>
  keep(`plate ${kind} ${picture} ${ghost}`, () => plate(kind, picture, ghost));
export const keyTexture = (key: string) => keep(`key ${key}`, () => keycap(key));
export const textTexture = (content: string, color: string) =>
  keep(`text ${content} ${color}`, () => text(content, color));
