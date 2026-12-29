import type Phaser from "phaser";
import { PALETTE } from "../../art/art.ts";
import type { Picture } from "./readings.ts";

const LEAST = { width: 96, height: 106 };
/** For a card that would not fit on the screen with the large picture. */
const SMALLEST = { width: 52, height: 56 };
const SKY = 0xa9_cf_e6;
const GROUND = { color: 0x8c_8a_84, tall: 12 };
const EDGE = 2;

interface Size {
  width: number;
  height: number;
}

/** Something up close, in a frame. */
export class Portrait {
  readonly root: Phaser.GameObjects.Container;
  private readonly frame: Phaser.GameObjects.Graphics;
  private readonly picture: Phaser.GameObjects.Image;

  constructor(scene: Phaser.Scene) {
    this.frame = scene.add.graphics();
    this.picture = scene.add.image(0, 0, "seal").setOrigin(0.5, 1);
    this.root = scene.add.container(0, 0, [this.frame, this.picture]);
  }

  /** Hangs a picture with its top left corner at a point, and says how much room it takes. */
  show(
    { texture, small: other = texture, frame, scale = 1 }: Picture,
    x: number,
    y: number,
    small = false,
  ): Size {
    this.picture.setTexture(small ? other : texture, frame).setScale(scale);
    const least = small ? SMALLEST : LEAST;
    const width = Math.max(least.width, this.picture.displayWidth) + EDGE * 2;
    const height = Math.max(least.height, this.picture.displayHeight) + EDGE * 2;
    this.frame
      .clear()
      .fillStyle(PALETTE.goldDark)
      .fillRect(0, 0, width, height)
      .fillStyle(SKY)
      .fillRect(EDGE, EDGE, width - EDGE * 2, height - EDGE * 2)
      .fillStyle(GROUND.color)
      .fillRect(EDGE, height - EDGE - GROUND.tall, width - EDGE * 2, GROUND.tall);
    this.picture.setPosition(Math.round(width / 2), height - EDGE);
    this.root.setPosition(x, y);
    return { width, height };
  }
}
