import type Phaser from "phaser";
import { PALETTE } from "../../art/art.ts";
import { Spring } from "../../juice/spring.ts";
import type { Rect } from "../../layout.ts";
import type { Tips } from "../../ui/tips.ts";

export interface Face {
  label: string;
  /** Under the label. */
  note: string;
  ready: boolean;
}

/** A small button on the case file. Its container moves, so it knows its own corner. */
export class Press {
  readonly root: Phaser.GameObjects.Container;
  private readonly plate: Phaser.GameObjects.Graphics;
  private readonly label: Phaser.GameObjects.BitmapText;
  private readonly note: Phaser.GameObjects.BitmapText;
  private readonly zone: Phaser.GameObjects.Zone;
  private readonly hop = new Spring(1, 520, 15);
  private readonly colour: number;
  private size = { width: 10, height: 10 };
  private ready = true;

  constructor(scene: Phaser.Scene, colour: number, tips: Tips, press: () => void) {
    this.colour = colour;
    this.plate = scene.add.graphics();
    this.label = scene.add.bitmapText(0, 0, "label", "").setOrigin(0.5);
    this.note = scene.add.bitmapText(0, 0, "label", "").setOrigin(0.5);
    this.zone = scene.add.zone(0, 0, 10, 10).setInteractive({ useHandCursor: true });
    this.zone.on("pointerdown", (pointer: Phaser.Input.Pointer) => {
      this.hop.kick(-4);
      tips.tap(pointer, press);
    });
    this.root = scene.add.container(0, 0, [this.plate, this.label, this.note, this.zone]);
  }

  get bounds(): Rect | null {
    const { width, height } = this.size;
    const { tx, ty } = this.root.getWorldTransformMatrix();
    return this.root.visible && this.root.parentContainer?.parentContainer?.visible
      ? { x: tx - width / 2, y: ty - height / 2, width, height }
      : null;
  }

  /** `big` is for the one that gets hammered. */
  place({ x, y, width, height }: Rect, big = false): void {
    this.size = { width, height };
    this.root.setPosition(Math.round(x + width / 2), Math.round(y + height / 2));
    this.zone.setSize(width, height);
    this.label.setFont(big ? "title" : "label", big ? 20 : 8).setY(big ? -7 : -5);
    this.note.setY(big ? 13 : 5);
    this.draw();
  }

  show({ label, note, ready }: Face): void {
    this.label.setText(label);
    this.note.setLetterSpacing(0).setText(note);
    if (this.note.width > this.size.width - 4) {
      this.note.setLetterSpacing(-1);
    }
    this.note.setTint(ready ? PALETTE.gold : PALETTE.dim);
    this.label.setTint(ready ? 0xff_ff_ff : PALETTE.dim);
    if (ready !== this.ready) {
      this.ready = ready;
      this.draw();
    }
  }

  kick(): void {
    this.hop.kick(-5);
  }

  update(deltaMs: number): void {
    this.root.setScale(this.hop.update(deltaMs));
  }

  private draw(): void {
    const { width, height } = this.size;
    const left = -Math.floor(width / 2);
    const top = -Math.floor(height / 2);
    this.plate
      .clear()
      .fillStyle(PALETTE.ink)
      .fillRect(left, top, width, height)
      .fillStyle(this.ready ? PALETTE.gold : 0x6a_5a_50)
      .fillRect(left + 1, top + 1, width - 2, height - 2)
      .fillStyle(this.ready ? this.colour : 0x3a_30_30)
      .fillRect(left + 2, top + 2, width - 4, height - 5)
      .fillStyle(0xff_ff_ff, this.ready ? 0.22 : 0.06)
      .fillRect(left + 2, top + 2, width - 4, 1);
  }
}
