import type Phaser from "phaser";
import { PALETTE } from "../art/art.ts";
import { DEPTH } from "../juice/juice.ts";
import type { Rect } from "../layout.ts";
import type { Floor } from "../ui/floor.ts";
import type { Thing } from "./facts.ts";
import { Portrait } from "./portrait.ts";

const LASTS_MS = 2600;
const PAD = 5;
const CAPTION = 23;

/** A thing with nothing to decide about it is held up to be looked at, and that is all. */
export class Showing {
  private readonly scene: Phaser.Scene;
  private readonly floor: Floor;
  private readonly root: Phaser.GameObjects.Container;
  private readonly page: Phaser.GameObjects.Container;
  private readonly paper: Phaser.GameObjects.Graphics;
  private readonly portrait: Portrait;
  private readonly name: Phaser.GameObjects.BitmapText;
  private readonly where: Phaser.GameObjects.BitmapText;
  private rect: Rect = { x: 0, y: 0, width: 10, height: 10 };
  private size = { width: 10, height: 10 };

  constructor(scene: Phaser.Scene, floor: Floor) {
    this.scene = scene;
    this.floor = floor;
    this.paper = scene.add.graphics();
    this.portrait = new Portrait(scene);
    const print = (tint: number) =>
      scene.add.bitmapText(0, 0, "label-plain", "").setOrigin(0.5, 0).setTint(tint);
    this.name = print(PALETTE.ink);
    this.where = print(PALETTE.crimson);
    this.page = scene.add.container(0, 0, [this.paper, this.portrait.root, this.name, this.where]);
    this.root = scene.add.container(0, 0, [this.page]).setDepth(DEPTH.card).setVisible(false);
  }

  /** It hangs over the map. */
  place(rect: Rect): void {
    this.rect = rect;
  }

  /** `across` is where the thing stands, so that the picture does not cover it. */
  show({ name, place, year, art }: Thing, across: number, calm: boolean): void {
    this.floor.ask({
      kind: "showing",
      rank: "chatter",
      lasts: LASTS_MS,
      fresh: 4000,
      show: () => {
        const frame = this.portrait.show(art, PAD, PAD);
        this.name.setText(name.toUpperCase());
        this.where.setText((place === name ? year : `${place}, ${year}`).toUpperCase());
        const words = Math.max(this.name.width, this.where.width);
        const width = Math.ceil(Math.max(frame.width, words)) + PAD * 2;
        const height = frame.height + PAD + CAPTION;
        this.portrait.root.setX(Math.round((width - frame.width) / 2));
        this.name.setPosition(Math.round(width / 2), PAD + frame.height + 4);
        this.where.setPosition(Math.round(width / 2), PAD + frame.height + 14);
        this.paper
          .clear()
          .fillStyle(0, 0.5)
          .fillRect(3, 4, width, height)
          .fillStyle(PALETTE.ink)
          .fillRect(-1, -1, width + 2, height + 2)
          .fillStyle(0xf6_f1_e4)
          .fillRect(0, 0, width, height);
        this.size = { width, height };
        const { rect } = this;
        const left = across > rect.x + rect.width / 2;
        const half = width / 2 + 8;
        this.root
          .setPosition(
            Math.round(left ? rect.x + half : rect.x + rect.width - half),
            Math.round(rect.y + height / 2 + 10),
          )
          .setVisible(true)
          .setAngle(left ? -2 : 2)
          .setScale(1);
        this.page.setPosition(-Math.round(width / 2), -Math.round(height / 2));
        if (!calm) {
          this.root.setScale(0.6);
          this.scene.tweens.add({
            targets: this.root,
            scale: 1,
            duration: 200,
            ease: "Back.easeOut",
          });
        }
      },
      hide: () => {
        this.scene.tweens.killTweensOf(this.root);
        this.root.setVisible(false);
      },
      bounds: () => ({
        x: this.root.x - this.size.width / 2,
        y: this.root.y - this.size.height / 2,
        ...this.size,
      }),
    });
  }
}
