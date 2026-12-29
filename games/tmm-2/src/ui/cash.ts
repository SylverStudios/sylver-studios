import type Phaser from "phaser";
import { FONT_SIZE, PALETTE } from "../art/art.ts";
import { BLUSH, CARD_CORNER, cardKey, cashKey, look, RED_CASH, stockKey } from "../art/looks.ts";
import type { EraId } from "../economy/eras.ts";
import { rate, split } from "../economy/format.ts";
import { DEPTH } from "../juice/juice.ts";
import type { Point } from "../juice/juice.ts";
import { Spring } from "../juice/spring.ts";
import type { Rect } from "../layout.ts";
import { boundsOf } from "./tips.ts";

const TALL = 54;

/** The big number. Rolls toward the real balance and jumps when money lands on it. */
export class CashReadout {
  private readonly stock: Phaser.GameObjects.TileSprite;
  private readonly plaque: Phaser.GameObjects.NineSlice;
  private readonly text: Phaser.GameObjects.BitmapText;
  private readonly word: Phaser.GameObjects.BitmapText;
  private readonly rate: Phaser.GameObjects.BitmapText;
  private readonly fame: Phaser.GameObjects.BitmapText;
  private top = 0;
  private readonly bump = new Spring(1, 560, 16);
  private shown = 0;
  private fit = 1;
  private room = 100;
  private middle = 0;

  private good: number;
  private id: EraId;
  private red = false;

  constructor(scene: Phaser.Scene, id: EraId) {
    this.id = id;
    this.good = look(id).inks.good;
    this.stock = scene.add
      .tileSprite(0, 0, 200, TALL, stockKey(id))
      .setOrigin(0)
      .setDepth(DEPTH.hud);
    const corner = CARD_CORNER;
    this.plaque = scene.add
      .nineslice(0, 0, cardKey(id), 0, 200, TALL, corner, corner, corner, corner)
      .setOrigin(0)
      .setDepth(DEPTH.hud);
    this.text = scene.add.bitmapText(0, 0, cashKey(id), "").setOrigin(0.5).setDepth(DEPTH.hud);
    this.word = scene.add
      .bitmapText(0, 0, "label", "")
      .setOrigin(0, 0.5)
      .setDepth(DEPTH.hud)
      .setTint(PALETTE.gold);
    this.rate = scene.add
      .bitmapText(0, 0, "label-plain", "")
      .setOrigin(0.5)
      .setDepth(DEPTH.hud)
      .setTint(this.good);
    this.fame = scene.add
      .bitmapText(0, 0, "label-plain", "")
      .setOrigin(0.5)
      .setDepth(DEPTH.hud)
      .setTint(look(id).inks.price);
  }

  /** Changes what it is printed on, and in what. */
  dress(id: EraId): void {
    this.id = id;
    this.good = look(id).inks.good;
    this.stock.setTexture(stockKey(id));
    this.plaque.setTexture(cardKey(id), 0);
    this.fame.setTint(look(id).inks.price);
    this.ink();
  }

  /** Less than nothing is in red, on stock that blushes for him. */
  private ink(): void {
    const { red } = this;
    this.text.setFont(red ? RED_CASH : cashKey(this.id), FONT_SIZE.cash);
    this.word.setTint(red ? PALETTE.red : PALETTE.gold);
    this.stock.setTint(red ? BLUSH : 0xff_ff_ff);
  }

  get bounds(): Rect {
    const { x, y, width, height } = this.plaque;
    return { x, y, width, height };
  }

  get rateBounds(): Rect | null {
    return boundsOf(this.rate);
  }

  get fameBounds(): Rect | null {
    return boundsOf(this.fame);
  }

  get point(): Point {
    return { x: this.text.x, y: this.text.y };
  }

  place(rect: Rect): void {
    const width = Math.min(rect.width - 8, 260);
    this.room = width - 44;
    this.plaque
      .setPosition(Math.round(rect.x + (rect.width - width) / 2), rect.y)
      .setSize(width, TALL);
    this.stock.setPosition(this.plaque.x + 1, rect.y + 1).setSize(width - 2, TALL - 2);
    this.middle = Math.round(rect.x + rect.width / 2);
    this.top = rect.y;
    this.text.setX(this.middle);
    this.rate.setX(this.middle);
    this.fame.setPosition(this.middle, rect.y + 41);
    this.settle();
  }

  /** Everything moves up a little to make room for his fame. */
  private settle(): void {
    const up = this.fame.text === "" ? 0 : 6;
    this.text.setY(this.top + 19 - up / 2);
    this.word.setY(this.top + 25 - up / 2);
    this.rate.setY(this.top + 39 - up);
  }

  snap(cash: number): void {
    this.shown = cash;
  }

  hit(strength = 1): void {
    if (this.bump.value < 1.25) {
      this.bump.kick(1.6 * strength);
    }
  }

  update(
    deltaMs: number,
    cash: number,
    perSecond: number,
    { fame, stopped }: { fame: string; stopped: boolean },
  ): void {
    this.shown += (cash - this.shown) * (1 - Math.exp(-deltaMs / 90));
    if (Math.abs(cash - this.shown) < 0.005) {
      this.shown = cash;
    }
    const { figure, word } = split(this.shown, 4);
    if (figure.length !== this.text.text.length) {
      this.hit();
    }
    const red = figure.startsWith("-");
    if (red !== this.red) {
      this.red = red;
      this.ink();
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
    this.rate.setTint(losing || stopped ? PALETTE.crimson : this.good);
    if (fame !== this.fame.text) {
      this.fame.setText(fame);
      this.settle();
    }
  }
}
