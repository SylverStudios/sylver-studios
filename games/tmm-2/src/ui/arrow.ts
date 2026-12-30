import type Phaser from "phaser";
import { PALETTE } from "../art/art.ts";
import type { Look } from "../art/looks.ts";

/** An arrow and the plate it is on. It says that there is more that way. */
export const ARROW = { width: 20, height: 10 };

/** From the middle of its top. */
function drawArrow(art: Phaser.GameObjects.Graphics, x: number, y: number, way: -1 | 1): void {
  for (const [color, rim] of [
    [PALETTE.ink, 1],
    [PALETTE.gold, 0],
  ] as const) {
    art.fillStyle(color);
    for (let row = 0; row < 5; row++) {
      const half = (way < 0 ? row : 4 - row) + 1;
      art.fillRect(x - half - rim, y + row - rim, (half + rim) * 2, 1 + rim * 2);
    }
  }
}

/** With its plate, from its top left corner. It stands on the news. */
export function drawSign(
  art: Phaser.GameObjects.Graphics,
  x: number,
  y: number,
  way: -1 | 1,
  { tab, plate }: Look,
): void {
  const { width, height } = ARROW;
  art
    .fillStyle(plate.trim)
    .fillRect(x - 1, y - 1, width + 2, height + 2)
    .fillStyle(tab.open)
    .fillRect(x, y, width, height + 1);
  drawArrow(art, x + width / 2, y + (way > 0 ? 3 : 2), way);
}
