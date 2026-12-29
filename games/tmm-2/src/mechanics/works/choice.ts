import type Phaser from "phaser";
import { FONT_SIZE, PALETTE } from "../../art/art.ts";
import { Spring } from "../../juice/spring.ts";
import type { Tips } from "../../ui/tips.ts";
import type { Glance, Part } from "./words.ts";

export interface Offer {
  /** What he would say or do. */
  says: string;
  /** What it would do, in pictures and figures. */
  lines: ReadonlyArray<Glance>;
  /** The key that presses it. */
  key: string;
  ready: boolean;
}

const HOVERS = !matchMedia("(hover: none)").matches;
const PAD = 6;
/** How tall a line of figures is, and where its pictures and figures begin. */
const LINE = { tall: 18, mark: 22, gap: 5 };
const GOOD = 0x8d_ff_7a;
const BAD = 0xff_8a_7a;

/** Tall enough for a thumb. */
const LEAST = 24;

interface Piece {
  width: number;
  moveTo: (x: number, y: number) => void;
}

/** One answer on a card. */
export class Choice {
  readonly root: Phaser.GameObjects.Container;
  private readonly plate: Phaser.GameObjects.Graphics;
  private readonly says: Phaser.GameObjects.BitmapText;
  private readonly lines: Phaser.GameObjects.Container;
  private readonly scene: Phaser.Scene;
  private readonly key: Phaser.GameObjects.BitmapText;
  private readonly zone: Phaser.GameObjects.Zone;
  private readonly hop = new Spring(1, 520, 15);
  private readonly color: number;
  private size = { width: 10, height: 10 };
  private ready = true;
  private hovered = false;

  constructor(scene: Phaser.Scene, color: number, tips: Tips, press: () => void) {
    this.scene = scene;
    this.color = color;
    this.plate = scene.add.graphics();
    this.says = scene.add.bitmapText(0, 0, "title", "").setLineSpacing(-6);
    this.lines = scene.add.container(0, 0);
    this.key = scene.add
      .bitmapText(0, 0, "label", "")
      .setOrigin(1, 0)
      .setTint(PALETTE.dim)
      .setVisible(HOVERS);
    this.zone = scene.add
      .zone(0, 0, 10, 10)
      .setInteractive({ useHandCursor: true })
      .on("pointerover", () => this.hover(true))
      .on("pointerout", () => this.hover(false))
      .on("pointerdown", (pointer: Phaser.Input.Pointer) => {
        this.hop.kick(-2);
        tips.tap(pointer, press);
      });
    this.root = scene.add.container(0, 0, [this.plate, this.says, this.lines, this.key, this.zone]);
  }

  /** Writes it and says how tall it came out. Its top left corner goes at a point. */
  place(offer: Offer, x: number, y: number, width: number): number {
    const room = width - PAD * 2;
    const centered = offer.lines.length === 0;
    this.says.setMaxWidth(room - (HOVERS && offer.key !== "" ? 14 : 0)).setText(offer.says);
    this.key.setText(offer.key);
    const tall = Math.ceil(this.says.height);
    const under = this.print(offer, room);
    const height = Math.max(LEAST, tall + (centered ? 4 : under + 4));
    this.size = { width, height };
    this.ready = offer.ready;
    const [left, top] = [-Math.round(width / 2), -Math.round(height / 2)];
    this.says.setPosition(
      centered ? -Math.round(this.says.width / 2) : left + PAD,
      centered ? -Math.round(tall / 2) - 1 : top - 1,
    );
    this.lines.setPosition(left + PAD - 2, top + tall - 1);
    this.key.setPosition(left + width - 5, centered ? -4 : top + 5);
    this.zone.setSize(width, height);
    this.root.setPosition(x + Math.round(width / 2), y + Math.round(height / 2)).setScale(1);
    this.draw();
    return height;
  }

  /** Each line on a plate of its own, behind a mark: a tick for what is certain, and a question for what is not. */
  private print({ lines, ready }: Offer, room: number): number {
    const { scene } = this;
    const width = room + 4;
    this.lines.removeAll(true);
    const words = (x: number, y: number, text: string, tint: number) => {
      const made = scene.add.bitmapText(x, y - 3, "title", text, FONT_SIZE.title).setTint(tint);
      this.lines.add(made);
      return made;
    };
    let y = 0;
    for (const { mark, parts } of lines) {
      const plate = scene.add.graphics();
      this.lines.add(plate);
      const [from, top] = [mark ? LINE.mark : LINE.gap, y];
      let x = from;
      const add = (part: Part): void => {
        const piece = this.piece(part, words);
        if (x > from && x + piece.width > width) {
          x = from;
          y += LINE.tall;
        }
        piece.moveTo(x, y);
        x += piece.width + LINE.gap;
      };
      parts.forEach(add);
      if (!ready) {
        add({ text: "NOT ENOUGH MONEY", good: null });
      }
      if (mark === "sure") {
        this.lines.add(scene.add.image(3, top + 2, "sure").setOrigin(0));
      } else if (mark) {
        words(mark === "maybe" ? 6 : 2, top, mark === "maybe" ? "?" : "OR", PALETTE.gold);
      }
      y += LINE.tall;
      plate
        .fillStyle(PALETTE.ink, 0.78)
        .fillRect(0, top, width, y - top)
        .fillStyle(PALETTE.ink, 0.5)
        .fillRect(0, top, mark ? LINE.mark - 3 : 0, y - top);
      y += 1;
    }
    return y;
  }

  /** A picture, its figure, and how long it lasts. */
  private piece(
    { icon, text, good, seconds }: Part,
    words: (x: number, y: number, text: string, tint: number) => Phaser.GameObjects.BitmapText,
  ): Piece {
    const { scene } = this;
    const tint = good === null ? 0xff_ff_ff : good ? GOOD : BAD;
    const all: Array<{ x: number; y: number; object: Phaser.GameObjects.Components.Transform }> =
      [];
    let width = 0;
    if (typeof icon === "number") {
      const back = scene.add.rectangle(0, 0, 18, 16, good ? 0xe6_f6_dc : 0xfb_e2_da).setOrigin(0);
      const image = scene.add.image(0, 0, "buffs-tiny", icon).setOrigin(0);
      this.lines.add([back, image]);
      all.push({ x: 0, y: 1, object: back }, { x: 1, y: 1, object: image });
      width = 20;
    } else if (icon) {
      const image = scene.add.image(0, 0, icon).setOrigin(0);
      this.lines.add(image);
      all.push({ x: 0, y: Math.round((LINE.tall - image.height) / 2), object: image });
      width = image.width + 2;
    }
    const figure = words(0, 0, text, tint);
    all.push({ x: width, y: -3, object: figure });
    width += Math.ceil(figure.width);
    if (seconds !== undefined) {
      const clock = scene.add.image(0, 0, "timer").setOrigin(0);
      this.lines.add(clock);
      const left = words(0, 0, `${seconds}s`, 0xff_ff_ff);
      all.push({ x: width + 3, y: 3, object: clock }, { x: width + 16, y: -3, object: left });
      width += 16 + Math.ceil(left.width);
    }
    const moveTo = (x: number, y: number): void =>
      all.forEach((each) => each.object.setPosition(x + each.x, y + each.y));
    return { width, moveTo };
  }

  update(deltaMs: number): void {
    this.root.setScale(this.hop.update(deltaMs));
  }

  private hover(on: boolean): void {
    this.hovered = on;
    this.draw();
  }

  private draw(): void {
    const { ready, hovered, plate } = this;
    const { width, height } = this.size;
    const [left, top] = [-Math.round(width / 2), -Math.round(height / 2)];
    this.says.setTint(ready ? 0xff_ff_ff : PALETTE.dim);
    this.lines.setAlpha(ready ? 1 : 0.55);
    plate
      .clear()
      .fillStyle(PALETTE.ink)
      .fillRect(left, top, width, height)
      .fillStyle(ready ? PALETTE.gold : 0x6a_5a_50)
      .fillRect(left + 1, top + 1, width - 2, height - 2)
      .fillStyle(ready ? this.color : 0x3a_30_30)
      .fillRect(left + 2, top + 2, width - 4, height - 5)
      .fillStyle(0xff_ff_ff, ready ? (hovered ? 0.18 : 0) : 0)
      .fillRect(left + 2, top + 2, width - 4, height - 5)
      .fillStyle(0xff_ff_ff, ready ? 0.22 : 0.06)
      .fillRect(left + 2, top + 2, width - 4, 1);
  }
}
