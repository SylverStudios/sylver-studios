import type Phaser from "phaser";
import { PLAYED } from "./balance.ts";
import { CASES, DILEMMAS } from "./dilemmas.ts";
import { THINGS } from "./facts.ts";

/** How a thing looks on the map, on its button, and up close. */
export const onMap = (art: string): string => `away/${art}`;
/** An era's map with everything on it lit, cut into pieces. */
export const litMap = (sheet: string): string => `${onMap(sheet)}-lit`;
export const inShop = (art: string) => ({
  icon: `${onMap(art)}-shop`,
  smallIcon: onMap(art),
});
export const upClose = (art: string): string => `${onMap(art)}-big`;

export function preloadAway(scene: Phaser.Scene): void {
  const keys = [
    ...PLAYED.flatMap(({ sheet }) => [onMap(sheet), litMap(sheet)]),
    ...THINGS.flatMap(({ art }) => [onMap(art), inShop(art).icon, upClose(art)]),
    ...[...CASES, ...DILEMMAS].flatMap(({ art }) =>
      art === undefined ? [] : [inShop(art).icon, upClose(art)],
    ),
  ];
  for (const key of keys) {
    scene.load.image(key, `art/${key}.png`);
  }
  scene.load.spritesheet("press", "art/press.png", { frameWidth: 96, frameHeight: 96 });
}
