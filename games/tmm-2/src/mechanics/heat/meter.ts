import type Phaser from "phaser";
import { PALETTE } from "../../art/art.ts";
import { look } from "../../art/looks.ts";
import type { EraId } from "../../economy/eras.ts";
import { factor } from "../../economy/format.ts";
import { DEPTH } from "../../juice/juice.ts";
import { Spring } from "../../juice/spring.ts";
import type { Rect } from "../../layout.ts";
import { FULL, SAFE } from "./model.ts";

/** What a bar of trouble looks like as it goes up. */
const COLOURS = [
  { from: 0, colour: 0xe8_b4_3a },
  { from: 35, colour: 0xff_8a_2a },
  { from: SAFE, colour: 0xff_4a_2a },
  { from: 90, colour: 0xff_f0_c0 },
];
/** Room for a word in front of the number. */
const ROOMY = 100;

export interface Reading {
  heat: number;
  /** What the base multiplies grifts by. */
  love: number;
  /** A case is waiting or being tried. */
  hot: boolean;
}

/** The Heat meter over the map: how much trouble he is in, and what it is worth to him. */
export class Meter {
  readonly zone: Phaser.GameObjects.Zone;
  private readonly plate: Phaser.GameObjects.Rectangle;
  private readonly bar: Phaser.GameObjects.Graphics;
  private readonly label: Phaser.GameObjects.BitmapText;
  private readonly pay: Phaser.GameObjects.BitmapText;
  private readonly hop = new Spring(1, 420, 13);
  private rect: Rect = { x: 0, y: 0, width: 100, height: 20 };
  private shown = 0;
  private time = 0;
  private fill: number = PALETTE.velvet;

  constructor(scene: Phaser.Scene) {
    this.plate = scene.add
      .rectangle(0, 0, 10, 10, PALETTE.velvet)
      .setOrigin(0)
      .setStrokeStyle(1, PALETTE.gold)
      .setDepth(DEPTH.hud);
    this.bar = scene.add.graphics().setDepth(DEPTH.hud);
    const text = (origin: number) =>
      scene.add.bitmapText(0, 0, "label", "").setOrigin(origin, 0.5).setDepth(DEPTH.hud);
    this.label = text(0);
    this.pay = text(1).setTint(PALETTE.gold);
    this.zone = scene.add
      .zone(0, 0, 10, 10)
      .setOrigin(0)
      .setDepth(DEPTH.hud)
      .setInteractive({ useHandCursor: true });
  }

  get bounds(): Rect {
    return this.rect;
  }

  dress(id: EraId): void {
    const { fill, trim } = look(id).plate;
    this.fill = fill;
    this.plate.setStrokeStyle(1, trim);
  }

  place(rect: Rect): void {
    this.rect = rect;
    const { x, y, width, height } = rect;
    this.plate.setPosition(x + 1, y + 1).setSize(width - 2, height - 2);
    this.zone.setPosition(x, y).setSize(width, height);
    this.label.setPosition(x + 5, y + 7);
    this.pay.setPosition(x + width - 4, y + 7);
  }

  kick(power: number): void {
    this.hop.kick(power);
  }

  update(deltaMs: number, { heat, love, hot }: Reading, calm: boolean): void {
    this.time += deltaMs;
    this.shown += (heat - this.shown) * (1 - Math.exp(-deltaMs / 90));
    const { x, y, width, height } = this.rect;
    const lit = hot && this.time % 400 < 200;
    this.plate.setFillStyle(lit ? PALETTE.crimson : this.fill);
    this.label.setText(`HEAT ${Math.floor(heat)}`).setTint(heat >= SAFE ? PALETTE.red : 0xff_ff_ff);
    this.pay
      .setText(`${width > ROOMY ? "PAY " : ""}${factor(Math.round(love * 10) / 10)}`)
      .setTint(love < 1 ? PALETTE.red : PALETTE.gold)
      .setScale(calm ? 1 : this.hop.update(deltaMs));
    const left = x + 4;
    const room = width - 8;
    const top = y + height - 7;
    const colour = COLOURS.findLast(({ from }) => this.shown >= from)!.colour;
    const full = Math.round((room * this.shown) / FULL);
    this.bar.clear().fillStyle(PALETTE.ink).fillRect(left, top, room, 4);
    this.bar.fillStyle(colour).fillRect(left, top, full, 4);
    this.bar.fillStyle(0xff_ff_ff, 0.45).fillRect(left, top, full, 1);
    this.bar
      .fillStyle(PALETTE.gold, 0.9)
      .fillRect(left + Math.round((room * SAFE) / FULL), top - 1, 1, 6);
    if (calm) {
      return;
    }
    for (let i = 0; i < full; i += 3) {
      const tongue =
        (this.shown / FULL) *
        (2.4 + Math.sin(this.time * 0.011 + i * 1.7) * 1.8) *
        (i % 2 ? 1 : 0.6);
      if (tongue > 0.6) {
        this.bar.fillStyle(i % 2 ? colour : 0xff_c8_3a, 0.9);
        this.bar.fillRect(left + i, top - Math.round(tongue), 2, Math.round(tongue));
      }
    }
  }
}
