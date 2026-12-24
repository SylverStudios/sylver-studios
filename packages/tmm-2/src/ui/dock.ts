import type Phaser from "phaser";
import { dockKey, FIRST_LOOK } from "../art/looks.ts";
import type { EraId } from "../economy/eras.ts";
import type { Rect } from "../layout.ts";
import { DEPTH } from "../juice/juice.ts";
import type { Tips } from "./tips.ts";

export interface DockButton {
  /** Frame of the "dock" sheet, with the switched-off one right after it. */
  frame: number;
  isOn: () => boolean;
  press: () => void;
}

const STEP = 20;

/** The row of small buttons that never goes away. */
export class Dock {
  private readonly buttons: ReadonlyArray<{ image: Phaser.GameObjects.Image; def: DockButton }>;

  constructor(scene: Phaser.Scene, tips: Tips, buttons: ReadonlyArray<DockButton>) {
    this.buttons = buttons.map((def) => {
      const image = scene.add
        .image(0, 0, dockKey(FIRST_LOOK))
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
      return { image, def };
    });
    this.refresh();
  }

  place({ x, y, height }: Rect): void {
    this.buttons.forEach(({ image }, i) =>
      image.setPosition(x + 9 + i * STEP, Math.round(y + height / 2)),
    );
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
