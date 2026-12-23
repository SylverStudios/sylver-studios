import type Phaser from "phaser";
import { PALETTE } from "../art/art.ts";
import type { PersonDef, Quote } from "../economy/cabinet.ts";
import { dated } from "../economy/format.ts";
import { DEPTH } from "../juice/juice.ts";
import type { Rect } from "../layout.ts";
import type { Floor } from "./floor.ts";

const WIDEST = 260;
/** Time to notice it, and then to read it. */
const STAY = { least: 2600, perLetter: 42 };

/** What he really said about somebody, or what really became of them, on a card that comes and goes by itself. It stays over his chest, or at the top of the map if it would reach up to the cash from there. */
export class Verdict {
  private readonly scene: Phaser.Scene;
  private readonly floor: Floor;
  private readonly root: Phaser.GameObjects.Container;
  private readonly card: Phaser.GameObjects.Rectangle;
  private readonly words: Phaser.GameObjects.BitmapText;
  private readonly where: Phaser.GameObjects.BitmapText;
  private readonly heard = new Set<Quote>();
  private chest: Rect = { x: 0, y: 0, width: WIDEST, height: 0 };
  private map: Rect = this.chest;

  constructor(scene: Phaser.Scene, floor: Floor) {
    this.scene = scene;
    this.floor = floor;
    this.card = scene.add
      .rectangle(0, 0, 10, 10, PALETTE.velvet, 0.94)
      .setOrigin(0.5, 1)
      .setStrokeStyle(1, PALETTE.gold);
    const text = (tint: number) =>
      scene.add.bitmapText(0, 0, "label", "").setOrigin(0.5, 0).setCenterAlign().setTint(tint);
    this.words = text(0xff_ff_ff).setLineSpacing(3);
    this.where = text(PALETTE.gold);
    this.root = scene.add
      .container(0, 0, [this.card, this.words, this.where])
      .setDepth(DEPTH.card)
      .setVisible(false);
  }

  /** Goes at the foot of his chest, or at the head of the map. */
  place(chest: Rect, map: Rect): void {
    this.chest = chest;
    this.map = map;
    this.settle();
  }

  /** Lays the words out where they fit. */
  private settle(): void {
    const fits = this.fit(this.chest.width) <= this.chest.height;
    const { x, y, width, height } = fits ? this.chest : this.map;
    const tall = fits ? height : this.fit(width) + 6;
    this.root.setPosition(Math.round(x + width / 2), Math.round(y + tall));
  }

  private fit(width: number): number {
    const room = Math.min(WIDEST, width - 24);
    this.words.setMaxWidth(room);
    this.where.setMaxWidth(room);
    const tall = this.words.height + this.where.height + 18;
    this.card.setSize(Math.max(this.words.width, this.where.width) + 18, tall).setPosition(0, 0);
    this.words.setPosition(0, 6 - tall);
    this.where.setPosition(0, -this.where.height - 6);
    return tall;
  }

  /** Shows the first of these he has not been heard to say yet. Without any, it tells the truth instead. */
  show({ name, ended }: PersonDef, ...quotes: ReadonlyArray<Quote | undefined>): void {
    const said = quotes.filter((quote) => quote !== undefined);
    const quote = said.find((each) => !this.heard.has(each)) ?? said[0];
    if (quote) {
      this.heard.add(quote);
      this.write(`“${quote.text}”`, `DONALD TRUMP, ${dated(quote.date)}`);
    } else {
      this.write(ended.text, `${name}, ${dated(ended.date)}`);
    }
  }

  private write(text: string, where: string): void {
    this.floor.ask({
      kind: "verdict",
      rank: "chatter",
      lasts: STAY.least + text.length * STAY.perLetter,
      show: () => this.open(text, where),
      hide: () => this.close(),
      bounds: () => this.card.getBounds(),
    });
  }

  private open(text: string, where: string): void {
    this.words.setText(text);
    this.where.setText(where.toUpperCase());
    this.settle();
    this.scene.tweens.killTweensOf(this.root);
    this.root.setAlpha(0).setVisible(true);
    this.scene.tweens.add({ targets: this.root, alpha: 1, duration: 180 });
  }

  private close(): void {
    this.scene.tweens.killTweensOf(this.root);
    this.scene.tweens.add({
      targets: this.root,
      alpha: 0,
      duration: 160,
      onComplete: () => this.root.setVisible(false),
    });
  }
}
