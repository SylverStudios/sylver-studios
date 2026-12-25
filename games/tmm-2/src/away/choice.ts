import type Phaser from "phaser";
import { PALETTE } from "../art/art.ts";
import { Spring } from "../juice/spring.ts";
import type { Tips } from "../ui/tips.ts";

export interface Offer {
  /** What he would say or do. */
  says: string;
  /** Printed small under it. Nothing, on most cards. */
  under: ReadonlyArray<string>;
  /** The key that presses it. */
  key: string;
  ready: boolean;
  /** Money changes hands, so his own bill stands in front of the line. */
  bill?: boolean;
}

const HOVERS = !matchMedia("(hover: none)").matches;
const PAD = 6;
const LINE = 10;

/** Tall enough for a thumb. */
const LEAST = 24;

/** One answer on a card. */
export class Choice {
  readonly root: Phaser.GameObjects.Container;
  private readonly plate: Phaser.GameObjects.Graphics;
  private readonly says: Phaser.GameObjects.BitmapText;
  private readonly under: Phaser.GameObjects.BitmapText;
  private readonly bill: Phaser.GameObjects.Image;
  private readonly key: Phaser.GameObjects.BitmapText;
  private readonly zone: Phaser.GameObjects.Zone;
  private readonly hop = new Spring(1, 520, 15);
  private readonly colour: number;
  private size = { width: 10, height: 10 };
  private ready = true;
  private hovered = false;

  constructor(scene: Phaser.Scene, colour: number, tips: Tips, press: () => void) {
    this.colour = colour;
    this.plate = scene.add.graphics();
    this.says = scene.add.bitmapText(0, 0, "title", "").setLineSpacing(-6);
    this.under = scene.add.bitmapText(0, 0, "label", "").setLineSpacing(LINE - 8);
    this.key = scene.add
      .bitmapText(0, 0, "label", "")
      .setOrigin(1, 0)
      .setTint(PALETTE.dim)
      .setVisible(HOVERS);
    this.bill = scene.add.image(0, 0, "bill").setOrigin(0);
    this.zone = scene.add
      .zone(0, 0, 10, 10)
      .setInteractive({ useHandCursor: true })
      .on("pointerover", () => this.hover(true))
      .on("pointerout", () => this.hover(false))
      .on("pointerdown", (pointer: Phaser.Input.Pointer) => {
        this.hop.kick(-2);
        tips.tap(pointer, press);
      });
    this.root = scene.add.container(0, 0, [
      this.plate,
      this.says,
      this.under,
      this.bill,
      this.key,
      this.zone,
    ]);
  }

  /** Writes it and says how tall it came out. Its top left corner goes at a point. */
  place(offer: Offer, x: number, y: number, width: number): number {
    const room = width - PAD * 2;
    const centred = offer.under.length === 0;
    this.says.setMaxWidth(room - (HOVERS && offer.key !== "" ? 14 : 0)).setText(offer.says);
    const bill = offer.bill === true && !centred;
    const shift = bill ? 22 : 0;
    this.bill.setVisible(bill);
    this.under.setMaxWidth(room - shift).setText(offer.under.join("\n"));
    this.key.setText(offer.key);
    const tall = Math.ceil(this.says.height);
    const height = Math.max(
      LEAST,
      tall + (centred ? 4 : Math.max(bill ? 10 : 0, Math.ceil(this.under.height)) + 6),
    );
    this.size = { width, height };
    this.ready = offer.ready;
    const [left, top] = [-Math.round(width / 2), -Math.round(height / 2)];
    this.says.setPosition(
      centred ? -Math.round(this.says.width / 2) : left + PAD,
      centred ? -Math.round(tall / 2) - 1 : top - 1,
    );
    this.under.setPosition(left + PAD + shift, top + tall + 1);
    this.bill.setPosition(left + PAD, top + tall);
    this.key.setPosition(left + width - 5, centred ? -4 : top + 5);
    this.zone.setSize(width, height);
    this.root.setPosition(x + Math.round(width / 2), y + Math.round(height / 2)).setScale(1);
    this.draw();
    return height;
  }

  update(deltaMs: number): void {
    this.root.setScale(this.hop.update(deltaMs));
  }

  private hover(on: boolean): void {
    this.hovered = on;
    this.draw();
  }

  private draw(): void {
    const { ready, hovered, plate } = this;
    const { width, height } = this.size;
    const [left, top] = [-Math.round(width / 2), -Math.round(height / 2)];
    this.says.setTint(ready ? 0xff_ff_ff : PALETTE.dim);
    this.under.setTint(ready ? PALETTE.gold : PALETTE.dim);
    plate
      .clear()
      .fillStyle(PALETTE.ink)
      .fillRect(left, top, width, height)
      .fillStyle(ready ? PALETTE.gold : 0x6a_5a_50)
      .fillRect(left + 1, top + 1, width - 2, height - 2)
      .fillStyle(ready ? this.colour : 0x3a_30_30)
      .fillRect(left + 2, top + 2, width - 4, height - 5)
      .fillStyle(0xff_ff_ff, ready ? (hovered ? 0.18 : 0) : 0)
      .fillRect(left + 2, top + 2, width - 4, height - 5)
      .fillStyle(0xff_ff_ff, ready ? 0.22 : 0.06)
      .fillRect(left + 2, top + 2, width - 4, 1);
  }
}
