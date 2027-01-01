import type Phaser from "phaser";
import { FONT_SIZE, PALETTE } from "../art/art.ts";
import { TRANSITIONS } from "../content/story.ts";
import type { Said } from "../content/story.ts";
import { era } from "../economy/eras.ts";
import type { EraId } from "../economy/eras.ts";
import { DEPTH } from "../juice/juice.ts";
import type { Settings } from "../settings.ts";
import { between } from "./typography.ts";

const CLOSE_MS = 340;
const OPEN_MS = 460;
/** So the click that bought the era does not also skip what it bought. */
const LEAST_MS = 900;
const FOLD = 26;

/** What he said and where, as it is printed on a curtain. */
export const printed = ({ quote, where }: Said): readonly [quote: string, where: string] => [
  `“${quote}”`,
  `– DONALD TRUMP, ${where.toUpperCase()}`,
];

/** Gives each sentence a line of its own if that takes no more of them. Otherwise the lines are about as long as each other, and no word stands alone. */
export function balance(line: Phaser.GameObjects.BitmapText, room: number): void {
  const words = line.text.replaceAll("\n", " ");
  const { height } = line.setText(words).setMaxWidth(room);
  const sentences = line.setMaxWidth(0).setText(words.replaceAll(". ", ".\n"));
  if (sentences.width > room || sentences.height > height) {
    line.setText(words);
  }
  const least = line.setMaxWidth(room).height;
  let width = room;
  while (width > room / 2 && line.setMaxWidth(width - 4).height === least) {
    width -= 4;
  }
  line.setMaxWidth(width);
}

/** Who said it and where. If that is too long for one line, where begins the second. */
export function credit(line: Phaser.GameObjects.BitmapText, room: number): void {
  line.setText(line.text.replace("\n", " "));
  if (line.width > room) {
    line.setText(line.text.replace(", ", ",\n"));
  }
}

/** The plate with a gold edge that words on the velvet are read from. */
export function drawPlaque(
  plaque: Phaser.GameObjects.Graphics,
  [left, top, wide, high]: readonly [number, number, number, number],
): void {
  plaque
    .clear()
    .fillStyle(PALETTE.ink)
    .fillRect(left, top, wide, high)
    .fillStyle(PALETTE.gold)
    .fillRect(left + 1, top + 1, wide - 2, high - 2)
    .fillStyle(PALETTE.goldDark)
    .fillRect(left + 3, top + 3, wide - 6, high - 6)
    .fillStyle(PALETTE.velvet)
    .fillRect(left + 4, top + 4, wide - 8, high - 8);
}

/** Velvet curtains that close on one era and open on the next. */
export class Curtain {
  private readonly scene: Phaser.Scene;
  private readonly settings: Readonly<Settings>;
  private readonly root: Phaser.GameObjects.Container;
  private readonly halves: ReadonlyArray<Phaser.GameObjects.Graphics>;
  private readonly plaque: Phaser.GameObjects.Graphics;
  private readonly words: Phaser.GameObjects.Container;
  private readonly shade: Phaser.GameObjects.Rectangle;
  private readonly lines: Readonly<
    Record<"years" | "name" | "quote" | "where" | "fact" | "go", Phaser.GameObjects.BitmapText>
  >;
  /** How long it has been there to read. Null while there is nothing on it. It stays until it is pressed. */
  private readMs: number | null = null;
  private onOpen: (() => void) | null = null;
  private showing = false;

  constructor(scene: Phaser.Scene, settings: Readonly<Settings>) {
    this.scene = scene;
    this.settings = settings;
    const text = (font: "label" | "title" | "cash", tint?: number) => {
      const line = scene.add.bitmapText(0, 0, font, "").setOrigin(0.5, 0).setCenterAlign();
      return tint === undefined ? line : line.setTint(tint);
    };
    this.lines = {
      years: text("label", PALETTE.dim),
      name: text("cash"),
      quote: text("title").setLineSpacing(-4),
      where: text("label", PALETTE.gold),
      fact: text("label", PALETTE.dim).setLineSpacing(3),
      go: text("label", PALETTE.green).setText("CONTINUE"),
    };
    this.halves = [scene.add.graphics(), scene.add.graphics()];
    this.shade = scene.add.rectangle(0, 0, 10, 10, 0, 0.001).setOrigin(0).setInteractive();
    this.shade.on("pointerdown", () => this.skip());
    this.plaque = scene.add.graphics();
    this.words = scene.add.container(0, 0, [this.plaque, ...Object.values(this.lines)]);
    this.root = scene.add
      .container(0, 0, [this.shade, ...this.halves, this.words])
      // The letter that opens a run is read in front of it.
      .setDepth(DEPTH.overlay - 0.5)
      .setVisible(false);
  }

  get open(): boolean {
    return this.showing;
  }

  /** `onClosed` runs behind the velvet, which is the time to change the room. It may be `shut` from the start. */
  play(
    next: Exclude<EraId, "trust-fund-kid">,
    onClosed: () => void,
    onOpen: () => void,
    shut = false,
  ): void {
    this.showing = true;
    this.readMs = null;
    this.shade.setVisible(true);
    this.onOpen = onOpen;
    this.write(next);
    this.place();
    this.words.setVisible(false);
    this.root.setVisible(true);
    const read = (): void => {
      onClosed();
      this.words.setVisible(true).setAlpha(0);
      this.scene.tweens.add({ targets: this.words, alpha: 1, duration: 220 });
      this.lines.name.setScale(this.settings.reducedMotion ? 1 : 1.7);
      this.scene.tweens.add({
        targets: this.lines.name,
        scale: 1,
        duration: 380,
        ease: "Back.easeOut",
      });
      this.readMs = 0;
    };
    if (shut) {
      this.halves.forEach((velvet) => velvet.setAlpha(1));
      read();
    } else {
      this.slide(true, read);
    }
  }

  /** Closed before anything has begun. `raise` opens it. */
  drop(): void {
    this.showing = true;
    this.readMs = null;
    this.place();
    this.words.setVisible(false);
    this.halves.forEach((velvet) => velvet.setAlpha(1));
    this.root.setVisible(true);
  }

  /** The game goes on behind it from the first moment, so that no click is lost. */
  raise(onOpen: () => void): void {
    this.onOpen = onOpen;
    this.showing = false;
    this.shade.setVisible(false);
    this.part();
  }

  update(deltaMs: number): void {
    if (this.readMs !== null) {
      this.readMs += deltaMs;
      this.lines.go.setAlpha(this.readMs < LEAST_MS ? 0 : 0.6 + 0.4 * Math.sin(this.readMs / 180));
    }
  }

  skip(): void {
    if (this.readMs !== null && this.readMs >= LEAST_MS) {
      this.readMs = null;
      this.part();
    }
  }

  place(): void {
    const { width, height } = this.scene.scale;
    this.shade.setSize(width, height);
    const half = Math.ceil(width / 2) + 2;
    this.halves.forEach((velvet, side) => {
      velvet.clear();
      velvet.fillStyle(0x7a_0c_18).fillRect(0, -30, half + 40, height + 60);
      for (let x = 0; x < half + 40; x += FOLD) {
        velvet.fillStyle(0x9c_12_20).fillRect(x + 4, -30, 7, height + 60);
        velvet.fillStyle(0xb8_1c_2a).fillRect(x + 6, -30, 2, height + 60);
        velvet.fillStyle(0x52_06_10).fillRect(x + 17, -30, 6, height + 60);
      }
      const hem = side === 0 ? half + 36 : 0;
      velvet.fillStyle(PALETTE.goldDark).fillRect(hem, -30, 4, height + 60);
      velvet.fillStyle(PALETTE.gold).fillRect(hem + 1, -30, 2, height + 60);
      velvet.setX(side === 0 ? -40 : half - 2);
    });
    const room = Math.min(width - 36, 380);
    const { years, name, quote, where, fact, go } = this.lines;
    name.setFont("cash", FONT_SIZE.cash);
    if (name.width > width - 20) {
      name.setFont("title", FONT_SIZE.title);
    }
    balance(quote, room);
    credit(where, room);
    fact.setMaxWidth(Math.min(room, 300));
    const stack = [
      [years, between("paragraph", "label", "cash")],
      [name, between("section", "cash", "title")],
      [quote, between("tied", "title", "label")],
      [where, between("section", "label", "label")],
      [fact, between("section", "label", "label")],
      [go, 0],
    ] as const;
    const tall = stack.reduce((sum, [line, gap]) => sum + line.height / line.scaleY + gap, 0);
    let y = Math.round((height - tall) / 2);
    const wide = Math.min(width - 12, 430);
    drawPlaque(this.plaque, [Math.round((width - wide) / 2), y - 16, wide, Math.round(tall) + 32]);
    for (const [line, gap] of stack) {
      line.setPosition(Math.round(width / 2), y);
      y += Math.round(line.height / line.scaleY) + gap;
    }
  }

  private write(next: Exclude<EraId, "trust-fund-kid">): void {
    const { name, years } = era(next);
    const { said, fact } = TRANSITIONS[next];
    this.lines.years.setText(years.toUpperCase());
    this.lines.name.setText(name.toUpperCase());
    const [quote, where] = printed(said);
    this.lines.quote.setText(quote);
    this.lines.where.setText(where);
    this.lines.fact.setText(fact.text.toUpperCase());
  }

  private part(): void {
    this.words.setVisible(false);
    const done = this.onOpen;
    this.slide(false, () => {
      this.root.setVisible(false);
      this.showing = false;
    });
    done?.();
  }

  private slide(closing: boolean, then: () => void): void {
    const { width } = this.scene.scale;
    const still = this.settings.reducedMotion;
    this.halves.forEach((velvet, side) => {
      const home = velvet.x;
      const away = home + (side === 0 ? -1 : 1) * (width / 2 + 60);
      const [from, to] = closing ? [away, home] : [home, away];
      velvet.setX(still ? home : from).setAlpha(still && closing ? 0 : 1);
      const tween = this.scene.tweens.add({
        targets: velvet,
        ...(still ? { alpha: closing ? 1 : 0 } : { x: to }),
        duration: closing ? CLOSE_MS : OPEN_MS,
        ease: closing ? "Quad.easeIn" : "Quad.easeInOut",
      });
      if (side === 0) {
        tween.once("complete", then);
      }
    });
  }
}
