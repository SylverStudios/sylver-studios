import type Phaser from "phaser";
import { FONT_SIZE, PALETTE } from "../art/art.ts";
import { BLUSH, CARD_CORNER, cardKey, cashKey, look, RED_CASH, stockKey } from "../art/looks.ts";
import type { EraId } from "../economy/eras.ts";
import { rate, split, tightRate } from "../economy/format.ts";
import { DEPTH } from "../juice/juice.ts";
import type { Point } from "../juice/juice.ts";
import { Spring } from "../juice/spring.ts";
import type { Rect } from "../layout.ts";
import { boundsOf } from "./tips.ts";

const TALL = 54;
/** On a phone the rest is beside the money, so it is as wide as the screen and takes less of its height. */
const BESIDE = { tall: 40, edge: 9, gap: 7 };
/**
 * How far down his income is, and his fame below it: by itself, with his fame, and with his infamy
 * too. Far enough apart for a finger, and on half a pixel because a line is an odd number of them tall.
 */
const DOWN = {
  alone: { rate: 17.5, fame: 0 },
  two: { rate: 11.5, fame: 24.5 },
  three: { rate: 6.5, fame: 21.5 },
};
/** Fame and infamy are one label, closer together than its font would have them. */
const CLOSER = -3;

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
  private room = 100;
  private middle = 0;
  private beside = false;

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

  /** The rest goes under the money, or `beside` it. */
  place(rect: Rect, beside: boolean): void {
    this.beside = beside;
    const width = beside ? rect.width - 8 : Math.min(rect.width - 8, 260);
    const tall = beside ? BESIDE.tall : TALL;
    this.room = width - 44;
    this.plaque
      .setPosition(Math.round(rect.x + (rect.width - width) / 2), rect.y)
      .setSize(width, tall);
    this.stock.setPosition(this.plaque.x + 1, rect.y + 1).setSize(width - 2, tall - 2);
    this.middle = Math.round(rect.x + rect.width / 2);
    this.top = rect.y;
    const x = beside ? this.plaque.x + width - BESIDE.edge : this.middle;
    this.rate.setOrigin(beside ? 1 : 0.5, 0.5).setX(x);
    this.fame.setOrigin(beside ? 1 : 0.5, 0.5).setPosition(x, rect.y + 41);
    this.fame.setLineSpacing(beside ? CLOSER : 0);
    if (beside) {
      this.fame.setRightAlign();
    } else {
      this.fame.setLeftAlign();
    }
    this.settle();
  }

  /** Everything moves up a little to make room for his fame. */
  private settle(): void {
    if (this.beside) {
      const { text } = this.fame;
      const { rate, fame } = DOWN[text === "" ? "alone" : text.includes("\n") ? "three" : "two"];
      this.text.setY(this.top + 17);
      this.word.setY(this.top + 24);
      this.rate.setY(this.top + rate);
      this.fame.setY(this.top + fame);
      return;
    }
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
    const losing = perSecond < 0;
    const print = this.beside ? tightRate : rate;
    this.rate.setText(losing ? `-${print(-perSecond)}` : print(perSecond));
    this.rate.setTint(losing || stopped ? PALETTE.crimson : this.good);
    const lines = this.beside ? fame.replace("  ", "\n") : fame;
    if (lines !== this.fame.text) {
      this.fame.setText(lines);
      this.settle();
    }
    this.spread(this.bump.update(deltaMs));
  }

  /** The figure as large as there is room for, and its word after it. Beside the rest it only grows to the right, and stops short of that. */
  private spread(scale: number): void {
    const word = this.word.text ? this.word.width + 2 : 0;
    const wide = this.text.width / this.text.scaleX;
    if (this.beside) {
      const left = this.plaque.x + BESIDE.edge;
      const rest = Math.max(this.rate.width, this.fame.width) + BESIDE.gap;
      const room = (this.rate.x - rest - left - word) / wide;
      this.text.setScale(Math.min(room, Math.min(1, room) * scale));
      this.text.setX(Math.round(left + this.text.width / 2));
    } else {
      this.text.setScale(Math.min(1, (this.room + 12 - word) / wide) * scale);
      this.text.setX(Math.round(this.middle - word / 2));
    }
    this.word.setX(Math.round(this.text.x + this.text.width / 2) + 2);
  }
}
