import type Phaser from "phaser";
import { FONT_SIZE, PALETTE } from "../art/art.ts";
import { DEPTH } from "../juice/juice.ts";

/** Long enough for a few words. Anything longer goes in the pile. */
const STAY_MS = 2400;

/** A shout across the screen, behind any card. The next one takes its place. */
export class Banner {
  private readonly scene: Phaser.Scene;
  private readonly root: Phaser.GameObjects.Container;
  private readonly stripe: Phaser.GameObjects.Rectangle;
  private readonly edge: Phaser.GameObjects.Rectangle;
  private readonly title: Phaser.GameObjects.BitmapText;
  private readonly note: Phaser.GameObjects.BitmapText;
  private foot = 0;
  private leaving: Phaser.Time.TimerEvent | null = null;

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

  /** Its bottom edge goes here. */
  place(foot: number): void {
    this.foot = foot;
  }

  /** `note` is for a mechanic that is not in the game yet, and has nowhere better to say it. */
  show(title: string, note = ""): void {
    this.leaving?.remove();
    this.unroll(title, note);
    this.leaving = this.scene.time.delayedCall(STAY_MS, () => this.roll());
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
    this.edge.setSize(width + 40, 34 + under).setPosition(0, under / 2 - 8);
    this.stripe.setSize(width + 40, 28 + under).setPosition(0, under / 2 - 8);
    this.root
      .setPosition(width / 2, Math.round(this.foot - 9 - under))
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
