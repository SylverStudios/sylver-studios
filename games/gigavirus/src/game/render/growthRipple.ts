import type Phaser from "phaser";
import { services } from "../services.ts";

const KEY = "fx.growth.ripple";
/** The art's contour radius in a frame, in native px. */
const ACTIVE_R = 60;
const LIFE = 0.7;
const ALPHA = 0.68;

interface Ripple {
  sprite: Phaser.GameObjects.Sprite;
  age: number;
  r0: number;
  r1: number;
  follow: () => { x: number; y: number };
}

/**
 * The growth ripple (`fx.growth.ripple`): a thin aqua contour that rides with the swimmer from its rim out to .6 of the
 * view's diagonal over .7 s, its fade baked into the frames and indexed by age.
 */
export class GrowthRipples {
  private readonly ripples: Array<Ripple> = [];

  constructor(
    private readonly scene: Phaser.Scene,
    private readonly layer: Phaser.GameObjects.Layer,
    private readonly depth: number,
  ) {}

  add(r0: number, r1: number, follow: () => { x: number; y: number }): void {
    const info = services.art.get(KEY);
    const sprite = this.scene.add.sprite(0, 0, info.tex, 0).setDepth(this.depth).setAlpha(ALPHA);
    this.layer.add(sprite);
    this.ripples.push({ sprite, age: 0, r0, r1, follow });
  }

  update(dt: number): void {
    const info = services.art.get(KEY);
    for (let i = this.ripples.length - 1; i >= 0; i--) {
      const k = this.ripples[i];
      if (!k) {
        continue;
      }
      k.age += dt;
      if (k.age >= LIFE) {
        k.sprite.destroy();
        this.ripples.splice(i, 1);
        continue;
      }
      const t = k.age / LIFE;
      const e = 1 - Math.pow(1 - t, 3);
      const at = k.follow();
      k.sprite
        .setPosition(at.x, at.y)
        .setFrame(Math.min(info.frames - 1, Math.floor(k.age * info.fps)))
        .setScale((k.r0 + (k.r1 - k.r0) * e) / ACTIVE_R);
    }
  }
}
