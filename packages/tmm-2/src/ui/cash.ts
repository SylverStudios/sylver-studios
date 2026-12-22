import type Phaser from "phaser";
import { PALETTE } from "../art/art.ts";
import { money, rate } from "../economy/format.ts";
import { DEPTH } from "../juice/juice.ts";
import type { Point } from "../juice/juice.ts";
import { Spring } from "../juice/spring.ts";
import type { Rect } from "../layout.ts";

/** The big number. Rolls toward the real balance and jumps when money lands on it. */
export class CashReadout {
  private readonly text: Phaser.GameObjects.BitmapText;
  private readonly rate: Phaser.GameObjects.BitmapText;
  private readonly bump = new Spring(1, 560, 16);
  private shown = 0;
  private fit = 1;
  private room = 100;

  constructor(scene: Phaser.Scene) {
    this.text = scene.add.bitmapText(0, 0, "cash", "").setOrigin(0.5).setDepth(DEPTH.hud);
    this.rate = scene.add
      .bitmapText(0, 0, "label", "")
      .setOrigin(0.5)
      .setDepth(DEPTH.hud)
      .setTint(PALETTE.green);
  }

  get point(): Point {
    return { x: this.text.x, y: this.text.y };
  }

  place(rect: Rect): void {
    this.room = rect.width - 12;
    this.text.setPosition(Math.round(rect.x + rect.width / 2), rect.y + 20);
    this.rate.setPosition(this.text.x, rect.y + 45);
  }

  snap(cash: number): void {
    this.shown = cash;
  }

  hit(strength = 1): void {
    if (this.bump.value < 1.25) {
      this.bump.kick(1.6 * strength);
    }
  }

  update(deltaMs: number, cash: number, perSecond: number): void {
    this.shown += (cash - this.shown) * (1 - Math.exp(-deltaMs / 90));
    if (Math.abs(cash - this.shown) < 0.005) {
      this.shown = cash;
    }
    this.text.setText(money(this.shown));
    this.fit = Math.min(1, this.room / (this.text.width / this.text.scaleX));
    this.text.setScale(this.fit * this.bump.update(deltaMs));
    this.rate.setText(rate(perSecond));
  }
}
