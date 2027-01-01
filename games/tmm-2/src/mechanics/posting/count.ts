import type Phaser from "phaser";
import { PALETTE } from "../../art/art.ts";

/** As tall as its strip of the screen has room for, and narrow, so that seven fit beside the moon on any phone. Each row is one digit, as in `small-print.ts`. */
const DIGITS = new Map(
  Object.entries({
    0: "7555557",
    1: "2622227",
    2: "7117447",
    3: "7117117",
    4: "5557111",
    5: "7447117",
    6: "7447557",
    7: "7111222",
    8: "7557557",
    9: "7557117",
    "/": "1112444",
  }),
);
const ADVANCE = 4;
/** A crescent of five by seven. */
const MOON = ["..##.", ".##..", "##...", "##...", "##...", ".##.#", "..##."];
/** The strip along the top of the screen that it has to itself, and the draft begins under it. */
export const STRIP = 12;
const COLORS = { typed: 0xff_ff_ff, goal: 0x8e_9a_ad, ready: PALETTE.gold };

/** How many letters he has typed, and how many he is typing toward. */
export interface Count {
  typed: number;
  goal: number;
}

/** "60/140", with its left top corner there. All gold once the post can be sent. */
export function drawCount(
  to: Phaser.GameObjects.Graphics,
  { typed, goal }: Count,
  { x, y, ready }: { x: number; y: number; ready: boolean },
): void {
  const digits = `${typed}`.length;
  Array.from(`${typed}/${goal}`).forEach((sign, i) => {
    const rows = DIGITS.get(sign) ?? "";
    to.fillStyle(ready ? COLORS.ready : i < digits ? COLORS.typed : COLORS.goal);
    Array.from(rows).forEach((row, down) => {
      for (let dot = 0; dot < 3; dot++) {
        if (Number(row) & (4 >> dot)) {
          to.fillRect(x + i * ADVANCE + dot, y + down, 1, 1);
        }
      }
    });
  });
}

/** What he sends at night pays double. Its right top corner is there. */
export function drawMoon(to: Phaser.GameObjects.Graphics, right: number, y: number): void {
  to.fillStyle(PALETTE.gold);
  MOON.forEach((row, down) => {
    Array.from(row).forEach((dot, across) => {
      if (dot === "#") {
        to.fillRect(right - row.length + across, y + down, 1, 1);
      }
    });
  });
}
