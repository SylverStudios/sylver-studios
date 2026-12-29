import type Phaser from "phaser";
import { FONT_SIZE, FRAME, PALETTE } from "../art/art.ts";
import { RED_CASH } from "../art/looks.ts";
import { DEPTH } from "../juice/juice.ts";
import { RELEASE } from "../release.ts";

/** A framed card over a dimmed screen that waits for one tap anywhere. Nothing goes over it, because it takes every key. */
export class Letter {
  /** The title lands on the card. */
  onStamp: (() => void) | null = null;
  private readonly scene: Phaser.Scene;
  private readonly calm: () => boolean;
  private readonly root: Phaser.GameObjects.Container;
  private readonly shade: Phaser.GameObjects.Rectangle;
  private readonly velvet: Phaser.GameObjects.Rectangle;
  private readonly logo: Phaser.GameObjects.Image;
  private readonly card: Phaser.GameObjects.NineSlice;
  private readonly title: Phaser.GameObjects.BitmapText;
  private readonly amount: Phaser.GameObjects.BitmapText;
  private readonly body: Phaser.GameObjects.BitmapText;
  private readonly action: Phaser.GameObjects.BitmapText;
  private readonly release: Phaser.GameObjects.BitmapText;
  private close: (() => void) | null = null;

  constructor(scene: Phaser.Scene, calm: () => boolean) {
    this.scene = scene;
    this.calm = calm;
    this.shade = scene.add.rectangle(0, 0, 10, 10, 0x12_06_0a).setInteractive();
    this.velvet = scene.add.rectangle(0, 0, 262, 182, PALETTE.velvet);
    this.logo = scene.add.image(0, -84, "logo");
    const { corner } = FRAME;
    this.card = scene.add.nineslice(0, 0, "frame", 0, 276, 196, corner, corner, corner, corner);
    this.title = scene.add.bitmapText(0, -70, "title", "").setOrigin(0.5).setTint(0xff_d5_4a);
    this.amount = scene.add.bitmapText(0, -40, "cash", "").setOrigin(0.5);
    this.body = scene.add
      .bitmapText(0, -14, "title", "")
      .setOrigin(0.5, 0)
      .setLineSpacing(-5)
      .setCenterAlign();
    this.action = scene.add.bitmapText(0, 70, "title", "").setOrigin(0.5).setTint(0x8d_ff_7a);
    this.release = scene.add.bitmapText(0, 110, "label", RELEASE).setOrigin(0.5);
    this.root = scene.add
      .container(0, 0, [
        this.shade,
        this.velvet,
        this.card,
        this.logo,
        this.title,
        this.amount,
        this.body,
        this.action,
        this.release,
      ])
      .setDepth(DEPTH.overlay + 6)
      .setVisible(false);
    this.shade.on("pointerdown", () => this.dismiss());
    scene.tweens.add({ targets: this.action, alpha: 0.35, duration: 520, yoyo: true, repeat: -1 });
  }

  get open(): boolean {
    return this.root.visible;
  }

  place(width: number, height: number): void {
    this.root.setPosition(Math.round(width / 2), Math.round(height / 2));
    this.shade.setSize(width + 60, height + 60);
  }

  show(
    copy: { title: string; amount: string; body: string; action: string; staged?: boolean },
    onClose: () => void,
  ): void {
    const branded = copy.title === "";
    this.logo.setVisible(branded);
    this.release.setVisible(branded);
    this.shade.setAlpha(copy.staged ? 0.3 : 0.78);
    if (copy.staged && !this.calm()) {
      this.logo.setScale(3).setAlpha(0);
      this.scene.tweens.add({
        targets: this.logo,
        scale: 1,
        alpha: 1,
        delay: 260,
        duration: 170,
        ease: "Cubic.easeIn",
        onComplete: () => this.onStamp?.(),
      });
    }
    this.amount.setY(branded ? -16 : -40);
    this.body.setY(branded ? 3 : -14);
    this.action.setY(branded ? 73 : 70);
    this.title.setText(copy.title);
    this.amount
      .setFont(copy.amount.startsWith("-") ? RED_CASH : "cash", FONT_SIZE.cash)
      .setText(copy.amount)
      .setScale(1);
    this.amount.setScale(Math.min(1, 212 / this.amount.width));
    this.body.setText(copy.body).setMaxWidth(232);
    this.action.setText(copy.action);
    this.close = onClose;
    this.root.setVisible(true);
    this.card.setScale(0.8);
    this.scene.tweens.add({ targets: this.card, scale: 1, duration: 320, ease: "Back.easeOut" });
  }

  dismiss(): void {
    if (!this.open) {
      return;
    }
    this.root.setVisible(false);
    this.close?.();
  }
}
