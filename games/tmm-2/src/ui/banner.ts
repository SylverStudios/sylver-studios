import type Phaser from "phaser";
import { FONT_SIZE, PALETTE } from "../art/art.ts";
import { DEPTH } from "../juice/juice.ts";
import { overlap } from "../layout.ts";
import type { Rect } from "../layout.ts";

/** Long enough for a few words. Anything longer is a moment. */
const STAY_MS = 2400;
/** One that has waited behind something to read until this long after it was said is not said again. */
const STALE_MS = 6000;
const TALL = 34;

/** A shout across the screen. It waits behind whatever he is reading, and the next one takes its place. */
export class Banner {
  private readonly scene: Phaser.Scene;
  private readonly root: Phaser.GameObjects.Container;
  private readonly stripe: Phaser.GameObjects.Rectangle;
  private readonly edge: Phaser.GameObjects.Rectangle;
  private readonly title: Phaser.GameObjects.BitmapText;
  private readonly note: Phaser.GameObjects.BitmapText;
  private foot = 0;
  private tall = TALL;
  private under = 0;
  private leftMs = 0;
  private age = 0;
  private waits = false;

  constructor(scene: Phaser.Scene) {
    this.scene = scene;
    this.edge = scene.add.rectangle(0, 0, 10, 10, PALETTE.gold);
    this.stripe = scene.add.rectangle(0, 0, 10, 10, 0x9c_11_1c);
    this.title = scene.add.bitmapText(0, -8, "cash", "").setOrigin(0.5);
    this.note = scene.add.bitmapText(0, 11, "label", "").setOrigin(0.5, 0).setCenterAlign();
    this.root = scene.add
      .container(0, 0, [this.edge, this.stripe, this.title, this.note])
      .setDepth(DEPTH.shout)
      .setVisible(false);
  }

  /** Its bottom edge goes here. It is as tall as it must be to hide whole whatever is behind it. */
  place(foot: number, tall = TALL): void {
    this.foot = foot;
    this.tall = tall;
  }

  /** Where it is, or null when nobody can see it. */
  get bounds(): Rect | null {
    return this.leftMs > 0 && !this.waits ? this.stripeAt() : null;
  }

  private stripeAt(): Rect {
    const height = this.tall + this.under;
    return { x: 0, y: this.foot - height, width: this.scene.scale.width, height };
  }

  /** `reading` is whatever is open to be read. */
  update(deltaMs: number, reading: ReadonlyArray<Rect>): void {
    if (this.leftMs <= 0) {
      return;
    }
    this.age += deltaMs;
    this.waits = reading.some((each) => overlap(each, this.stripeAt()));
    this.root.setVisible(!this.waits);
    this.leftMs = this.waits && this.age >= STALE_MS ? 0 : this.leftMs - (this.waits ? 0 : deltaMs);
    if (this.leftMs <= 0 && !this.waits) {
      this.roll();
    }
  }

  /** `note` is for a mechanic that is not in the game yet, and has nowhere better to say it. */
  show(title: string, note = ""): void {
    this.unroll(title, note);
    this.leftMs = STAY_MS;
    this.age = 0;
    this.waits = false;
  }

  private unroll(title: string, note: string): void {
    const { width } = this.scene.scale;
    this.scene.tweens.killTweensOf([this.root, this.title]);
    this.title.setFont("cash", FONT_SIZE.cash).setText(title);
    if (this.title.width > width - 12) {
      this.title.setFont("title", FONT_SIZE.title);
    }
    this.note.setText(note).setMaxWidth(width - 16);
    const under = note === "" ? 0 : Math.round(this.note.height) + 14;
    this.under = under;
    const middle = under / 2 - 8;
    this.edge.setSize(width + 40, this.tall + under).setPosition(0, middle);
    this.stripe.setSize(width + 40, this.tall - 6 + under).setPosition(0, middle);
    this.root
      .setPosition(width / 2, Math.round(this.foot - this.tall / 2 + 8 - under))
      .setScale(1, 0)
      .setAlpha(1)
      .setVisible(true);
    this.title.setScale(2.2).setX(0);
    this.scene.tweens.add({ targets: this.root, scaleY: 1, duration: 140, ease: "Back.easeOut" });
    this.scene.tweens.add({ targets: this.title, scale: 1, duration: 300, ease: "Back.easeOut" });
  }

  private roll(): void {
    this.scene.tweens.killTweensOf(this.root);
    this.scene.tweens.add({
      targets: this.root,
      scaleY: 0,
      duration: 160,
      ease: "Back.easeIn",
      onComplete: () => this.root.setVisible(false),
    });
  }
}
