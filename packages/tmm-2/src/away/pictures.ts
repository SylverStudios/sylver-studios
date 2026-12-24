import type Phaser from "phaser";
import { THINGS } from "./facts.ts";

/** Pictures this game shares with the usual one, by the same names. */
const BORROWED = new Set(["grand-hyatt", "casino", "shuttle", "mar-a-lago"]);

/** How a thing looks on the map, and on its button. */
export const onMap = (art: string): string => (BORROWED.has(art) ? art : `away/${art}`);
export const inShop = (art: string) => ({
  icon: `${onMap(art)}-shop`,
  smallIcon: onMap(art),
});

/** How a thing looks up close. One without a large picture of its own has the shop's, twice the size. */
export function upClose({ textures }: Phaser.Scene, art: string): { key: string; scale: number } {
  const key = `away/${art}-big`;
  return textures.exists(key) ? { key, scale: 1 } : { key: inShop(art).icon, scale: 2 };
}

export function preloadAway(scene: Phaser.Scene): void {
  const things = new Set(THINGS.map(({ art }) => art).filter((art) => !BORROWED.has(art)));
  const keys = [
    "away/new-york",
    "away/new-york-lit",
    "away/east-coast",
    "away/east-coast-lit",
    ...[...things].flatMap((art) => [`away/${art}`, `away/${art}-shop`]),
  ];
  for (const key of keys) {
    scene.load.image(key, `art/${key}.png`);
  }
}
