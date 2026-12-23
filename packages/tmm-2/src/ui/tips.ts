import type Phaser from "phaser";
import { FONT_SIZE, PALETTE } from "../art/art.ts";
import type { Tip } from "../content/tips.ts";
import { DEPTH } from "../juice/juice.ts";
import type { Rect } from "../layout.ts";

/** A label that explains itself. Null bounds mean it is not on screen. */
export interface TipSpot {
  bounds: () => Rect | null;
  tip: () => Tip;
  /** For things a finger has to press. A mouse still gets the tip by hovering. */
  mouseOnly?: boolean | (() => boolean);
  /** Pressing it does nothing until it is held, so a finger gets the tip and the press. */
  heldToUse?: boolean;
  /** It is printed on a card, so it answers even where a card covers the game. */
  onCard?: boolean;
}

const forMouse = ({ mouseOnly }: TipSpot): boolean =>
  typeof mouseOnly === "function" ? mouseOnly() : mouseOnly === true;

/** Fingers are bigger than labels. */
const REACH = { mouse: { x: 3, y: 3, least: 0 }, touch: { x: 5, y: 3, least: 17 } };
const HOVER_MS = 220;
const PAD = { x: 9, y: 6 };
const WIDEST = 208;
const GAP = 6;

export const boundsOf = (object: Phaser.GameObjects.BitmapText): Rect | null =>
  object.visible && object.text !== "" ? object.getBounds() : null;

/** Whether a card lies over the middle of a label. */
const covers = (card: Rect, { x, y, width, height }: Rect): boolean => {
  const [across, down] = [x + width / 2 - card.x, y + height / 2 - card.y];
  return across >= 0 && across <= card.width && down >= 0 && down <= card.height;
};

/** Explains whatever label you hover over or tap. Dotted lines mark the ones that can be tapped. */
export class Tips {
  enabled = false;
  /** Whatever card is up. A label underneath it is out of reach. */
  card: () => Rect | null = () => null;
  private readonly scene: Phaser.Scene;
  private readonly spots: Array<TipSpot> = [];
  private readonly dots: Phaser.GameObjects.Graphics;
  private readonly root: Phaser.GameObjects.Container;
  private readonly plate: Phaser.GameObjects.Rectangle;
  private readonly trim: Phaser.GameObjects.Rectangle;
  private readonly title: Phaser.GameObjects.BitmapText;
  private readonly body: Phaser.GameObjects.BitmapText;
  private shown: TipSpot | null = null;
  private pinned = false;
  private hoverMs = 0;
  /** Someone clicking wants the button, not the explanation, until they point at something else. */
  private quiet = false;

  constructor(scene: Phaser.Scene) {
    this.scene = scene;
    this.dots = scene.add.graphics().setDepth(DEPTH.shop + 1);
    this.plate = scene.add.rectangle(0, 0, 10, 10, PALETTE.gold).setOrigin(0);
    this.plate.setStrokeStyle(1, PALETTE.ink);
    this.trim = scene.add.rectangle(2, 2, 10, 10, PALETTE.velvet).setOrigin(0);
    this.title = scene.add.bitmapText(PAD.x, PAD.y + 1, "label", "").setTint(PALETTE.gold);
    this.body = scene.add.bitmapText(PAD.x, PAD.y + 11, "title", "").setLineSpacing(-6);
    this.root = scene.add
      .container(0, 0, [this.plate, this.trim, this.title, this.body])
      .setDepth(DEPTH.tip)
      .setVisible(false);
    scene.input.on("pointerdown", (pointer: Phaser.Input.Pointer) => {
      if (!pointer.wasTouch) {
        this.quiet = true;
        this.open(null);
        return;
      }
      const spot = this.at(pointer, "touch");
      this.open(spot === this.shown ? null : spot, true);
    });
  }

  add(...spots: ReadonlyArray<TipSpot>): void {
    this.spots.push(...spots);
  }

  /** Whether this press was a finger asking what a label means, so nothing under it should react. */
  claims(pointer: Phaser.Input.Pointer): boolean {
    const spot = pointer.wasTouch ? this.at(pointer, "touch") : null;
    return spot !== null && !spot.heldToUse;
  }

  update(deltaMs: number): void {
    this.drawDots();
    if (!this.enabled) {
      this.open(null);
      return;
    }
    if (!this.pinned) {
      this.hover(deltaMs);
    }
    this.refresh();
  }

  private hover(deltaMs: number): void {
    const { mousePointer, isOver } = this.scene.input;
    const mouse = mousePointer && isOver && !mousePointer.wasTouch;
    const spot = mouse ? this.at(mousePointer, "mouse") : null;
    if (!spot) {
      this.quiet = false;
    }
    if (this.quiet) {
      return;
    }
    this.hoverMs = spot ? this.hoverMs + deltaMs : 0;
    if (!spot || this.shown || this.hoverMs >= HOVER_MS) {
      this.open(spot);
    }
  }

  private at({ worldX, worldY }: Phaser.Input.Pointer, by: "mouse" | "touch"): TipSpot | null {
    if (!this.enabled) {
      return null;
    }
    const reach = REACH[by];
    const card = this.card();
    let closest: TipSpot | null = null;
    let least = Infinity;
    for (const spot of this.spots) {
      const area = by === "touch" && forMouse(spot) ? null : spot.bounds();
      if (!area || (card && !spot.onCard && covers(card, area))) {
        continue;
      }
      const dx = Math.abs(worldX - area.x - area.width / 2);
      const dy = Math.abs(worldY - area.y - area.height / 2);
      const inside =
        dx <= Math.max(area.width, reach.least) / 2 + reach.x &&
        dy <= Math.max(area.height, reach.least) / 2 + reach.y;
      const far = Math.max(0, dx - area.width / 2) + dy;
      if (inside && far < least) {
        closest = spot;
        least = far;
      }
    }
    return closest;
  }

  private open(spot: TipSpot | null, pinned = false): void {
    this.pinned = pinned && spot !== null;
    if (spot === this.shown) {
      return;
    }
    this.shown = spot;
    this.root.setVisible(spot !== null);
    if (spot) {
      this.refresh();
      this.scene.tweens.killTweensOf(this.root);
      this.root.setScale(0.92).setAlpha(0.4);
      this.scene.tweens.add({ targets: this.root, scale: 1, alpha: 1, duration: 90 });
    }
  }

  /** Keeps the numbers live, and closes when the label goes away. */
  private refresh(): void {
    const area = this.shown?.bounds();
    if (!this.shown || !area) {
      this.open(null);
      return;
    }
    const { title, body } = this.shown.tip();
    const { width, height } = this.scene.scale;
    const heading = title.toUpperCase();
    if (this.title.text !== heading) {
      this.title.setText(heading);
    }
    if (this.body.text !== body) {
      this.body.setFont("title", FONT_SIZE.title).setMaxWidth(Math.min(WIDEST, width - 30));
      this.body.setText(body);
    }
    const wide = Math.ceil(Math.max(this.title.width, this.body.width)) + PAD.x * 2;
    const tall = Math.ceil(this.body.y + this.body.height) + PAD.y;
    this.plate.setSize(wide, tall);
    this.trim.setSize(wide - 4, tall - 4);
    const x = Math.min(width - wide - 3, Math.max(3, area.x + area.width / 2 - wide / 2));
    const above = area.y - tall - GAP;
    const y = above >= 3 ? above : Math.min(height - tall - 3, area.y + area.height + GAP);
    this.root.setPosition(Math.round(x), Math.round(y));
  }

  private drawDots(): void {
    this.dots.clear();
    if (!this.enabled) {
      return;
    }
    for (const spot of this.spots) {
      const area = forMouse(spot) || spot.heldToUse ? null : spot.bounds();
      if (!area) {
        continue;
      }
      this.dots.fillStyle(spot === this.shown ? PALETTE.gold : PALETTE.goldDark, 1);
      const y = Math.round(area.y + area.height);
      for (let x = Math.round(area.x); x < area.x + area.width - 1; x += 3) {
        this.dots.fillRect(x, y, 1, 1);
      }
    }
  }
}
