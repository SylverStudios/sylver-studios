import type Phaser from "phaser";
import { PALETTE } from "../art/art.ts";
import { markAt } from "./mark.ts";

/** "< 1/3 >", ending at `right`. Turning past the last page comes back to the first. A dot says which way there is something new. */
export function pager(
  scene: Phaser.Scene,
  card: Phaser.GameObjects.Container,
  { right, y }: { right: number; y: number },
  {
    page,
    pages,
    isNew,
  }: { page: number; pages: number; isNew?: { before: boolean; after: boolean } },
  turn: (page: number) => void,
): void {
  let now = page;
  const print = (x: number, words: string, tint: number) => {
    const text = scene.add.bitmapText(x, y, "label", words).setOrigin(0.5, 0).setTint(tint);
    card.add(text);
    return text;
  };
  const place = (): string => `${now + 1}/${pages}`;
  const count = print(right - 34, place(), PALETTE.dim);
  const arrow = (x: number, words: string, by: number): void => {
    print(x, words, PALETTE.gold);
    card.add(
      scene.add
        .zone(x, y + 2, 34, 24)
        .setInteractive({ useHandCursor: true })
        .on("pointerdown", () => {
          now = (now + by + pages) % pages;
          count.setText(place());
          turn(now);
        }),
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
}
