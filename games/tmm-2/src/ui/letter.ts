import type Phaser from "phaser";
import { FONT_SIZE, FRAME, PALETTE } from "../art/art.ts";
import { RED_CASH } from "../art/looks.ts";
import { DEPTH } from "../juice/juice.ts";
import type { Said } from "../content/story.ts";
import { RELEASE } from "../release.ts";
import { balance, credit, drawPlaque, printed } from "./curtain.ts";
import { between } from "./typography.ts";

const CARD_FOOT = 98;
/** How far the logo stands out over the middle of the card. */
const LOGO_TOP = 131;
/** A window lower than this has no room for the version under what he said, so it goes beside it. */
const LOW = 346;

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
  private readonly plaque: Phaser.GameObjects.Graphics;
  private readonly quote: Phaser.GameObjects.BitmapText;
  private readonly where: Phaser.GameObjects.BitmapText;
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
    this.plaque = scene.add.graphics();
    this.quote = scene.add
      .bitmapText(0, 0, "title", "")
      .setOrigin(0.5, 0)
      .setLineSpacing(-4)
      .setCenterAlign();
    this.where = scene.add
      .bitmapText(0, 0, "label", "")
      .setOrigin(0.5, 0)
      .setCenterAlign()
      .setTint(PALETTE.gold);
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
        this.plaque,
        this.quote,
        this.where,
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
    const { plaque, quote, where, release } = this;
    const said = quote.text !== "";
    const low = height < LOW;
    const [gap, pad] = low ? [4, 8] : [10, 12];
    const wide = Math.min(width - 12, 430);
    balance(quote, wide - 40);
    credit(where, wide - 40);
    const top = CARD_FOOT + gap;
    quote.setY(top + pad);
    where.setY(Math.round(quote.y + quote.height) + between("tied", "title", "label"));
    const foot = Math.round(where.y + where.height + pad);
    plaque.setVisible(said);
    if (said) {
      drawPlaque(plaque, [-Math.round(wide / 2), top, wide, foot - top]);
    }
    if (said && low) {
      release.setPosition(Math.round((wide + release.width) / 2) + 10, foot - 6);
    } else {
      release.setPosition(0, said ? foot + 12 : 110);
    }
    const lowest = low ? foot : foot + 16;
    const middle = said ? Math.round((height + LOGO_TOP - lowest) / 2) : Math.round(height / 2);
    this.root.setPosition(Math.round(width / 2), middle);
    this.shade.setPosition(0, Math.round(height / 2) - middle).setSize(width + 60, height + 60);
  }

  show(
    copy: {
      title: string;
      amount: string;
      body: string;
      action: string;
      staged?: boolean;
      said?: Said;
    },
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
    const [quote, where] = copy.said ? printed(copy.said) : ["", ""];
    this.quote.setText(quote);
    this.where.setText(where);
    this.place(this.scene.scale.width, this.scene.scale.height);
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
