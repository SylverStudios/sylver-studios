import type Phaser from "phaser";
import { FRAME, PALETTE, PERSON_FRAMES, personSheet } from "../art/art.ts";
import type { PersonDef } from "../economy/cabinet.ts";
import { dated, shortMoney } from "../economy/format.ts";
import { DEPTH } from "../juice/juice.ts";

export interface Leaver {
  def: PersonDef;
  /** What they left you on the way out. */
  paid: number;
}

const WIDTH = 256;
/** So the press that opened one era does not also dismiss whoever it leaves behind. */
const LEAST_MS = 500;

/** One card for each person who did not make it to the next era, and how it really ended. */
export class SendOff {
  onShow: ((leaver: Leaver) => void) | null = null;
  private readonly scene: Phaser.Scene;
  private readonly root: Phaser.GameObjects.Container;
  private readonly shade: Phaser.GameObjects.Rectangle;
  private readonly card: Phaser.GameObjects.NineSlice;
  private readonly velvet: Phaser.GameObjects.Rectangle;
  private readonly body: Phaser.GameObjects.Sprite;
  private readonly lines: Readonly<
    Record<"name" | "ended" | "paid" | "quote" | "where" | "go", Phaser.GameObjects.BitmapText>
  >;
  private queue: ReadonlyArray<Leaver> = [];
  private since = 0;

  constructor(scene: Phaser.Scene) {
    this.scene = scene;
    const { corner } = FRAME;
    const text = (font: "label" | "title", tint: number) =>
      scene.add
        .bitmapText(0, 0, font, "")
        .setOrigin(0.5, 0)
        .setCenterAlign()
        .setTint(tint)
        .setMaxWidth(WIDTH - 44);
    this.lines = {
      name: text("title", PALETTE.gold),
      ended: text("label", 0xff_ff_ff).setLineSpacing(4),
      paid: text("label", PALETTE.green),
      quote: text("label", PALETTE.dim).setLineSpacing(3),
      where: text("label", PALETTE.gold),
      go: text("title", PALETTE.green),
    };
    this.shade = scene.add.rectangle(0, 0, 10, 10, 0x12_06_0a, 0.82).setInteractive();
    this.shade.on("pointerdown", () => this.dismiss());
    this.velvet = scene.add.rectangle(0, 0, 10, 10, PALETTE.velvet);
    this.card = scene.add.nineslice(0, 0, "frame", 0, 276, 196, corner, corner, corner, corner);
    this.body = scene.add.sprite(0, 0, personSheet("fred-trump")).setOrigin(0.5, 0);
    this.root = scene.add
      .container(0, 0, [
        this.shade,
        this.velvet,
        this.card,
        this.body,
        ...Object.values(this.lines),
      ])
      .setDepth(DEPTH.overlay)
      .setVisible(false);
    scene.tweens.add({
      targets: this.lines.go,
      alpha: 0.35,
      duration: 520,
      yoyo: true,
      repeat: -1,
    });
  }

  get open(): boolean {
    return this.root.visible;
  }

  show(leavers: ReadonlyArray<Leaver>): void {
    this.queue = leavers;
    this.next();
  }

  dismiss(): void {
    if (this.open && this.scene.time.now - this.since >= LEAST_MS) {
      this.queue = this.queue.slice(1);
      this.next();
    }
  }

  place(): void {
    const { width, height } = this.scene.scale;
    this.root.setPosition(Math.round(width / 2), Math.round(height / 2));
    this.shade.setSize(width + 60, height + 60);
  }

  private next(): void {
    const leaver = this.queue[0];
    this.root.setVisible(leaver !== undefined);
    if (!leaver) {
      return;
    }
    this.since = this.scene.time.now;
    const { def, paid } = leaver;
    const { name, ended, quote, where, go } = this.lines;
    name.setText(`GOODBYE, ${def.first.toUpperCase()}`);
    ended.setText(def.ended.text);
    this.lines.paid.setText(paid > 0 ? `LEFT YOU ${shortMoney(paid)}` : "");
    quote.setText(def.quote ? `“${def.quote.text}”` : "");
    where.setText(def.quote ? `DONALD TRUMP, ${dated(def.quote.date)}`.toUpperCase() : "");
    go.setText(this.queue.length > 1 ? "NEXT!" : "MOVING ON");
    this.body.setTexture(personSheet(def.id), PERSON_FRAMES.stand).setTint(0xc8_b4_b0);
    this.place();
    const stack = [
      [this.body, 6],
      [name, 5],
      [ended, 7],
      [this.lines.paid, 7],
      [quote, 4],
      [where, 9],
      [go, 0],
    ] as const;
    const parts = stack.filter(
      ([part]) => part.height > 0 && (part === this.body || part.width > 0),
    );
    const tall = parts.reduce((sum, [part, gap]) => sum + part.height + gap, 0);
    let y = Math.round(-tall / 2);
    for (const [part, gap] of parts) {
      part.setPosition(0, y);
      y += Math.round(part.height) + gap;
    }
    this.velvet.setSize(WIDTH - 14, tall + 26);
    this.card.setSize(WIDTH, tall + 40);
    this.onShow?.(leaver);
  }
}
