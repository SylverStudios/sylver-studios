import type Phaser from "phaser";
import { DEPTH } from "../juice/juice.ts";
import type { Point } from "../juice/juice.ts";
import type { Rect } from "../layout.ts";

const KEY = "dusk";
const NIGHT = "rgba(6, 8, 30, 0.72)";
const FADE_MS = 900;
/** How far the light round him reaches, and the share of that in which it is as bright as ever. */
const POOL = { across: 150, up: 195, bright: 0.38 };
/** It fades in this many steps, too small to see. */
const STEPS = 16;

/** The room goes dark while he is asleep, but for the light round him. What he must still read stays lit. */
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

  /** `him` is the middle of the light, and `lit` is whatever stays as bright as ever. */
  place(him: Point, lit: ReadonlyArray<Rect>): void {
    const { width, height } = this.scene.scale;
    const { texture } = this;
    texture.setSize(width, height);
    const { context } = texture;
    context.clearRect(0, 0, width, height);
    context.fillStyle = NIGHT;
    context.fillRect(0, 0, width, height);
    context.globalCompositeOperation = "destination-out";
    const pool = context.createRadialGradient(0, 0, 0, 0, 0, 1);
    pool.addColorStop(0, "rgba(0, 0, 0, 1)");
    for (let i = 0; i <= STEPS; i++) {
      const out = i / STEPS;
      // Off gently and in gently, so that there is no edge where it starts to fade or where it ends.
      const left = 1 - out * out * (3 - 2 * out);
      pool.addColorStop(POOL.bright + (1 - POOL.bright) * out, `rgba(0, 0, 0, ${left})`);
    }
    context.save();
    context.translate(him.x, him.y);
    context.scale(POOL.across, POOL.up);
    context.fillStyle = pool;
    context.fillRect(-1, -1, 2, 2);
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
