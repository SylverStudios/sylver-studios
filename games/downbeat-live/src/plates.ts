import { Texture } from "pixi.js";
import { icon, text } from "./art.ts";
import type { IconName } from "./art.ts";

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
export const textTexture = (content: string, color: string) =>
  keep(`text ${content} ${color}`, () => text(content, color));
