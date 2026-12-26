import type Phaser from "phaser";
import { PALETTE } from "../art/art.ts";
import { DEPTH } from "../juice/juice.ts";
import type { Rect } from "../layout.ts";
import type { Tips } from "./tips.ts";

/** How far in from each end its arrow is. */
const INSET = 14;

/** A strip that says which part of a list is in sight. Its left half goes up the list, and its right half down. */
export class Turner {
  private readonly plate: Phaser.GameObjects.Rectangle;
  private readonly halves: ReadonlyArray<Phaser.GameObjects.Zone>;
  private readonly arrows: Phaser.GameObjects.Graphics;
  private readonly label: Phaser.GameObjects.BitmapText;
  private area: Rect | null = null;
  private said = "";

  constructor(scene: Phaser.Scene, tips: Tips, turn: (pages: number) => void) {
    this.plate = scene.add.rectangle(0, 0, 10, 10).setOrigin(0).setDepth(DEPTH.shop);
    this.halves = [-1, 1].map((way) =>
      scene.add
        .zone(0, 0, 10, 10)
        .setOrigin(0)
        .setDepth(DEPTH.shop)
        .setInteractive({ useHandCursor: true })
        .on("pointerdown", (pointer: Phaser.Input.Pointer) => tips.tap(pointer, () => turn(way))),
    );
    this.arrows = scene.add.graphics().setDepth(DEPTH.shop);
    this.label = scene.add.bitmapText(0, 0, "label", "").setOrigin(0.5).setDepth(DEPTH.shop);
    this.hide();
  }

  dress(fill: number, trim: number): void {
    this.plate.setFillStyle(fill).setStrokeStyle(1, trim);
  }

  hide(): void {
    this.area = null;
    [this.plate, ...this.halves, this.arrows, this.label].forEach((each) => each.setVisible(false));
  }

  place(area: Rect): void {
    this.area = area;
    this.said = "";
    const half = Math.floor(area.width / 2);
    this.plate.setPosition(area.x, area.y).setSize(area.width, area.height - 1);
    this.halves.forEach((each, i) =>
      each.setPosition(area.x + i * half, area.y).setSize(half, area.height),
    );
    this.label.setPosition(
      Math.round(area.x + area.width / 2),
      Math.round(area.y + area.height / 2),
    );
    [this.plate, ...this.halves, this.arrows, this.label].forEach((each) => each.setVisible(true));
  }

  say(from: number, shown: number, total: number): void {
    const key = `${from + 1}${shown > 1 ? `-${from + shown}` : ""} OF ${total}`;
    if (!this.area || key === this.said) {
      return;
    }
    this.said = key;
    this.label.setText(key);
    const { x, y, width, height } = this.area;
    const middle = Math.floor(y + height / 2);
    this.arrows.clear();
    for (const [at, way, live] of [
      [x + INSET, -1, from > 0],
      [x + width - INSET, 1, from + shown < total],
    ] as const) {
      this.arrows.fillStyle(live ? PALETTE.gold : PALETTE.faded);
      for (let row = 0; row < 4; row++) {
        this.arrows.fillRect(
          at - 3 + row,
          middle + way * (row - 1) - (way < 0 ? 1 : 0),
          7 - row * 2,
          1,
        );
      }
    }
  }
}
