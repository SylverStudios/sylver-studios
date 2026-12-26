import type Phaser from "phaser";
import { FRAME, PALETTE } from "../../art/art.ts";
import { PINS } from "../../content/sites.ts";
import type { PropertyId } from "../../economy/balance.ts";
import { DEPTH } from "../../juice/juice.ts";
import type { Rect } from "../../layout.ts";
import type { Tips } from "../../ui/tips.ts";
import type { TableMap } from "../../stage/stage.ts";
import type { Tag } from "./words.ts";

const TALL = 13;
const MOST = 5;
/** Nothing to see. The map only says where a pin is by standing something there. */
const SPOT = "heat-spot";

/** What the cases have done to him: labels on the corner of the map, and ice on a property. */
export class Marks {
  private readonly plates: Phaser.GameObjects.Graphics;
  private readonly ice: Phaser.GameObjects.Graphics;
  private readonly labels: ReadonlyArray<Phaser.GameObjects.BitmapText>;
  private readonly map: TableMap;
  private corner = { x: 0, y: 0 };
  private shown: ReadonlyArray<Tag> = [];

  constructor(scene: Phaser.Scene, map: TableMap, tips: Tips) {
    this.map = map;
    if (!scene.textures.exists(SPOT)) {
      scene.textures.createCanvas(SPOT, 1, 1);
    }
    this.plates = scene.add.graphics().setDepth(DEPTH.pins + 0.85);
    this.ice = scene.add.graphics().setDepth(DEPTH.pins + 0.7);
    this.labels = Array.from({ length: MOST }, () =>
      scene.add
        .bitmapText(0, 0, "label", "")
        .setOrigin(1, 0.5)
        .setDepth(DEPTH.pins + 0.9),
    );
    this.labels.forEach((label, i) =>
      tips.add({
        bounds: () => (this.shown[i] ? label.getBounds() : null),
        tip: () => this.shown[i]!.tip,
      }),
    );
  }

  place({ x, y, width }: Rect): void {
    this.corner = { x: x + width - FRAME.border - 3, y: y + FRAME.border + 3 };
  }

  show(tags: ReadonlyArray<Tag>, frozen: PropertyId | null): void {
    this.shown = tags;
    this.plates.clear();
    this.labels.forEach((label, i) => {
      const tag = tags[i];
      label.setText(tag?.text ?? "");
      if (!tag) {
        return;
      }
      const y = this.corner.y + i * (TALL + 2);
      label.setPosition(this.corner.x - 4, y + TALL / 2);
      const width = label.width + 8;
      this.plates
        .fillStyle(PALETTE.ink)
        .fillRect(this.corner.x - width - 1, y - 1, width + 2, TALL + 2)
        .fillStyle(PALETTE.gold)
        .fillRect(this.corner.x - width, y, width, TALL)
        .fillStyle(tag.colour)
        .fillRect(this.corner.x - width + 1, y + 1, width - 2, TALL - 2);
    });
    this.ice.clear();
    if (frozen) {
      this.freeze(frozen);
    }
  }

  private freeze(id: PropertyId): void {
    const { x, y } = this.map.stamp(`heat-${id}`, SPOT, PINS[id]);
    const left = x - 14;
    const top = y - 27;
    this.ice
      .fillStyle(0x7a_d0_ff, 0.55)
      .fillRect(left, top, 28, 29)
      .fillStyle(0xe8_fb_ff, 0.9)
      .fillRect(left, top, 28, 1)
      .fillRect(left, top, 1, 29)
      .fillRect(left + 4, top + 4, 7, 2)
      .fillRect(left + 4, top + 6, 2, 6)
      .fillRect(left + 19, top + 17, 4, 2)
      .fillStyle(0x2a_7a_c0, 0.9)
      .fillRect(left, top + 28, 28, 1)
      .fillRect(left + 27, top, 1, 29);
    for (const [i, drop] of [5, 3, 6, 2, 4].entries()) {
      this.ice.fillStyle(0xd8_f4_ff, 0.9).fillRect(left + 2 + i * 5, top + 29, 2, drop);
    }
  }
}
