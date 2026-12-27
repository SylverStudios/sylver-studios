import type Phaser from "phaser";
import { DEPTH } from "../juice/juice.ts";
import type { Rect } from "../layout.ts";

const KEY = "dusk";
const NIGHT = "rgba(6, 8, 30, 0.66)";
const FADE_MS = 900;
/** Rings of light round him, from the widest in: how wide each is, and how much of the dark it takes off. */
const RINGS = [
  { reach: 1.12, takes: 0.25 },
  { reach: 1.04, takes: 0.35 },
  { reach: 0.96, takes: 0.5 },
  { reach: 0.88, takes: 1 },
];

/** The room goes dark while he is asleep, but for one lamp over him. What he must still read stays lit. */
export class Dusk {
  private readonly scene: Phaser.Scene;
  private readonly texture: Phaser.Textures.CanvasTexture;
  private readonly veil: Phaser.GameObjects.Image;
  private down = false;

  constructor(scene: Phaser.Scene) {
    this.scene = scene;
    scene.textures.remove(KEY);
    this.texture = scene.textures.createCanvas(KEY, 8, 8)!;
    this.veil = scene.add
      .image(0, 0, KEY)
      .setOrigin(0)
      .setDepth(DEPTH.shop + 2)
      .setAlpha(0);
  }

  /** `him` is his part of the screen, and `lit` is whatever stays as bright as ever. */
  place(him: Rect, lit: ReadonlyArray<Rect>): void {
    const { width, height } = this.scene.scale;
    const { texture } = this;
    texture.setSize(width, height);
    const { context } = texture;
    context.clearRect(0, 0, width, height);
    context.fillStyle = NIGHT;
    context.fillRect(0, 0, width, height);
    context.globalCompositeOperation = "destination-out";
    context.save();
    context.beginPath();
    // On a phone the shop is right beside him, and the light stops there. Elsewhere it fades by itself.
    const edge = him.x > 0 ? him : { x: 0, y: 0, width, height };
    context.rect(edge.x, edge.y, edge.width, edge.height);
    context.clip();
    for (const { reach, takes } of RINGS) {
      context.fillStyle = `rgba(0, 0, 0, ${takes})`;
      context.beginPath();
      context.ellipse(
        him.x + him.width / 2,
        him.y + him.height / 2,
        him.width * 0.72 * reach,
        him.height * 0.66 * reach,
        0,
        0,
        Math.PI * 2,
      );
      context.fill();
    }
    context.restore();
    context.fillStyle = "#000";
    for (const { x, y, width: wide, height: tall } of lit) {
      context.fillRect(x, y, wide, tall);
    }
    context.globalCompositeOperation = "source-over";
    texture.refresh();
    this.veil.setTexture(KEY).setSize(width, height);
  }

  /** Falls slowly, and is gone at once. */
  show(down: boolean, calm: boolean): void {
    if (down === this.down) {
      return;
    }
    this.down = down;
    this.scene.tweens.killTweensOf(this.veil);
    if (down && !calm) {
      this.scene.tweens.add({ targets: this.veil, alpha: 1, duration: FADE_MS });
    } else {
      this.veil.setAlpha(down ? 1 : 0);
    }
  }
}
