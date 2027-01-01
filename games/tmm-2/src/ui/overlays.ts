import type Phaser from "phaser";
import { FRAME, PALETTE } from "../art/art.ts";
import type { AudioDirector } from "../audio/director.ts";
import { DEPTH } from "../juice/juice.ts";
import type { Rect } from "../layout.ts";
import { Leaf } from "./leaf.ts";

export type OverlayId =
  | "achievements"
  | "statistics"
  | "settings"
  | "again"
  | "petition"
  | "keys"
  | "receipts"
  | "changelog";

const TITLES: Readonly<Record<OverlayId, string>> = {
  achievements: "ACHIEVEMENTS",
  statistics: "STATISTICS",
  settings: "SETTINGS",
  again: "START OVER?",
  petition: "CHAPTER 11",
  keys: "KEYBOARD",
  receipts: "RECEIPTS",
  changelog: "WHAT'S NEW",
};

/**
 * Fills an overlay each time it opens. Add everything to `card`, inside `area`. Whatever it returns
 * runs every frame until the overlay closes.
 */
export type Page = (
  card: Phaser.GameObjects.Container,
  area: Rect,
) => ((deltaMs: number) => void) | void;

export interface Opening {
  /** Runs each time it is opened, before its page is made, and not when that is made again. */
  opens?: () => void;
  /** How much of what it holds he has not had open. */
  unread?: () => number;
  /** Hears every key but Escape while it is open. */
  key?: (key: string, repeat: boolean) => void;
}

const MOST = { width: 420, height: 300 };
const MARGIN = 6;
const HEADING = 26;

/** Framed cards over the dimmed game: one at a time, closed by the X, a press outside, or Escape. */
export class Overlays {
  /** What a finger swipes to turn the page of whatever is open. */
  readonly leaf: Leaf;
  private readonly scene: Phaser.Scene;
  private readonly audio: AudioDirector;
  private readonly pages = new Map<OverlayId, Opening & { page: Page }>();
  private card: Phaser.GameObjects.Container | null = null;
  private showing: OverlayId | null = null;
  private tick: ((deltaMs: number) => void) | void = undefined;

  constructor(scene: Phaser.Scene, audio: AudioDirector, calm: () => boolean) {
    this.leaf = new Leaf(scene, calm);
    this.scene = scene;
    this.audio = audio;
  }

  get open(): boolean {
    return this.card !== null;
  }

  /** Says what an overlay holds. The last mechanic to ask wins. */
  fill(id: OverlayId, page: Page, opening: Opening = {}): void {
    this.pages.set(id, { ...opening, page });
  }

  unread(id: OverlayId): number {
    return this.pages.get(id)?.unread?.() ?? 0;
  }

  key(key: string, repeat: boolean): void {
    if (this.showing) {
      this.pages.get(this.showing)?.key?.(key, repeat);
    }
  }

  show(id: OverlayId): void {
    this.showing = id;
    this.leaf.reset();
    this.pages.get(id)?.opens?.();
    this.audio.play("ui-press", 0.5);
    this.build();
    this.card!.setScale(0.92).setAlpha(0.3);
    this.scene.tweens.add({
      targets: this.card,
      scale: 1,
      alpha: 1,
      duration: 160,
      ease: "Back.easeOut",
    });
  }

  close(): void {
    if (this.open) {
      this.audio.play("ui-press", 0.4, 0.85);
    }
    this.showing = null;
    this.leaf.reset();
    this.clear();
  }

  /** Draws the open one again, after a resize or when what it shows has changed. */
  build(): void {
    this.clear();
    if (!this.showing) {
      return;
    }
    const { scene } = this;
    const { width: W, height: H } = scene.scale;
    const width = Math.min(MOST.width, W - MARGIN * 2);
    const height = Math.min(MOST.height, H - MARGIN * 2);
    const [left, top] = [-Math.round(width / 2), -Math.round(height / 2)];
    const { corner, border } = FRAME;
    const shade = scene.add
      .rectangle(0, 0, W + 80, H + 80, 0x12_06_0a, 0.78)
      .setInteractive()
      .on("pointerdown", () => this.close());
    const velvet = scene.add
      .rectangle(left + 6, top + 6, width - 12, height - 12, PALETTE.velvet)
      .setOrigin(0)
      .setInteractive();
    const frame = scene.add
      .nineslice(left, top, "frame", 0, width, height, corner, corner, corner, corner)
      .setOrigin(0);
    const title = scene.add
      .bitmapText(0, top + border + 12, "title", TITLES[this.showing])
      .setOrigin(0.5)
      .setTint(PALETTE.gold);
    const cross = scene.add
      .bitmapText(left + width - border - 12, top + border + 12, "title", "X")
      .setOrigin(0.5);
    const close = scene.add
      .zone(cross.x, cross.y, 34, 30)
      .setInteractive({ useHandCursor: true })
      .on("pointerdown", () => this.close());
    this.card = scene.add
      .container(Math.round(W / 2), Math.round(H / 2), [shade, velvet, frame, title, cross, close])
      .setDepth(DEPTH.overlay);
    const area = {
      x: left + border + 8,
      y: top + border + HEADING,
      width: width - (border + 8) * 2,
      height: height - border * 2 - HEADING - 4,
    };
    const filled = this.pages.get(this.showing);
    if (filled) {
      this.tick = filled.page(this.card, area);
      return;
    }
    this.card.add(
      scene.add
        .bitmapText(0, area.y + area.height / 2, "label", "NOTHING YET. MANY PEOPLE ARE ASKING.")
        .setOrigin(0.5)
        .setTint(PALETTE.dim),
    );
  }

  update(deltaMs: number): void {
    this.tick?.(deltaMs);
    this.leaf.update(deltaMs);
  }

  private clear(): void {
    this.tick = undefined;
    this.leaf.clear();
    if (this.card) {
      this.scene.tweens.killTweensOf(this.card);
      this.card.destroy();
      this.card = null;
    }
  }
}
