import type Phaser from "phaser";
import { PALETTE } from "../art/art.ts";
import { upClose } from "./pictures.ts";

const LEAST = { width: 96, height: 106 };
const SKY = 0xa9_cf_e6;
const GROUND = { colour: 0x8c_8a_84, tall: 12 };
const EDGE = 2;

interface Size {
  width: number;
  height: number;
}

/** One of his things up close, in a frame. */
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
  show(art: string, x: number, y: number): Size {
    this.picture.setTexture(upClose(art));
    const width = Math.max(LEAST.width, this.picture.width) + EDGE * 2;
    const height = Math.max(LEAST.height, this.picture.height) + EDGE * 2;
    this.frame
      .clear()
      .fillStyle(PALETTE.goldDark)
      .fillRect(0, 0, width, height)
      .fillStyle(SKY)
      .fillRect(EDGE, EDGE, width - EDGE * 2, height - EDGE * 2)
      .fillStyle(GROUND.colour)
      .fillRect(EDGE, height - EDGE - GROUND.tall, width - EDGE * 2, GROUND.tall);
    this.picture.setPosition(Math.round(width / 2), height - EDGE);
    this.root.setPosition(x, y);
    return { width, height };
  }
}
