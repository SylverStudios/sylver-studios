import type Phaser from "phaser";
import type { ArtInfo } from "../assets/art.ts";
import { services } from "../services.ts";

interface Shot {
  sprite: Phaser.GameObjects.Sprite;
  info: ArtInfo;
  age: number;
}

/** One-shot effect sheets: each plays its frames once at its manifest rate, centered where it was fired, then goes. */
export class FxShots {
  private readonly shots: Array<Shot> = [];

  constructor(
    private readonly scene: Phaser.Scene,
    private readonly layer: Phaser.GameObjects.Layer,
  ) {}

  /** Fires `key` at (x, y), drawn `width` world units across. */
  fire(key: string, x: number, y: number, width: number, depth: number): void {
    const info = services.art.get(key);
    const sprite = this.scene.add.sprite(x, y, info.tex, 0).setDepth(depth);
    sprite.setScale(width / info.fw);
    this.layer.add(sprite);
    this.shots.push({ sprite, info, age: 0 });
  }

  update(dt: number, visible: boolean): void {
    for (let i = this.shots.length - 1; i >= 0; i--) {
      const k = this.shots[i];
      if (!k) {
        continue;
      }
      k.age += dt;
      const frame = Math.floor(k.age * k.info.fps);
      if (frame >= k.info.frames) {
        k.sprite.destroy();
        this.shots.splice(i, 1);
        continue;
      }
      k.sprite.setVisible(visible).setFrame(frame);
    }
  }
}
