import type Phaser from "phaser";
import { PALETTE } from "../art/art.ts";
import { overlap } from "../layout.ts";
import type { Rect } from "../layout.ts";
import { DEPTH } from "../juice/juice.ts";
import type { Point } from "../juice/juice.ts";

/** What the pointer points at, and what it says there. */
export interface Nudge {
  at: string;
  says: string;
  /** How long he may dither before he is told. */
  afterMs: number;
  /** Moves what it is about into sight once it is due, or returns false when that has to wait. It is done once, so whoever moves it away again is left alone. */
  bring?: () => boolean;
  /** He is asleep, and this is over the dark. */
  inTheDark?: boolean;
}

/** Which way it points, and where its tip goes. */
export interface Spot {
  x: number;
  y: number;
  way: "up" | "down" | "right" | "left";
  /** Where the top of the words goes, for an arrow with no room beside it. A line joins the two. */
  words?: Point;
  /** Something to light up. */
  frame?: Rect;
  /** There is no room for an arrow and words, so it only lights up. */
  silent?: boolean;
  /** There is no room for an arrow, so the words stand here alone, one under another. */
  alone?: boolean;
}

const ARROW = "guide-arrow";
const TURN = { up: 180, down: 0, right: -90, left: 90 };
const SIZE = 19;
/** How much gold lies over whatever is lit up. A gold rim alone is lost on a button that has one already. */
const WASH = 0.45;
/** An arrow pointing down, a row at a time: how far in from the left it starts. */
const ROWS = [6, 6, 6, 6, 6, 6, 6, 6, 0, 1, 2, 3, 4, 5, 6, 7, 8, 9];

/** A fat gold arrow with two words on it, for somebody who has never done this before. */
export class Guide {
  private readonly scene: Phaser.Scene;
  private readonly root: Phaser.GameObjects.Container;
  private readonly arrow: Phaser.GameObjects.Image;
  private readonly line: Phaser.GameObjects.Graphics;
  private readonly frame: Phaser.GameObjects.Rectangle;
  private readonly plate: Phaser.GameObjects.Rectangle;
  private readonly words: Phaser.GameObjects.BitmapText;
  private readonly calm: () => boolean;
  private waiting = "";
  private waited = 0;
  private brought = false;
  private time = 0;

  constructor(scene: Phaser.Scene, calm: () => boolean) {
    this.scene = scene;
    this.calm = calm;
    this.draw();
    this.arrow = scene.add.image(0, 0, ARROW);
    this.line = scene.add.graphics();
    this.plate = scene.add.rectangle(0, 0, 10, 17, PALETTE.velvet).setStrokeStyle(2, PALETTE.gold);
    this.frame = scene.add
      .rectangle(0, 0, 10, 10)
      .setOrigin(0)
      .setFillStyle(PALETTE.gold, WASH)
      .setStrokeStyle(3, PALETTE.gold)
      .setDepth(DEPTH.words + 1)
      .setVisible(false);
    this.words = scene.add.bitmapText(0, 0, "label", "").setOrigin(0.5);
    this.root = scene.add
      .container(0, 0, [this.line, this.arrow, this.plate, this.words])
      .setDepth(DEPTH.words + 1)
      .setVisible(false);
  }

  /** Every frame. It waits a while before it says anything, and goes the moment it is done. `reading` is whatever is open to be read, which it is never half behind. */
  update(
    deltaMs: number,
    nudge: Nudge | null,
    spot: Spot | null,
    reading: ReadonlyArray<Rect>,
  ): void {
    this.time += deltaMs;
    const key = nudge ? `${nudge.at} ${nudge.says}` : "";
    if (key !== this.waiting) {
      this.waiting = key;
      this.waited = 0;
      this.brought = false;
    }
    this.waited += deltaMs;
    const ripe = nudge !== null && this.waited >= nudge.afterMs;
    if (ripe && spot === null && !this.brought) {
      this.brought = nudge.bring?.() ?? true;
    }
    const due = ripe && spot !== null;
    this.light((due && spot.frame) || null, reading);
    const shown = due && !spot.silent;
    if (shown && !this.root.visible) {
      this.root.setScale(this.calm() ? 1 : 0.2);
      this.scene.tweens.add({ targets: this.root, scale: 1, duration: 260, ease: "Back.easeOut" });
    }
    this.root.setVisible(shown);
    if (!shown) {
      return;
    }
    this.root.setDepth(nudge.inTheDark ? DEPTH.sleep : DEPTH.words + 1);
    const { way, alone = false } = spot;
    this.arrow.setVisible(!alone);
    this.words
      .setText(
        alone ? nudge.says.replaceAll(" ", "\n") : way === "left" ? inTwo(nudge.says) : nudge.says,
      )
      .setCenterAlign();
    const width = Math.ceil(this.words.width) + (alone ? 8 : 12);
    const height = Math.ceil(this.words.height) + 9;
    this.plate.setSize(width, height).setOrigin(0.5);
    const bob = this.calm() ? 0 : Math.round(Math.abs(Math.sin(this.time * 0.006)) * 5);
    const [dx, dy] =
      way === "right" ? [-1, 0] : way === "left" ? [1, 0] : way === "up" ? [0, 1] : [0, -1];
    const back = SIZE / 2 + bob;
    this.arrow.setAngle(TURN[way]).setPosition(dx * back, dy * back);
    const far = SIZE + bob + 11;
    const middle = alone
      ? { x: 0, y: 0 }
      : way === "right"
        ? { x: -SIZE - bob - width / 2, y: 0 }
        : way === "left"
          ? { x: (spot.words?.x ?? 0) - spot.x, y: (spot.words?.y ?? 0) - spot.y + height / 2 }
          : { x: 0, y: dy * far };
    // On a narrow screen the words may have to slide along to stay on it.
    const reach = this.scene.scale.width - width / 2 - 3;
    const x = Math.min(reach, Math.max(width / 2 + 3, spot.x + middle.x)) - spot.x;
    this.plate.setPosition(Math.round(x), middle.y);
    this.words.setPosition(Math.round(x), middle.y + 1);
    this.join(way === "left" ? { x, y: middle.y - height / 2 + 6 } : null, SIZE + bob - 4);
    this.root.setPosition(Math.round(spot.x), Math.round(spot.y));
    const { x: left, y: top } = this.root;
    const behind = [this.plate, this.arrow].some(({ x: toX, y: toY, width: w, height: h }) =>
      reading.some((each) =>
        overlap(each, { x: left + toX - w / 2, y: top + toY - h / 2, width: w, height: h }),
      ),
    );
    this.root.setAlpha(behind ? 0 : 1);
  }

  /** Lights up the edge of something. */
  private light(area: Rect | null, reading: ReadonlyArray<Rect>): void {
    this.frame.setVisible(area !== null && !reading.some((each) => overlap(each, area)));
    if (area) {
      this.frame
        .setPosition(area.x + 1, area.y + 1)
        .setSize(area.width - 2, area.height - 2)
        .setAlpha(this.calm() ? 1 : 0.6 + 0.4 * Math.sin(this.time * 0.006));
    }
  }

  /** Bends a line from the end of the arrow to where the words are. */
  private join(to: Point | null, from: number): void {
    this.line.clear();
    if (!to) {
      return;
    }
    const [x, y] = [Math.round(to.x), Math.round(to.y)];
    for (const [color, wide] of [
      [PALETTE.ink, 5],
      [PALETTE.gold, 3],
    ] as const) {
      const half = (wide - 1) / 2;
      this.line
        .fillStyle(color)
        .fillRect(from - half, Math.min(0, y) - half, wide, Math.abs(y) + wide)
        .fillRect(from - half, y - half, x - from, wide);
    }
  }

  private draw(): void {
    if (this.scene.textures.exists(ARROW)) {
      return;
    }
    const texture = this.scene.textures.createCanvas(ARROW, SIZE + 1, SIZE + 1)!;
    const { context } = texture;
    const rows = (inset: number, color: string): void => {
      context.fillStyle = color;
      ROWS.forEach((from, y) => {
        const width = SIZE + 1 - (from + inset) * 2;
        if (width > 0) {
          context.fillRect(from + inset, y + inset, width, 1);
        }
      });
    };
    rows(0, "#260e14");
    context.fillStyle = "#ffd54a";
    ROWS.forEach((from, y) => {
      const width = SIZE - 3 - from * 2;
      if (width > 0 && y > 0 && y < ROWS.length - 1) {
        context.fillRect(from + 2, y, width, 1);
      }
    });
    context.fillStyle = "#fff6c8";
    context.fillRect(8, 1, 1, 9);
    texture.refresh();
  }
}

const longest = (lines: ReadonlyArray<string>): number =>
  Math.max(...lines.map((line) => line.length));

/** Breaks a few words into two lines of about the same length. */
function inTwo(says: string): string {
  const words = says.split(" ");
  const ways = words.map((_, i) => [words.slice(0, i), words.slice(i)].map((w) => w.join(" ")));
  const [best = [says]] = ways.toSorted((a, b) => longest(a) - longest(b));
  return best.filter((line) => line !== "").join("\n");
}

/** The right edge of a button, near the top of it, with the words somewhere else. */
export const after = ({ x, y, width }: Rect, words: Point): Spot => ({
  x: x + width + 2,
  y: y + 6,
  way: "left",
  words,
});
/** The left edge of a button, or the top of it, for the arrow to touch. */
export const beside = ({ x, y, height }: Rect): Spot => ({
  x: x - 2,
  y: y + height / 2,
  way: "right",
});
/** How far an arrow with its words beside it reaches over and under its tip. */
const HALF = 11;

/**
 * Beside a row of the shop, clear of his cronies. A row that is level with them lights up, and the arrow is
 * at the name of its list instead, or nowhere if that is as low.
 */
export function besideRow(
  { at, under }: { at: Rect; under?: Rect | undefined },
  cronies: Rect,
): Spot {
  const isClear = (spot: Spot): boolean => spot.y + HALF <= cronies.y;
  const spot = beside(at);
  if (isClear(spot)) {
    return spot;
  }
  const higher = beside(under ?? at);
  return { ...higher, frame: at, silent: !isClear(higher) };
}

export const above = ({ x, y, width }: Rect): Spot => ({ x: x + width / 2, y: y - 2, way: "down" });

/** Under something, and pointing up at it. */
export const below = ({ x, y, width, height }: Rect): Spot => ({
  x: x + width / 2,
  y: y + height + 2,
  way: "up",
});
