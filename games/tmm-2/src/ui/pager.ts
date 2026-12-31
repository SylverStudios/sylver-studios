import type Phaser from "phaser";
import { PALETTE } from "../art/art.ts";
import { markAt } from "./mark.ts";

/** The nearest to a finger's 44 pixels that fits between the tabs and the first line of RECEIPTS. */
const PRESS = { width: 48, height: 20 };

/** "< 1/3 >", ending at `right`. Turning past the last page comes back to the first. A dot says which way there is something new. On paper it is in the paper's inks. Gives back what turns to a page as a press does. */
export function pager(
  scene: Phaser.Scene,
  card: Phaser.GameObjects.Container,
  { right, y }: { right: number; y: number },
  {
    page,
    pages,
    isNew,
    onPaper = false,
  }: {
    page: number;
    pages: number;
    isNew?: { before: boolean; after: boolean };
    onPaper?: boolean;
  },
  turn: (page: number) => void,
): (page: number) => void {
  let now = page;
  const font = onPaper ? "label-plain" : "label";
  const ink = onPaper
    ? { count: PALETTE.brown, arrow: PALETTE.crimson }
    : { count: PALETTE.dim, arrow: PALETTE.gold };
  const print = (x: number, words: string, tint: number) => {
    const text = scene.add.bitmapText(x, y, font, words).setOrigin(0.5, 0).setTint(tint);
    card.add(text);
    return text;
  };
  const place = (): string => `${now + 1}/${pages}`;
  const count = print(right - 34, place(), ink.count);
  const go = (to: number): void => {
    now = to;
    count.setText(place());
    turn(now);
  };
  const arrow = (x: number, words: string, by: number): void => {
    print(x, words, ink.arrow);
    card.add(
      scene.add
        .zone(x, y - 5, PRESS.width, PRESS.height)
        .setOrigin(0.5, 0)
        .setInteractive({ useHandCursor: true })
        .on("pointerdown", () => go((now + by + pages) % pages)),
    );
  };
  arrow(right - 58, "<", -1);
  arrow(right - 10, ">", 1);
  if (isNew?.before) {
    card.add(markAt(scene, right - 66, y));
  }
  if (isNew?.after) {
    card.add(markAt(scene, right, y));
  }
  return go;
}
