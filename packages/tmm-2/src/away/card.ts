import type Phaser from "phaser";
import { FONT_SIZE, PALETTE } from "../art/art.ts";
import { DEPTH } from "../juice/juice.ts";
import type { Point } from "../juice/juice.ts";
import type { Floor } from "../ui/floor.ts";
import type { Tips } from "../ui/tips.ts";
import { Choice } from "./choice.ts";
import type { Offer } from "./choice.ts";
import { Portrait } from "./portrait.ts";

const PAD = 8;
const STRIP = 15;
const GAP = 3;
const PAPER = 0xf6_f1_e4;
const GREY = 0x6a_60_5a;
/** At most this many answers, in the colours of the buttons on a case. */
const COLOURS = [PALETTE.crimson, PALETTE.forest, 0x9a_5a_0a];

/** What is written on it, before he answers. */
export interface Asked {
  art: string;
  /** Which of his things it is about. */
  about: string;
  heading: string;
  text: string;
  offers: ReadonlyArray<Offer>;
}

/** And afterwards: what came of it, and then what really happened. */
export interface Told {
  stamp: string;
  good: boolean;
  result: string;
  after: string;
  byline: string;
  /** What puts the card away. */
  onward: Offer;
}

export interface Spot {
  /** How wide the card is, and how tall it may be. */
  width: number;
  tallest: number;
  /** Where the middle of it goes, once it is known how tall it came out. */
  middle: (height: number) => Point;
}

/** Something about one of his things that he has to decide. It stays until he has. */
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
  private readonly after: Phaser.GameObjects.BitmapText;
  private readonly byline: Phaser.GameObjects.BitmapText;
  private readonly stamp: Phaser.GameObjects.Container;
  private readonly stampPlate: Phaser.GameObjects.Rectangle;
  private readonly stampText: Phaser.GameObjects.BitmapText;
  private readonly zone: Phaser.GameObjects.Zone;
  private readonly choices: ReadonlyArray<Choice>;
  private asked: Asked | null = null;
  private told: Told | null = null;
  private spot: Spot = { width: 240, tallest: 320, middle: () => ({ x: 320, y: 180 }) };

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
    this.after = print("body", PALETTE.crimson).setLineSpacing(1);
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

  place(spot: Spot): void {
    this.spot = spot;
    if (this.asked) {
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

  update(deltaMs: number, ready: ReadonlyArray<boolean>): void {
    this.choices.forEach((choice, i) => {
      choice.update(deltaMs);
      choice.allow(this.told !== null || (ready[i] ?? true));
    });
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
    let height = this.lay(asked, false);
    if (height > this.spot.tallest) {
      height = this.lay(asked, true);
    }
    const { width } = this.spot;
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
    const { x, y } = this.spot.middle(height);
    this.root.setPosition(x, y);
    this.page.setPosition(-Math.round(width / 2), -Math.round(height / 2));
  }

  /** Lays it out from the top left corner, and says how tall it came out. */
  private lay(asked: Asked, small: boolean): number {
    const { told } = this;
    const { width } = this.spot;
    const room = width - PAD * 2;
    const top = STRIP + 5;
    this.about.setText(asked.about).setPosition(Math.round(width / 2), 8);
    const frame = this.portrait.show(asked.art, PAD, top, small);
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
    this.after.setVisible(told !== null);
    this.byline.setVisible(told !== null);
    this.stamp.setVisible(told !== null);
    if (told) {
      this.after.setMaxWidth(room).setText(told.after).setPosition(PAD, y);
      y += Math.ceil(this.after.height) + 3;
      this.byline.setMaxWidth(room).setText(told.byline).setPosition(PAD, y);
      y += Math.ceil(this.byline.height) + 5;
      this.mark(told, width, top + frame.height - 18);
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

  private mark({ stamp, good }: Told, width: number, y: number): void {
    const colour = good ? PALETTE.forest : PALETTE.crimson;
    this.stampText.setText(stamp).setTint(colour);
    this.stampPlate
      .setSize(this.stampText.width + 18, 26)
      .setOrigin(0.5)
      .setStrokeStyle(3, colour);
    this.stamp.setPosition(Math.round(width / 2), y);
  }
}
