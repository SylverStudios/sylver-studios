import type Phaser from "phaser";
import { FONT_SIZE, PALETTE } from "../../art/art.ts";
import { DEPTH } from "../../juice/juice.ts";
import type { Point } from "../../juice/juice.ts";
import type { Rect } from "../../layout.ts";
import type { Floor, Turn } from "../../ui/floor.ts";
import type { Tips } from "../../ui/tips.ts";
import { ANSWER, FULL, SAFE, SHOUT } from "./model.ts";
import type { Case } from "./model.ts";
import { pictureOf } from "./pictures.ts";
import { Press } from "./press.ts";
import type { Face } from "./press.ts";
import { answerOf } from "./words.ts";

const WIDEST = 272;
const PAD = 9;
const STRIP = 15;
/** How much of the courtroom fits, and the same on a small map. */
const COURT = { tall: 58, short: 34 };
const ROOMY = 210;
const PICTURE = 58;
const BUTTON = 27;
const PAPER = 0xf6_f1_e4;
const NEWSPRINT = 0xe8_e4_da;
const GREY = 0x6a_60_5a;
const NEWS_MS = 7500;
const VERDICT_MS = 5200;

export interface Presses {
  shout: () => void;
  lawyers: () => void;
  delay: () => void;
}

export interface Verdict {
  stamp: string;
  good: boolean;
  text: string;
}

/** What changes while a case is up. */
export interface Live {
  heat: number;
  /** Seconds of shouting left, or 0. */
  shouting: number;
  /** Seconds left to answer, or null when nothing is being tried. */
  seconds: number | null;
  threat: string | null;
  shout: Face;
  lawyers: Face;
  delay: Face | null;
}

type Mode = "news" | "trial" | "verdict";

/** Each shout has to be seen to count, so its numbers fly over the case and nothing else does. */
const UNDER_NUMBERS = DEPTH.words - 0.5;

/** The case file: a cutting when something is only in the news, and a courtroom when it is not. */
export class Docket {
  readonly shoutPress: Press;
  readonly lawyersPress: Press;
  readonly delayPress: Press;
  private readonly scene: Phaser.Scene;
  private readonly floor: Floor;
  private readonly root: Phaser.GameObjects.Container;
  private readonly page: Phaser.GameObjects.Container;
  private readonly paper: Phaser.GameObjects.Graphics;
  private readonly court: Phaser.GameObjects.Image;
  private readonly heading: Phaser.GameObjects.BitmapText;
  private readonly picture: Phaser.GameObjects.Image;
  private readonly name: Phaser.GameObjects.BitmapText;
  private readonly number: Phaser.GameObjects.BitmapText;
  private readonly means: Phaser.GameObjects.BitmapText;
  private readonly text: Phaser.GameObjects.BitmapText;
  private readonly answer: Phaser.GameObjects.BitmapText;
  private readonly threat: Phaser.GameObjects.BitmapText;
  private readonly clock: Phaser.GameObjects.Graphics;
  private readonly stamp: Phaser.GameObjects.Container;
  private readonly stampPlate: Phaser.GameObjects.Rectangle;
  private readonly stampText: Phaser.GameObjects.BitmapText;
  private readonly zone: Phaser.GameObjects.Zone;
  private rect: Rect = { x: 0, y: 0, width: 200, height: 200 };
  private screen = { width: 640, height: 360 };
  private mode: Mode = "news";
  private file: Case | null = null;
  private verdict: Verdict | null = null;
  private hammering = false;
  private size = { width: 10, height: 10 };
  private rule = 0;
  private foot = 0;
  /** Where the row of buttons ends. The big one ends there too, so a finger already on it stays on it. */
  private end = 0;

  constructor(scene: Phaser.Scene, floor: Floor, tips: Tips, presses: Presses) {
    this.scene = scene;
    this.floor = floor;
    const print = (font: "title-plain" | "label-plain" | "label", tint: number) =>
      scene.add.bitmapText(0, 0, font, "").setTint(tint);
    this.paper = scene.add.graphics();
    this.court = scene.add.image(0, 0, "heat/court").setOrigin(0);
    this.heading = print("label", 0xff_ff_ff).setOrigin(0.5);
    this.picture = scene.add.image(0, 0, "heat/gavel");
    this.name = print("title-plain", PALETTE.ink).setLineSpacing(-7);
    this.number = print("title-plain", PALETTE.crimson);
    this.means = print("label-plain", GREY);
    this.text = print("title-plain", PALETTE.ink).setLineSpacing(-6);
    this.answer = print("title-plain", PALETTE.crimson).setLineSpacing(-6);
    this.threat = print("label-plain", PALETTE.crimson).setOrigin(0.5);
    this.clock = scene.add.graphics();
    this.stampPlate = scene.add.rectangle(0, 0, 10, 26, PAPER, 0.94);
    this.stampText = print("title-plain", PALETTE.crimson).setOrigin(0.5);
    this.stamp = scene.add.container(0, 0, [this.stampPlate, this.stampText]);
    this.zone = scene.add.zone(0, 0, 10, 10).setOrigin(0).setInteractive();
    this.zone.on("pointerdown", () => {
      if (this.mode !== "trial" && !this.hammering) {
        this.dismiss();
      }
    });
    this.shoutPress = new Press(scene, PALETTE.crimson, tips, presses.shout);
    this.lawyersPress = new Press(scene, PALETTE.forest, tips, presses.lawyers);
    this.delayPress = new Press(scene, 0x9a_5a_0a, tips, presses.delay);
    this.page = scene.add.container(0, 0, [
      this.paper,
      this.court,
      this.heading,
      this.picture,
      this.name,
      this.number,
      this.means,
      this.text,
      this.answer,
      this.threat,
      this.clock,
      this.stamp,
      this.zone,
      this.shoutPress.root,
      this.lawyersPress.root,
      this.delayPress.root,
    ]);
    this.root = scene.add.container(0, 0, [this.page]).setDepth(DEPTH.card).setVisible(false);
  }

  get visible(): boolean {
    return this.root.visible;
  }

  get trying(): boolean {
    return this.root.visible && this.mode === "trial";
  }

  get middle(): Point {
    return { x: this.root.x, y: this.root.y };
  }

  get threatBounds(): Rect | null {
    return this.root.visible && this.threat.visible && this.threat.text !== ""
      ? this.threat.getBounds()
      : null;
  }

  place(rect: Rect, screen: { width: number; height: number }): void {
    this.rect = rect;
    this.screen = screen;
    if (this.root.visible) {
      this.write();
    }
  }

  /** Something in the news. It goes away by itself, unless he asked for it. */
  news(file: Case, stays: boolean, calm: boolean): void {
    this.ask(
      stays
        ? { rank: "deed", now: true, lasts: Infinity, fresh: 0 }
        : { rank: "chatter", lasts: NEWS_MS },
      () => this.open("news", file, null, calm),
    );
  }

  /** The case is called. It stays until he has dealt with it. */
  trial(file: Case, calm: boolean): void {
    this.ask({ rank: "court", now: true, lasts: Infinity, fresh: Infinity }, () =>
      this.open("trial", file, null, calm),
    );
  }

  /** How it came out, stamped on the file. `onStamp` runs when the stamp comes down. */
  close(file: Case, verdict: Verdict, calm: boolean, onStamp: (at: Point) => void): void {
    this.ask({ rank: "court", now: true, lasts: VERDICT_MS, fresh: Infinity }, () => {
      this.open("verdict", file, verdict, calm);
      this.bring(calm, onStamp);
    });
  }

  private bring(calm: boolean, onStamp: (at: Point) => void): void {
    this.scene.tweens.killTweensOf(this.stamp);
    this.stamp
      .setAngle(-6)
      .setScale(calm ? 1 : 3.4)
      .setAlpha(calm ? 1 : 0);
    this.scene.tweens.add({
      targets: this.stamp,
      scale: 1,
      alpha: 1,
      delay: calm ? 0 : 160,
      duration: calm ? 1 : 130,
      ease: "Cubic.easeIn",
      onComplete: () => onStamp(this.middle),
    });
  }

  dismiss(): void {
    this.floor.done("case");
  }

  private ask(turn: Pick<Turn, "rank" | "lasts" | "now" | "fresh">, show: () => void): void {
    this.floor.ask({
      kind: "case",
      ...turn,
      show,
      hide: () => this.shut(),
      held: () => this.hammering,
      bounds: () => this.zone.getBounds(),
    });
  }

  private shut(): void {
    this.scene.tweens.killTweensOf([this.root, this.stamp]);
    this.root.setVisible(false);
    this.hammering = false;
  }

  update(deltaMs: number, live: Live): void {
    if (!this.root.visible) {
      return;
    }
    const hammering = live.shouting > 0 && this.mode !== "verdict";
    this.root.setDepth(hammering ? UNDER_NUMBERS : DEPTH.card);
    if (hammering !== this.hammering) {
      this.hammering = hammering;
      this.write();
    }
    this.shoutPress.show(
      hammering ? { label: "FAKE NEWS!", note: "AGAIN! AGAIN!", ready: true } : live.shout,
    );
    this.lawyersPress.show(live.lawyers);
    if (live.delay) {
      this.delayPress.show(live.delay);
    }
    for (const press of [this.shoutPress, this.lawyersPress, this.delayPress]) {
      press.update(deltaMs);
    }
    this.threat.setText(
      hammering ? `GET IT UNDER ${SAFE}` : live.threat ? `OR ELSE: ${live.threat}` : "",
    );
    this.tick(live);
  }

  /** The time left to answer, or while he shouts, how far the Heat still has to fall. */
  private tick({ seconds, shouting, heat }: Live): void {
    this.clock.clear();
    if (this.mode === "verdict") {
      return;
    }
    const room = this.size.width - PAD * 2;
    const bar = (share: number, colour: number, y: number, height: number): void => {
      this.clock
        .fillStyle(PALETTE.ink)
        .fillRect(PAD, y, room, height)
        .fillStyle(colour)
        .fillRect(PAD + 1, y + 1, Math.max(0, Math.round((room - 2) * share)), height - 2);
    };
    if (this.hammering) {
      bar(heat / FULL, heat > SAFE ? PALETTE.red : 0x3a_9a_3a, this.rule, 9);
      this.clock
        .fillStyle(PALETTE.ink)
        .fillRect(PAD + Math.round((room * SAFE) / FULL) - 1, this.rule - 3, 3, 15);
      bar(shouting / SHOUT.seconds, PALETTE.gold, this.foot - 5, 4);
    } else if (seconds !== null) {
      bar(seconds / ANSWER, seconds < 5 ? PALETTE.red : PALETTE.gold, this.foot - 5, 5);
    }
  }

  private open(mode: Mode, file: Case, verdict: Verdict | null, calm: boolean): void {
    this.mode = mode;
    this.file = file;
    this.verdict = verdict;
    this.hammering = false;
    this.scene.tweens.killTweensOf(this.root);
    this.write();
    this.root.setVisible(true).setAlpha(1).setAngle(0).setScale(1);
    if (!calm && mode !== "verdict") {
      this.root.setScale(mode === "trial" ? 1.5 : 0.6).setAlpha(0.2);
      this.scene.tweens.add({
        targets: this.root,
        scale: 1,
        alpha: 1,
        duration: mode === "trial" ? 150 : 180,
        ease: mode === "trial" ? "Cubic.easeIn" : "Back.easeOut",
      });
    }
  }

  /** Lays it out from the top left corner, then centres it on the map. */
  private write(): void {
    const { file, mode, verdict, hammering } = this;
    if (!file) {
      return;
    }
    const width = Math.min(WIDEST, this.rect.width - 10);
    const room = width - PAD * 2;
    const small = width < ROOMY;
    const inCourt = mode !== "news";
    const court = inCourt ? COURT[small ? "short" : "tall"] : 0;
    this.court
      .setVisible(inCourt)
      .setCrop(Math.round((272 - width) / 2), small ? 0 : 6, width, court)
      .setPosition(-Math.round((272 - width) / 2), small ? 0 : -6);
    this.heading
      .setText(inCourt ? "THE CASE OF" : "IN THE NEWS")
      .setPosition(Math.round(width / 2), 8)
      .setVisible(!inCourt);
    let y = inCourt ? court + 3 : STRIP + 1;
    const left = PAD + PICTURE + 5;
    const beside = width - left - PAD + 3;
    this.picture
      .setTexture(pictureOf(file.id))
      .setPosition(PAD + PICTURE / 2 - 2, y + PICTURE / 2 + 1);
    this.name
      .setFontSize(FONT_SIZE["title-plain"])
      .setMaxWidth(beside)
      .setText(file.name)
      .setPosition(left, y - 3);
    let down = y - 3 + Math.ceil(this.name.height) - 2;
    this.number.setText(file.number).setPosition(left, down);
    down += 18;
    this.means.setMaxWidth(beside).setText(file.means.toUpperCase()).setPosition(left, down);
    y = Math.max(y + PICTURE + 3, down + Math.ceil(this.means.height) + 4);
    this.rule = y + 3;
    const answer = answerOf(file);
    const says = mode === "verdict" ? answer : file.fact.text;
    this.text
      .setVisible(!hammering)
      .setMaxWidth(room)
      .setText(says ?? file.fact.text)
      .setTint(mode === "verdict" && answer ? PALETTE.crimson : PALETTE.ink)
      .setPosition(PAD, y);
    const after = mode === "verdict" ? verdict!.text : answer;
    const second = after !== null && !hammering && (mode !== "trial" || !small);
    if (hammering) {
      y += 16;
    } else {
      y += Math.ceil(this.text.height) + 2;
    }
    this.answer
      .setVisible(second)
      .setMaxWidth(room)
      .setText(after ?? "")
      .setTint(mode === "verdict" ? PALETTE.ink : PALETTE.crimson)
      .setPosition(PAD, y);
    y += second ? Math.ceil(this.answer.height) + 3 : 1;
    this.threat.setVisible(mode === "trial").setPosition(Math.round(width / 2), y + 5);
    y += mode === "trial" ? 13 : 0;
    y = this.buttons(y, room);
    this.foot = y + (mode === "verdict" ? 2 : 8);
    const height = this.foot + (mode === "verdict" ? 2 : 3);
    this.size = { width, height };
    this.zone.setSize(width, height);
    this.stamp
      .setVisible(verdict !== null)
      .setPosition(Math.round(width / 2), inCourt ? Math.round(court / 2) + 4 : 40);
    const colour = verdict?.good ? PALETTE.forest : PALETTE.crimson;
    this.stampText.setText(verdict?.stamp ?? "").setTint(colour);
    this.stampPlate
      .setSize(this.stampText.width + 18, 26)
      .setOrigin(0.5)
      .setStrokeStyle(3, colour);
    this.drawPaper(width, height, inCourt);
    this.centre(width, height);
  }

  private buttons(y: number, room: number): number {
    const { mode, hammering } = this;
    const presses = [
      this.shoutPress,
      this.lawyersPress,
      ...(mode === "trial" ? [this.delayPress] : []),
    ];
    for (const press of [this.shoutPress, this.lawyersPress, this.delayPress]) {
      press.root.setVisible(
        mode !== "verdict" && presses.includes(press) && (!hammering || press === this.shoutPress),
      );
    }
    if (mode === "verdict") {
      return y;
    }
    if (hammering) {
      this.shoutPress.place({ x: PAD, y, width: room, height: this.end - y }, true);
      return this.end;
    }
    const each = Math.floor((room - (presses.length - 1) * 3) / presses.length);
    presses.forEach((press, i) =>
      press.place({ x: PAD + i * (each + 3), y, width: each, height: BUTTON }),
    );
    this.end = y + BUTTON;
    return this.end;
  }

  private drawPaper(width: number, height: number, inCourt: boolean): void {
    this.paper
      .clear()
      .fillStyle(0x00_00_00, 0.5)
      .fillRect(4, 5, width, height)
      .fillStyle(PALETTE.ink)
      .fillRect(-3, -3, width + 6, height + 6)
      .fillStyle(inCourt ? PALETTE.gold : 0x8a_84_7a)
      .fillRect(-2, -2, width + 4, height + 4)
      .fillStyle(inCourt ? PAPER : NEWSPRINT)
      .fillRect(0, 0, width, height);
    if (!inCourt) {
      this.paper.fillStyle(PALETTE.ink).fillRect(0, 0, width, STRIP);
    }
  }

  /** Over the map, but never off the screen on a small one. */
  private centre(width: number, height: number): void {
    const { x, y } = this.rect;
    const middle = Math.round(x + this.rect.width / 2);
    const lowest = this.screen.height - Math.ceil(height / 2) - 6;
    this.root.setPosition(
      middle,
      Math.max(Math.ceil(height / 2) + 5, Math.min(lowest, Math.round(y + this.rect.height / 2))),
    );
    this.page.setPosition(-Math.round(width / 2), -Math.round(height / 2));
  }
}
