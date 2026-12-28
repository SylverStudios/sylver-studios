import type Phaser from "phaser";
import { dockKey, FIRST_LOOK } from "../art/looks.ts";
import type { EraId } from "../economy/eras.ts";
import { dockButton } from "../layout.ts";
import type { Rect } from "../layout.ts";
import { DEPTH } from "../juice/juice.ts";
import type { Tip } from "../content/tips.ts";
import type { Tips } from "./tips.ts";

export interface DockButton {
  /** Frame of the "dock" sheet, with the switched-off one right after it. */
  frame: number;
  isOn: () => boolean;
  press: () => void;
  /** For a button that no mechanic explains. */
  tip?: Tip;
}

/** The row of small buttons that never goes away. */
export class Dock {
  private readonly buttons: ReadonlyArray<{
    image: Phaser.GameObjects.Image;
    zone: Phaser.GameObjects.Zone;
    def: DockButton;
  }>;

  private spot: Rect = { x: 0, y: 0, width: 0, height: 0 };

  constructor(scene: Phaser.Scene, tips: Tips, buttons: ReadonlyArray<DockButton>) {
    this.buttons = buttons.map((def) => {
      const image = scene.add.image(0, 0, dockKey(FIRST_LOOK)).setDepth(DEPTH.hud);
      const zone = scene.add
        .zone(0, 0, image.width, image.height)
        .setDepth(DEPTH.hud)
        .setInteractive({ useHandCursor: true })
        .on("pointerdown", (pointer: Phaser.Input.Pointer) => {
          tips.tap(pointer, () => {
            def.press();
            this.refresh();
          });
          scene.tweens.killTweensOf(image);
          image.setScale(1.4);
          scene.tweens.add({ targets: image, scale: 1, duration: 300, ease: "Back.easeOut" });
        });
      return { image, zone, def };
    });
    buttons.forEach(({ tip }, i) => {
      if (tip) {
        tips.add({ bounds: () => dockButton(this.spot, i), tip: () => tip, press: true });
      }
    });
    this.refresh();
  }

  /** What answers to a press on each of them. */
  get zones(): ReadonlyArray<Phaser.GameObjects.Zone> {
    return this.buttons.map(({ zone }) => zone);
  }

  place(spot: Rect): void {
    this.spot = spot;
    this.buttons.forEach(({ image, zone }, i) => {
      const { x, y, width, height } = dockButton(spot, i);
      image.setPosition(x + width / 2, Math.round(y + height / 2));
      zone.copyPosition(image);
    });
  }

  dress(id: EraId): void {
    this.buttons.forEach(({ image }) => image.setTexture(dockKey(id)));
    this.refresh();
  }

  refresh(): void {
    for (const { image, def } of this.buttons) {
      image.setFrame(def.frame + (def.isOn() ? 0 : 1));
    }
  }
}
