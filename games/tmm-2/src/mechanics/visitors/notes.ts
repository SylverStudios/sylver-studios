import type Phaser from "phaser";
import { PALETTE } from "../../art/art.ts";
import { DEPTH } from "../../juice/juice.ts";
import type { Rect } from "../../layout.ts";
import { boundsOf } from "../../ui/tips.ts";
import type { Tips } from "../../ui/tips.ts";
import type { Notice } from "./words.ts";

const MOST = 6;
const ROW = 14;

/** What the visitors are doing to the money, listed in the corner of the map. */
export class Notes {
  private readonly plates: Phaser.GameObjects.Graphics;
  private readonly rows: ReadonlyArray<Phaser.GameObjects.BitmapText>;
  private notices: ReadonlyArray<Notice> = [];

  constructor(scene: Phaser.Scene, tips: Tips) {
    this.plates = scene.add.graphics().setDepth(DEPTH.hud);
    this.rows = Array.from({ length: MOST }, () =>
      scene.add.bitmapText(0, 0, "label", "").setDepth(DEPTH.hud).setVisible(false),
    );
    tips.add(
      ...this.rows.map((row, i) => ({
        bounds: () => boundsOf(row),
        tip: () => this.notices[i]?.tip ?? { title: "", body: "" },
      })),
    );
  }

  place({ x, y }: Rect): void {
    this.rows.forEach((row, i) => row.setPosition(x + 17, y + 17 + i * ROW));
  }

  show(notices: ReadonlyArray<Notice>): void {
    this.notices = notices;
    this.plates.clear();
    this.rows.forEach((row, i) => {
      const notice = notices[i];
      row.setVisible(notice !== undefined);
      if (!notice) {
        return;
      }
      if (row.text !== notice.text) {
        row.setText(notice.text);
      }
      row.setTint(notice.good ? PALETTE.gold : PALETTE.red);
      this.plates
        .fillStyle(PALETTE.ink, 0.85)
        .fillRect(row.x - 3, row.y - 3, row.width + 5, ROW - 1);
    });
  }
}
