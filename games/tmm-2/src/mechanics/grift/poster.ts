import type Phaser from "phaser";
import { FONT_SIZE, PALETTE } from "../../art/art.ts";
import { DEPTH } from "../../juice/juice.ts";
import type { Point } from "../../juice/juice.ts";
import type { Rect } from "../../layout.ts";
import type { Floor } from "../../ui/floor.ts";
import type { Notice } from "./words.ts";

const WIDEST = 252;
const PAD = 9;
const HEADER = 15;
const PICTURE = 66;
const PAPER = 0xff_f4_dc;
const GREY = 0x7a_64_58;
const STAY_MS = 5200;

interface Size {
  width: number;
  height: number;
}

export interface Goods {
  id: string;
  name: string;
  /** What it really cost, or null. */
  price: string | null;
  caption: string;
  notice: Notice;
  /** Stamped across the picture once it is over. */
  stamp: string | null;
}

/** An advertisement for something of his, and later the notice of how it ended. */
export class Poster {
  private readonly scene: Phaser.Scene;
  private readonly floor: Floor;
  private readonly root: Phaser.GameObjects.Container;
  private readonly page: Phaser.GameObjects.Container;
  private readonly paper: Phaser.GameObjects.Graphics;
  private readonly rays: Phaser.GameObjects.Graphics;
  private readonly heading: Phaser.GameObjects.BitmapText;
  private readonly picture: Phaser.GameObjects.Image;
  private readonly name: Phaser.GameObjects.BitmapText;
  private readonly price: Phaser.GameObjects.BitmapText;
  private readonly caption: Phaser.GameObjects.BitmapText;
  private readonly text: Phaser.GameObjects.BitmapText;
  private readonly note: Phaser.GameObjects.BitmapText;
  private readonly stamp: Phaser.GameObjects.Container;
  private readonly stampPlate: Phaser.GameObjects.Rectangle;
  private readonly stampText: Phaser.GameObjects.BitmapText;
  private readonly zone: Phaser.GameObjects.Zone;
  private rect: Rect = { x: 0, y: 0, width: 200, height: 200 };

  constructor(scene: Phaser.Scene, floor: Floor) {
    this.scene = scene;
    this.floor = floor;
    const print = (font: "title-plain" | "label-plain" | "label", tint: number) =>
      scene.add.bitmapText(0, 0, font, "").setTint(tint);
    this.paper = scene.add.graphics();
    this.rays = scene.add.graphics();
    for (let i = 0; i < 10; i++) {
      const from = (i / 10) * Math.PI * 2;
      this.rays
        .fillStyle(PALETTE.rays, 0.55)
        .slice(0, 0, PICTURE / 2, from, from + Math.PI / 10)
        .fillPath();
    }
    this.heading = print("label", PALETTE.gold).setOrigin(0.5);
    this.picture = scene.add.image(0, 0, "grift/ties");
    this.name = print("title-plain", PALETTE.brown).setLineSpacing(-7);
    this.price = print("title-plain", PALETTE.crimson);
    this.caption = print("label-plain", PALETTE.forest);
    this.text = print("title-plain", PALETTE.ink).setLineSpacing(-6);
    this.note = print("label-plain", GREY);
    this.stampPlate = scene.add
      .rectangle(0, 0, 10, 17, PAPER, 0.94)
      .setStrokeStyle(2, PALETTE.crimson);
    this.stampText = print("label-plain", PALETTE.crimson).setOrigin(0.5);
    this.stamp = scene.add.container(0, 0, [this.stampPlate, this.stampText]);
    this.zone = scene.add.zone(0, 0, 10, 10).setOrigin(0).setInteractive({ useHandCursor: true });
    this.zone.on("pointerdown", () => this.dismiss());
    this.page = scene.add.container(0, 0, [
      this.paper,
      this.rays,
      this.heading,
      this.picture,
      this.name,
      this.price,
      this.caption,
      this.text,
      this.note,
      this.stamp,
      this.zone,
    ]);
    this.root = scene.add.container(0, 0, [this.page]).setDepth(DEPTH.card).setVisible(false);
  }

  place(rect: Rect): void {
    this.rect = rect;
    this.dismiss();
  }

  /** Puts it up. `onLand` runs when it is there, or when the stamp comes down on it. */
  show(goods: Goods, calm: boolean, onLand: (at: Point) => void): void {
    const over = goods.stamp !== null;
    this.floor.ask({
      kind: over ? "obituary" : "advert",
      rank: over ? "chatter" : "deed",
      lasts: STAY_MS,
      show: () => this.open(goods, calm, onLand),
      hide: () => this.close(),
      bounds: () => this.zone.getBounds(),
    });
  }

  private open(goods: Goods, calm: boolean, onLand: (at: Point) => void): void {
    const { width, height } = this.write(goods);
    const x = Math.round(this.rect.x + this.rect.width / 2);
    const y = Math.round(this.rect.y + this.rect.height / 2);
    this.scene.tweens.killTweensOf([this.root, this.stamp, this.rays]);
    this.page.setPosition(-Math.round(width / 2), -Math.round(height / 2));
    this.root.setPosition(x, y).setVisible(true).setAlpha(1).setAngle(0).setScale(1);
    if (!calm) {
      this.root.setScale(goods.stamp ? 1 : 0.2, goods.stamp ? 0.1 : 0.2);
      this.scene.tweens.add({
        targets: this.root,
        scaleX: 1,
        scaleY: 1,
        duration: 230,
        ease: "Back.easeOut",
      });
      this.scene.tweens.add({ targets: this.rays, angle: 360, duration: 9000 });
    }
    this.stamp.setVisible(goods.stamp !== null).setAngle(-9);
    if (goods.stamp) {
      this.stamp.setScale(calm ? 1 : 4).setAlpha(calm ? 1 : 0);
      this.scene.tweens.add({
        targets: this.stamp,
        scale: 1,
        alpha: 1,
        delay: calm ? 0 : 420,
        duration: calm ? 1 : 120,
        ease: "Cubic.easeIn",
        onComplete: () => onLand({ x, y: y - height / 2 + HEADER + PICTURE / 2 }),
      });
    } else {
      onLand({ x: x - width / 2 + PAD + PICTURE / 2, y: y - height / 2 + HEADER + PICTURE / 2 });
    }
  }

  dismiss(): void {
    this.floor.done("advert");
    this.floor.done("obituary");
  }

  private close(): void {
    this.scene.tweens.killTweensOf([this.root, this.stamp]);
    this.scene.tweens.add({
      targets: this.root,
      scaleY: 0,
      duration: 150,
      ease: "Back.easeIn",
      onComplete: () => this.root.setVisible(false),
    });
  }

  /** Lays it out from the top left corner, and says how big it came out. */
  private write({ id, name, price, caption, notice, stamp }: Goods): Size {
    const over = stamp !== null;
    const width = Math.min(WIDEST, this.rect.width - 14);
    const room = width - PAD * 2;
    const left = PAD + PICTURE + 6;
    const beside = width - left - PAD + 2;
    const middle = { x: PAD + PICTURE / 2 - 2, y: HEADER + PICTURE / 2 + 3 };
    this.heading
      .setText(notice.heading)
      .setTint(over ? 0xff_ff_ff : PALETTE.gold)
      .setPosition(Math.round(width / 2), 8);
    this.rays.setPosition(middle.x, middle.y).setVisible(!over);
    this.picture
      .setTexture(`grift/${id}`)
      .setPosition(middle.x, middle.y)
      .setTint(over ? 0x8c_80_80 : 0xff_ff_ff)
      .setAngle(over ? 8 : 0);
    this.name
      .setFontSize(FONT_SIZE["title-plain"])
      .setMaxWidth(beside)
      .setText(name)
      .setPosition(left, HEADER);
    let y = HEADER + Math.ceil(this.name.height) - 3;
    this.price.setText(price ?? "").setPosition(left, y);
    y += price ? 18 : 3;
    this.caption.setMaxWidth(beside).setText(caption.toUpperCase()).setPosition(left, y);
    y = Math.max(HEADER + PICTURE + 6, y + Math.ceil(this.caption.height) + 4);
    const rule = y;
    this.text.setMaxWidth(room).setText(notice.text).setPosition(PAD, y);
    y += Math.ceil(this.text.height) + 3;
    this.note.setText(notice.note).setPosition(PAD, y);
    const height = y + 13;
    this.stampText.setText(stamp ?? "");
    this.stampPlate.setSize(this.stampText.width + 12, 17).setOrigin(0.5);
    this.stamp.setPosition(Math.max(this.stampText.width / 2 + 4, middle.x), middle.y + 10);
    this.zone.setSize(width, height);
    this.paper
      .clear()
      .fillStyle(0x00_00_00, 0.45)
      .fillRect(4, 5, width, height)
      .fillStyle(PALETTE.ink)
      .fillRect(-3, -3, width + 6, height + 6)
      .fillStyle(over ? 0x8a_80_78 : PALETTE.gold)
      .fillRect(-2, -2, width + 4, height + 4)
      .fillStyle(over ? 0xe6_dc_cc : PAPER)
      .fillRect(0, 0, width, height)
      .fillStyle(over ? PALETTE.ink : PALETTE.crimson)
      .fillRect(0, 0, width, HEADER)
      .fillStyle(over ? 0xb8_a8_98 : 0xe8_c8_80)
      .fillRect(PAD, rule, room, 1);
    return { width, height };
  }
}
