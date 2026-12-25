import type Phaser from "phaser";
import type { Layout, Rect } from "../layout.ts";

/** Draws every region over the game, for building. Add `?regions` to the address. */
export function showRegions(scene: Phaser.Scene, layout: Layout): void {
  const guide = scene.children.getByName("regions");
  guide?.destroy();
  const parts = Object.entries<Rect | number>({ ...layout }).flatMap(([name, spot]) =>
    typeof spot === "number"
      ? []
      : [
          scene.add
            .rectangle(spot.x, spot.y, spot.width, spot.height, 0x00_ff_ff, 0.16)
            .setOrigin(0)
            .setStrokeStyle(1, 0x00_ff_ff),
          scene.add.bitmapText(spot.x + 2, spot.y + 2, "label", name.toUpperCase()),
        ],
  );
  scene.add.container(0, 0, parts).setDepth(1000).setName("regions");
}
