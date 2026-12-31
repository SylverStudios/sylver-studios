import type Phaser from "phaser";
import { dockKey, FIRST_LOOK } from "../art/looks.ts";
import { PALETTE } from "../art/art.ts";
import type { EraId } from "../economy/eras.ts";
import { centerOf, DOCK, dockButton, dockPress } from "../layout.ts";
import type { DockId, Rect } from "../layout.ts";
import { DEPTH } from "../juice/juice.ts";
import type { Tip } from "../content/tips.ts";
import { markAt } from "./mark.ts";
import type { Tips } from "./tips.ts";

export interface DockButton {
  /** Frame of the "dock" sheet, with the switched-off one right after it. */
  frame: number;
  isOn: () => boolean;
  press: () => void;
  /** How much is behind it that he has not had open. */
  unread?: () => number;
  /** For a button that no mechanic explains. */
  tip?: Tip;
}

/** How long the ring around a button that takes something in runs, or stands there. */
const RING_MS = { runs: 480, calm: 700 };

/** The row of small buttons that never goes away. */
export class Dock {
  private readonly buttons: ReadonlyArray<{
    id: DockId;
    def: DockButton;
    image: Phaser.GameObjects.Image;
    mark: Phaser.GameObjects.Rectangle;
    root: Phaser.GameObjects.Container;
    zone: Phaser.GameObjects.Zone;
  }>;

  private spot: Rect = { x: 0, y: 0, width: 0, height: 0 };

  constructor(scene: Phaser.Scene, tips: Tips, defs: Readonly<Record<DockId, DockButton>>) {
    this.buttons = DOCK.map((id) => {
      const def = defs[id];
      const image = scene.add.image(0, 0, dockKey(FIRST_LOOK));
      const mark = markAt(scene, 7, -7);
      const root = scene.add.container(0, 0, [image, mark]).setDepth(DEPTH.hud);
      const zone = scene.add
        .zone(0, 0, 1, 1)
        .setDepth(DEPTH.hud)
        .setInteractive({ useHandCursor: true })
        .on("pointerdown", (pointer: Phaser.Input.Pointer) => {
          tips.tap(pointer, () => {
            def.press();
            this.refresh();
          });
          scene.tweens.killTweensOf(root);
          root.setDepth(DEPTH.hud).setScale(1.4);
          scene.tweens.add({ targets: root, scale: 1, duration: 300, ease: "Back.easeOut" });
        });
      const { tip } = def;
      if (tip) {
        tips.add({ bounds: () => dockButton(this.spot, id), tip: () => tip, press: true });
      }
      return { id, def, image, mark, root, zone };
    });
    this.refresh();
  }

  /** What answers to a press on each of them. */
  get zones(): ReadonlyArray<Phaser.GameObjects.Zone> {
    return this.buttons.map(({ zone }) => zone);
  }

  place(spot: Rect): void {
    this.spot = spot;
    for (const { id, root, zone } of this.buttons) {
      const { x, y } = centerOf(dockButton(spot, id));
      root.setPosition(x, Math.round(y));
      const { width, height } = dockPress(spot, id);
      zone.setPosition(root.x, root.y).setSize(width, height);
    }
  }

  private rootOf(id: DockId): Phaser.GameObjects.Container {
    return this.buttons.find((each) => each.id === id)!.root;
  }

  /** Something is about to land in this one, so it comes out in front of that. */
  brace(id: DockId, depth: number): void {
    const root = this.rootOf(id);
    root.scene.tweens.killTweensOf(root);
    root.setDepth(depth);
    root.scene.tweens.add({ targets: root, scale: 1.35, duration: 90 });
  }

  /** It takes something in: it gulps and jumps, and a ring runs out from it. With less motion the ring only stands there. */
  receive(id: DockId, depth: number, calm: boolean): void {
    const root = this.rootOf(id);
    const { scene } = root;
    const ring = scene.add
      .graphics()
      .setPosition(root.x, root.y)
      .setDepth(calm ? depth : depth - 0.05)
      .lineStyle(4, PALETTE.ink)
      .strokeRect(-11, -11, 22, 22)
      .lineStyle(2, 0xff_ff_ff)
      .strokeRect(-11, -11, 22, 22);
    if (calm) {
      scene.time.delayedCall(RING_MS.calm, () => ring.destroy());
      return;
    }
    scene.tweens.add({
      targets: ring,
      scale: 2.2,
      alpha: 0,
      duration: RING_MS.runs,
      ease: "Quad.easeOut",
      onComplete: () => ring.destroy(),
    });
    scene.tweens.killTweensOf(root);
    root.setDepth(depth).setScale(1.7, 0.8);
    scene.tweens.chain({
      targets: root,
      tweens: [
        { scaleX: 1.5, scaleY: 1.9, duration: 110, ease: "Quad.easeOut" },
        { scaleX: 1.6, scaleY: 1.6, duration: 90 },
        { scaleX: 1, scaleY: 1, duration: 320, ease: "Back.easeIn" },
      ],
      onComplete: () => root.setDepth(DEPTH.hud),
    });
  }

  dress(id: EraId): void {
    this.buttons.forEach(({ image }) => image.setTexture(dockKey(id)));
    this.refresh();
  }

  update(): void {
    this.buttons.forEach(({ mark, def }) => mark.setVisible((def.unread?.() ?? 0) > 0));
    document.body.dataset.dock = this.buttons
      .map(({ id, def, root }) => [id, root.x, root.y, def.unread?.() ?? 0].join())
      .join(" ");
  }

  refresh(): void {
    for (const { image, def } of this.buttons) {
      image.setFrame(def.frame + (def.isOn() ? 0 : 1));
    }
  }
}
