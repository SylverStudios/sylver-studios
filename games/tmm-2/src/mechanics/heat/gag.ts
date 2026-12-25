import type Phaser from "phaser";
import { PALETTE } from "../../art/art.ts";
import type { Tip } from "../../content/tips.ts";
import { DEPTH } from "../../juice/juice.ts";
import type { Rect } from "../../layout.ts";

const TAPE = 9;

/** Tape over his phone, for as long as he may not post. */
export class Gag {
  private readonly tape: Phaser.GameObjects.Graphics;
  private readonly count: Phaser.GameObjects.BitmapText;
  private readonly zone: Phaser.GameObjects.Zone;

  constructor(scene: Phaser.Scene) {
    this.tape = scene.add.graphics().setDepth(DEPTH.hud + 1);
    this.count = scene.add
      .bitmapText(0, 0, "title", "")
      .setOrigin(0.5)
      .setDepth(DEPTH.hud + 1);
    this.zone = scene.add
      .zone(0, 0, 10, 10)
      .setOrigin(0)
      .setDepth(DEPTH.hud + 1)
      .setInteractive();
  }

  get bounds(): Rect | null {
    return this.count.text === "" ? null : this.count.getBounds();
  }

  tip(left: number): Tip {
    return {
      title: "GAGGED",
      body: `They took your phone. It types nothing for another ${Math.ceil(left)} seconds. In real life you were held in contempt ten times, and kept the phone.`,
    };
  }

  place({ x, y, width, height }: Rect): void {
    this.zone.setPosition(x, y).setSize(width, height);
    this.count.setPosition(Math.round(x + width / 2), Math.round(y + height / 2 - 9));
    this.tape.clear();
    const bottom = y + height - 22;
    for (const [from, to] of [
      [y + 8, bottom - 6],
      [bottom - 6, y + 8],
    ] as const) {
      for (const [thick, colour, up] of [
        [TAPE + 2, PALETTE.ink, 0],
        [TAPE, 0xb4_b6_be, 0],
        [2, 0xe4_e6_ec, -2],
      ] as const) {
        this.tape.lineStyle(thick, colour).lineBetween(x - 2, from + up, x + width + 2, to + up);
      }
    }
    this.show(0);
  }

  show(left: number): void {
    const on = left > 0;
    this.tape.setVisible(on);
    this.count.setText(on ? `${Math.ceil(left)}` : "");
    if (this.zone.input) {
      this.zone.input.enabled = on;
    }
  }
}
