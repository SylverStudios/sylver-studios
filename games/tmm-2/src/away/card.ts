import type Phaser from "phaser";
import { FONT_SIZE, PALETTE } from "../art/art.ts";
import { DEPTH } from "../juice/juice.ts";
import type { Point } from "../juice/juice.ts";
import type { Floor } from "../ui/floor.ts";
import type { Tips } from "../ui/tips.ts";
import { Choice } from "./choice.ts";
import type { Offer } from "./choice.ts";
import { Portrait } from "./portrait.ts";
import type { Picture } from "./readings.ts";

const PAD = 8;
const STRIP = 15;
const GAP = 3;
const PAPER = 0xf6_f1_e4;
const GREY = 0x6a_60_5a;
/** At most this many answers, in the colours of the buttons on a case. */
const COLOURS = [PALETTE.crimson, PALETTE.forest, 0x9a_5a_0a];

/** What is written on it, before he answers. */
export interface Asked {
  picture: Picture;
  /** Which of his things it is about. */
  about: string;
  heading: string;
  text: string;
  offers: ReadonlyArray<Offer>;
}

/** And afterwards: what came of it, and then what really happened, under a heading of its own. */
export interface Told {
  stamp: string;
  good: boolean;
  result: string;
  after: string;
  byline: string;
  /** What puts the card away. */
  onward: Offer;
}

/** As wide as this, or as the screen. */
const WIDEST = 300;
const MARGIN = 5;

/** Something about one of his things that he has to decide, in the middle of the screen. It stays until he has. */
export class Card {
  private readonly scene: Phaser.Scene;
  private readonly floor: Floor;
  private readonly root: Phaser.GameObjects.Container;
  private readonly page: Phaser.GameObjects.Container;
  private readonly paper: Phaser.GameObjects.Graphics;
  private readonly portrait: Portrait;
  private readonly about: Phaser.GameObjects.BitmapText;
  private readonly heading: Phaser.GameObjects.BitmapText;
  private readonly text: Phaser.GameObjects.BitmapText;
  private readonly head: Phaser.GameObjects.BitmapText;
  private readonly after: Phaser.GameObjects.BitmapText;
  private readonly byline: Phaser.GameObjects.BitmapText;
  private readonly stamp: Phaser.GameObjects.Container;
  private readonly stampPlate: Phaser.GameObjects.Rectangle;
  private readonly stampText: Phaser.GameObjects.BitmapText;
  private readonly zone: Phaser.GameObjects.Zone;
  private readonly choices: ReadonlyArray<Choice>;
  private asked: Asked | null = null;
  private told: Told | null = null;
  private width = WIDEST;

  constructor(scene: Phaser.Scene, floor: Floor, tips: Tips, press: (which: number) => void) {
    this.scene = scene;
    this.floor = floor;
    const print = (font: "title-plain" | "body" | "label-plain" | "label", tint: number) =>
      scene.add.bitmapText(0, 0, font, "").setTint(tint);
    this.paper = scene.add.graphics();
    this.portrait = new Portrait(scene);
    this.about = print("label", 0xff_ff_ff).setOrigin(0.5);
    this.heading = print("title-plain", PALETTE.crimson).setLineSpacing(-7);
    this.text = print("body", PALETTE.ink).setLineSpacing(1);
    this.head = print("label-plain", PALETTE.crimson).setText("WHAT REALLY HAPPENED");
    this.after = print("body", PALETTE.ink).setLineSpacing(1);
    this.byline = print("label-plain", GREY).setLineSpacing(2);
    this.stampPlate = scene.add.rectangle(0, 0, 10, 26, PAPER, 0.94);
    this.stampText = print("title-plain", PALETTE.crimson).setOrigin(0.5);
    this.stamp = scene.add.container(0, 0, [this.stampPlate, this.stampText]);
    this.zone = scene.add.zone(0, 0, 10, 10).setOrigin(0).setInteractive();
    this.choices = COLOURS.map((colour, i) => new Choice(scene, colour, tips, () => press(i)));
    this.page = scene.add.container(0, 0, [
      this.paper,
      this.portrait.root,
      this.about,
      this.heading,
      this.text,
      this.head,
      this.after,
      this.byline,
      this.stamp,
      this.zone,
      ...this.choices.map(({ root }) => root),
    ]);
    this.root = scene.add.container(0, 0, [this.page]).setDepth(DEPTH.card).setVisible(false);
  }

  get middle(): Point {
    return { x: this.root.x, y: this.root.y };
  }

  /** The screen has another size, or an answer another price. */
  rewrite(asked: Asked): void {
    if (this.asked) {
      this.asked = asked;
      this.write();
    }
  }

  ask(asked: Asked, calm: boolean): void {
    this.turn(() => {
      this.asked = asked;
      this.told = null;
      this.write();
      this.root
        .setVisible(true)
        .setScale(calm ? 1 : 1.5)
        .setAlpha(calm ? 1 : 0.2);
      this.scene.tweens.add({
        targets: this.root,
        scale: 1,
        alpha: 1,
        duration: calm ? 1 : 150,
        ease: "Cubic.easeIn",
      });
    });
  }

  /** How it came out, stamped on it, and under that how it really came out. */
  tell(asked: Asked, told: Told, calm: boolean, onStamp: () => void): void {
    this.turn(() => {
      this.asked = asked;
      this.told = told;
      this.write();
      this.root.setVisible(true).setScale(1).setAlpha(1);
      this.stamp
        .setAngle(-5)
        .setScale(calm ? 1 : 3.4)
        .setAlpha(calm ? 1 : 0);
      this.scene.tweens.add({
        targets: this.stamp,
        scale: 1,
        alpha: 1,
        delay: calm ? 0 : 160,
        duration: calm ? 1 : 130,
        ease: "Cubic.easeIn",
        onComplete: onStamp,
      });
    });
  }

  close(): void {
    this.asked = null;
    this.floor.done("dilemma");
  }

  /** What he can pay for changes while he thinks. */
  update(deltaMs: number, asked: Asked): void {
    this.choices.forEach((choice) => choice.update(deltaMs));
    if (this.asked?.offers.some(({ ready }, i) => ready !== asked.offers[i]?.ready)) {
      this.rewrite(asked);
    }
  }

  private turn(show: () => void): void {
    this.floor.ask({
      kind: "dilemma",
      rank: "court",
      now: true,
      fresh: Infinity,
      lasts: Infinity,
      show,
      hide: () => {
        this.scene.tweens.killTweensOf([this.root, this.stamp]);
        this.root.setVisible(false);
      },
      bounds: () => this.zone.getBounds(),
    });
  }

  private write(): void {
    const { asked } = this;
    if (!asked) {
      return;
    }
    const { width: across, height: tall } = this.scene.scale;
    this.width = Math.min(WIDEST, across - MARGIN * 2);
    let height = this.lay(asked, false);
    if (height > tall - MARGIN * 2) {
      height = this.lay(asked, true);
    }
    const { width } = this;
    this.zone.setSize(width, height);
    this.paper
      .clear()
      .fillStyle(0, 0.5)
      .fillRect(4, 5, width, height)
      .fillStyle(PALETTE.ink)
      .fillRect(-3, -3, width + 6, height + 6)
      .fillStyle(PALETTE.gold)
      .fillRect(-2, -2, width + 4, height + 4)
      .fillStyle(PAPER)
      .fillRect(0, 0, width, height)
      .fillStyle(PALETTE.ink)
      .fillRect(0, 0, width, STRIP);
    if (this.told) {
      this.paper.fillStyle(PALETTE.crimson).fillRect(PAD, this.head.y - 5, width - PAD * 2, 1);
    }
    this.root.setPosition(Math.round(across / 2), Math.round(tall / 2));
    this.page.setPosition(-Math.round(width / 2), -Math.round(height / 2));
  }

  /** Lays it out from the top left corner, and says how tall it came out. */
  private lay(asked: Asked, small: boolean): number {
    const { told } = this;
    const { width } = this;
    const room = width - PAD * 2;
    const top = STRIP + 5;
    this.about.setText(asked.about).setPosition(Math.round(width / 2), 8);
    const frame = this.portrait.show(asked.picture, PAD, top, small);
    const left = PAD + frame.width + 6;
    const beside = width - left - 4;
    this.heading
      .setFont("title-plain", FONT_SIZE["title-plain"])
      .setMaxWidth(beside)
      .setText(asked.heading)
      .setPosition(left, top - 4);
    const under = top + frame.height + 3;
    const next = Math.round(this.heading.y + this.heading.height) - 3;
    this.text
      .setMaxWidth(told ? room : beside)
      .setText(told ? told.result : asked.text)
      .setPosition(told ? PAD : left, told ? Math.max(under, next) + 3 : next + 3);
    let y = Math.max(under, Math.ceil(this.text.y + this.text.height) + 5);
    this.head.setVisible(told !== null);
    this.after.setVisible(told !== null);
    this.byline.setVisible(told !== null);
    this.stamp.setVisible(told !== null);
    if (told) {
      this.head.setPosition(PAD, y + 6);
      y += 20;
      this.after.setMaxWidth(room).setText(told.after).setPosition(PAD, y);
      y += Math.ceil(this.after.height) + 3;
      this.byline.setMaxWidth(room).setText(told.byline).setPosition(PAD, y);
      y += Math.ceil(this.byline.height) + 5;
      this.mark(told, left - 6, top + frame.height - 18);
    }
    const offers = told ? [told.onward] : asked.offers;
    this.choices.forEach((choice, i) => {
      const offer = offers[i];
      choice.root.setVisible(offer !== undefined);
      if (offer) {
        y += choice.place(offer, PAD, y, room) + GAP;
      }
    });
    return y + 3;
  }

  /** Comes down beside the picture, or across the card if it is too wide for that. */
  private mark({ stamp, good }: Told, left: number, y: number): void {
    const colour = good ? PALETTE.forest : PALETTE.crimson;
    this.stampText.setText(stamp).setTint(colour);
    this.stampPlate
      .setSize(this.stampText.width + 18, 26)
      .setOrigin(0.5)
      .setStrokeStyle(3, colour);
    const beside = this.stampPlate.width + 12 <= this.width - left;
    this.stamp.setPosition(Math.round(((beside ? left : 0) + this.width) / 2), y);
  }
}
