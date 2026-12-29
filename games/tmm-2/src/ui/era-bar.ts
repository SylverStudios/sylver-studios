import type Phaser from "phaser";
import { PALETTE } from "../art/art.ts";
import { look } from "../art/looks.ts";
import type { EraId } from "../economy/eras.ts";
import { eraTip } from "../mechanics/works/words.ts";
import type { GameState } from "../economy/economy.ts";
import { era } from "../economy/eras.ts";
import { DEPTH } from "../juice/juice.ts";
import type { Rect } from "../layout.ts";
import type { Tips } from "./tips.ts";

/** The nameplate over the map that says when in his life this is. */
export class EraBar {
  private readonly scene: Phaser.Scene;
  private readonly plate: Phaser.GameObjects.Rectangle;
  private readonly name: Phaser.GameObjects.BitmapText;
  private readonly years: Phaser.GameObjects.BitmapText;
  private state: GameState;

  constructor(scene: Phaser.Scene, tips: Tips, state: GameState) {
    this.scene = scene;
    this.state = state;
    this.plate = scene.add
      .rectangle(0, 0, 10, 10, PALETTE.velvet)
      .setOrigin(0)
      .setStrokeStyle(1, PALETTE.gold)
      .setDepth(DEPTH.hud);
    const text = (tint: number) =>
      scene.add.bitmapText(0, 0, "label", "").setOrigin(0.5).setTint(tint).setDepth(DEPTH.hud);
    this.name = text(PALETTE.gold);
    this.years = text(PALETTE.dim);
    tips.add({ bounds: () => this.name.getBounds(), tip: () => eraTip(this.state) });
  }

  dress(id: EraId): void {
    const { fill, trim, text, dim } = look(id).plate;
    this.plate.setFillStyle(fill).setStrokeStyle(1, trim);
    this.name.setTint(text);
    this.years.setTint(dim);
  }

  place({ x, y, width, height }: Rect): void {
    this.plate.setPosition(x + 1, y + 1).setSize(width - 2, height - 2);
    const middle = Math.round(x + width / 2);
    this.name.setPosition(middle, y + (height > 20 ? 6 : Math.round(height / 2)));
    this.years.setPosition(middle, y + height - 7).setVisible(height > 20);
  }

  show(state: GameState): void {
    const { name, years } = era(state.era);
    if (state.era !== this.state.era) {
      this.scene.tweens.add({
        targets: this.name,
        scale: { from: 2.4, to: 1 },
        duration: 500,
        ease: "Back.easeOut",
      });
    }
    this.state = state;
    this.name.setText(name.toUpperCase());
    this.years.setText(years.toUpperCase());
  }
}
