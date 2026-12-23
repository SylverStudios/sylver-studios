import type Phaser from "phaser";
import { FONT_SIZE, PALETTE } from "../art/art.ts";
import { DEPTH } from "../juice/juice.ts";
import type { Floor, Turn } from "./floor.ts";

/** Long enough to read the title and the joke under it. */
const STAY_MS = 4200;

/** A headline across the screen, under his chin. It takes its turn with the cards. */
export class Banner {
  private readonly scene: Phaser.Scene;
  private readonly floor: Floor;
  private readonly root: Phaser.GameObjects.Container;
  private readonly stripe: Phaser.GameObjects.Rectangle;
  private readonly edge: Phaser.GameObjects.Rectangle;
  private readonly title: Phaser.GameObjects.BitmapText;
  private readonly note: Phaser.GameObjects.BitmapText;
  private foot = 0;

  constructor(scene: Phaser.Scene, floor: Floor) {
    this.scene = scene;
    this.floor = floor;
    this.edge = scene.add.rectangle(0, 0, 10, 56, PALETTE.gold);
    this.stripe = scene.add.rectangle(0, 0, 10, 50, 0x9c_11_1c);
    this.title = scene.add.bitmapText(0, -8, "cash", "").setOrigin(0.5);
    this.note = scene.add.bitmapText(0, 11, "label", "").setOrigin(0.5, 0).setCenterAlign();
    this.root = scene.add
      .container(0, 0, [this.edge, this.stripe, this.title, this.note])
      .setDepth(DEPTH.banner)
      .setVisible(false);
  }

  /** Its bottom edge goes here. */
  place(foot: number): void {
    this.foot = foot;
  }

  /** `how` says when it can be read, if not simply soon. */
  show(title: string, note: string, how: Partial<Turn> = {}): void {
    this.floor.ask({
      kind: "banner",
      rank: "deed",
      lasts: STAY_MS,
      show: () => this.unroll(title, note),
      hide: () => this.roll(),
      ...how,
    });
  }

  private unroll(title: string, note: string): void {
    const { width } = this.scene.scale;
    this.scene.tweens.killTweensOf([this.root, this.title]);
    this.title.setFont("cash", FONT_SIZE.cash).setText(title);
    if (this.title.width > width - 12) {
      this.title.setFont("title", FONT_SIZE.title);
    }
    this.note.setText(note).setMaxWidth(width - 16);
    const extra = Math.max(0, Math.round(this.note.height) - 8);
    this.edge.setSize(width + 40, 56 + extra).setPosition(0, extra / 2);
    this.stripe.setSize(width + 40, 50 + extra).setPosition(0, extra / 2);
    this.root
      .setPosition(width / 2, Math.round(this.foot - 28 - extra))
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
