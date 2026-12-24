import type Phaser from "phaser";
import { THINGS } from "./facts.ts";

/** How a thing looks on the map, on its button, and up close. */
export const onMap = (art: string): string => `away/${art}`;
export const inShop = (art: string) => ({
  icon: `${onMap(art)}-shop`,
  smallIcon: onMap(art),
});
export const upClose = (art: string): string => `${onMap(art)}-big`;

export function preloadAway(scene: Phaser.Scene): void {
  const keys = [
    "away/new-york",
    "away/new-york-lit",
    "away/east-coast",
    "away/east-coast-lit",
    ...THINGS.flatMap(({ art }) => [onMap(art), inShop(art).icon, upClose(art)]),
  ];
  for (const key of keys) {
    scene.load.image(key, `art/${key}.png`);
  }
}
