import type Phaser from "phaser";
import { FONT_SIZE, PALETTE } from "../../art/art.ts";
import { cashKey, RED_CASH, stockKey } from "../../art/looks.ts";
import type { EraId } from "../../economy/eras.ts";
import { DEPTH } from "../../juice/juice.ts";
import type { Point } from "../../juice/juice.ts";
import type { Rect } from "../../layout.ts";
import type { Floor } from "../../ui/floor.ts";
import type { Tips } from "../../ui/tips.ts";
import { Choice } from "./choice.ts";
import type { Offer } from "./choice.ts";
import { Portrait } from "../reading/portrait.ts";
import type { Picture } from "../reading/readings.ts";
import { CARD, LARGE, medallion } from "./buff-tray.ts";
import { figureOf } from "./words.ts";
import type { Change } from "./words.ts";

const PAD = 8;
const STRIP = 15;
const GAP = 3;
const PAPER = 0xf6_f1_e4;
/** What really happened is torn out of a newspaper. */
const NEWSPRINT = 0xe6_e0_cf;
const TEAR = [2, 4, 3, 5, 2, 3, 5, 4, 1, 3];
/** What came of it, on green or on red. */
const ROW = { good: 0xcd_eb_c0, bad: 0xf6_cb_c0 };
/** With the words over the figure, and beside it where a card has to be shorter. */
const TALL = { row: 50, icon: 46, figure: 9 };
const LOW = { row: 31, icon: 36, figure: -7 };
const GRAY = 0x6a_60_5a;
/** At most this many answers, in the colors of the buttons on a case. */
const COLORS = [PALETTE.crimson, PALETTE.forest, 0x9a_5a_0a];

/** What is written on it, before he answers. */
export interface Asked {
  picture: Picture;
  /** Which of his things it is about. */
  about: string;
  heading: string;
  text: string;
  offers: ReadonlyArray<Offer>;
  era: EraId;
}

/** And afterward: what came of it, and then what really happened, under a heading of its own. */
export interface Told {
  stamp: string;
  good: boolean;
  /** What he answered. */
  said: string;
  result: string;
  changes: ReadonlyArray<Change>;
  after: string;
  byline: string;
  /** What puts the card away. */
  onward: Offer;
}

const printed = (changes: Told["changes"]): string =>
  JSON.stringify(changes.map((each) => [each.what, figureOf(each)]));
const offered = ({ offers }: Asked): string => JSON.stringify(offers.map(({ lines }) => lines));

/** As wide as this, or as the screen. */
const WIDEST = 300;
/** Where that would be taller than the screen and there is room beside it. */
const WIDER = 560;
/** From the roomiest to the tightest, which has a smaller picture and lower rows. */
const WAYS = [
  { wide: WIDEST, small: false },
  { wide: WIDER, small: false },
  { wide: WIDEST, small: true },
  { wide: WIDER, small: true },
];
/** A press that was already on its way when a card came up does not answer it. */
const DEAF_MS = 600;

/** The middle of something of this size, as near to a place as there is room for between two edges. */
const within = (middle: number, size: number, from: number, most: number): number =>
  Math.round(Math.max(from + size / 2, Math.min(from + most - size / 2, middle)));

/** Something about one of his things that he has to decide, in the middle of the screen. It stays until he has. */
export class Card {
  private readonly scene: Phaser.Scene;
  private readonly floor: Floor;
  private readonly root: Phaser.GameObjects.Container;
  private readonly page: Phaser.GameObjects.Container;
  private readonly paper: Phaser.GameObjects.Graphics;
  /** His side of the card, on the same stock as the counter of his money. */
  private readonly stock: Phaser.GameObjects.TileSprite;
  private readonly tear: Phaser.GameObjects.Graphics;
  private readonly outcome: Phaser.GameObjects.Container;
  private readonly said: Phaser.GameObjects.BitmapText;
  /** Where the newspaper is torn off, from the top. */
  private edge = 0;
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
  /** How long the question has been up. */
  private askedMs = 0;

  /** Where there is room for it, clear of what he says, from the best place down. */
  private readonly clear: () => ReadonlyArray<Rect>;

  constructor(
    scene: Phaser.Scene,
    floor: Floor,
    tips: Tips,
    clear: () => ReadonlyArray<Rect>,
    press: (which: number) => void,
  ) {
    this.scene = scene;
    this.floor = floor;
    this.clear = clear;
    const print = (font: "title-plain" | "body" | "label-plain" | "label", tint: number) =>
      scene.add.bitmapText(0, 0, font, "").setTint(tint);
    this.paper = scene.add.graphics();
    this.stock = scene.add.tileSprite(0, 0, 10, 10, "marble").setOrigin(0);
    this.tear = scene.add.graphics();
    this.outcome = scene.add.container(0, 0);
    this.portrait = new Portrait(scene);
    this.said = print("label-plain", PALETTE.ink).setLineSpacing(2);
    this.about = print("label", 0xff_ff_ff).setOrigin(0.5);
    this.heading = print("title-plain", PALETTE.crimson).setLineSpacing(-7);
    this.text = print("body", PALETTE.ink).setLineSpacing(1);
    this.head = print("label-plain", PALETTE.crimson).setText("WHAT REALLY HAPPENED");
    this.after = print("body", PALETTE.ink).setLineSpacing(1);
    this.byline = print("label-plain", GRAY).setLineSpacing(2);
    this.stampPlate = scene.add.rectangle(0, 0, 10, 26, PAPER, 0.94);
    this.stampText = print("title-plain", PALETTE.crimson).setOrigin(0.5);
    this.stamp = scene.add.container(0, 0, [this.stampPlate, this.stampText]);
    this.zone = scene.add.zone(0, 0, 10, 10).setOrigin(0).setInteractive();
    this.choices = COLORS.map((color, i) => new Choice(scene, color, tips, () => press(i)));
    this.page = scene.add.container(0, 0, [
      this.paper,
      this.stock,
      this.tear,
      this.portrait.root,
      this.said,
      this.outcome,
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

  /** Whether the question has only just come up. */
  get deaf(): boolean {
    return this.askedMs < DEAF_MS;
  }

  /** The screen has another size, or an answer would leave him with something else. */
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
      this.askedMs = 0;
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
    this.floor.done();
  }

  /** What an answer would do to him changes while he thinks, and so does whether he has the money. */
  update(deltaMs: number, asked: Asked, changes: ReadonlyArray<Change>): void {
    this.choices.forEach((choice) => choice.update(deltaMs));
    this.askedMs += deltaMs;
    const { told } = this;
    if (!this.asked) {
      return;
    }
    if (told && printed(told.changes) !== printed(changes)) {
      this.told = { ...told, changes };
      this.rewrite(asked);
    } else if (!told && offered(this.asked) !== offered(asked)) {
      this.rewrite(asked);
    }
  }

  private turn(show: () => void): void {
    this.floor.ask({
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
    const rooms = this.clear();
    const ways = rooms.flatMap((room) => WAYS.map((way) => ({ room, ...way })));
    let [room, height] = [rooms[0]!, Infinity];
    for (const way of ways) {
      ({ room } = way);
      this.width = Math.min(way.wide, room.width);
      height = this.lay(asked, way.small);
      if (height <= room.height) {
        break;
      }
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
      .fillStyle(NEWSPRINT)
      .fillRect(0, 0, width, height)
      .fillStyle(PALETTE.ink)
      .fillRect(0, 0, width, STRIP);
    this.divide(asked.era, width, height);
    // In the middle of the screen, or as near to that as there is room for.
    this.root.setPosition(
      within(across / 2, width, room.x, room.width),
      within(tall / 2, height, room.y, room.height),
    );
    this.page.setPosition(-Math.round(width / 2), -Math.round(height / 2));
  }

  /** The real story is torn out of a newspaper, and the rest is on the stock of his own money. */
  private divide(era: EraId, width: number, height: number): void {
    const { stock, tear, told } = this;
    const [from, to] = told ? [STRIP, this.edge] : [this.edge, height];
    stock
      .setTexture(stockKey(era))
      .setPosition(0, from)
      .setSize(width, to - from);
    tear.clear();
    for (let x = 0; x < width; x += 3) {
      const deep = TEAR[(x / 3) % TEAR.length]!;
      const wide = Math.min(3, width - x);
      const top = told ? to - deep : from;
      tear
        .fillStyle(0, 0.28)
        .fillRect(x, told ? top - 2 : top, wide, deep + 2)
        .fillStyle(0xff_fd_f4)
        .fillRect(x, top, wide, deep)
        .fillStyle(NEWSPRINT)
        .fillRect(x, told ? top + 1 : top, wide, deep - 1);
    }
  }

  /** What changed for him, one row each, in the lettering of his money. Says how tall it came out. */
  private print({ changes }: Told, era: EraId, y: number, room: number, low: boolean): number {
    const { scene, outcome } = this;
    outcome.removeAll(true).setPosition(PAD, y);
    const { row: tall, icon: from, figure: above } = low ? LOW : TALL;
    const columns = room > WIDEST ? 2 : 1;
    const width = Math.floor((room - GAP * (columns - 1)) / columns);
    changes.forEach((each, i) => {
      const { good, what, icon, red } = each;
      const { figure, unit } = figureOf(each);
      const ink = good ? PALETTE.forest : PALETTE.crimson;
      const plate = scene.add
        .graphics()
        .fillStyle(PALETTE.ink)
        .fillRect(0, 0, width, tall)
        .fillStyle(ink)
        .fillRect(1, 1, width - 2, tall - 2)
        .fillStyle(good ? ROW.good : ROW.bad)
        .fillRect(3, 3, width - 6, tall - 6);
      const picture =
        typeof icon === "number"
          ? medallion(scene, icon, good, low ? LARGE : CARD).root
          : scene.add.image(0, 0, icon).setScale(low ? 1.5 : 2);
      picture.setPosition(from / 2, tall / 2);
      const print = (x: number, y: number, words: string, tint: number) =>
        scene.add
          .bitmapText(x, y, "label-plain", words, FONT_SIZE["label-plain"])
          .setTint(tint)
          .setLineSpacing(1);
      const sum = scene.add.bitmapText(
        from - 1,
        above,
        red ? RED_CASH : cashKey(era),
        figure,
        FONT_SIZE.cash,
      );
      const beside = from + Math.ceil(sum.width) + 5;
      const says = print(low ? beside : from, 7, what, PALETTE.ink);
      const of = print(beside, 0, unit.join(low ? " " : "\n"), ink);
      if (low) {
        says.setLineSpacing(-2).setMaxWidth(width - beside - 4);
        const both = Math.ceil(says.height) + Math.ceil(of.height) - 2;
        says.setY(Math.round((tall - both) / 2) - 1);
        of.setY(says.y + Math.ceil(says.height) - 2);
      } else {
        of.setY(tall - 8 - Math.ceil(of.height));
      }
      const [x, y] = [(i % columns) * (width + GAP), Math.floor(i / columns) * (tall + GAP)];
      outcome.add(scene.add.container(x, y, [plate, picture, sum, of, says]));
    });
    if (changes.length > 0) {
      return Math.ceil(changes.length / columns) * (tall + GAP);
    }
    const same = scene.add
      .bitmapText(Math.round(room / 2), 0, "title-plain", "NOTHING CHANGES", 20)
      .setOrigin(0.5, 0)
      .setTint(PALETTE.ink);
    outcome.add(same);
    return Math.ceil(same.height) + GAP;
  }

  /** Lays it out from the top left corner, and says how tall it came out. The picture is always on it. */
  private lay(asked: Asked, tight: boolean): number {
    const { told, width } = this;
    this.about.setText(asked.about).setPosition(Math.round(width / 2), 8);
    for (const part of [this.head, this.after, this.byline, this.stamp, this.said, this.outcome]) {
      part.setVisible(told !== null);
    }
    this.heading.setVisible(told === null);
    let y = told ? this.layTold(asked, told, tight) : this.layAsked(asked, tight);
    const offers = told ? [told.onward] : asked.offers;
    this.choices.forEach((choice, i) => {
      const offer = offers[i];
      choice.root.setVisible(offer !== undefined);
      if (offer) {
        y += choice.place(offer, PAD, y, width - PAD * 2) + GAP;
      }
    });
    return y + 3;
  }

  private layAsked(asked: Asked, tight: boolean): number {
    const top = STRIP + 5;
    const frame = this.portrait.show(asked.picture, PAD, top, tight);
    const left = PAD + frame.width + 6;
    const beside = this.width - left - 4;
    this.heading
      .setMaxWidth(beside)
      .setText(asked.heading)
      .setPosition(left, top - 4);
    this.text
      .setMaxWidth(beside)
      .setText(asked.text)
      .setPosition(left, Math.round(this.heading.y + this.heading.height));
    this.edge = Math.max(top + frame.height, Math.ceil(this.text.y + this.text.height)) + 4;
    return this.edge + 10;
  }

  /** What came of it comes first, and what really happened under that. */
  private layTold(asked: Asked, told: Told, tight: boolean): number {
    const room = this.width - PAD * 2;
    const top = STRIP + 5;
    const frame = this.portrait.show(asked.picture, PAD, top, true);
    const left = PAD + frame.width + 6;
    this.said
      .setMaxWidth(this.width - left - PAD)
      .setText(`YOU: ${told.said.toUpperCase()}`)
      .setPosition(left, top + 1);
    const under = Math.max(top + frame.height, Math.ceil(this.said.y + this.said.height) + 28);
    this.mark(told, left - 6, under - 19);
    this.text
      .setMaxWidth(room)
      .setText(told.result)
      .setPosition(PAD, under + 2);
    let y = Math.ceil(this.text.y + this.text.height) + 4;
    y += this.print(told, asked.era, y, room, tight);
    this.edge = y + 6;
    this.head.setPosition(PAD, this.edge + 4);
    this.after
      .setMaxWidth(room)
      .setText(told.after)
      .setPosition(PAD, this.edge + 16);
    y = this.edge + 16 + Math.ceil(this.after.height) + 3;
    this.byline.setMaxWidth(room).setText(told.byline).setPosition(PAD, y);
    return y + Math.ceil(this.byline.height) + 4;
  }

  /** Comes down beside the picture, or across the card if it is too wide for that. */
  private mark({ stamp, good }: Told, left: number, y: number): void {
    const color = good ? PALETTE.forest : PALETTE.crimson;
    this.stampText.setText(stamp).setTint(color);
    this.stampPlate
      .setSize(this.stampText.width + 18, 26)
      .setOrigin(0.5)
      .setStrokeStyle(3, color);
    const beside = this.stampPlate.width + 12 <= this.width - left;
    this.stamp.setPosition(Math.round(((beside ? left : 0) + this.width) / 2), y);
  }
}
