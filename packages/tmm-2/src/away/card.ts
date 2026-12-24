import type Phaser from "phaser";
import { FONT_SIZE, PALETTE } from "../art/art.ts";
import { DEPTH } from "../juice/juice.ts";
import type { Point } from "../juice/juice.ts";
import type { Rect } from "../layout.ts";
import { Press } from "../mechanics/heat/press.ts";
import type { Face } from "../mechanics/heat/press.ts";
import type { Floor } from "../ui/floor.ts";
import type { Tips } from "../ui/tips.ts";
import { ANSWER, SHOUT } from "./balance.ts";
import type { Claimant } from "./facts.ts";
import { personKey } from "./pictures.ts";

const WIDEST = 272;
const PAD = 9;
const COURT = 40;
const PORTRAIT = 52;
const BUTTON = 25;
const PAPER = 0xf6_f1_e4;
const VERDICT_MS = 5200;
const NAMES = ["shout", "lawyers", "blame", "delay", "pay"] as const;
export type Answer = (typeof NAMES)[number];
const COLOURS: Readonly<Record<Answer, number>> = {
  shout: PALETTE.crimson,
  lawyers: PALETTE.forest,
  blame: 0x3a_2a_6a,
  delay: 0x9a_5a_0a,
  pay: 0x1c_4a_7a,
};

export interface Live {
  /** Seconds left to answer. */
  seconds: number;
  /** Seconds of shouting left, or 0. */
  shouting: number;
  /** How far the shouting has got, from 0 to 1. */
  shouted: number;
  threat: string;
  owed: string;
  /** Null where there is no such answer. */
  answers: Readonly<Record<Answer, Face | null>>;
}

export interface Verdict {
  stamp: string;
  good: boolean;
  text: string;
}

/** Whoever has had enough of waiting, and what he can do about them. */
export class Card {
  readonly presses: Readonly<Record<Answer, Press>>;
  private readonly scene: Phaser.Scene;
  private readonly floor: Floor;
  private readonly root: Phaser.GameObjects.Container;
  private readonly page: Phaser.GameObjects.Container;
  private readonly paper: Phaser.GameObjects.Graphics;
  private readonly court: Phaser.GameObjects.Image;
  private readonly portrait: Phaser.GameObjects.Image;
  private readonly name: Phaser.GameObjects.BitmapText;
  private readonly owed: Phaser.GameObjects.BitmapText;
  private readonly text: Phaser.GameObjects.BitmapText;
  private readonly after: Phaser.GameObjects.BitmapText;
  private readonly threat: Phaser.GameObjects.BitmapText;
  private readonly clock: Phaser.GameObjects.Graphics;
  private readonly stamp: Phaser.GameObjects.Container;
  private readonly stampPlate: Phaser.GameObjects.Rectangle;
  private readonly stampText: Phaser.GameObjects.BitmapText;
  private readonly zone: Phaser.GameObjects.Zone;
  private rect: Rect = { x: 0, y: 0, width: 200, height: 200 };
  private screen = { width: 640, height: 360 };
  private about: Claimant | null = null;
  private verdict: Verdict | null = null;
  private hammering = false;
  private shown = "";
  private wide = WIDEST;
  private foot = 0;

  constructor(scene: Phaser.Scene, floor: Floor, tips: Tips, answer: (which: Answer) => void) {
    this.scene = scene;
    this.floor = floor;
    const print = (font: "title-plain" | "label-plain", tint: number) =>
      scene.add.bitmapText(0, 0, font, "").setTint(tint);
    this.paper = scene.add.graphics();
    this.court = scene.add.image(0, 0, "heat/court").setOrigin(0);
    this.portrait = scene.add.image(0, 0, "heat/gavel").setOrigin(0.5, 1);
    this.name = print("title-plain", PALETTE.ink).setLineSpacing(-7);
    this.owed = print("title-plain", PALETTE.crimson);
    this.text = print("title-plain", PALETTE.ink).setLineSpacing(-6);
    this.after = print("title-plain", PALETTE.crimson).setLineSpacing(-6);
    this.threat = print("label-plain", PALETTE.crimson).setOrigin(0.5);
    this.clock = scene.add.graphics();
    this.stampPlate = scene.add.rectangle(0, 0, 10, 26, PAPER, 0.94);
    this.stampText = print("title-plain", PALETTE.crimson).setOrigin(0.5);
    this.stamp = scene.add.container(0, 0, [this.stampPlate, this.stampText]);
    this.zone = scene.add.zone(0, 0, 10, 10).setOrigin(0).setInteractive();
    this.zone.on("pointerdown", () => {
      if (this.verdict) {
        this.floor.done("door");
      }
    });
    const press = (which: Answer) => new Press(scene, COLOURS[which], tips, () => answer(which));
    this.presses = {
      shout: press("shout"),
      lawyers: press("lawyers"),
      blame: press("blame"),
      delay: press("delay"),
      pay: press("pay"),
    };
    this.page = scene.add.container(0, 0, [
      this.paper,
      this.court,
      this.portrait,
      this.name,
      this.owed,
      this.text,
      this.after,
      this.threat,
      this.clock,
      this.stamp,
      this.zone,
      ...NAMES.map((which) => this.presses[which].root),
    ]);
    this.root = scene.add.container(0, 0, [this.page]).setDepth(DEPTH.card).setVisible(false);
  }

  get visible(): boolean {
    return this.root.visible;
  }

  get middle(): Point {
    return { x: this.root.x, y: this.root.y };
  }

  place(rect: Rect, screen: { width: number; height: number }): void {
    this.rect = rect;
    this.screen = screen;
    if (this.visible) {
      this.write();
    }
  }

  /** It stays until he has answered. */
  open(about: Claimant, calm: boolean): void {
    this.ask(Infinity, () => {
      this.about = about;
      this.verdict = null;
      this.hammering = false;
      this.shown = "";
      this.write();
      this.root
        .setVisible(true)
        .setScale(calm ? 1 : 1.5)
        .setAlpha(calm ? 1 : 0.2);
      this.scene.tweens.add({
        targets: this.root,
        scale: 1,
        alpha: 1,
        duration: 150,
        ease: "Cubic.easeIn",
      });
    });
  }

  /** How it came out, stamped on it, and under that how it really came out. */
  close(about: Claimant, verdict: Verdict, calm: boolean, onStamp: () => void): void {
    this.ask(VERDICT_MS, () => {
      this.about = about;
      this.verdict = verdict;
      this.hammering = false;
      this.write();
      this.root.setVisible(true).setScale(1).setAlpha(1);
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
        onComplete: onStamp,
      });
    });
  }

  dismiss(): void {
    this.floor.done("door");
  }

  update(deltaMs: number, live: Live | null): void {
    if (!this.visible || this.verdict || !live) {
      return;
    }
    const hammering = live.shouting > 0;
    this.root.setDepth(hammering ? DEPTH.words - 0.5 : DEPTH.card);
    const on = NAMES.filter((which) => live.answers[which] !== null).join();
    if (hammering !== this.hammering || on !== this.shown) {
      this.hammering = hammering;
      this.shown = on;
      this.write();
    }
    this.owed.setText(live.owed);
    this.threat.setText(hammering ? "LOUDER" : live.threat);
    for (const which of NAMES) {
      const face = live.answers[which];
      if (face) {
        this.presses[which].show(
          hammering ? { label: "FAKE NEWS!", note: "AGAIN! AGAIN!", ready: true } : face,
        );
      }
      this.presses[which].update(deltaMs);
    }
    this.clock.clear();
    if (hammering) {
      this.bar(live.shouted, 0x3a_9a_3a, this.foot - 12, 7);
      this.bar(live.shouting / SHOUT.seconds, PALETTE.gold, this.foot - 4, 4);
    } else {
      this.bar(
        live.seconds / ANSWER,
        live.seconds < 5 ? PALETTE.red : PALETTE.gold,
        this.foot - 5,
        5,
      );
    }
  }

  private bar(share: number, colour: number, y: number, height: number): void {
    const room = this.wide - PAD * 2;
    this.clock
      .fillStyle(PALETTE.ink)
      .fillRect(PAD, y, room, height)
      .fillStyle(colour)
      .fillRect(
        PAD + 1,
        y + 1,
        Math.round((room - 2) * Math.min(1, Math.max(0, share))),
        height - 2,
      );
  }

  private ask(lasts: number, show: () => void): void {
    this.floor.ask({
      kind: "door",
      rank: "court",
      now: true,
      fresh: Infinity,
      lasts,
      show,
      hide: () => {
        this.scene.tweens.killTweensOf([this.root, this.stamp]);
        this.root.setVisible(false);
      },
      bounds: () => this.zone.getBounds(),
    });
  }

  private write(): void {
    const { about, verdict, hammering } = this;
    if (!about) {
      return;
    }
    this.clock.clear();
    const width = Math.min(WIDEST, this.rect.width - 8);
    this.wide = width;
    const room = width - PAD * 2;
    this.court
      .setCrop(Math.round((272 - width) / 2), 10, width, COURT)
      .setPosition(-Math.round((272 - width) / 2), -10);
    const top = COURT + 3;
    this.portrait.setTexture(personKey(about.looks)).setPosition(PAD + PORTRAIT / 2 - 2, top + 56);
    const left = PAD + PORTRAIT;
    this.name
      .setFont("title-plain", FONT_SIZE["title-plain"])
      .setLineSpacing(-7)
      .setMaxWidth(width - left - PAD)
      .setText(about.who)
      .setPosition(left, top - 3);
    if (this.name.height > 42) {
      this.name
        .setFont("label-plain", FONT_SIZE["label-plain"])
        .setLineSpacing(3)
        .setText(about.who.toUpperCase())
        .setY(top + 3);
    }
    this.owed.setPosition(left, Math.round(this.name.y + this.name.height - 4));
    let y = Math.max(top + 58, Math.round(this.owed.y + 22));
    const body = verdict ? verdict.text : about.text;
    this.text.setVisible(!hammering).setMaxWidth(room).setText(body).setPosition(PAD, y);
    y += hammering ? 0 : Math.ceil(this.text.height) + 1;
    this.after
      .setVisible(verdict !== null)
      .setMaxWidth(room)
      .setText(about.ended)
      .setPosition(PAD, y);
    y += verdict ? Math.ceil(this.after.height) + 4 : 0;
    this.owed.setVisible(!verdict);
    this.threat.setVisible(!verdict).setPosition(Math.round(width / 2), y + 6);
    y += verdict ? 0 : 14;
    y = this.buttons(y, room);
    this.foot = y + (verdict ? 0 : hammering ? 15 : 8);
    const height = this.foot + 3;
    this.zone.setSize(width, height);
    this.stamp.setVisible(verdict !== null).setPosition(Math.round(width / 2), 24);
    const colour = verdict?.good ? PALETTE.forest : PALETTE.crimson;
    this.stampText.setText(verdict?.stamp ?? "").setTint(colour);
    this.stampPlate
      .setSize(this.stampText.width + 18, 26)
      .setOrigin(0.5)
      .setStrokeStyle(3, colour);
    this.paper
      .clear()
      .fillStyle(0, 0.5)
      .fillRect(4, 5, width, height)
      .fillStyle(PALETTE.ink)
      .fillRect(-3, -3, width + 6, height + 6)
      .fillStyle(PALETTE.gold)
      .fillRect(-2, -2, width + 4, height + 4)
      .fillStyle(PAPER)
      .fillRect(0, 0, width, height);
    this.centre(width, height);
  }

  /** Two rows of them, or one big one while he shouts. */
  private buttons(y: number, room: number): number {
    const { verdict, hammering } = this;
    const on =
      this.shown === "" ? [...NAMES] : NAMES.filter((each) => this.shown.split(",").includes(each));
    for (const which of NAMES) {
      const up = !verdict && (hammering ? which === "shout" : on.includes(which));
      this.presses[which].root.setVisible(up);
    }
    if (verdict) {
      return y;
    }
    const rows = [on.slice(0, 2), on.slice(2)].filter((row) => row.length > 0);
    const tall = rows.length * (BUTTON + 3);
    if (hammering) {
      this.presses.shout.place({ x: PAD, y, width: room, height: Math.max(48, tall) - 3 }, true);
      return y + Math.max(48, tall);
    }
    rows.forEach((row, down) => {
      const each = Math.floor((room - (row.length - 1) * 3) / row.length);
      row.forEach((which, i) =>
        this.presses[which].place({
          x: PAD + i * (each + 3),
          y: y + down * (BUTTON + 3),
          width: each,
          height: BUTTON,
        }),
      );
    });
    return y + tall;
  }

  private centre(width: number, height: number): void {
    const { x, y } = this.rect;
    const middle = Math.round(x + this.rect.width / 2);
    const half = Math.ceil(height / 2);
    const lowest = this.screen.height - half - 6;
    this.root.setPosition(
      middle,
      Math.max(half + 5, Math.min(lowest, Math.round(y + this.rect.height / 2))),
    );
    this.page.setPosition(-Math.round(width / 2), -Math.round(height / 2));
  }
}
