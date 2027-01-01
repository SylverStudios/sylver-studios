import type Phaser from "phaser";
import { FONT_SIZE, PALETTE } from "../../art/art.ts";
import { cashKey, look, RED_CASH, stockKey } from "../../art/looks.ts";
import type { EraId } from "../../economy/eras.ts";
import { DEPTH } from "../../juice/juice.ts";
import type { Point } from "../../juice/juice.ts";
import type { Rect } from "../../layout.ts";
import type { Stage } from "../../stage/stage.ts";
import { ARROW, drawSign } from "../../ui/arrow.ts";
import { cropped } from "../../ui/crop.ts";
import { Roll } from "../../ui/roll.ts";
import { between, GAP } from "../../ui/typography.ts";
import { Choice } from "./choice.ts";
import type { Offer } from "./choice.ts";
import { Portrait } from "../reading/portrait.ts";
import type { Picture } from "../reading/readings.ts";
import { medallion } from "./buff-tray.ts";
import { figureOf } from "./words.ts";
import type { Change } from "./words.ts";

const PAD = 8;
const STRIP = 15;
/** Between two things to press, and between two rows of what has changed. */
const APART = 3;
const PAPER = 0xf6_f1_e4;
/** What really happened is torn out of a newspaper. */
const NEWSPRINT = 0xe6_e0_cf;
const TEAR = [2, 4, 3, 5, 2, 3, 5, 4, 1, 3];
/** What came of it, on green or on red. */
const ROW = { good: 0xcd_eb_c0, bad: 0xf6_cb_c0, tall: 50, icon: 46 };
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
/** A press that was already on its way when a card came up does not answer it. */
const DEAF_MS = 600;
/** How far one press of a key moves a card, and how much stays in sight when an arrow or a page key does. */
const TURN = 28;
const KEPT = 24;
/** At least so many lines of what really happened are in sight before he moves the card. */
const LEAST_LINES = 3;
/** How large a press on an arrow is. */
const REACH = 44;

/** The middle of something of this size, as near to a place as there is room for between two edges. */
const within = (middle: number, size: number, from: number, most: number): number =>
  Math.round(Math.max(from + size / 2, Math.min(from + most - size / 2, middle)));

/** The middles of the lines of what is printed. */
const linesOf = (text: Phaser.GameObjects.BitmapText): ReadonlyArray<number> => {
  const count = text.getTextBounds().wrappedText.split("\n").length;
  return Array.from({ length: count }, (_, i) =>
    Math.round(text.y + ((i + 0.5) * text.height) / count),
  );
};

/** Something about one of his things that he has to decide, in the middle of the screen. It stays until he has. */
export class Card {
  private readonly scene: Phaser.Scene;
  private readonly floor: Stage["floor"];
  private readonly tips: Stage["tips"];
  /** Where there is room for it, clear of what he says. */
  private readonly room: () => Rect;
  private readonly root: Phaser.GameObjects.Container;
  private readonly page: Phaser.GameObjects.Container;
  private readonly paper: Phaser.GameObjects.Graphics;
  /** His side of the card, on the same stock as the counter of his money. */
  private readonly stock: Phaser.GameObjects.TileSprite;
  private readonly tear: Phaser.GameObjects.Graphics;
  private readonly outcome: Phaser.GameObjects.Container;
  /** What moves when a card is too tall for its room. The name over it and what there is to press stay. */
  private readonly back: Phaser.GameObjects.Container;
  private readonly body: Phaser.GameObjects.Container;
  private readonly answers: Phaser.GameObjects.Container;
  private readonly roll = new Roll();
  /** Where what moves is cut off, from the top. Null when all of it is in sight. */
  private foot: number | null = null;
  /** Whether what there is to press moves too, and comes up at the end. */
  private whole = false;
  private readonly arrows: ReadonlyArray<{
    way: -1 | 1;
    art: Phaser.GameObjects.Graphics;
    zone: Phaser.GameObjects.Zone;
  }>;
  private readonly said: Phaser.GameObjects.BitmapText;
  /** Where the newspaper is torn off, and where what is printed ends, from the top. */
  private edge = 0;
  private end = 0;
  private bottom = 0;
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

  constructor(stage: Stage, press: (which: number) => void) {
    const { scene, floor, tips, audio } = stage;
    this.scene = scene;
    this.floor = floor;
    this.tips = tips;
    this.room = () => stage.bubble.clear;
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
    this.zone = scene.add
      .zone(0, 0, 10, 10)
      .setOrigin(0)
      .setInteractive()
      .on("pointerdown", (pointer: Phaser.Input.Pointer) => this.grab(pointer));
    this.arrows = ([-1, 1] as const).map((way) => ({
      way,
      art: scene.add.graphics(),
      zone: scene.add
        .zone(0, 0, REACH, REACH)
        .setOrigin(0)
        .setInteractive({ useHandCursor: true })
        .on("pointerdown", (pointer: Phaser.Input.Pointer) =>
          this.grab(pointer, () => {
            audio.play("ui-press", 0.4);
            this.turnPage(way);
          }),
        ),
    }));
    this.choices = COLORS.map(
      (color, i) =>
        new Choice(scene, color, (pointer) => {
          // A finger may be about to move the card.
          if (this.foot !== null && pointer.wasTouch) {
            this.grab(pointer, this.deaf && !this.told ? undefined : () => press(i));
          } else {
            tips.tap(pointer, () => press(i));
          }
        }),
    );
    this.back = this.cutOff([this.stock, this.tear], () => this.told !== null);
    this.body = this.cutOff([
      this.portrait.root,
      this.said,
      this.outcome,
      this.heading,
      this.text,
      this.head,
      this.after,
      this.byline,
      this.stamp,
    ]);
    this.answers = this.cutOff(
      this.choices.map(({ root }) => root),
      () => this.whole,
    );
    this.page = scene.add.container(0, 0, [
      this.paper,
      this.back,
      this.about,
      this.body,
      this.zone,
      this.answers,
      ...this.arrows.flatMap(({ art, zone }) => [art, zone]),
    ]);
    this.listen();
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

  /** Whether the key moves the card. */
  key(key: string): boolean {
    if (this.foot === null) {
      return false;
    }
    switch (key) {
      case "arrowdown":
        this.roll.by(TURN);
        return true;
      case "arrowup":
        this.roll.by(-TURN);
        return true;
      case "pagedown":
        this.turnPage(1);
        return true;
      case "pageup":
        this.turnPage(-1);
        return true;
      default:
        return false;
    }
  }

  ask(asked: Asked, calm: boolean): void {
    this.turn(() => {
      this.asked = asked;
      this.told = null;
      this.askedMs = 0;
      this.roll.reset();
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
      this.roll.reset();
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
    this.roll.update(deltaMs);
    this.slide();
  }

  private turn(show: () => void): void {
    this.floor.ask({
      show,
      hide: () => {
        this.scene.tweens.killTweensOf([this.root, this.stamp]);
        this.roll.halt();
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
    const room = this.room();
    let height = Infinity;
    for (const [wide, small] of [
      [WIDEST, false],
      [WIDER, false],
      [WIDEST, true],
      [WIDER, true],
    ] as const) {
      this.width = Math.min(wide, room.width);
      height = this.lay(asked, small);
      if (height <= room.height) {
        break;
      }
    }
    height -= this.shorten(height - room.height);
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
    if (this.told && this.foot !== null && !this.whole) {
      this.paper.fillRect(0, this.foot, width, 1);
    }
    this.divide(asked.era, width, height);
    // In the middle of the screen, or as near to that as there is room for.
    this.root.setPosition(
      within(across / 2, width, room.x, room.width),
      within(tall / 2, height, room.y, room.height),
    );
    this.page.setPosition(-Math.round(width / 2), -Math.round(height / 2));
    this.arrows.forEach(({ art }) => art.setVisible(false));
    this.slide();
  }

  /**
   * Takes at least so much off a card that is too tall, and says how much. What there is to press
   * moves up. The rest is cut off above it, through a line of words if it can be, so that it is plain
   * that there is more. Where that would leave too little of what really happened, all of it moves, down
   * to what there is to press.
   */
  private shorten(over: number): number {
    this.foot = null;
    this.whole = false;
    if (over <= 0) {
      this.roll.fit(0);
      return 0;
    }
    const { told } = this;
    const end = told ? this.end : this.edge;
    const most = end - over;
    const lines = (told ? [this.text, this.after, this.byline] : [this.text]).flatMap(linesOf);
    this.foot = lines.findLast((line) => line <= most && line > most - TURN) ?? most;
    const clear = this.foot - ARROW.height;
    const story = linesOf(this.after);
    const half = this.after.height / story.length / 2;
    const seen = story.filter((line) => line + half <= clear).length;
    if (told && seen < Math.min(LEAST_LINES, story.length)) {
      this.whole = true;
      this.foot = this.bottom - over;
      this.roll.fit(over);
      return over;
    }
    const less = end - this.foot;
    // A little air under the last line.
    this.roll.fit(told ? less + 2 : less);
    this.choices.forEach(({ root }) => root.setY(root.y - less));
    if (!told) {
      this.edge = this.foot;
    }
    return less;
  }

  /** Puts everything where it has moved to, and an arrow at each end that has more past it: beside the name, and over the last of what is in sight. */
  private slide(): void {
    const { roll, foot, told, asked, width } = this;
    this.back.setY(told ? -roll.at : 0);
    this.body.setY(-roll.at);
    this.answers.setY(this.whole ? -roll.at : 0);
    this.choices.forEach((choice) => {
      choice.within = !this.whole || choice.foot - roll.at <= foot!;
    });
    for (const { way, art, zone } of this.arrows) {
      const more = foot !== null && (way < 0 ? roll.at > 0 : roll.at < roll.last);
      zone.setVisible(more);
      if (more === art.visible) {
        continue;
      }
      art.clear().setVisible(more);
      if (more && asked) {
        const top = way < 0 ? 2 : foot - ARROW.height - 1;
        drawSign(art, width - ARROW.width - 2, top, way, look(asked.era));
        zone.setPosition(width - REACH, way < 0 ? 0 : foot - REACH);
      }
    }
  }

  private turnPage(way: -1 | 1): void {
    this.roll.by(way * ((this.foot ?? 0) - STRIP - KEPT));
  }

  /** What is past either end of the card is not drawn. */
  private cutOff(
    parts: Array<Phaser.GameObjects.GameObject>,
    moves: () => boolean = () => true,
  ): Phaser.GameObjects.Container {
    return cropped(this.scene, parts, () => {
      const { foot, root, page } = this;
      return foot === null || !moves()
        ? null
        : {
            x: 0,
            y: root.y + (page.y + STRIP) * root.scale,
            width: this.scene.scale.width,
            height: (foot - STRIP) * root.scale,
          };
    });
  }

  /** `act` is what a press there does, once it is plain that it is a press. */
  private grab(pointer: Phaser.Input.Pointer, act?: () => void): void {
    if (this.foot !== null) {
      this.tips.take(pointer);
      this.roll.grab(pointer.id, pointer.worldY, this.scene.time.now, act);
    }
  }

  private listen(): void {
    const { input, time } = this.scene;
    const { roll } = this;
    input.on("pointermove", ({ id, worldY }: Phaser.Input.Pointer) =>
      roll.drag(id, worldY, time.now),
    );
    const lift = ({ id }: Phaser.Input.Pointer): void => roll.lift(id, time.now);
    input.on("pointerup", lift);
    input.on("pointerupoutside", lift);
    input.on("wheel", ({ worldX, worldY, event }: Phaser.Input.Pointer) => {
      const over = this.root.visible && this.zone.getBounds().contains(worldX, worldY);
      if (this.foot !== null && this.tips.enabled && over && "deltaMode" in event) {
        roll.wheel(event, this.scene.scale.displayScale.y, time.now);
      }
    });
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

  /** What changed for him, in the lettering of his money: two abreast where there is room, and whatever is too long for that under them. Says how tall it came out. */
  private print({ changes }: Told, era: EraId, y: number, room: number): number {
    const { scene, outcome } = this;
    outcome.removeAll(true).setPosition(PAD, y);
    const { tall, icon: from } = ROW;
    const half = room > WIDEST ? Math.floor((room - APART) / 2) : room;
    const rows = changes.map((each) => {
      const { good, what, icon, red } = each;
      const { figure, unit } = figureOf(each);
      const ink = good ? PALETTE.forest : PALETTE.crimson;
      const picture =
        typeof icon === "number"
          ? medallion(scene, icon, good).root
          : scene.add.image(0, 0, icon).setScale(2);
      picture.setPosition(from / 2, tall / 2);
      const print = (x: number, top: number, words: string, tint: number) =>
        scene.add
          .bitmapText(x, top, "label-plain", words, FONT_SIZE["label-plain"])
          .setTint(tint)
          .setLineSpacing(1);
      const says = print(from, 7, what, PALETTE.ink);
      const font = red ? RED_CASH : cashKey(era);
      const sum = scene.add.bitmapText(from - 1, 9, font, figure, FONT_SIZE.cash);
      const of = print(from + Math.ceil(sum.width) + 5, 0, unit.join("\n"), ink);
      of.setY(tall - 8 - Math.ceil(of.height));
      const long = Math.max(of.x + of.width, says.x + says.width) > half - 6;
      return { good, ink, long, parts: [picture, sum, of, says] };
    });
    const [short, long] = [rows.filter((row) => !row.long), rows.filter((row) => row.long)];
    let [x, top] = [0, 0];
    for (const row of [...short, ...long]) {
      const alone = row.long || half === room;
      if (x > 0 && alone) {
        [x, top] = [0, top + tall + APART];
      }
      const width = alone ? room : half;
      const plate = scene.add
        .graphics()
        .fillStyle(PALETTE.ink)
        .fillRect(0, 0, width, tall)
        .fillStyle(row.ink)
        .fillRect(1, 1, width - 2, tall - 2)
        .fillStyle(row.good ? ROW.good : ROW.bad)
        .fillRect(3, 3, width - 6, tall - 6);
      outcome.add(scene.add.container(x, top, [plate, ...row.parts]));
      [x, top] = alone || x > 0 ? [0, top + tall + APART] : [half + APART, top];
    }
    if (rows.length > 0) {
      return top + (x > 0 ? tall + APART : 0);
    }
    const same = scene.add
      .bitmapText(Math.round(room / 2), 0, "title-plain", "NOTHING CHANGES", 20)
      .setOrigin(0.5, 0)
      .setTint(PALETTE.ink);
    outcome.add(same);
    return Math.ceil(same.height) + APART;
  }

  /** Lays it out from the top left corner, and says how tall it came out. The picture is always on it. */
  private lay(asked: Asked, tight: boolean): number {
    const { told, width } = this;
    this.about.setText(asked.about).setPosition(Math.round(width / 2), 8);
    for (const part of [this.head, this.after, this.byline, this.stamp, this.said, this.outcome]) {
      part.setVisible(told !== null);
    }
    this.heading.setVisible(told === null);
    let y = told ? this.layTold(asked, told) : this.layAsked(asked, tight);
    const offers = told ? [told.onward] : asked.offers;
    this.choices.forEach((choice, i) => {
      const offer = offers[i];
      choice.root.setVisible(offer !== undefined);
      if (offer) {
        y += choice.place(offer, PAD, y, width - PAD * 2) + APART;
      }
    });
    this.bottom = y + 3;
    return this.bottom;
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
      .setPosition(
        left,
        Math.round(this.heading.y + this.heading.height) + between("tied", "title-plain", "body"),
      );
    this.edge = Math.max(
      top + frame.height + 4,
      Math.ceil(this.text.y + this.text.height) + GAP.section / 2,
    );
    return this.edge + GAP.section / 2;
  }

  /** What came of it comes first, and what really happened under that. */
  private layTold(asked: Asked, told: Told): number {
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
      .setPosition(PAD, under + GAP.tied);
    let y = Math.ceil(this.text.y + this.text.height) + GAP.paragraph;
    y += this.print(told, asked.era, y, room) - APART;
    this.edge = y + GAP.section / 2;
    this.head.setPosition(PAD, this.edge + between("paragraph", "body", "label-plain"));
    const after =
      Math.ceil(this.head.y + this.head.height) + between("tied", "label-plain", "body");
    this.after.setMaxWidth(room).setText(told.after).setPosition(PAD, after);
    y = after + Math.ceil(this.after.height) + between("tied", "body", "label-plain");
    this.byline.setMaxWidth(room).setText(told.byline).setPosition(PAD, y);
    // The last of that is as close to what there is to press as the edge of a card that scrolls.
    this.end = y + Math.ceil(this.byline.height) + GAP.paragraph - 4;
    return this.end + 4;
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
