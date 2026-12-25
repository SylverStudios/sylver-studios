import { Texture } from "pixi.js";
import { ghostPlate, guardShape, icon, joinedPlate, plate, text } from "./art.ts";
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
export const plateTexture = (kind: Plate, picture: IconName) =>
  keep(`plate ${kind} ${picture}`, () => plate(kind, picture));
export const ghostTexture = (kind: Plate, picture: IconName) =>
  keep(`ghost ${kind} ${picture}`, () => ghostPlate(kind, picture));
export const guardTexture = (scale: number) => keep(`guard ${scale}`, () => guardShape(scale));
export const joinedTexture = (low: IconName, high: IconName, apart: number) =>
  keep(`joined ${low} ${high} ${apart}`, () => joinedPlate(low, high, apart));
export const textTexture = (content: string, color: string) =>
  keep(`text ${content} ${color}`, () => text(content, color));
