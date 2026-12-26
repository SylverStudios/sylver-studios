import { Texture } from "pixi.js";
import { card, ghostPlate, icon, plate, text } from "./art.ts";
import type { IconName } from "./art.ts";
import type { ComboId, Key, KitId, Seat } from "./contract.ts";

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
export const plateTexture = (key: Key, picture: IconName, small = false, seat: Seat = "tank") =>
  keep(`plate ${key} ${picture} ${small} ${seat}`, () => plate(key, picture, small, seat));
export const ghostTexture = (key: Key, picture: IconName, seat: Seat = "tank") =>
  keep(`ghost ${key} ${picture} ${seat}`, () => ghostPlate(key, picture, seat));
export const cardTexture = (kit: KitId, combo: ComboId) =>
  keep(`card ${kit} ${combo}`, () => card(kit, combo));
export const textTexture = (content: string, color: string) =>
  keep(`text ${content} ${color}`, () => text(content, color));
