import type Phaser from "phaser";
import { CLAIMANTS, THINGS } from "./facts.ts";

/** How a thing looks on the map, and on its button. */
export const onMap = (art: string): string => `away/${art}`;
export const inShop = (art: string) => ({
  icon: `${onMap(art)}-shop`,
  smallIcon: onMap(art),
});

/** How somebody in the line looks. */
export const personKey = (looks: string): string => `away/who-${looks}`;

export const DOORS = { "trust-fund-kid": "away/door-office", casinos: "away/door-casino" } as const;

export function preloadAway(scene: Phaser.Scene): void {
  const keys = [
    "away/new-york",
    "away/new-york-lit",
    "away/east-coast",
    "away/east-coast-lit",
    ...Object.values(DOORS),
    ...THINGS.flatMap(({ art }) => [onMap(art), `${onMap(art)}-shop`, `${onMap(art)}-big`]),
    ...new Set(CLAIMANTS.map(({ looks }) => personKey(looks))),
  ];
  for (const key of keys) {
    scene.load.image(key, `art/${key}.png`);
  }
}
