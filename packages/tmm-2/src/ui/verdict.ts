import type Phaser from "phaser";
import { PALETTE } from "../art/art.ts";
import type { PersonDef, Quote } from "../economy/cabinet.ts";
import { dated } from "../economy/format.ts";
import { DEPTH } from "../juice/juice.ts";

const WIDEST = 300;
/** Time to notice it, and then to read it. */
const STAY = { least: 2600, perLetter: 42 };

/** What he really said about somebody, or what really became of them, on a card that comes and goes by itself. */
export class Verdict {
  private readonly scene: Phaser.Scene;
  private readonly root: Phaser.GameObjects.Container;
  private readonly card: Phaser.GameObjects.Rectangle;
  private readonly words: Phaser.GameObjects.BitmapText;
  private readonly where: Phaser.GameObjects.BitmapText;
  private readonly heard = new Set<Quote>();

  constructor(scene: Phaser.Scene) {
    this.scene = scene;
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
      .setDepth(DEPTH.banner + 1)
      .setVisible(false);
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
    const { width, height } = this.scene.scale;
    const room = Math.min(WIDEST, width - 28);
    this.words.setText(text).setMaxWidth(room);
    this.where.setText(where.toUpperCase());
    const tall = this.words.height + this.where.height + 18;
    this.card.setSize(Math.max(this.words.width, this.where.width) + 18, tall).setPosition(0, 0);
    this.words.setPosition(0, 6 - tall);
    this.where.setPosition(0, -this.where.height - 6);
    this.scene.tweens.killTweensOf(this.root);
    this.root
      .setPosition(Math.round(width / 2), height - 126)
      .setAlpha(0)
      .setVisible(true);
    this.scene.tweens.add({ targets: this.root, alpha: 1, duration: 180 });
    this.scene.tweens.add({
      targets: this.root,
      alpha: 0,
      delay: STAY.least + text.length * STAY.perLetter,
      duration: 260,
      onComplete: () => this.root.setVisible(false),
    });
  }
}
