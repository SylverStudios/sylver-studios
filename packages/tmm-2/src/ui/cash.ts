import type Phaser from "phaser";
import { PALETTE } from "../art/art.ts";
import { money, rate } from "../economy/format.ts";
import { DEPTH } from "../juice/juice.ts";
import type { Point } from "../juice/juice.ts";
import { Spring } from "../juice/spring.ts";
import type { Rect } from "../layout.ts";
import { boundsOf } from "./tips.ts";

/** The big number. Rolls toward the real balance and jumps when money lands on it. */
export class CashReadout {
  private readonly plaque: Phaser.GameObjects.NineSlice;
  private readonly text: Phaser.GameObjects.BitmapText;
  private readonly rate: Phaser.GameObjects.BitmapText;
  private readonly bump = new Spring(1, 560, 16);
  private shown = 0;
  private fit = 1;
  private room = 100;

  constructor(scene: Phaser.Scene) {
    this.plaque = scene.add
      .nineslice(0, 0, "plaque", 0, 200, 56, 26, 26, 25, 25)
      .setOrigin(0)
      .setDepth(DEPTH.hud);
    this.text = scene.add.bitmapText(0, 0, "cash", "").setOrigin(0.5).setDepth(DEPTH.hud);
    this.rate = scene.add
      .bitmapText(0, 0, "label-plain", "")
      .setOrigin(0.5)
      .setDepth(DEPTH.hud)
      .setTint(PALETTE.forest);
  }

  get rateBounds(): Rect | null {
    return boundsOf(this.rate);
  }

  get point(): Point {
    return { x: this.text.x, y: this.text.y };
  }

  place(rect: Rect): void {
    const width = Math.min(rect.width - 8, 260);
    this.room = width - 44;
    this.plaque
      .setPosition(Math.round(rect.x + (rect.width - width) / 2), rect.y)
      .setSize(width, 56);
    this.text.setPosition(Math.round(rect.x + rect.width / 2), rect.y + 19);
    this.rate.setPosition(this.text.x, rect.y + 39);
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
    const total = money(this.shown);
    if (total.length !== this.text.text.length) {
      this.hit();
    }
    this.text.setText(total);
    this.fit = Math.min(1, this.room / (this.text.width / this.text.scaleX));
    this.text.setScale(this.fit * this.bump.update(deltaMs));
    const losing = perSecond < 0;
    this.rate.setText(losing ? `-${rate(-perSecond)}` : rate(perSecond));
    this.rate.setTint(losing ? PALETTE.crimson : PALETTE.forest);
  }
}
