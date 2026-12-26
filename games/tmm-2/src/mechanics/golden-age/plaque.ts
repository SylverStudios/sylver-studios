import type Phaser from "phaser";
import { FONT_SIZE, PALETTE } from "../../art/art.ts";
import { DEPTH } from "../../juice/juice.ts";
import type { Point } from "../../juice/juice.ts";
import type { Rect } from "../../layout.ts";
import type { Floor } from "../../ui/floor.ts";
import type { Deal } from "./model.ts";

const WIDEST = 246;
const PAD = 9;
const HEADER = 15;
const PICTURE = { width: 60, height: 54 };
const STAY_MS = 6400;
const FATE_MS = 1500;

interface Size {
  width: number;
  height: number;
}

/** Goes up when his name does: what it is, what really happened, and whether it stayed. */
export class Plaque {
  private readonly scene: Phaser.Scene;
  private readonly floor: Floor;
  private readonly root: Phaser.GameObjects.Container;
  private readonly brass: Phaser.GameObjects.Graphics;
  private readonly heading: Phaser.GameObjects.BitmapText;
  private readonly picture: Phaser.GameObjects.Image;
  private readonly plate: Phaser.GameObjects.Image;
  private readonly name: Phaser.GameObjects.BitmapText;
  private readonly joke: Phaser.GameObjects.BitmapText;
  private readonly fact: Phaser.GameObjects.BitmapText;
  private readonly fate: Phaser.GameObjects.Container;
  private readonly fatePlate: Phaser.GameObjects.Rectangle;
  private readonly fateText: Phaser.GameObjects.BitmapText;
  private readonly zone: Phaser.GameObjects.Zone;
  private rect: Rect = { x: 0, y: 0, width: 200, height: 200 };

  constructor(scene: Phaser.Scene, floor: Floor) {
    this.scene = scene;
    this.floor = floor;
    const print = (font: "title" | "label", tint: number) =>
      scene.add.bitmapText(0, 0, font, "").setTint(tint);
    this.brass = scene.add.graphics();
    this.heading = print("label", PALETTE.ink)
      .setFont("label-plain", FONT_SIZE["label-plain"])
      .setText("NOW WITH YOUR NAME ON IT")
      .setOrigin(0.5);
    this.picture = scene.add.image(0, 0, "golden-age/nameplate");
    this.plate = scene.add.image(0, 0, "golden-age/nameplate");
    this.name = print("title", PALETTE.gold).setLineSpacing(-7);
    this.joke = print("label", 0xff_ff_ff).setLineSpacing(3);
    this.fact = print("title", 0xff_ff_ff).setLineSpacing(-6);
    this.fatePlate = scene.add
      .rectangle(0, 0, 10, 17, PALETTE.ink, 0.95)
      .setStrokeStyle(2, PALETTE.red);
    this.fateText = print("label", PALETTE.red).setOrigin(0.5);
    this.fate = scene.add.container(0, 0, [this.fatePlate, this.fateText]);
    this.zone = scene.add.zone(0, 0, 10, 10).setOrigin(0).setInteractive({ useHandCursor: true });
    this.zone.on("pointerdown", () => this.dismiss());
    this.root = scene.add
      .container(0, 0, [
        this.brass,
        this.heading,
        this.picture,
        this.plate,
        this.name,
        this.joke,
        this.fact,
        this.fate,
        this.zone,
      ])
      .setDepth(DEPTH.card)
      .setVisible(false);
  }

  place(rect: Rect): void {
    this.rect = rect;
    this.dismiss();
  }

  /** `onFate` runs when what became of it lands on the picture. */
  show(deal: Deal, calm: boolean, onFate: (at: Point) => void): void {
    this.floor.ask({
      kind: "plaque",
      rank: "deed",
      lasts: STAY_MS,
      show: () => this.open(deal, calm, onFate),
      hide: () => this.close(),
      bounds: () => this.zone.getBounds(),
    });
  }

  private open(deal: Deal, calm: boolean, onFate: (at: Point) => void): void {
    this.scene.tweens.killTweensOf([this.root, this.plate, this.fate]);
    const { width, height } = this.write(deal);
    const x = Math.round(this.rect.x + (this.rect.width - width) / 2);
    const y = Math.round(this.rect.y + (this.rect.height - height) / 2);
    this.root.setPosition(x, y).setVisible(true).setAlpha(1);
    const { x: left, y: top } = this.plate;
    if (calm) {
      this.fate
        .setVisible(deal.fate !== null)
        .setAlpha(1)
        .setScale(1);
      this.plate.setVisible(deal.fate === null);
    } else {
      this.root.setY(y + 24).setAlpha(0);
      this.scene.tweens.add({
        targets: this.root,
        y,
        alpha: 1,
        duration: 220,
        ease: "Back.easeOut",
      });
      this.plate.setScale(3).setAlpha(0);
      this.scene.tweens.add({
        targets: this.plate,
        scale: 1,
        alpha: 1,
        delay: 220,
        duration: 140,
        ease: "Cubic.easeIn",
      });
      this.fate
        .setVisible(deal.fate !== null)
        .setAlpha(0)
        .setScale(3.4);
      if (deal.fate) {
        this.scene.tweens.add({
          targets: this.fate,
          scale: 1,
          alpha: 1,
          delay: FATE_MS,
          duration: 120,
          ease: "Cubic.easeIn",
          onComplete: () => onFate({ x: x + left, y: y + top }),
        });
        this.scene.tweens.add({
          targets: this.plate,
          angle: 70,
          y: height + 30,
          alpha: 0,
          delay: FATE_MS + 120,
          duration: 620,
          ease: "Quad.easeIn",
        });
      }
    }
  }

  dismiss(): void {
    this.floor.done("plaque");
  }

  private close(): void {
    this.scene.tweens.killTweensOf([this.root, this.plate, this.fate]);
    this.scene.tweens.add({
      targets: this.root,
      alpha: 0,
      duration: 160,
      onComplete: () => this.root.setVisible(false),
    });
  }

  /** Lays it out from its top left corner, and says how big it came out. */
  private write({ id, name, joke, fact, fate }: Deal): Size {
    const width = Math.min(WIDEST, this.rect.width - 14);
    const left = PAD + PICTURE.width + 6;
    const beside = width - left - PAD;
    const middle = { x: PAD + PICTURE.width / 2, y: HEADER + 4 + PICTURE.height / 2 };
    this.heading.setPosition(Math.round(width / 2), 8);
    this.picture.setTexture(`golden-age/${id}`).setPosition(middle.x, middle.y);
    this.plate
      .setPosition(middle.x, middle.y + 21)
      .setAngle(0)
      .setScale(1)
      .setAlpha(1);
    this.plate.setVisible(true);
    this.name
      .setMaxWidth(beside)
      .setText(name)
      .setPosition(left, HEADER + 1);
    const under = HEADER + 1 + Math.ceil(this.name.height) + 2;
    this.joke.setMaxWidth(beside).setText(joke.toUpperCase()).setPosition(left, under);
    const rule = Math.max(HEADER + PICTURE.height + 10, under + Math.ceil(this.joke.height) + 5);
    this.fact
      .setMaxWidth(width - PAD * 2)
      .setText(fact)
      .setPosition(PAD, rule + 1);
    const height = rule + Math.ceil(this.fact.height) + 9;
    this.fateText.setText(fate ?? "");
    this.fatePlate.setSize(this.fateText.width + 12, 17).setOrigin(0.5);
    this.fate
      .setPosition(Math.max(this.fateText.width / 2 + 4, middle.x), middle.y + 17)
      .setAngle(-6);
    this.zone.setSize(width, height);
    this.brass
      .clear()
      .fillStyle(0, 0.45)
      .fillRect(4, 5, width, height)
      .fillStyle(PALETTE.ink)
      .fillRect(-3, -3, width + 6, height + 6)
      .fillStyle(PALETTE.gold)
      .fillRect(-2, -2, width + 4, height + 4)
      .fillStyle(PALETTE.velvet)
      .fillRect(0, HEADER, width, height - HEADER)
      .fillStyle(PALETTE.goldDark)
      .fillRect(PAD, rule - 1, width - PAD * 2, 1);
    return { width, height };
  }
}
