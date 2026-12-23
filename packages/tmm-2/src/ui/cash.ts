import type Phaser from "phaser";
import { PALETTE } from "../art/art.ts";
import { rate, split } from "../economy/format.ts";
import { DEPTH } from "../juice/juice.ts";
import type { Point } from "../juice/juice.ts";
import { Spring } from "../juice/spring.ts";
import type { Rect } from "../layout.ts";
import { boundsOf } from "./tips.ts";

/** The big number. Rolls toward the real balance and jumps when money lands on it. */
export class CashReadout {
  private readonly plaque: Phaser.GameObjects.NineSlice;
  private readonly text: Phaser.GameObjects.BitmapText;
  private readonly word: Phaser.GameObjects.BitmapText;
  private readonly rate: Phaser.GameObjects.BitmapText;
  private readonly bump = new Spring(1, 560, 16);
  private shown = 0;
  private fit = 1;
  private room = 100;
  private middle = 0;

  constructor(scene: Phaser.Scene) {
    this.plaque = scene.add
      .nineslice(0, 0, "plaque", 0, 200, 56, 26, 26, 25, 25)
      .setOrigin(0)
      .setDepth(DEPTH.hud);
    this.text = scene.add.bitmapText(0, 0, "cash", "").setOrigin(0.5).setDepth(DEPTH.hud);
    this.word = scene.add
      .bitmapText(0, 0, "label", "")
      .setOrigin(0, 0.5)
      .setDepth(DEPTH.hud)
      .setTint(PALETTE.gold);
    this.rate = scene.add
      .bitmapText(0, 0, "label-plain", "")
      .setOrigin(0.5)
      .setDepth(DEPTH.hud)
      .setTint(PALETTE.forest);
  }

  get bounds(): Rect {
    const { x, y, width, height } = this.plaque;
    return { x, y, width, height };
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
    this.middle = Math.round(rect.x + rect.width / 2);
    this.text.setPosition(this.middle, rect.y + 19);
    this.word.setY(rect.y + 25);
    this.rate.setPosition(this.middle, rect.y + 39);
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
    const { figure, word } = split(this.shown, 4);
    if (figure.length !== this.text.text.length) {
      this.hit();
    }
    this.text.setText(figure);
    this.word.setText(word.toUpperCase());
    const beside = word ? this.word.width + 2 : 0;
    this.fit = Math.min(1, (this.room + 12 - beside) / (this.text.width / this.text.scaleX));
    this.text.setScale(this.fit * this.bump.update(deltaMs));
    this.text.setX(Math.round(this.middle - beside / 2));
    this.word.setX(Math.round(this.text.x + this.text.width / 2) + 2);
    const losing = perSecond < 0;
    this.rate.setText(losing ? `-${rate(-perSecond)}` : rate(perSecond));
    this.rate.setTint(losing ? PALETTE.crimson : PALETTE.forest);
  }
}
