import type Phaser from "phaser";
import { FONT_SIZE, PALETTE } from "../../art/art.ts";
import type { FontKey } from "../../art/art.ts";
import type { Rect } from "../../layout.ts";
import { PAPER } from "./sheet.ts";

const TOOTH = { every: 4, wide: 2, deep: 2 };
const EDGE = 0xe4_dc_c8;

/** A length of receipt paper, with teeth where it has been cut: always at the foot, and at the top once it is loose. */
export function cutPaper(
  g: Phaser.GameObjects.Graphics,
  { x, y, width, height }: Rect,
  loose = false,
): void {
  g.fillStyle(0, 0.32)
    .fillRect(x + 3, y + 3, width, height)
    .fillStyle(PALETTE.ink)
    .fillRect(x - 1, y, width + 2, height + 1);
  const teeth = (out: number, wide: number, deep: number): void => {
    for (let at = x; at < x + width; at += TOOTH.every) {
      g.fillRect(at - out, y + height, wide, deep);
      if (loose) {
        g.fillRect(at - out, y - deep, wide, deep);
      }
    }
  };
  teeth(1, TOOTH.wide + 2, TOOTH.deep + 1);
  g.fillStyle(PAPER).fillRect(x, y, width, height);
  teeth(0, TOOTH.wide, TOOTH.deep);
  g.fillStyle(EDGE)
    .fillRect(x, y, 1, height)
    .fillRect(x + width - 1, y, 1, height);
}

/** Where it is to be torn. */
export function perforate(
  g: Phaser.GameObjects.Graphics,
  { x, y, width }: Pick<Rect, "x" | "y" | "width">,
  color: number,
): void {
  g.fillStyle(color);
  for (let at = 2; at < width - 2; at += 5) {
    g.fillRect(x + at, y, 3, 1);
  }
}

/** One line on it. `end` is for one that ends at x. */
export const write = (
  scene: Phaser.Scene,
  at: { x: number; y: number; end?: boolean },
  font: FontKey,
  color: number,
  words: string,
): Phaser.GameObjects.BitmapText =>
  scene.add
    .bitmapText(at.x, at.y, font, words, FONT_SIZE[font])
    .setTint(color)
    .setOrigin(at.end ? 1 : 0, 0);
