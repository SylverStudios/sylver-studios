import type Phaser from "phaser";
import { FONT_SIZE, PALETTE } from "../../art/art.ts";
import { DEPTH } from "../../juice/juice.ts";
import type { Rect } from "../../layout.ts";
import type { Floor } from "../../ui/floor.ts";
import { drawIcons, icon } from "./icons.ts";
import type { Post } from "./model.ts";
import { stamp } from "./words.ts";

const WIDEST = 272;
const PAD = 9;
const HEADER = 44;
const FOOTER = 17;
const FACE = 32;
/** Tall enough for the longest post in small print, so only a short one gets shouted. */
const LOUD = 96;
const SLAM_MS = 130;
const STAY_MS = 5200;
const PAPER = 0xff_ff_ff;
const GREY = 0x5b_64_70;

/** The way the app shortens it: "237K", "1,409". */
const brief = (count: number): string =>
  count < 10_000 ? count.toLocaleString("en-US") : `${Math.floor(count / 1000)}K`;

interface Size {
  width: number;
  height: number;
}

export interface Brand {
  name: string;
  colour: number;
}

/** One of his posts, as it looked, landing on the map like a rubber stamp. */
export class Card {
  private readonly scene: Phaser.Scene;
  private readonly floor: Floor;
  private readonly root: Phaser.GameObjects.Container;
  private readonly page: Phaser.GameObjects.Container;
  private readonly paper: Phaser.GameObjects.Graphics;
  private readonly brand: Phaser.GameObjects.BitmapText;
  private readonly check: Phaser.GameObjects.Image;
  private readonly text: Phaser.GameObjects.BitmapText;
  private readonly when: Phaser.GameObjects.BitmapText;
  private readonly counts: ReadonlyArray<{
    sign: Phaser.GameObjects.Image;
    number: Phaser.GameObjects.BitmapText;
  }>;
  private readonly bonus: Phaser.GameObjects.Container;
  private readonly bonusText: Phaser.GameObjects.BitmapText;
  private readonly bonusPlate: Phaser.GameObjects.Rectangle;
  private readonly zone: Phaser.GameObjects.Zone;
  private rect: Rect = { x: 0, y: 0, width: 200, height: 200 };

  constructor(scene: Phaser.Scene, floor: Floor) {
    drawIcons(scene);
    this.scene = scene;
    this.floor = floor;
    const print = (font: "title-plain" | "label-plain", tint: number) =>
      scene.add.bitmapText(0, 0, font, "").setTint(tint);
    this.paper = scene.add.graphics();
    const face = scene.add.image(PAD, PAD, "posting/avatar").setOrigin(0);
    const name = print("title-plain", PALETTE.ink).setText("Donald J. Trump").setPosition(48, 6);
    const handle = print("label-plain", GREY).setText("@realDonaldTrump").setPosition(48, 28);
    this.check = scene.add.image(name.x + name.width + 9, 19, icon("check"));
    this.brand = print("label-plain", GREY).setOrigin(1, 0);
    this.text = print("title-plain", PALETTE.ink).setPosition(PAD, HEADER);
    this.when = print("label-plain", GREY);
    this.counts = (["repost", "heart"] as const).map((sign) => ({
      sign: scene.add.image(0, 0, icon(sign)).setOrigin(0),
      number: print("label-plain", GREY),
    }));
    this.bonusPlate = scene.add
      .rectangle(0, 0, 10, 18, PALETTE.crimson)
      .setStrokeStyle(2, PALETTE.gold);
    this.bonusText = scene.add.bitmapText(0, 0, "label", "").setOrigin(0.5).setTint(PALETTE.gold);
    this.bonus = scene.add.container(0, 0, [this.bonusPlate, this.bonusText]).setAngle(-4);
    this.zone = scene.add.zone(0, 0, 10, 10).setOrigin(0).setInteractive({ useHandCursor: true });
    this.zone.on("pointerdown", () => this.dismiss());
    this.page = scene.add.container(0, 0, [
      this.paper,
      face,
      name,
      handle,
      this.check,
      this.brand,
      this.text,
      this.when,
      ...this.counts.flatMap(({ sign, number }) => [sign, number]),
      this.bonus,
      this.zone,
    ]);
    this.root = scene.add.container(0, 0, [this.page]).setDepth(DEPTH.card).setVisible(false);
  }

  place(rect: Rect): void {
    this.rect = rect;
    if (this.root.visible) {
      this.dismiss();
    }
  }

  /**
   * Brings it down hard. `onLand` runs when it hits, or at once if there is no room for the card:
   * a post counts whether or not anyone can see it.
   */
  slam(
    post: Post,
    brand: Brand,
    bonus: string | null,
    calm: boolean,
    onLand: (x: number, y: number) => void,
  ): void {
    const shown = this.floor.ask({
      kind: "post",
      rank: "deed",
      lasts: STAY_MS,
      now: true,
      fresh: 0,
      show: () => this.open(post, brand, bonus, calm, onLand),
      hide: () => this.close(),
      bounds: () => this.zone.getBounds(),
    });
    if (!shown) {
      onLand(
        Math.round(this.rect.x + this.rect.width / 2),
        Math.round(this.rect.y + this.rect.height / 2),
      );
    }
  }

  private open(
    post: Post,
    brand: Brand,
    bonus: string | null,
    calm: boolean,
    onLand: (x: number, y: number) => void,
  ): void {
    const { width, height } = this.write(post, brand, bonus);
    const x = Math.round(this.rect.x + this.rect.width / 2);
    const y = Math.round(this.rect.y + this.rect.height / 2);
    this.scene.tweens.killTweensOf(this.root);
    this.page.setPosition(-Math.round(width / 2), -Math.round(height / 2));
    this.root.setPosition(x, y).setVisible(true).setAlpha(1).setAngle(0).setScale(1);
    if (!calm) {
      this.root.setScale(3).setAlpha(0.2).setAngle(-9);
    }
    this.scene.tweens.add({
      targets: this.root,
      scale: 1,
      alpha: 1,
      angle: calm ? 0 : -1.5,
      duration: calm ? 1 : SLAM_MS,
      ease: "Cubic.easeIn",
      onComplete: () => {
        onLand(x, y);
        if (!calm) {
          this.scene.tweens.add({
            targets: this.root,
            angle: 0,
            duration: 500,
            ease: "Elastic.easeOut",
          });
        }
      },
    });
  }

  private dismiss(): void {
    this.floor.done("post");
  }

  private close(): void {
    this.scene.tweens.killTweensOf(this.root);
    this.scene.tweens.add({
      targets: this.root,
      scaleY: 0,
      duration: 150,
      ease: "Back.easeIn",
      onComplete: () => this.root.setVisible(false),
    });
  }

  /** Lays it out from the top left corner, and says how big it came out. */
  private write(post: Post, brand: Brand, bonus: string | null): Size {
    const width = Math.min(WIDEST, this.rect.width - 14);
    const room = width - PAD * 2;
    this.brand
      .setText(brand.name)
      .setTint(brand.colour)
      .setPosition(width - PAD, 9);
    this.check.setTint(brand.colour);
    this.text
      .setFontSize(FONT_SIZE["title-plain"] * 2)
      .setMaxWidth(room)
      .setLineSpacing(-8)
      .setText(post.text);
    if (this.text.height > LOUD || this.text.width > room) {
      this.text.setFontSize(FONT_SIZE["title-plain"]).setLineSpacing(-5);
    }
    const bottom = HEADER + Math.ceil(this.text.height) + 5;
    this.when.setText(stamp(post)).setPosition(PAD, bottom + 2);
    let right = width - PAD;
    for (const { sign, number } of this.counts.toReversed()) {
      const count = sign === this.counts[0]!.sign ? post.reposts : post.likes;
      const shown = count !== undefined;
      number.setVisible(shown).setText(shown ? brief(count) : "");
      number.setPosition(right - number.width, bottom + 2);
      sign
        .setVisible(shown)
        .setTint(brand.colour)
        .setPosition(number.x - sign.width - 3, bottom + 3);
      right = sign.x - 8;
    }
    const height = bottom + FOOTER;
    this.bonus.setVisible(bonus !== null).setPosition(width / 2, height + 13);
    this.bonusText.setText(bonus ?? "");
    this.bonusPlate.setSize(this.bonusText.width + 14, 18).setOrigin(0.5);
    this.zone.setSize(width, height);
    this.paper
      .clear()
      .fillStyle(0x00_00_00, 0.45)
      .fillRect(4, 5, width, height)
      .fillStyle(PALETTE.ink)
      .fillRect(-3, -3, width + 6, height + 6)
      .fillStyle(PALETTE.gold)
      .fillRect(-2, -2, width + 4, height + 4)
      .fillStyle(PAPER)
      .fillRect(0, 0, width, height)
      .fillStyle(brand.colour)
      .fillRect(0, 0, width, 3)
      .fillStyle(0xd8_de_e4)
      .fillRect(PAD, bottom - 1, room, 1)
      .fillStyle(brand.colour)
      .fillRect(PAD - 1, PAD - 1, FACE + 2, FACE + 2);
    return { width, height };
  }
}
