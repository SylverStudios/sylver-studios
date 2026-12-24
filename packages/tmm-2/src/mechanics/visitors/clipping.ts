import type Phaser from "phaser";
import { FONT_SIZE, PALETTE } from "../../art/art.ts";
import type { Tip } from "../../content/tips.ts";
import { DEPTH } from "../../juice/juice.ts";
import type { Rect } from "../../layout.ts";
import type { Floor } from "../../ui/floor.ts";
import { boundsOf } from "../../ui/tips.ts";
import type { VisitorFacts, Quote } from "./visitors.ts";
import { byline, dateline } from "./words.ts";

const WIDEST = 268;
const PAD = 8;
const TOP = 19;
const FOOT = 15;
const STAY = { least: 3200, perLetter: 48, most: 9500 };
const GREY = 0x6b_5a_4a;

/** A cutting from the papers: what he said about it, or what happened if he never did. */
export class Clipping {
  private readonly scene: Phaser.Scene;
  private readonly floor: Floor;
  private readonly root: Phaser.GameObjects.Container;
  private readonly paper: Phaser.GameObjects.Graphics;
  private readonly name: Phaser.GameObjects.BitmapText;
  private readonly text: Phaser.GameObjects.BitmapText;
  private readonly source: Phaser.GameObjects.BitmapText;
  private readonly more: Phaser.GameObjects.BitmapText;
  private readonly zone: Phaser.GameObjects.Zone;
  private map: Rect = { x: 0, y: 0, width: 200, height: 150 };
  private shown: VisitorFacts | null = null;

  constructor(
    scene: Phaser.Scene,
    floor: Floor,
    claims: (pointer: Phaser.Input.Pointer) => boolean,
  ) {
    this.scene = scene;
    this.floor = floor;
    this.paper = scene.add.graphics();
    this.name = scene.add.bitmapText(PAD, 5, "label-plain", "").setTint(PALETTE.crimson);
    this.text = scene.add.bitmapText(PAD, TOP, "title-plain", "").setTint(PALETTE.ink);
    this.source = scene.add.bitmapText(PAD, 0, "label-plain", "").setTint(GREY);
    this.more = scene.add.bitmapText(0, 0, "label-plain", "WHAT HAPPENED").setTint(GREY);
    this.zone = scene.add.zone(0, 0, 10, 10).setOrigin(0).setInteractive({ useHandCursor: true });
    this.zone.on("pointerdown", (pointer: Phaser.Input.Pointer) => {
      if (!claims(pointer)) {
        this.close();
      }
    });
    this.root = scene.add
      .container(0, 0, [this.paper, this.name, this.text, this.source, this.more, this.zone])
      // Over the dots of whatever it covers, so it draws its own.
      .setDepth(DEPTH.card)
      .setVisible(false);
  }

  /** The label that tells the whole story, while there is a quote in its place. */
  get moreBounds(): Rect | null {
    return this.root.visible ? boundsOf(this.more) : null;
  }

  get moreTip(): Tip {
    return { title: this.shown?.name ?? "", body: this.shown?.fact ?? "" };
  }

  place(map: Rect): void {
    this.map = map;
    this.close();
  }

  /** Goes at the foot of the map, or at the head of it if there is something to see below. */
  show(shown: VisitorFacts, quote: Quote | null, high: boolean, calm: boolean): void {
    const letters = quote ? quote.text.length + 2 : shown.fact.length;
    this.floor.ask({
      kind: "clipping",
      rank: "chatter",
      lasts: Math.min(STAY.most, STAY.least + letters * STAY.perLetter),
      show: () => this.open(shown, quote, high, calm),
      hide: () => this.fold(),
      bounds: () => this.zone.getBounds(),
    });
  }

  private open(shown: VisitorFacts, quote: Quote | null, high: boolean, calm: boolean): void {
    this.shown = shown;
    const width = Math.min(WIDEST, this.map.width - 8);
    this.name.setText(shown.name.toUpperCase());
    this.text
      .setFont("title-plain", FONT_SIZE["title-plain"])
      .setLineSpacing(-6)
      .setMaxWidth(width - PAD * 2)
      .setText(quote ? `“${quote.text}”` : shown.fact);
    if (this.text.height > this.map.height * 0.72) {
      this.text.setFont("label-plain", FONT_SIZE["label-plain"]).setLineSpacing(2);
    }
    const bottom = TOP + Math.ceil(this.text.height) + 4;
    this.source.setText(quote ? byline(quote) : dateline(shown.happened)).setY(bottom);
    this.more.setVisible(quote !== null).setPosition(width - PAD - this.more.width, 5);
    const height = bottom + FOOT;
    this.paper
      .clear()
      .fillStyle(0x00_00_00, 0.4)
      .fillRect(3, 4, width, height)
      .fillStyle(PALETTE.ink)
      .fillRect(-2, -2, width + 4, height + 4)
      .fillStyle(PALETTE.gold)
      .fillRect(-1, -1, width + 2, height + 2)
      .fillStyle(0xf6_ec_d2)
      .fillRect(0, 0, width, height)
      .fillStyle(PALETTE.crimson)
      .fillRect(PAD, 16, width - PAD * 2, 1)
      .fillStyle(0xd8_c8_a4)
      .fillRect(PAD, bottom - 3, width - PAD * 2, 1);
    if (quote) {
      this.paper.fillStyle(PALETTE.goldDark);
      for (let dot = this.more.x; dot < width - PAD; dot += 3) {
        this.paper.fillRect(dot, 14, 1, 1);
      }
    }
    this.zone.setSize(width, height);
    const x = Math.round(this.map.x + (this.map.width - width) / 2);
    const y = Math.round(high ? this.map.y + 8 : this.map.y + this.map.height - height - 6);
    this.scene.tweens.killTweensOf(this.root);
    this.root.setPosition(x, y).setAlpha(1).setVisible(true);
    if (!calm) {
      this.root.setY(y + 50).setAlpha(0);
      this.scene.tweens.add({
        targets: this.root,
        y,
        alpha: 1,
        duration: 260,
        ease: "Back.easeOut",
      });
    }
  }

  close(): void {
    this.floor.done("clipping");
  }

  private fold(): void {
    this.scene.tweens.killTweensOf(this.root);
    this.scene.tweens.add({
      targets: this.root,
      alpha: 0,
      duration: 160,
      onComplete: () => this.root.setVisible(false),
    });
  }
}
