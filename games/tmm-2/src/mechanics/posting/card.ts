import type Phaser from "phaser";
import { FONT_SIZE, PALETTE } from "../../art/art.ts";
import type { FontKey } from "../../art/art.ts";
import { DEPTH } from "../../juice/juice.ts";
import type { Point } from "../../juice/juice.ts";
import { grown } from "../../layout.ts";
import type { Rect } from "../../layout.ts";
import type { Landed, Stage } from "../../stage/stage.ts";
import { drawIcons, icon } from "./icons.ts";
import type { Post } from "./model.ts";
import { brief, stamp } from "./words.ts";

const WIDEST = 272;
const PAD = 9;
const HEADER = 42;
const FOOTER = 18;
const GAP = 3;
const FACE = 32;
const PLATE = 18;
const SLAM_MS = 130;
export const STAY_MS = 5200;
const PAPER = 0xff_ff_ff;
const GRAY = 0x5b_64_70;
/** From a shout to small print. The tallest a shout may be is `most`. */
const PRINTS: ReadonlyArray<{ font: FontKey; times: number; leading: number; most?: number }> = [
  { font: "title-plain", times: 2, leading: -8, most: 96 },
  { font: "title-plain", times: 1, leading: -5 },
  { font: "body", times: 1, leading: 1 },
];

interface Size {
  width: number;
  height: number;
}

export interface Brand {
  name: string;
  color: number;
}

export interface Landing {
  post: Post;
  brand: Brand;
  /** What it does for him, on a plate across its foot. */
  pays: string;
  /** How long it stays. */
  ms: number;
}

interface Around {
  /** A decision is up. */
  out: boolean;
  hush: Stage["hush"];
}

/** One of his posts, as it looked, landing on the map like a rubber stamp. It goes by itself. */
export class Card {
  private readonly scene: Phaser.Scene;
  private readonly root: Phaser.GameObjects.Container;
  private readonly page: Phaser.GameObjects.Container;
  private readonly paper: Phaser.GameObjects.Graphics;
  private readonly bar: Phaser.GameObjects.Graphics;
  private readonly brand: Phaser.GameObjects.BitmapText;
  private readonly check: Phaser.GameObjects.Image;
  private readonly text: Phaser.GameObjects.BitmapText;
  private readonly when: Phaser.GameObjects.BitmapText;
  private readonly counts: ReadonlyArray<{
    sign: Phaser.GameObjects.Image;
    number: Phaser.GameObjects.BitmapText;
  }>;
  private readonly pays: Phaser.GameObjects.Container;
  private readonly paysText: Phaser.GameObjects.BitmapText;
  private readonly paysPlate: Phaser.GameObjects.Rectangle;
  private readonly zone: Phaser.GameObjects.Zone;
  private rect: Rect = { x: 0, y: 0, width: 200, height: 200 };
  /** Where it goes when it is done: RECEIPTS. */
  private home: Point = { x: 0, y: 0 };
  private size: Size = { width: 0, height: 0 };
  /** The foot of the paper. The plate hangs under it. */
  private foot = 0;
  private up = false;
  private leftMs = 0;
  private totalMs = STAY_MS;
  /** The finger that is on it. */
  private finger: Phaser.Input.Pointer | null = null;

  constructor(scene: Phaser.Scene) {
    drawIcons(scene);
    this.scene = scene;
    const print = (font: FontKey, tint: number) =>
      scene.add.bitmapText(0, 0, font, "").setTint(tint);
    this.paper = scene.add.graphics();
    this.bar = scene.add.graphics();
    const face = scene.add.image(PAD, PAD, "posting/avatar").setOrigin(0);
    const name = print("title-plain", PALETTE.ink).setText("Donald J. Trump").setPosition(48, 6);
    const handle = print("label-plain", GRAY).setText("@realDonaldTrump").setPosition(48, 27);
    this.check = scene.add.image(name.x + name.width + 9, 19, icon("check"));
    this.brand = print("label-plain", GRAY).setOrigin(1, 0);
    this.text = print("title-plain", PALETTE.ink).setPosition(PAD, HEADER);
    this.when = print("label-plain", GRAY);
    this.counts = (["repost", "heart"] as const).map((sign) => ({
      sign: scene.add.image(0, 0, icon(sign)).setOrigin(0),
      number: print("label-plain", GRAY),
    }));
    this.paysPlate = scene.add
      .rectangle(0, 0, 10, PLATE, PALETTE.crimson)
      .setStrokeStyle(2, PALETTE.gold);
    this.paysText = scene.add.bitmapText(0, 0, "label", "").setOrigin(0.5).setTint(PALETTE.gold);
    this.pays = scene.add.container(0, 0, [this.paysPlate, this.paysText]);
    this.zone = scene.add.zone(0, 0, 10, 10).setOrigin(0).setInteractive({ useHandCursor: true });
    this.zone.on("pointerdown", (pointer: Phaser.Input.Pointer) => {
      if (pointer.wasTouch) {
        this.finger = pointer;
      } else {
        this.leave();
      }
    });
    this.zone.on("pointerup", (pointer: Phaser.Input.Pointer) => {
      if (this.finger === pointer && pointer.upTime - pointer.downTime < 380) {
        this.leave();
      }
    });
    this.page = scene.add.container(0, 0, [
      this.paper,
      face,
      name,
      handle,
      this.check,
      this.brand,
      this.text,
      this.when,
      this.bar,
      ...this.counts.flatMap(({ sign, number }) => [sign, number]),
      this.pays,
      this.zone,
    ]);
    this.root = scene.add.container(0, 0, [this.page]).setDepth(DEPTH.card).setVisible(false);
  }

  place(rect: Rect, home: Point): void {
    this.rect = rect;
    this.home = home;
    this.clear();
  }

  /** What it covers, while it can be seen. */
  get bounds(): Landed | null {
    if (!this.up || !this.root.visible) {
      return null;
    }
    const { width, height } = this.size;
    const [x, y] = [this.root.x + this.page.x, this.root.y + this.page.y];
    const wide = this.paysPlate.width;
    return {
      x: this.root.x - width / 2,
      y: this.root.y - height / 2,
      width,
      height,
      parts: [
        grown({ x, y, width, height: this.foot }, 3),
        grown(
          {
            x: x + this.pays.x - wide / 2,
            y: y + this.pays.y - PLATE / 2,
            width: wide,
            height: PLATE,
          },
          1,
        ),
      ],
    };
  }

  /** Brings it down hard. `onLand` runs when it hits. */
  slam({ post, brand, pays, ms }: Landing, calm: boolean, onLand: (at: Point) => void): void {
    const size = this.write(post, brand, pays);
    this.size = size;
    const at = {
      x: Math.round(this.rect.x + this.rect.width / 2),
      y: Math.round(this.rect.y + this.rect.height / 2),
    };
    this.up = true;
    this.finger = null;
    this.leftMs = ms;
    this.totalMs = ms;
    this.scene.tweens.killTweensOf(this.root);
    this.page.setPosition(-Math.round(size.width / 2), -Math.round(size.height / 2));
    this.root.setPosition(at.x, at.y).setVisible(true).setAlpha(1).setAngle(0).setScale(1);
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
        onLand(at);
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

  /** It steps out while a decision is up. The timer stops for that, while it is pointed at, and while he is asleep. */
  update(deltaMs: number, { out, hush: { asleep, mouse } }: Around): void {
    if (!this.up) {
      return;
    }
    this.root.setVisible(!out);
    this.zone.input!.enabled = !out;
    if (out) {
      return;
    }
    const { width, height } = this.size;
    const over =
      mouse &&
      Math.abs(mouse.worldX - this.root.x) <= width / 2 &&
      Math.abs(mouse.worldY - this.root.y) <= height / 2;
    const held = !asleep && (this.finger?.isDown || over);
    this.leftMs -= held || asleep ? 0 : deltaMs;
    const track = { x: PAD, y: this.foot - 5, width: width - PAD * 2 };
    this.bar
      .clear()
      .fillStyle(held ? PALETTE.ink : 0xd8_de_e4)
      .fillRect(track.x, track.y, track.width, 3)
      .fillStyle(held ? PALETTE.gold : PALETTE.crimson)
      .fillRect(
        track.x,
        track.y,
        Math.ceil((track.width * Math.max(0, this.leftMs)) / this.totalMs),
        3,
      );
    if (this.leftMs <= 0) {
      this.leave();
    }
  }

  clear(): void {
    this.up = false;
    this.scene.tweens.killTweensOf(this.root);
    this.root.setVisible(false);
  }

  /** Into RECEIPTS, where it can be read again. */
  private leave(): void {
    if (!this.up) {
      return;
    }
    this.up = false;
    this.zone.input!.enabled = false;
    this.scene.tweens.killTweensOf(this.root);
    this.scene.tweens.add({
      targets: this.root,
      ...this.home,
      scale: 0.08,
      alpha: 0.5,
      duration: 260,
      ease: "Quad.easeIn",
      onComplete: () => this.root.setVisible(false),
    });
  }

  /** Lays it out from the top left corner, and says how big it came out. */
  private write(post: Post, brand: Brand, pays: string): Size {
    const width = Math.min(WIDEST, this.rect.width);
    const room = width - PAD * 2;
    const tallest = this.rect.height - HEADER - GAP - FOOTER - PLATE / 2 - 5;
    this.brand
      .setText(brand.name)
      .setTint(brand.color)
      .setPosition(width - PAD, 9);
    this.check.setTint(brand.color);
    for (const { font, times, leading, most = Infinity } of PRINTS) {
      this.text
        .setFont(font, FONT_SIZE[font] * times)
        .setLineSpacing(leading)
        .setMaxWidth(room)
        .setText(post.text);
      if (this.text.height <= Math.min(tallest, most) && this.text.width <= room) {
        break;
      }
    }
    const bottom = HEADER + Math.ceil(this.text.height) + GAP;
    this.when.setText(stamp(post)).setPosition(PAD, bottom + 2);
    let right = width - PAD;
    for (const { sign, number } of this.counts.toReversed()) {
      const count = sign === this.counts[0]!.sign ? post.reposts : post.likes;
      const shown = count !== undefined;
      number.setVisible(shown).setText(shown ? brief(count) : "");
      number.setPosition(right - number.width, bottom + 2);
      sign
        .setVisible(shown)
        .setTint(brand.color)
        .setPosition(number.x - sign.width - 3, bottom + 3);
      right = sign.x - 8;
    }
    const paper = bottom + FOOTER;
    this.foot = paper;
    this.paysText.setText(pays);
    this.paysPlate.setSize(Math.ceil(this.paysText.width) + 16, PLATE).setOrigin(0.5);
    this.pays.setPosition(Math.round(width / 2), paper + 5);
    const height = paper + PLATE / 2 + 5;
    this.zone.setSize(width, height);
    this.paper
      .clear()
      .fillStyle(0x00_00_00, 0.45)
      .fillRect(4, 5, width, paper)
      .fillStyle(PALETTE.ink)
      .fillRect(-3, -3, width + 6, paper + 6)
      .fillStyle(PALETTE.gold)
      .fillRect(-2, -2, width + 4, paper + 4)
      .fillStyle(PAPER)
      .fillRect(0, 0, width, paper)
      .fillStyle(brand.color)
      .fillRect(0, 0, width, 3)
      .fillStyle(0xd8_de_e4)
      .fillRect(PAD, bottom - 1, room, 1)
      .fillStyle(brand.color)
      .fillRect(PAD - 1, PAD - 1, FACE + 2, FACE + 2);
    return { width, height };
  }
}
